import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { MODULE_LABELS, type MartModule, type MartSessionInfo } from '../types';
import { useDataPort } from '../context';
import { BillingAmendProvider } from '../billingAmendContext';
import { SyncStatusHeader } from './SyncStatusHeader';
import { BrandMark } from './BrandMark';
import { NavIcon } from './NavIcon';
import { DashboardPage } from '../pages/DashboardPage';
import { CustomersPage } from '../pages/CustomersPage';
import { SuppliersPage } from '../pages/SuppliersPage';
import { PurchasesPage } from '../pages/PurchasesPage';
import { ExpensesPage } from '../pages/ExpensesPage';
import { StockPage } from '../pages/StockPage';
import { PackingPage } from '../pages/PackingPage';
import { ProductsPage } from '../pages/ProductsPage';
import { SalesPage } from '../pages/SalesPage';
import { ReportsPage } from '../pages/ReportsPage';
import { ExpiryPage } from '../pages/ExpiryPage';
import { BillingPage } from '../pages/BillingPage';
import { DeadStockPage } from '../pages/DeadStockPage';
import { HelpPage } from '../pages/HelpPage';
import { SupportPage } from '../pages/SupportPage';
import { PrinterSettingsPage } from '../pages/PrinterSettingsPage';

const NAV_ORDER: MartModule[] = [
  'dashboard',
  'billing',
  'customers',
  'suppliers',
  'purchases',
  'expenses',
  'stock',
  'packing',
  'products',
  'deadStock',
  'sales',
  'reports',
  'expiry',
  'support',
  'printers',
  'downloads',
  'help',
];

/** Primary tabs for mobile bottom bar (Admin). */
const MOBILE_PRIMARY: MartModule[] = ['billing', 'customers', 'stock', 'sales', 'dashboard'];

export interface AppShellProps {
  brand?: string;
  onLogout?: () => void;
  /** Optional override for billing (e.g. rich Electron POS billing). */
  billingSlot?: ReactNode;
  /** Optional POS printer settings (thermal receipts). Hidden from nav when omitted. */
  printersSlot?: ReactNode;
  /** Optional web-admin POS installer downloads. Hidden from nav when omitted. */
  downloadsSlot?: ReactNode;
  initialModule?: MartModule;
}

export function AppShell({
  brand = 'CNP Mart',
  onLogout,
  billingSlot,
  printersSlot,
  downloadsSlot,
  initialModule = 'dashboard',
}: AppShellProps): JSX.Element {
  const port = useDataPort();
  const [module, setModule] = useState<MartModule>(initialModule);
  const [session, setSession] = useState<MartSessionInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    void port.getSessionInfo().then(setSession);
  }, [port]);

  const go = (id: MartModule): void => {
    setModule(id);
    setMenuOpen(false);
  };

  const onStartAmend = useCallback(() => {
    setModule('billing');
    setMenuOpen(false);
  }, []);

  const navItems = NAV_ORDER.filter((id) => {
    // Web: built-in central receipt settings. POS: host passes printersSlot (device + format).
    if (id === 'printers') return printersSlot != null || port.mode === 'online';
    if (id === 'downloads') return downloadsSlot != null;
    if (id === 'support') return port.mode === 'online';
    return true;
  });

  const renderModule = (): ReactNode => {
    switch (module) {
      case 'dashboard':
        return <DashboardPage onNavigate={go} />;
      case 'billing':
        return billingSlot ?? <BillingPage />;
      case 'customers':
        return <CustomersPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'purchases':
        return <PurchasesPage />;
      case 'expenses':
        return <ExpensesPage />;
      case 'stock':
        return <StockPage />;
      case 'packing':
        return <PackingPage />;
      case 'products':
        return <ProductsPage />;
      case 'deadStock':
        return <DeadStockPage />;
      case 'sales':
        return <SalesPage />;
      case 'reports':
        return <ReportsPage />;
      case 'expiry':
        return <ExpiryPage />;
      case 'printers':
        return printersSlot ?? <PrinterSettingsPage />;
      case 'downloads':
        return downloadsSlot ?? null;
      case 'support':
        return <SupportPage />;
      case 'help':
        return (
          <HelpPage
            onNavigate={go}
            hasPrinters={printersSlot != null || port.mode === 'online'}
          />
        );
      default:
        return <DashboardPage onNavigate={go} />;
    }
  };

  const mobileFirst = port.mode === 'online';

  return (
    <BillingAmendProvider onStartAmend={onStartAmend}>
      <div
        className={`mart-shell mart-shell--${port.mode} ${mobileFirst ? 'mart-shell--mobile-first' : ''} ${
          menuOpen ? 'mart-shell--menu-open' : ''
        }`}
      >
        <aside className="mart-sidebar">
          <div className="mart-brand">
            <BrandMark size={40} />
            <div className="mart-brand__text">
              <strong>{brand}</strong>
              <span>{port.mode === 'offline' ? 'POS · Offline-first' : 'Admin · Online'}</span>
            </div>
          </div>
          <nav className="mart-nav">
            {navItems.map((id) => (
              <button
                key={id}
                type="button"
                className={module === id ? 'active' : undefined}
                onClick={() => go(id)}
              >
                <NavIcon module={id} />
                <span>{MODULE_LABELS[id]}</span>
              </button>
            ))}
          </nav>
          <footer className="mart-sidebar-footer">
            <span>Developed by Sachin Kumar</span>
            <a href="tel:9540067481">9540067481</a>
          </footer>
        </aside>

        {menuOpen ? (
          <button
            type="button"
            className="mart-drawer-backdrop"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          />
        ) : null}

        <div className="mart-main">
          <header className="mart-topbar">
            <div className="mart-topbar__left">
              {mobileFirst ? (
                <button
                  type="button"
                  className="mart-menu-btn"
                  aria-label="Open menu"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  ☰
                </button>
              ) : null}
              <div>
                <strong>{MODULE_LABELS[module]}</strong>
                {session ? (
                  <span>
                    {session.facilityName} · {session.displayName}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="mart-topbar__right">
              <SyncStatusHeader compact={mobileFirst} />
              {onLogout ? (
                <button type="button" className="mart-btn mart-btn--ghost" onClick={onLogout}>
                  Logout
                </button>
              ) : null}
            </div>
          </header>
          <div className="mart-content">{renderModule()}</div>
          {!mobileFirst ? (
            <footer className="mart-app-footer">
              <span>CNP Mart</span>
              <span aria-hidden="true">·</span>
              <span>
                Developed by Sachin Kumar · <a href="tel:9540067481">9540067481</a>
              </span>
            </footer>
          ) : null}
        </div>

        {mobileFirst ? (
          <nav className="mart-bottom-nav" aria-label="Primary">
            {MOBILE_PRIMARY.map((id) => (
              <button
                key={id}
                type="button"
                className={module === id ? 'active' : undefined}
                onClick={() => go(id)}
              >
                <NavIcon module={id} />
                <span className="mart-bottom-nav__label">{MODULE_LABELS[id].split(' ')[0]}</span>
              </button>
            ))}
            <button type="button" onClick={() => setMenuOpen(true)}>
              <NavIcon module="more" />
              <span className="mart-bottom-nav__label">More</span>
            </button>
          </nav>
        ) : null}
      </div>
    </BillingAmendProvider>
  );
}
