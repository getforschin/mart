import { BrowserWindow } from 'electron';

export interface HtmlPreviewImageOptions {
  /** Viewport width in CSS pixels (physical paper feel). */
  widthPx: number;
  /** Soft max height; content shorter than this is cropped to actual height. */
  maxHeightPx?: number;
  /** Render sharper PNG (2 = retina-like). */
  scaleFactor?: number;
}

/**
 * Render print HTML into a PNG data URL so operators see an image of the slip/label.
 */
export async function renderHtmlToPngDataUrl(
  html: string,
  options: HtmlPreviewImageOptions,
): Promise<string> {
  const scale = Math.min(3, Math.max(1, options.scaleFactor ?? 2));
  const cssWidth = Math.max(120, Math.round(options.widthPx));
  const maxHeightPx = Math.max(160, Math.round(options.maxHeightPx ?? 1600));
  const widthPx = Math.round(cssWidth * scale);

  const win = new BrowserWindow({
    show: false,
    width: widthPx,
    height: Math.min(800, Math.round(maxHeightPx * scale)),
    useContentSize: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      sandbox: true,
      offscreen: true,
    },
  });

  try {
    const scaledHtml = injectPreviewScale(wrapPreviewDocument(html), scale, cssWidth);
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(scaledHtml)}`);
    await win.webContents.executeJavaScript(
      `document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true`,
    );
    await sleep(100);

    const contentHeight = Number(
      await win.webContents.executeJavaScript(
        `Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, 80))`,
      ),
    );
    const heightPx = Math.min(Math.max(contentHeight + 12, 140), Math.round(maxHeightPx * scale));
    win.setContentSize(widthPx, heightPx);
    await sleep(80);

    const image = await win.webContents.capturePage();
    return image.toDataURL();
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

function wrapPreviewDocument(html: string): string {
  if (/<html[\s>]/i.test(html)) return html;
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body style="margin:0;background:#fff">${html}</body></html>`;
}

function injectPreviewScale(html: string, scale: number, cssWidth: number): string {
  const style = `<style>
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    body { width: ${cssWidth * scale}px; }
    body > * { zoom: ${scale}; }
  </style>`;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${style}</head>`);
  }
  return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${style}</head>`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Approximate CSS px for thermal / label mm widths for readable on-screen preview. */
export function mmToPreviewPx(mm: number): number {
  return Math.round(mm * 3.8);
}
