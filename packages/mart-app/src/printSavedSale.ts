import type { DataPort } from './DataPort';
import { printWebReceipt } from './printReceipt';
import { DEFAULT_RECEIPT_FORMAT_SETTINGS, type ReceiptFormatSettings } from './receiptFormatTypes';
import { buildReceiptInputFromSale } from './saleReceipt';
import type { MartSaleRow } from './types';

/** Reprints a saved sale through the browser print dialog. Returns false if the dialog could not open. */
export async function printSavedSale(port: DataPort, sale: MartSaleRow): Promise<boolean> {
  let format: ReceiptFormatSettings = DEFAULT_RECEIPT_FORMAT_SETTINGS;
  try {
    if (port.getReceiptPrintSettings) format = await port.getReceiptPrintSettings();
  } catch {
    /* fall back to default format */
  }
  const session = await port.getSessionInfo().catch(() => null);
  const shopName = format.shopProfile.legalName.trim() || session?.facilityName || 'CNP Mart';
  return printWebReceipt(buildReceiptInputFromSale(sale, shopName), format);
}
