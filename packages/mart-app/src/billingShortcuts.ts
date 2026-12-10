/** Shared POS billing shortcut display strings (desktop + web). */

export const BILLING_SHORTCUT_KEYS = {
  openBilling: 'F1',
  search: 'F2',
  customer: 'F3',
  lineDisc: 'F4',
  draft: 'F6',
  save: 'F8',
  savePrint: 'F12',
  clear: 'Esc',
  qty: '+/−',
  remove: 'Delete',
  selectLine: '↑↓',
  help: '?',
  enter: 'Enter',
} as const;

export const BILLING_SHORTCUT_BAR: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'F1', label: 'Close' },
  { key: 'F2', label: 'Search' },
  { key: 'F3', label: 'Customer' },
  { key: 'F4', label: 'Disc%' },
  { key: 'F6', label: 'Draft' },
  { key: 'F8', label: 'Save' },
  { key: 'F12', label: 'Print' },
  { key: '+/−', label: 'Qty' },
  { key: 'Del', label: '' },
  { key: 'Esc', label: '' },
  { key: '↑↓', label: 'List' },
  { key: 'Enter', label: 'Pick' },
  { key: '?', label: '' },
];

export function billingScanPlaceholder(isReturn: boolean): string {
  return isReturn
    ? 'F2 · Invoice no., customer, or sold item…'
    : 'F2 · Scan barcode, or type product name…';
}

export const BILLING_MOBILE_LABEL_HINT = '(F3)';
export const BILLING_MOBILE_PLACEHOLDER = '10-digit mobile';
export const BILLING_NAME_PLACEHOLDER = 'Name · Enter to find / add';
export const BILLING_DISC_HEADER = 'Disc % (F4)';
export const BILLING_QTY_HEADER = 'Qty (+/−)';

export const BILLING_BTN_HINT = {
  savePrint: 'F12',
  savePrintAmend: 'F8/F12',
  save: 'F8',
  draft: 'F6',
  clear: 'Esc',
  remove: 'Delete',
  closeOverlay: 'F1',
} as const;

/** Multiline help text for `?` alert. */
export const BILLING_SHORTCUT_HELP_LINES: readonly string[] = [
  'F1 Open / close Billing',
  'F2 Search / barcode',
  'F3 Customer (mobile)',
  'F4 Line discount %',
  'F6 Save as Draft',
  'F8 Save (no print)',
  'F12 Save & Print',
  '+ / − Quantity',
  'Delete Remove line',
  '↑↓ Search / customer / lot list',
  'Enter Pick highlighted result',
  '1–9 Pick lot in MRP modal',
  'Esc Close list / clear bill',
];

export function formatShortcutBarItem(item: { key: string; label: string }): string {
  return item.label ? `${item.key} ${item.label}` : item.key;
}
