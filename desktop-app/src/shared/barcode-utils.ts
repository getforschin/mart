/** EAN-13 / CODE128 helpers for POS label generation (no native deps). */

export type BarcodeSymbology = 'EAN13' | 'CODE128';

export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) {
    throw new Error('EAN-13 body must be 12 digits');
  }
  const digits = first12.split('').map((c) => parseInt(c, 10));
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += digits[i] * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}

export function buildEan13(first12: string): string {
  return `${first12}${ean13CheckDigit(first12)}`;
}

export function isValidEan13(barcode: string): boolean {
  if (!/^\d{13}$/.test(barcode)) return false;
  return ean13CheckDigit(barcode.slice(0, 12)) === parseInt(barcode[12], 10);
}

export function suggestSymbology(code: string): BarcodeSymbology {
  return isValidEan13(code.trim()) ? 'EAN13' : 'CODE128';
}

/**
 * Internal store barcode: leading 2 (in-store) + 5-digit prefix + 6-digit sequence + check.
 * Prefix should be numeric 0–99999; defaults to 00001.
 */
export function generateInternalEan13(prefix5: string, sequence: number): string {
  const prefix = prefix5.replace(/\D/g, '').padStart(5, '0').slice(-5);
  const seq = Math.max(0, Math.floor(sequence));
  if (seq > 999999) {
    throw new Error('Barcode sequence exhausted (max 999999)');
  }
  const body = `2${prefix}${String(seq).padStart(6, '0')}`;
  return buildEan13(body);
}

export function normalizeBarcodeInput(value: string): string {
  return value.trim().replace(/\s+/g, '');
}

export function isPlausibleBarcode(value: string): boolean {
  const v = normalizeBarcodeInput(value);
  if (v.length < 4 || v.length > 64) return false;
  return /^[A-Za-z0-9\-_.]+$/.test(v);
}

/** Compact CODE128 pattern tables for SVG rendering (Code Set B). */
const CODE128_B_START = 104;
const CODE128_STOP = 106;
const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

function code128BValue(char: string): number {
  const code = char.charCodeAt(0);
  if (code < 32 || code > 127) {
    throw new Error(`CODE128 cannot encode character: ${char}`);
  }
  return code - 32;
}

export function encodeCode128B(text: string): { codes: number[]; pattern: string } {
  const values = text.split('').map(code128BValue);
  const codes = [CODE128_B_START, ...values];
  let checksum = CODE128_B_START;
  values.forEach((v, i) => {
    checksum += v * (i + 1);
  });
  codes.push(checksum % 103);
  codes.push(CODE128_STOP);
  const pattern = codes
    .map((c) => {
      if (c === CODE128_STOP) return CODE128_PATTERNS[106] ?? '2331112';
      return CODE128_PATTERNS[c];
    })
    .join('');
  return { codes, pattern };
}

/** EAN-13 bar patterns (L/G/R) for SVG. */
const EAN_L = [
  '0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011',
];
const EAN_G = [
  '0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111',
];
const EAN_R = [
  '1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100',
];
const EAN_PARITY = [
  'LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL',
];

export function ean13BinaryPattern(barcode: string): string {
  if (!isValidEan13(barcode)) {
    throw new Error('Invalid EAN-13');
  }
  const digits = barcode.split('').map((c) => parseInt(c, 10));
  const parity = EAN_PARITY[digits[0]];
  let bits = '101';
  for (let i = 1; i <= 6; i += 1) {
    const table = parity[i - 1] === 'L' ? EAN_L : EAN_G;
    bits += table[digits[i]];
  }
  bits += '01010';
  for (let i = 7; i <= 12; i += 1) {
    bits += EAN_R[digits[i]];
  }
  bits += '101';
  return bits;
}

export function barcodeToSvg(
  code: string,
  options: { width?: number; height?: number; includeText?: boolean } = {},
): string {
  const value = normalizeBarcodeInput(code);
  const height = options.height ?? 48;
  const includeText = options.includeText !== false;
  const symbology = suggestSymbology(value);

  let modules: number[] = [];
  if (symbology === 'EAN13') {
    modules = ean13BinaryPattern(value).split('').map((b) => (b === '1' ? 1 : 0));
  } else {
    const { pattern } = encodeCode128B(value);
    // pattern digits alternate bar/space widths starting with bar
    let bar = true;
    for (const ch of pattern) {
      const w = parseInt(ch, 10);
      for (let i = 0; i < w; i += 1) modules.push(bar ? 1 : 0);
      bar = !bar;
    }
  }

  const moduleCount = modules.length || 1;
  const width = options.width ?? Math.max(120, moduleCount * 2);
  const moduleWidth = width / moduleCount;
  const barHeight = includeText ? height - 14 : height;
  const rects: string[] = [];
  let x = 0;
  let run = 0;
  let current = modules[0] ?? 0;
  for (let i = 0; i <= modules.length; i += 1) {
    const bit = modules[i];
    if (bit === current && i < modules.length) {
      run += 1;
      continue;
    }
    if (current === 1 && run > 0) {
      rects.push(
        `<rect x="${(x * moduleWidth).toFixed(2)}" y="0" width="${(run * moduleWidth).toFixed(2)}" height="${barHeight}" fill="#000"/>`,
      );
    }
    x += run;
    current = bit ?? 0;
    run = 1;
  }

  const text = includeText
    ? `<text x="${width / 2}" y="${height - 2}" text-anchor="middle" font-family="monospace" font-size="10" fill="#000">${escapeXml(value)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(value)}">${rects.join('')}${text}</svg>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
