import QRCode from 'qrcode';

/** Sync QR → SVG for receipt HTML (UPI Fast Pay). */
export function qrPayloadToSvg(payload: string, sizePx = 160): string {
  try {
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const modules = qr.modules;
    const count = modules.size;
    const quiet = 2;
    const total = count + quiet * 2;
    const cell = sizePx / total;
    const parts: string[] = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" role="img" aria-label="UPI QR">`,
      `<rect width="${sizePx}" height="${sizePx}" fill="#fff"/>`,
    ];

    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (!modules.get(row, col)) continue;
        const x = (col + quiet) * cell;
        const y = (row + quiet) * cell;
        parts.push(
          `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.05).toFixed(2)}" height="${(cell + 0.05).toFixed(2)}" fill="#000"/>`,
        );
      }
    }
    parts.push('</svg>');
    return parts.join('');
  } catch {
    return '';
  }
}
