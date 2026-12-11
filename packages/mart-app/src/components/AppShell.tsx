import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  LanguageSwitcher,
  setMartLocale,
  useTranslation,
  writeCachedLocale,
  type MartLocale,
} from '@mart/i18n';
import {
  applyCachedAppearance,
  applyColorScheme,
  normalizeColorScheme,
  normalizeUiLocale,
  readCachedAppearance,
  readCachedAppearanceLocale,
  resolveAppearanceTenantKey,
  writeCachedAppearance,
  type MartColorScheme,
} from '../appearance';
import { IDLE_LOGOUT_MS, setAuthNotice } from '../authSession';
import { BILLING_BTN_HINT } from '../billingShortcuts';
import { MODULE_LABELS, type MartModule, type MartSessionInfo } from '../types';
import { moduleFromPath, pathForModule } from '../moduleRoutes';
import { getAppBuildMeta } from '../buildMeta';
import { useDataPort } from '../context';
import { BillingAmendProvider } from '../billingAmendContext';
import { BillingSurfaceActiveProvider } from '../billingSurfaceContext';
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

function backgroundFallback(preferred: MartModule, allowed: (id: MartModule) => boolean): MartModule {
  if (preferred !== 'billing' && allowed(preferred)) return preferred;
  if (allowed('dashboard')) return 'dashboard';
  if (allowed('sales')) return 'sales';
  return preferred === 'billing' ? 'dashboard' : preferred;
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

  const isNavAllowed = useCallback(
    (id: MartModule): boolean => {
      if (id === 'printers') return printersSlot != null || port.mode === 'online';
      if (id === 'downloads') return downloadsSlot != null;
      if (id === 'support') return port.mode === 'online';
      return true;
    },
    [downloadsSlot, port.mode, printersSlot],
  );

  const bootModule = resolveInitialModule(initialModule, syncUrl);
  const bootBilling = bootModule === 'billing' || initialModule === 'billing';
  const bootBackground = backgroundFallback(
    bootModule === 'billing' ? 'dashboard' : bootModule,
    (id) => {
      if (id === 'printers') return printersSlot != null || port.mode === 'online';
      if (id === 'downloads') return downloadsSlot != null;
      if (id === 'support') return port.mode === 'online';
      return true;
    },
  );

  const [module, setModule] = useState<MartModule>(bootBackground);
  const [billingOpen, setBillingOpen] = useState(bootBilling);
  const [billingMounted, setBillingMounted] = useState(bootBilling);
  const [returnModule, setReturnModule] = useState<MartModule>(bootBackground);
  const [session, setSession] = useState<MartSessionInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { t } = useTranslation();
  const moduleLabel = useCallback(
    (id: MartModule): string => t(`modules.${id}`, { defaultValue: MODULE_LABELS[id] }),
    [t],
  );

  const [colorScheme, setColorScheme] = useState<MartColorScheme>(() => {
    const key = resolveTenantKey(null);
    return applyCachedAppearance(key);
  });
  const [themeBusy, setThemeBusy] = useState(false);
  const [, setLocaleTick] = useState(0);

  const moduleRef = useRef(module);
  const billingOpenRef = useRef(billingOpen);
  const returnModuleRef = useRef(returnModule);
  moduleRef.current = module;
  billingOpenRef.current = billingOpen;
  returnModuleRef.current = returnModule;

  useEffect(() => {
    void port.getSessionInfo().then(setSession);
  }, [port]);

  /** Auto sign-out after 1 hour with no keyboard / pointer / touch activity. */
  useEffect(() => {
    if (!onLogout || typeof window === 'undefined') return;

    let lastActivity = Date.now();
    let signedOut = false;

    const markActivity = (): void => {
      lastActivity = Date.now();
    };

    const signOutIdle = (): void => {
      if (signedOut) return;
      signedOut = true;
      setAuthNotice('idle');
      onLogout();
    };

    const checkIdle = (): void => {
      if (Date.now() - lastActivity >= IDLE_LOGOUT_MS) {
        signOutIdle();
      }
    };

    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') checkIdle();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousedown',
      'mousemove',
      'keydown',
      'touchstart',
      'scroll',
      'click',
      'wheel',
    ];
    for (const eventName of activityEvents) {
      window.addEventListener(eventName, markActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibility);
    const intervalId = window.setInterval(checkIdle, 30_000);

    return () => {
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, markActivity);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(intervalId);
    };
  }, [onLogout]);

  useEffect(() => {
    const tenantKey = resolveTenantKey(session);
    const cached = readCachedAppearance(tenantKey);
    if (cached) {
      applyColorScheme(cached);
      setColorScheme(cached);
    }
    const cachedLocale = readCachedAppearanceLocale(tenantKey);
    if (cachedLocale) {
      void setMartLocale(cachedLocale, { scopeKey: tenantKey });
    }

    if (!port.getAppearanceSettings) return;

    let cancelled = false;
    void port
      .getAppearanceSettings()
      .then((settings) => {
        if (cancelled) return;
        const next = normalizeColorScheme(settings.colorScheme);
        const locale = normalizeUiLocale(settings.locale);
        writeCachedAppearance(tenantKey, next, locale);
        writeCachedLocale(locale, tenantKey);
        applyColorScheme(next);
        setColorScheme(next);
        void setMartLocale(locale, { scopeKey: tenantKey, persist: true }).then(() => {
          setLocaleTick((n) => n + 1);
        });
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
      writeCachedAppearance(tenantKey, confirmed, normalizeUiLocale(saved.locale));
      applyColorScheme(confirmed);
      setColorScheme(confirmed);
    } catch {
      /* local cache already updated; central sync can retry later */
    } finally {
      setThemeBusy(false);
    }
  }, [colorScheme, port, session]);

  const onLocaleChange = useCallback(
    async (locale: MartLocale) => {
      const tenantKey = resolveTenantKey(session);
      writeCachedAppearance(tenantKey, colorScheme, locale);
      writeCachedLocale(locale, tenantKey);
      setLocaleTick((n) => n + 1);
      if (!port.updateAppearanceSettings) return;
      try {
        const saved = await port.updateAppearanceSettings({ locale });
        const confirmed = normalizeUiLocale(saved.locale);
        writeCachedAppearance(tenantKey, normalizeColorScheme(saved.colorScheme), confirmed);
        writeCachedLocale(confirmed, tenantKey);
        await setMartLocale(confirmed, { scopeKey: tenantKey });
        setLocaleTick((n) => n + 1);
      } catch {
        /* local already updated */
      }
    },
    [colorScheme, port, session],
  );

  const navItems = NAV_ORDER.filter((id) => isNavAllowed(id));

  const writeUrl = useCallback(
    (id: MartModule, historyMode: 'push' | 'replace' | 'none'): void => {
      if (!syncUrl || historyMode === 'none' || typeof window === 'undefined') return;
      const path = pathForModule(id);
      if (window.location.pathname === path) return;
      if (historyMode === 'replace') {
        window.history.replaceState({ module: id }, '', path);
      } else {
        window.history.pushState({ module: id }, '', path);
      }
    },
    [syncUrl],
  );

  const openBilling = useCallback(
    (historyMode: 'push' | 'replace' | 'none' = 'push'): void => {
      if (!billingOpenRef.current) {
        const current = moduleRef.current;
        const back = current === 'billing' ? returnModuleRef.current : current;
        setReturnModule(back);
        returnModuleRef.current = back;
      }
      setBillingMounted(true);
      setBillingOpen(true);
      billingOpenRef.current = true;
      setMenuOpen(false);
      writeUrl('billing', historyMode);
    },
    [writeUrl],
  );

  const closeBilling = useCallback(
    (historyMode: 'push' | 'replace' | 'none' = 'push'): void => {
      const back = backgroundFallback(returnModuleRef.current, isNavAllowed);
      setBillingOpen(false);
      billingOpenRef.current = false;
      setModule(back);
      moduleRef.current = back;
      setMenuOpen(false);
      writeUrl(back, historyMode);
    },
    [isNavAllowed, writeUrl],
  );

  const go = useCallback(
    (id: MartModule, historyMode: 'push' | 'replace' | 'none' = 'push'): void => {
      if (id === 'billing') {
        openBilling(historyMode);
        return;
      }
      const next = isNavAllowed(id) ? id : backgroundFallback(initialModule, isNavAllowed);
      setBillingOpen(false);
      billingOpenRef.current = false;
      setModule(next);
      moduleRef.current = next;
      setReturnModule(next);
      returnModuleRef.current = next;
      setMenuOpen(false);
      writeUrl(next, historyMode);
    },
    [initialModule, isNavAllowed, openBilling, writeUrl],
  );

  useEffect(() => {
    if (!syncUrl || typeof window === 'undefined') return;

    const resolveFromLocation = (): MartModule => {
      const fromUrl = moduleFromPath(window.location.pathname);
      if (fromUrl && isNavAllowed(fromUrl)) return fromUrl;
      return backgroundFallback(initialModule, isNavAllowed);
    };

    const applyLocation = (mode: 'replace' | 'none' = 'replace'): void => {
      const next = resolveFromLocation();
      if (next === 'billing') {
        if (!billingOpenRef.current) {
          const back = backgroundFallback(moduleRef.current, isNavAllowed);
          setReturnModule(back);
          returnModuleRef.current = back;
          if (moduleRef.current === 'billing') {
            setModule(back);
            moduleRef.current = back;
          }
        }
        setBillingMounted(true);
        setBillingOpen(true);
        billingOpenRef.current = true;
        writeUrl('billing', mode);
        return;
      }
      setBillingOpen(false);
      billingOpenRef.current = false;
      setModule(next);
      moduleRef.current = next;
      setReturnModule(next);
      returnModuleRef.current = next;
      writeUrl(next, mode);
    };

    applyLocation('replace');

    const onPopState = (): void => {
      setMenuOpen(false);
      applyLocation('none');
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [syncUrl, isNavAllowed, initialModule, writeUrl]);

  useEffect(() => {
    if (!syncUrl || typeof document === 'undefined') return;
    const label = billingOpen ? moduleLabel('billing') : moduleLabel(module);
    document.title = `${label} · ${brand}`;
  }, [syncUrl, module, brand, billingOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      if (billingOpenRef.current) closeBilling();
      else openBilling();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeBilling, openBilling]);

  const onStartAmend = useCallback(() => {
    openBilling();
  }, [openBilling]);

  const onStartReturn = useCallback(() => {
    openBilling();
  }, [openBilling]);

  const renderModule = (): ReactNode => {
    switch (module) {
      case 'dashboard':
        return <DashboardPage onNavigate={go} />;
      case 'billing':
        return <DashboardPage onNavigate={go} />;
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
  const billingActive = billingOpen;

  return (
    <BillingAmendProvider onStartAmend={onStartAmend} onStartReturn={onStartReturn}>
      <div
        className={`mart-shell mart-shell--${port.mode} ${mobileFirst ? 'mart-shell--mobile-first' : ''} ${
          menuOpen ? 'mart-shell--menu-open' : ''
        } ${billingActive ? 'mart-shell--billing-overlay-open' : ''}`}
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
                className={
                  id === 'billing'
                    ? billingActive
                      ? 'active'
                      : undefined
                    : !billingActive && module === id
                      ? 'active'
                      : undefined
                }
                onClick={() => go(id)}
              >
                <NavIcon module={id} />
                <span>
                  {moduleLabel(id)}
                  {id === 'billing' ? (
                    <span className="mart-nav__hint"> {t('shell.closeOverlay')}</span>
                  ) : null}
                </span>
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
                <strong>{moduleLabel(module)}</strong>
                {session ? (
                  <span>
                    {syncUrl ? `${pathForModule(module)} · ` : ''}
                    {session.facilityName} · {session.displayName}
                  </span>
                ) : syncUrl ? (
                  <span>{pathForModule(module)}</span>
                ) : null}
              </div>
            </div>
            <div className="mart-topbar__right">
              <LanguageSwitcher compact={mobileFirst} onLocaleChange={onLocaleChange} />
              <ThemeToggle
                colorScheme={colorScheme}
                onToggle={() => {
                  void toggleColorScheme();
                }}
                disabled={themeBusy}
                compact={mobileFirst}
              />
              <SyncStatusHeader compact={mobileFirst} />
              {onLogout ? (
                <button type="button" className="mart-btn mart-btn--ghost" onClick={onLogout}>
                  {t('common.logout')}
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
          <nav className="mart-bottom-nav" aria-label={t('shell.primaryNav')}>
            {MOBILE_PRIMARY.map((id) => (
              <button
                key={id}
                type="button"
                className={
                  id === 'billing'
                    ? billingActive
                      ? 'active'
                      : undefined
                    : !billingActive && module === id
                      ? 'active'
                      : undefined
                }
                onClick={() => go(id)}
              >
                <NavIcon module={id} />
                <span className="mart-bottom-nav__label">{moduleLabel(id).split(' ')[0]}</span>
              </button>
            ))}
            <button type="button" onClick={() => setMenuOpen(true)}>
              <NavIcon module="more" />
              <span className="mart-bottom-nav__label">{t('common.more')}</span>
            </button>
          </nav>
        ) : null}

        {billingMounted ? (
          <div
            className={`mart-billing-overlay${billingOpen ? ' is-open' : ''}`}
            role="dialog"
            aria-modal={billingOpen}
            aria-label={moduleLabel('billing')}
            aria-hidden={!billingOpen}
          >
            <header className="mart-billing-overlay__bar mart-topbar mart-topbar--billing">
              <div className="mart-topbar__left">
                <button
                  type="button"
                  className="mart-btn mart-btn--ghost mart-btn--sm mart-billing-overlay__close"
                  onClick={() => closeBilling()}
                >
                  {t('common.close')} · {BILLING_BTN_HINT.closeOverlay}
                </button>
                <strong className="mart-billing-overlay__title">{moduleLabel('billing')}</strong>
              </div>
              <div className="mart-topbar__right">
                <LanguageSwitcher compact onLocaleChange={onLocaleChange} />
                <ThemeToggle
                  colorScheme={colorScheme}
                  onToggle={() => {
                    void toggleColorScheme();
                  }}
                  disabled={themeBusy}
                  compact
                />
                <SyncStatusHeader compact />
                {onLogout ? (
                  <button type="button" className="mart-btn mart-btn--ghost" onClick={onLogout}>
                    {t('common.logout')}
                  </button>
                ) : null}
              </div>
            </header>
            <div className="mart-billing-overlay__body">
              <BillingSurfaceActiveProvider active={billingOpen}>
                {billingSlot ?? <BillingPage />}
              </BillingSurfaceActiveProvider>
            </div>
          </div>
        ) : null}
      </div>
    </BillingAmendProvider>
  );
}
