import { describe, expect, it } from 'vitest';
import { EscPosEncoder } from './escpos-encoder';

describe('EscPosEncoder', () => {
  it('starts with ESC @ init and darker density (ESC 7)', () => {
    const buf = new EscPosEncoder(80).build();
    expect(buf[0]).toBe(0x1b);
    expect(buf[1]).toBe(0x40);
    // ESC 7 7 140 1 — dark preset
    expect(buf.includes(Buffer.from([0x1b, 0x37, 7, 140, 1]))).toBe(true);
  });

  it('uses 32 columns for 58mm and 48 for 80mm', () => {
    expect(new EscPosEncoder(58).columnCount).toBe(32);
    expect(new EscPosEncoder(80).columnCount).toBe(48);
  });

  it('encodes text lines and cut command', () => {
    const buf = new EscPosEncoder(80).textLine('HELLO').cut().build();
    expect(buf.includes(Buffer.from('HELLO', 'ascii'))).toBe(true);
    // GS V 0
    expect(buf.includes(Buffer.from([0x1d, 0x56, 0x00]))).toBe(true);
  });

  it('encodes QR store + print sequence', () => {
    const payload = 'upi://pay?pa=a@b&am=1.00';
    const buf = new EscPosEncoder(80).qrcode(payload, 5).build();
    expect(buf.includes(Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]))).toBe(
      true,
    );
    expect(buf.includes(Buffer.from(payload, 'utf8'))).toBe(true);
  });

  it('prints the rupee sign via a user-defined glyph slot', () => {
    const buf = new EscPosEncoder(80).textLine('₹10.00').build();
    expect(buf.includes(Buffer.from([0x1b, 0x26, 0x03, 0x7e, 0x7e, 0x0c]))).toBe(true);
    expect(buf.includes(Buffer.from('\x7e10.00', 'latin1'))).toBe(true);
  });

  it('keeps alignment padding and separates bill columns', () => {
    const buf = new EscPosEncoder(58)
      .billTable([{ name: 'Honey', qty: '2', mrp: '495', rate: '486.98', total: '973.96' }], {
        name: 'Item',
        qty: 'Qty',
        mrp: 'MRP',
        rate: 'Rate',
        total: 'Total',
      })
      .build();
    expect(buf.includes(Buffer.from('495 486.98 973.96', 'ascii'))).toBe(true);
  });

  it('opens cash drawer with ESC p', () => {
    const buf = new EscPosEncoder(80).openDrawer().build();
    expect(buf.includes(Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]))).toBe(true);
  });
});
