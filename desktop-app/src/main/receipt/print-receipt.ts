/**
 * Legacy entry — Phase 1 routes through print-service templates.
 * Kept so existing imports continue to work.
 */
import type { LocalOrderInvoice, PosConfig } from '../../shared/types';
import { getReceiptPrintSettings, printReceiptHtml as printHtml } from '../print/print-service';
import { buildReceiptHtmlFromTemplate } from '../print/receipt-builder';

export function buildReceiptHtml(invoice: LocalOrderInvoice, config: PosConfig): string {
  return buildReceiptHtmlFromTemplate({
    invoice,
    config,
    settings: getReceiptPrintSettings(),
  });
}

export async function printReceiptHtml(html: string): Promise<boolean> {
  const settings = getReceiptPrintSettings();
  return printHtml(html, {
    deviceName: settings.deviceName,
    silent: settings.silent,
  });
}
