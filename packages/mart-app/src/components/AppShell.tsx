import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  applyCachedAppearance,
  applyColorScheme,
  normalizeColorScheme,
  readCachedAppearance,
  resolveAppearanceTenantKey,
  writeCachedAppearance,
  type MartColorScheme,
} from '../appearance';
import { MODULE_LABELS, type MartModule, type MartSessionInfo } from '../types';
import { moduleFromPath, pathForModule } from '../moduleRoutes';
import { getAppBuildMeta } from '../buildMeta';
import { useDataPort } from '../context';
import { BillingAmendProvider } from '../billingAmendContext';
import { SyncStatusHeader } from './SyncStatusHeader';
import { BrandMark } from './BrandMark';
import { NavIcon } from './NavIcon';
import { ThemeToggle } from './ThemeToggle';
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

function resolveTenantKey(session: MartSessionInfo | null): string {
  if (session?.tenantId?.trim()) return session.tenantId.trim();
  return resolveAppearanceTenantKey();
}

function resolveInitialModule(fallback: MartModule, syncUrl: boolean): MartModule {
  if (!syncUrl || typeof window === 'undefined') return fallback;
  return moduleFromPath(window.location.pathname) ?? fallback;
}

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
  /**
   * Keep the browser URL in sync with the active module (e.g. `/customers`).
   * Enables deep links and browser refresh restoring the same page. Use on admin web only.
   */
  syncUrl?: boolean;
}

export function AppShell({
  brand = 'CNP Mart',
  onLogout,
  billingSlot,
  printersSlot,
  downloadsSlot,
  initialModule = 'dashboard',
  syncUrl = false,
}: AppShellProps): JSX.Element {
  const port = useDataPort();
  const buildMeta = getAppBuildMeta();
  const [module, setModule] = useState<MartModule>(() => resolveInitialModule(initialModule, syncUrl));
  const [session, setSession] = useState<MartSessionInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [colorScheme, setColorScheme] = useState<MartColorScheme>(() => {
    const key = resolveTenantKey(null);
    return applyCachedAppearance(key);
  });
  const [themeBusy, setThemeBusy] = useState(false);

  useEffect(() => {
    void port.getSessionInfo().then(setSession);
  }, [port]);

  useEffect(() => {
    const tenantKey = resolveTenantKey(session);
    const cached = readCachedAppearance(tenantKey);
    if (cached) {
      applyColorScheme(cached);
      setColorScheme(cached);
    }

    if (!port.getAppearanceSettings) return;

    let cancelled = false;
    void port
      .getAppearanceSettings()
      .then((settings) => {
        if (cancelled) return;
        const next = normalizeColorScheme(settings.colorScheme);
        writeCachedAppearance(tenantKey, next);
        applyColorScheme(next);
        setColorScheme(next);
      })
      .catch(() => {
        /* keep cached / default */
      });

    return () => {
      cancelled = true;
    };
  }, [port, session]);

  const toggleColorScheme = useCallback(async () => {
    const tenantKey = resolveTenantKey(session);
    const next: MartColorScheme = colorScheme === 'dark' ? 'light' : 'dark';
    setColorScheme(next);
    applyColorScheme(next);
    writeCachedAppearance(tenantKey, next);
    if (!port.updateAppearanceSettings) return;
    setThemeBusy(true);
    try {
      const saved = await port.updateAppearanceSettings({ colorScheme: next });
      const confirmed = normalizeColorScheme(saved.colorScheme);
      writeCachedAppearance(tenantKey, confirmed);
      applyColorScheme(confirmed);
      setColorScheme(confirmed);
    } catch {
      /* local cache already updated; central sync can retry later */
    } finally {
      setThemeBusy(false);
    }
  }, [colorScheme, port, session]);

  const navItems = NAV_ORDER.filter((id) => {
    // Web: built-in central receipt settings. POS: host passes printersSlot (device + format).
    if (id === 'printers') return printersSlot != null || port.mode === 'online';
    if (id === 'downloads') return downloadsSlot != null;
    if (id === 'support') return port.mode === 'online';
    return true;
  });

  const isNavAllowed = useCallback(
    (id: MartModule): boolean => {
      if (id === 'printers') return printersSlot != null || port.mode === 'online';
      if (id === 'downloads') return downloadsSlot != null;
      if (id === 'support') return port.mode === 'online';
      return true;
    },
    [downloadsSlot, port.mode, printersSlot],
  );

  const go = useCallback(
    (id: MartModule, historyMode: 'push' | 'replace' | 'none' = 'push'): void => {
      const next = isNavAllowed(id) ? id : initialModule;
      setModule(next);
      setMenuOpen(false);
      if (!syncUrl || historyMode === 'none' || typeof window === 'undefined') return;
      const path = pathForModule(next);
      if (window.location.pathname === path) return;
      if (historyMode === 'replace') {
        window.history.replaceState({ module: next }, '', path);
      } else {
        window.history.pushState({ module: next }, '', path);
      }
    },
    [initialModule, isNavAllowed, syncUrl],
  );

  useEffect(() => {
    if (!syncUrl || typeof window === 'undefined') return;

    const resolveFromLocation = (): MartModule => {
      const fromUrl = moduleFromPath(window.location.pathname);
      if (fromUrl && isNavAllowed(fromUrl)) return fromUrl;
      return isNavAllowed(initialModule) ? initialModule : 'dashboard';
    };

    const syncPath = (next: MartModule, mode: 'replace' | 'none' = 'replace'): void => {
      const path = pathForModule(next);
      if (mode === 'none' || window.location.pathname === path) return;
      window.history.replaceState({ module: next }, '', path);
    };

    const next = resolveFromLocation();
    setModule(next);
    syncPath(next);

    const onPopState = (): void => {
      const popped = resolveFromLocation();
      setModule(popped);
      setMenuOpen(false);
      syncPath(popped);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [syncUrl, isNavAllowed, initialModule]);

  useEffect(() => {
    if (!syncUrl || typeof document === 'undefined') return;
    document.title = `${MODULE_LABELS[module]} · ${brand}`;
  }, [syncUrl, module, brand]);

  const onStartAmend = useCallback(() => {
    go('billing');
  }, [go]);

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
        } ${module === 'billing' ? 'mart-shell--billing' : ''}`}
      >
        <aside className="mart-sidebar">
          <div className="mart-brand-block">
            <div className="mart-brand">
              <BrandMark size={40} />
              <div className="mart-brand__text">
                <strong>{brand}</strong>
                <span>{port.mode === 'offline' ? 'POS · Offline-first' : 'Admin · Online'}</span>
              </div>
            </div>
            <div
              className="mart-build-chip"
              title={`Last deployed ${buildMeta.label}`}
              aria-label={buildMeta.label}
            >
              <span className="mart-build-chip__pulse" aria-hidden="true" />
              <div className="mart-build-chip__body">
                <span className="mart-build-chip__kicker">Last update</span>
                <strong className="mart-build-chip__ver">v{buildMeta.version}</strong>
                <span className="mart-build-chip__when">
                  {buildMeta.dateText}
                  {buildMeta.timeText ? (
                    <>
                      <span className="mart-build-chip__dot" aria-hidden="true">
                        ·
                      </span>
                      <span className="mart-build-chip__time">{buildMeta.timeText} IST</span>
                    </>
                  ) : null}
                </span>
              </div>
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
          <header className={`mart-topbar${module === 'billing' ? ' mart-topbar--billing' : ''}`}>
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
              {module !== 'billing' ? (
                <div>
                  <strong>{MODULE_LABELS[module]}</strong>
                  {session ? (
                    <span>
                      {syncUrl ? `${pathForModule(module)} · ` : ''}
                      {session.facilityName} · {session.displayName}
                    </span>
                  ) : syncUrl ? (
                    <span>{pathForModule(module)}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="mart-topbar__right">
              <ThemeToggle
                colorScheme={colorScheme}
                onToggle={() => {
                  void toggleColorScheme();
                }}
                disabled={themeBusy}
                compact={mobileFirst || module === 'billing'}
              />
              <SyncStatusHeader compact={mobileFirst || module === 'billing'} />
              {onLogout ? (
                <button type="button" className="mart-btn mart-btn--ghost" onClick={onLogout}>
                  Logout
                </button>
              ) : null}
            </div>
          </header>
          <div className="mart-content">{renderModule()}</div>
          {!mobileFirst && module !== 'billing' ? (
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
