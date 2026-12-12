/**
 * Minimal ESC/POS byte encoder for 58/80mm thermal receipt printers.
 * No native deps — bytes are sent over TCP 9100 or used for tests/previews.
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Code slot (ASCII '~') that holds the user-defined rupee glyph. */
const RUPEE_SLOT = 0x7e;

/** 12x24 rupee sign, column-major (3 bytes per column, MSB = top dot). */
const RUPEE_GLYPH = [
  0x06, 0x60, 0x00, 0x06, 0x60, 0x00, 0x06, 0x60, 0x00, 0x07, 0xff, 0xe0, 0x07, 0xff, 0xe0, 0x06,
  0x62, 0x00, 0x06, 0x67, 0x00, 0x06, 0x67, 0x80, 0x06, 0x6c, 0xc0, 0x07, 0xf8, 0x60, 0x07, 0xf0,
  0x20, 0x00, 0x00, 0x00,
];

export interface BillTableRow {
  name: string;
  qty: string;
  mrp: string;
  rate: string;
  total: string;
}

export type EscAlign = 'left' | 'center' | 'right';

export class EscPosEncoder {
  private readonly chunks: Buffer[] = [];
  private readonly columns: number;

  constructor(paperWidthMm: 58 | 80 = 80) {
    this.columns = paperWidthMm === 58 ? 32 : 48;
    this.init();
  }

  init(): this {
    this.chunks.push(Buffer.from([ESC, 0x40]));
    // Balanced left margin so text doesn't hug the cutter edge (GS L).
    const marginDots = this.columns <= 32 ? 12 : 18;
    this.chunks.push(Buffer.from([GS, 0x4c, marginDots & 0xff, (marginDots >> 8) & 0xff]));
    // Darker heat for common Chinese ESC/POS printers (Xprinter / Rongta / similar).
    // ESC 7 n1 n2 n3 — heating dots, heating time, heating interval.
    this.density('dark');
    this.defineRupeeGlyph();
    return this;
  }

  /** ESC & — define the official rupee sign in a user-defined slot, then ESC % 1 to enable it. */
  private defineRupeeGlyph(): void {
    this.chunks.push(
      Buffer.from([ESC, 0x26, 3, RUPEE_SLOT, RUPEE_SLOT, 12, ...RUPEE_GLYPH]),
      Buffer.from([ESC, 0x25, 1]),
    );
  }

  /**
   * Print darkness via ESC 7 (widely supported on 58/80mm retail thermals).
   * Higher heating time + lower interval → darker text.
   */
  density(level: 'normal' | 'dark' | 'darker' = 'dark'): this {
    const presets = {
      normal: [7, 80, 2] as const,
      dark: [7, 140, 1] as const,
      darker: [9, 180, 0] as const,
    };
    const [n1, n2, n3] = presets[level];
    this.chunks.push(Buffer.from([ESC, 0x37, n1, n2, n3]));
    return this;
  }

  align(value: EscAlign): this {
    const n = value === 'center' ? 1 : value === 'right' ? 2 : 0;
    this.chunks.push(Buffer.from([ESC, 0x61, n]));
    return this;
  }

  bold(on = true): this {
    this.chunks.push(Buffer.from([ESC, 0x45, on ? 1 : 0]));
    return this;
  }

  /** width/height multipliers 1–2 */
  size(width = 1, height = 1): this {
    const w = Math.min(2, Math.max(1, width)) - 1;
    const h = Math.min(2, Math.max(1, height)) - 1;
    this.chunks.push(Buffer.from([GS, 0x21, (w << 4) | h]));
    return this;
  }

  text(value: string): this {
    this.chunks.push(Buffer.from(sanitizeAscii(value), 'ascii'));
    return this;
  }

  textLine(value = ''): this {
    return this.text(value).feed(1);
  }

  feed(lines = 1): this {
    for (let i = 0; i < lines; i += 1) {
      this.chunks.push(Buffer.from([LF]));
    }
    return this;
  }

  line(char = '-'): this {
    return this.textLine(char.repeat(this.columns));
  }

  columnsLeftRight(left: string, right: string): this {
    const l = sanitizeAscii(left);
    const r = sanitizeAscii(right);
    const space = Math.max(1, this.columns - l.length - r.length);
    return this.textLine(`${l}${' '.repeat(space)}${r}`);
  }

  /** Truncate/pad a 3-column item row: name | qty | amount */
  itemRow(name: string, qty: string, amount: string): this {
    const qtyW = 4;
    const amtW = this.columns <= 32 ? 8 : 10;
    const nameW = this.columns - qtyW - amtW;
    const n = truncate(sanitizeAscii(name), nameW).padEnd(nameW, ' ');
    const q = sanitizeAscii(qty).slice(0, qtyW).padStart(qtyW, ' ');
    const a = sanitizeAscii(amount).slice(0, amtW).padStart(amtW, ' ');
    return this.textLine(`${n}${q}${a}`);
  }

  /**
   * Bill table: name | qty | MRP | rate | total. Number columns are sized to their widest
   * value (plus one space gap) so digits never run together; long names wrap. When the numbers
   * leave too little room for the name, the name gets its own lines above the numbers.
   */
  billTable(rows: BillTableRow[], header?: BillTableRow): this {
    const all = header ? [header, ...rows] : rows;
    const clean = all.map((r) => ({
      name: sanitizeAscii(r.name),
      cells: [r.qty, r.mrp, r.rate, r.total].map((c) => sanitizeAscii(c)),
    }));
    const widths = [0, 1, 2, 3].map(
      (i) => Math.max(...clean.map((r) => r.cells[i]!.length)) + 1,
    );
    const numW = widths.reduce((a, b) => a + b, 0);
    const nameW = this.columns - numW;
    const stacked = nameW < 10;

    clean.forEach((row, index) => {
      if (header && index === 1) this.line('-');
      const nums = row.cells.map((c, i) => c.padStart(widths[i]!, ' ')).join('');
      if (stacked) {
        for (const part of wrapWords(row.name, this.columns, 3)) this.textLine(part);
        this.textLine(nums.padStart(this.columns, ' ').slice(-this.columns));
      } else {
        const parts = wrapWords(row.name, nameW, 3);
        this.textLine(`${(parts[0] ?? '').padEnd(nameW, ' ')}${nums}`);
        for (const extra of parts.slice(1)) this.textLine(extra);
      }
    });
    return this;
  }

  qrcode(data: string, moduleSize = 5): this {
    const payload = Buffer.from(data, 'utf8');
    const storeLen = payload.length + 3;
    const size = Math.min(16, Math.max(1, moduleSize));

    // Model 2
    this.chunks.push(Buffer.from([GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]));
    // Module size
    this.chunks.push(Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size]));
    // Error correction M
    this.chunks.push(Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31]));
    // Store
    this.chunks.push(
      Buffer.from([GS, 0x28, 0x6b, storeLen & 0xff, (storeLen >> 8) & 0xff, 0x31, 0x50, 0x30]),
    );
    this.chunks.push(payload);
    // Print
    this.chunks.push(Buffer.from([GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]));
    return this;
  }

  cut(partial = false): this {
    this.feed(3);
    this.chunks.push(Buffer.from([GS, 0x56, partial ? 0x01 : 0x00]));
    return this;
  }

  /** Cash drawer kick — pin 2 */
  openDrawer(): this {
    this.chunks.push(Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa]));
    return this;
  }

  build(): Buffer {
    return Buffer.concat(this.chunks);
  }

  get columnCount(): number {
    return this.columns;
  }
}

function sanitizeAscii(value: string): string {
  return value
    .replace(/~/g, '-')
    .replace(/₹/g, String.fromCharCode(RUPEE_SLOT))
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/[\t\r\n]+/g, ' ')
    .trimEnd();
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  if (max <= 1) return value.slice(0, max);
  return `${value.slice(0, max - 1)}.`;
}

function wrapWords(value: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of value.split(' ').filter(Boolean)) {
    const piece = word.length > width ? word.slice(0, width) : word;
    if (!current) current = piece;
    else if (current.length + 1 + piece.length <= width) current += ` ${piece}`;
    else {
      lines.push(current);
      current = piece;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines.slice(0, maxLines) : [''];
}
