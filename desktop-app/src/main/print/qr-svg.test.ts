import { describe, expect, it } from 'vitest';
import { qrPayloadToSvg } from './qr-svg';

describe('qrPayloadToSvg', () => {
  it('renders an SVG QR for a UPI intent with amount', () => {
    const payload =
      'upi://pay?pa=shop%40upi&pn=CNP%20Mart&am=199.00&cu=INR&tn=INV-1';
    const svg = qrPayloadToSvg(payload, 140);
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="140"');
    expect(svg).toContain('fill="#000"');
  });
});
