import type { MartModule } from '../types';
import { MODULE_LABELS } from '../types';

export type HelpAudience = 'all' | 'offline' | 'online' | 'pos-printers';

export type HelpCategory =
  | 'start'
  | 'selling'
  | 'parties'
  | 'stock'
  | 'money'
  | 'settings';

export interface HelpTopic {
  id: string;
  title: string;
  category: HelpCategory;
  /** Left-nav module this topic opens (null = stay / top-bar only). */
  module: MartModule | null;
  /** Extra path after opening the module (operator steps). */
  where: string;
  /** What the feature does. */
  what: string;
  /** Why an operator should use it. */
  why: string;
  /** Short how-to for the counter. */
  how: string[];
  keywords: string[];
  audience?: HelpAudience;
}

export const HELP_CATEGORY_LABELS: Record<HelpCategory, string> = {
  start: 'Getting started',
  selling: 'Selling & bills',
  parties: 'Customers & suppliers',
  stock: 'Stock & products',
  money: 'Money & reports',
  settings: 'Settings & sync',
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'dashboard',
    title: 'Dashboard — today at a glance',
    category: 'start',
    module: 'dashboard',
    where: `Left menu → ${MODULE_LABELS.dashboard}`,
    what: 'One-screen overview of today’s net sales, orders, new customers, low-stock alerts, payment mix, and latest bills — with shortcuts into the screens where you act.',
    why: 'Use this when you open the shop or hand over a shift — one view tells you if sales are healthy and which items need attention.',
    how: [
      'Open Dashboard from the left menu (or More → Dashboard on phone).',
      'Check “Today’s net sales” and “Today’s orders” first; click a KPI to open Sales, Customers, or Stock.',
      'If Low stock / Needs attention is highlighted, click a row or Stock to fix it.',
      'Use Latest bills or Refresh to confirm recent invoices without leaving the page.',
    ],
    keywords: ['dashboard', 'today', 'kpi', 'overview', 'home', 'summary', 'shift'],
  },
  {
    id: 'billing-cash',
    title: 'Cash sale — quick counter bill',
    category: 'selling',
    module: 'billing',
    where: `F1 or left menu → ${MODULE_LABELS.billing} → Cash Sale`,
    what: 'Standard walk-in bill: scan or search products, take Cash / Card / UPI, save and print.',
    why: 'Most counter sales. Keeps stock correct and prints a receipt for the customer.',
    how: [
      'Press F1 (or open Sale / Billing) for the full-screen register.',
      'Select Cash Sale.',
      'Scan barcode or type product name, then set qty.',
      'Optional: attach a customer by mobile or name.',
      'Choose payment (CASH, CARD, or UPI) → Save, Save & Print, or Save as Draft.',
    ],
    keywords: ['cash', 'sale', 'billing', 'invoice', 'scan', 'barcode', 'upi', 'card', 'counter'],
  },
  {
    id: 'billing-credit',
    title: 'Credit sale — customer due / khata',
    category: 'selling',
    module: 'billing',
    where: `Left menu → ${MODULE_LABELS.billing} → Credit Sale`,
    what: 'Bill where the customer takes goods now and pays later. Payment channel locks to CREDIT.',
    why: 'For regular customers with running dues. Tracks outstanding so you can collect later from Customers or Reports.',
    how: [
      'Open Sale / Billing → Credit Sale.',
      'You must select a customer (mobile or name).',
      'Add products as usual.',
      'Save & Print — amount is added to that customer’s due.',
    ],
    keywords: ['credit', 'khata', 'due', 'udhaar', 'pending payment', 'credit sale'],
  },
  {
    id: 'billing-return',
    title: 'Return / credit note',
    category: 'selling',
    module: 'billing',
    where: `Left menu → ${MODULE_LABELS.billing} → Return / Credit Note`,
    what: 'Reverse sold items back into stock and adjust the customer’s bill / dues.',
    why: 'Use when a customer returns goods so inventory and money stay correct.',
    how: [
      'Open Sale / Billing → Return / Credit Note.',
      'Search the sold product (or customer / invoice). Results show customer name, bill, rate, and returnable qty.',
      'Pick a line — customer and sold rate autofill; the return links to that original bill.',
      'Use the refund calculator on the right to check Return MRP, discount, round off, and Refund due before saving.',
      'Choose Refund via (Cash / Card / UPI / Credit), then Save — stock increases and the credit note is recorded.',
    ],
    keywords: [
      'return',
      'credit note',
      'refund',
      'refund calculator',
      'refund amount',
      'exchange',
      'reverse',
      'partial return',
    ],
  },
  {
    id: 'billing-amend',
    title: 'Amend a saved bill',
    category: 'selling',
    module: 'sales',
    where: `Left menu → ${MODULE_LABELS.sales} → open bill → Amend (manager)`,
    what: 'Managers can reopen a completed invoice, change lines/qty/price, and save with a reason. Changes are logged.',
    why: 'Fix wrong scans or prices without inventing a second fake bill. Audit trail stays on the sale.',
    how: [
      'Open Sales and find the invoice (date + search).',
      'Open the bill detail.',
      'If your role allows, click Amend — you jump to Billing with the bill loaded.',
      'Edit lines, enter a reason, then Save amendment.',
    ],
    keywords: ['amend', 'edit bill', 'correct invoice', 'manager', 'mistake', 'change sale'],
  },
  {
    id: 'sales-history',
    title: 'Sales history — find any bill',
    category: 'selling',
    module: 'sales',
    where: `Left menu → ${MODULE_LABELS.sales}`,
    what: 'List of bills for a date/time range with totals, sync status, and bill detail (lines + amend log).',
    why: 'Customer asks for a copy, you need today’s tally, or you must amend a wrong bill.',
    how: [
      'Open Sales.',
      'Set From / To date and time, then Search if needed.',
      'Click a row to see lines and payment.',
      'Managers can Amend from the detail panel.',
    ],
    keywords: ['sales', 'history', 'invoice list', 'bills', 'find bill', 'reprint'],
  },
  {
    id: 'customers',
    title: 'Customers — add, search, dues',
    category: 'parties',
    module: 'customers',
    where: `Left menu → ${MODULE_LABELS.customers}`,
    what: 'Customer directory with name, mobile, address, and outstanding due. Add or edit from the form.',
    why: 'Needed for credit sales, returns tied to a person, and calling customers who owe money.',
    how: [
      'Open Customers.',
      'Search by name or mobile in the search box.',
      'Click Add customer (or Edit on a row) and fill name + mobile.',
      'Save — the customer is available on the billing screen.',
    ],
    keywords: ['customer', 'mobile', 'phone', 'due', 'party', 'directory', 'khata'],
  },
  {
    id: 'suppliers',
    title: 'Suppliers — vendor list',
    category: 'parties',
    module: 'suppliers',
    where: `Left menu → ${MODULE_LABELS.suppliers}`,
    what: 'Register suppliers (name, mobile) used when booking purchase bills. Shows outstanding due when available.',
    why: 'Purchases must be tied to a supplier so payables and purchase history stay clear.',
    how: [
      'Open Suppliers.',
      'Enter Name (and Mobile) at the top → save.',
      'Use the list later when creating a purchase.',
    ],
    keywords: ['supplier', 'vendor', 'wholesaler', 'payable', 'party'],
  },
  {
    id: 'purchases',
    title: 'Purchases — stock in from supplier',
    category: 'stock',
    module: 'purchases',
    where: `Left menu → ${MODULE_LABELS.purchases}`,
    what: 'Create a purchase bill: choose Receive into (Mart or Warehouse), supplier, product lines, remark and amount paid.',
    why: 'This is how stock enters the shop. Receive into defaults to the Mart; pick Warehouse for back stock, then put shelf qty via Stock → Locations.',
    how: [
      'Open Purchases.',
      'Choose Receive into (default Mart) and Supplier.',
      'Find a product in the search box (name, SKU, barcode, or a price like "scooter 250") and pick the MRP / cost row with ↑ ↓ Enter, or use + New item for a new product.',
      'Fix qty, rate, MRP or sale rate straight in the grid; × drops a row.',
      'Write any note in the Remark box. Save as Draft keeps a half-done bill on this device; Purchase Return records goods sent back to a supplier.',
      'Enter Paid now + payment mode → save the purchase.',
      'History tab: open a bill to see its lines, or press Edit to change qty / rates / paid. Stock, supplier due and ledger are adjusted; units already sold cannot be removed.',
      'Product history tab: search a product to see every purchase of it (supplier, rate, MRP, sale rate, margin) and export it.',
      'Use Stock → Locations to put part of warehouse qty on the store shelf.',
    ],
    keywords: ['purchase', 'grn', 'stock in', 'buy', 'supplier bill', 'mrp', 'rate', 'warehouse', 'receive', 'edit purchase', 'purchase history', 'product history'],
  },
  {
    id: 'stock-locations',
    title: 'Locations — warehouse vs store',
    category: 'stock',
    module: 'stock',
    where: `Left menu → ${MODULE_LABELS.stock} → Locations`,
    what: 'See Warehouse qty, Store qty, and Total for each lot. Put on shelf (WH→Store) or Return to warehouse (Store→WH).',
    why: 'Keep back stock in warehouse (e.g. 80 soup) and only shelf qty in the mart (20). Seasonal items (Diwali lights) go back to warehouse after the festival.',
    how: [
      'Purchase into Warehouse first (Purchases → Receive into).',
      'Open Stock → Locations.',
      'Put on shelf: move N from warehouse to store for selling.',
      'Return to WH: pull leftover store qty back after seasons.',
    ],
    keywords: [
      'locations',
      'warehouse',
      'store',
      'put on shelf',
      'return',
      'soup',
      'diwali',
      'seasonal',
      'back stock',
    ],
  },
  {
    id: 'products',
    title: 'Products — catalog & barcodes',
    category: 'stock',
    module: 'products',
    where: `Left menu → ${MODULE_LABELS.products}`,
    what: 'Create, edit, and search products (name, SKU, barcode, brand). Choose Standard, Bulk, or Pack with a packing recipe. Change an existing item to Pack when you start packing from bulk.',
    why: 'Billing and purchases need a clean catalog. Wrong barcodes mean wrong items on the counter.',
    how: [
      'Open Products.',
      'Fill Name, SKU, Barcode, Brand; pick Kind (Standard / Bulk / Pack).',
      'For Pack: choose bulk input product, KG per pack, optional wastage % → Save.',
      'To change an existing product: Catalog → Edit → update fields / switch Kind (e.g. Standard → Pack) → Save.',
      'Use Lookup on a barcode to see if it already exists.',
    ],
    keywords: [
      'product',
      'sku',
      'barcode',
      'catalog',
      'item master',
      'brand',
      'bulk',
      'pack',
      'recipe',
      'edit',
      'change to pack',
    ],
  },
  {
    id: 'packing',
    title: 'Packing — bulk to barcode packs',
    category: 'stock',
    module: 'packing',
    where: `Left menu → ${MODULE_LABELS.packing}`,
    what: 'At the warehouse, convert bulk (e.g. 50 kg rice) into pack SKUs (500g / 1kg / 2kg) with fixed barcodes. Cost rolls from bulk.',
    why: 'Keeps purchase (bulk KG) separate from sell units (packs) so POS barcodes and stock stay correct.',
    how: [
      'Receive bulk on Purchases against the Warehouse facility.',
      'Create Bulk + Pack products (Pack needs recipe: KG per pack).',
      'Open Packing → choose warehouse, bulk product, pack output qtys → Post.',
      'Then Stock → Transfer packs Warehouse → Store before selling.',
    ],
    keywords: ['packing', 'conversion', 'bulk', 'warehouse', 'repack', 'rice', 'kg', 'pack size'],
  },
  {
    id: 'stock-browse',
    title: 'Stock — view lots & fix one item',
    category: 'stock',
    module: 'stock',
    where: `Left menu → ${MODULE_LABELS.stock} → View stock`,
    what: 'Browse quantity on hand by lot/batch. Select one row to set the exact shelf quantity.',
    why: 'When one item is clearly wrong (theft, breakage, mis-count), fix it without running a full shop count.',
    how: [
      'Open Stock → View stock.',
      'Search by product, barcode, or lot.',
      'Click the row → enter the real quantity → confirm.',
      'System qty updates for that lot.',
    ],
    keywords: ['stock', 'quantity', 'lot', 'batch', 'correct', 'adjust', 'on hand'],
  },
  {
    id: 'stock-count',
    title: 'Physical count — count the shelves',
    category: 'stock',
    module: 'stock',
    where: `Left menu → ${MODULE_LABELS.stock} → Physical count`,
    what: 'Start a stocktake, enter counted qty for many lots, then post differences so system stock matches shelves.',
    why: 'Use for weekly/monthly verification so billing never sells air or hides surplus.',
    how: [
      'Open Stock → Physical count.',
      'Start a count, then enter shelf qty for each line.',
      'Filter Pending / Mismatch to finish faster.',
      'Complete the count when done (or cancel if you opened by mistake).',
    ],
    keywords: ['stocktake', 'physical count', 'inventory count', 'shelf', 'mismatch'],
  },
  {
    id: 'stock-transfer',
    title: 'Stock transfer — warehouse to store',
    category: 'stock',
    module: 'stock',
    where: `Left menu → ${MODULE_LABELS.stock} → Transfer`,
    what: 'Move lot quantity from one facility to another (usually packed goods Warehouse → Retail Store).',
    why: 'Packed stock stays in warehouse until transferred; store POS only sells what is at the store facility.',
    how: [
      'Open Stock → Transfer.',
      'Choose From (Warehouse) and To (Store).',
      'Pick the pack lot and quantity → Transfer stock.',
      'Confirm store stock shows the packs, then sell by barcode.',
    ],
    keywords: ['transfer', 'warehouse', 'store', 'inter facility', 'move stock'],
  },
  {
    id: 'dead-stock',
    title: 'Unused items — hide non-selling products',
    category: 'stock',
    module: 'deadStock',
    where: `Left menu → ${MODULE_LABELS.deadStock}`,
    what: 'Finds products with no sale for a chosen period. Split into still-on-shelf, empty unused, and already hidden.',
    why: 'Keeps the sell screen clean and highlights dead capital sitting on shelves.',
    how: [
      'Open Unused items.',
      'Set “No sale for” (e.g. 3 months).',
      'Still on shelf: clear stock on Stock first, then hide.',
      'Empty unused: hide from billing with a reason.',
      'Hidden: Bring back if you stock the item again.',
    ],
    keywords: ['dead stock', 'unused', 'hide', 'discard', 'slow moving', 'clean catalog'],
  },
  {
    id: 'expiry',
    title: 'Expiry — lots nearing end date',
    category: 'stock',
    module: 'expiry',
    where: `Left menu → ${MODULE_LABELS.expiry}`,
    what: 'Lists lots with days-until-expiry, priority, and a recommended action.',
    why: 'Sell or clear near-expiry stock before it becomes waste or a safety issue.',
    how: [
      'Open Expiry.',
      'Sort attention to Critical / Warning rows.',
      'Follow the Action column (promote, discount, dispose).',
      'Update stock after you physically clear a lot.',
    ],
    keywords: ['expiry', 'expire', 'batch', 'fssai', 'near expiry', 'shelf life'],
  },
  {
    id: 'expenses',
    title: 'Expenses — shop running costs',
    category: 'money',
    module: 'expenses',
    where: `Left menu → ${MODULE_LABELS.expenses}`,
    what: 'Record day-to-day costs (purpose, amount, payment mode) that are not purchases of stock.',
    why: 'Needed for true profit — rent, transport, packing, petty cash, etc.',
    how: [
      'Open Expenses.',
      'Enter Purpose and Amount, choose payment mode.',
      'Save — it appears in the list and in Reports P&L.',
    ],
    keywords: ['expense', 'petty cash', 'cost', 'rent', 'transport', 'outflow'],
  },
  {
    id: 'reports',
    title: 'Reports — income, costs, dues, stock value',
    category: 'money',
    module: 'reports',
    where: `Left menu → ${MODULE_LABELS.reports}`,
    what: 'Month / day-close style cards: income, purchases, expenses, P&L, customer due, supplier due, stock value, today’s bills.',
    why: 'Owner or manager view of whether the shop made money and what is still owed.',
    how: [
      'Open Reports.',
      'Read Income vs Purchases vs Expenses → P&L.',
      'Check Customer due and Supplier due for collection / payment plans.',
      'Use Stock value for rough inventory worth.',
    ],
    keywords: ['reports', 'pnl', 'profit', 'loss', 'due', 'day close', 'summary'],
  },
  {
    id: 'appearance',
    title: 'Appearance — light & dark mode',
    category: 'settings',
    module: 'dashboard',
    where: 'Top bar (right) → Light / Dark toggle',
    what: 'Switch the whole app between light and dark. The choice is saved for this store (client) and kept after logout / login on Admin web and POS.',
    why: 'Staff can keep a preferred screen look without resetting it every session.',
    how: [
      'Click Light or Dark in the top-right bar (moon/sun icon on mobile).',
      'The theme applies immediately and is stored for this tenant.',
      'Log out and log back in — the same mode comes back.',
      'POS Sync also pulls the store preference from central when online.',
    ],
    keywords: ['theme', 'dark', 'light', 'appearance', 'mode', 'night'],
    audience: 'all',
  },
  {
    id: 'printers',
    title: 'Printers — receipt format (web + POS)',
    category: 'settings',
    module: 'printers',
    where: `Left menu → ${MODULE_LABELS.printers}`,
    what: 'Configure thermal receipt layout (template, 58/80mm, GSTIN, phone, UPI, footer) stored in the central database for web and POS.',
    why: 'Without this, Save & Print uses defaults or prints the wrong shop details on customer receipts.',
    how: [
      'Open Printers in Admin (store admin or super admin).',
      'Choose template and paper width, fill shop header / UPI / footer.',
      'Use live preview, then Save to central.',
      'On POS: Sync pulls format automatically; use Refresh from central if needed.',
      'On POS Printers: set only this terminal’s connection (IP / ESC/POS). Format is central (admins can push from POS too).',
    ],
    keywords: ['printer', 'thermal', 'receipt', 'label', 'escpos', 'gstin', 'upi'],
    audience: 'all',
  },
  {
    id: 'sync',
    title: 'Sync — upload POS bills to cloud',
    category: 'settings',
    module: 'dashboard',
    where: 'Top bar (right) → Sync status / Sync Now',
    what: 'Offline POS keeps bills locally, then uploads pending bills, customers, purchases, and stock when online.',
    why: 'Admin reports and other devices only see work after sync. Check pending counts if cloud looks empty.',
    how: [
      'Look at the top-right sync chip (shows Online/Offline and pending).',
      'If bills are waiting, click Sync Now when internet is available.',
      'Wait until pending shows All synced.',
      'If an error appears, note the message and retry after network is stable.',
    ],
    keywords: ['sync', 'offline', 'upload', 'pending', 'cloud', 'online'],
    audience: 'offline',
  },
  {
    id: 'support',
    title: 'Support — suggestions and tickets',
    category: 'settings',
    module: 'support',
    where: `Left menu → ${MODULE_LABELS.support}`,
    what: 'Send suggestions, bugs, and feature requests to the platform team. Store admins can reply and close tickets for their store; super admins see every store.',
    why: 'Capture product feedback in one place instead of chat threads that get lost.',
    how: [
      'Open Support and click New ticket.',
      'Pick a category (Suggestion, Bug, Feature, …), write a short subject, and describe the issue.',
      'Managers see their own tickets; Mart Admin sees the whole store inbox and can reply, change status, or close with a note.',
      'Platform Super Admin sees tickets from all tenants and can reply or close any of them.',
    ],
    keywords: [
      'support',
      'ticket',
      'feedback',
      'suggestion',
      'bug',
      'feature',
      'complaint',
      'reply',
      'close',
    ],
    audience: 'online',
  },
  {
    id: 'roles-features',
    title: 'Roles — who can do what',
    category: 'start',
    module: null,
    where: `Left menu → ${MODULE_LABELS.help} → Roles`,
    what:
      'Each login has a role. Most shop screens work for any staff user; a few actions are limited by role (amend bill, support, receipt format). Live user names for this store load from the database below.',
    why: 'Know who can amend a bill, handle support, or change receipt settings — and which people currently hold each role.',
    how: [
      'SUPERADMIN — platform access; create & handle support (all stores); edit receipt format; amend completed sales.',
      'MART_ADMIN — store admin; create & handle support for this store; edit receipt format; amend completed sales.',
      'STORE_MANAGER — create own support tickets; amend completed sales; cannot edit receipt format or handle other tickets as admin.',
      'CASHIER — billing / POS; cannot amend completed sales, manage support, or edit receipt format.',
      'SALESMAN — staff login; no extra privileged actions gated yet.',
      'DELIVERY_AGENT — role exists; no special feature gates yet.',
      'CUSTOMER — not a staff login for the admin / POS app.',
    ],
    keywords: [
      'role',
      'roles',
      'permission',
      'access',
      'admin',
      'manager',
      'cashier',
      'superadmin',
      'who can',
      'amend',
      'user',
      'users',
    ],
  },
  {
    id: 'help-search',
    title: 'How to use this Help screen',
    category: 'start',
    module: null,
    where: `Left menu → ${MODULE_LABELS.help}`,
    what: 'Search any feature by name. Each card explains what it is, why you use it, and where to open it. Open takes you there.',
    why: 'New cashiers and managers can learn the shop flow without calling support for every screen.',
    how: [
      'Type a word in Search (e.g. “credit”, “count”, “due”).',
      'Read What / Why / How on the matching card.',
      'Click Open this screen to jump straight to that feature.',
      'Use category chips to browse Selling, Stock, Money, etc.',
    ],
    keywords: ['help', 'guide', 'manual', 'how to', 'search', 'navigate', 'training'],
  },
];

export function filterHelpTopics(
  topics: HelpTopic[],
  options: { hasPrinters: boolean; mode: 'online' | 'offline' },
): HelpTopic[] {
  return topics.filter((topic) => {
    const audience = topic.audience ?? 'all';
    if (audience === 'pos-printers' && !options.hasPrinters) return false;
    if (audience === 'offline' && options.mode !== 'offline') return false;
    if (audience === 'online' && options.mode !== 'online') return false;
    return true;
  });
}

export function searchHelpTopics(topics: HelpTopic[], query: string): HelpTopic[] {
  const q = query.trim().toLowerCase();
  if (!q) return topics;
  const tokens = q.split(/\s+/).filter(Boolean);
  return topics.filter((topic) => {
    const hay = [
      topic.title,
      topic.what,
      topic.why,
      topic.where,
      ...topic.how,
      ...topic.keywords,
      topic.category,
      HELP_CATEGORY_LABELS[topic.category],
      topic.module ? MODULE_LABELS[topic.module] : '',
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => hay.includes(token));
  });
}
