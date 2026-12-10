import { encode } from 'uqr';

/**
 * Sync QR → SVG for receipt HTML (UPI Fast Pay).
 * Uses `uqr` (pure ESM) so Vite/browser and Node both work without CJS/Buffer issues.
 */
export function qrPayloadToSvg(payload: string, sizePx = 160): string {
  const text = payload.trim();
  if (!text) return '';

  try {
    const { size, data } = encode(text, { ecc: 'M' });
    if (!size || !data?.length) return '';

    const quiet = 2;
    const total = size + quiet * 2;
    const cell = sizePx / total;
    const parts: string[] = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" role="img" aria-label="UPI QR">`,
      `<rect width="${sizePx}" height="${sizePx}" fill="#fff"/>`,
    ];

    for (let row = 0; row < size; row += 1) {
      const line = data[row];
      if (!line) continue;
      for (let col = 0; col < size; col += 1) {
        if (!line[col]) continue;
        const x = (col + quiet) * cell;
        const y = (row + quiet) * cell;
        parts.push(
          `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${(cell + 0.05).toFixed(2)}" height="${(cell + 0.05).toFixed(2)}" fill="#000"/>`,
        );
      }
    }
    parts.push('</svg>');
    return parts.join('');
  } catch (err) {
    if (typeof console !== 'undefined') {
      console.warn('[mart] UPI QR generation failed', err);
    }
    return '';
  }
}
