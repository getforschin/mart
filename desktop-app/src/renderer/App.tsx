import { useEffect, useMemo, useState } from 'react';
import {
  AppShell,
  MartAppProvider,
  applyCachedAppearance,
  applyColorScheme,
  normalizeColorScheme,
  normalizeUiLocale,
  resolveAppearanceTenantKey,
  setAppBuildMeta,
  setMartLocale,
  writeCachedAppearance,
} from '@mart/app';
import { writeCachedLocale } from '@mart/i18n';
import '@mart/app/styles.css';
import { PosSession } from '../../shared/types';
import { UpdateBanner } from './components/UpdateBanner';
import { LoginPage } from './pages/LoginPage';
import { PosBillingPage } from './pages/PosBillingPage';
import { PrinterSettingsPage } from './pages/PrinterSettingsPage';
import { createOfflinePort } from './ports/offlinePort';
import './styles/global.css';

applyCachedAppearance(resolveAppearanceTenantKey());

export default function App(): JSX.Element {
  const [session, setSession] = useState<PosSession | null>(null);
  const [booting, setBooting] = useState(true);
  const port = useMemo(() => createOfflinePort(), []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const meta = await window.posApi?.getAppMeta();
        if (!cancelled && meta?.version) {
          setAppBuildMeta({ version: meta.version, buildDate: meta.buildDate });
        }
      } catch {
        /* ignore — badge falls back to env defaults */
      }
      try {
        const [existing, config] = await Promise.all([
          window.posApi!.getSession(),
          window.posApi!.getConfig(),
        ]);
        if (!cancelled) {
          const tenantKey = config.tenantId || resolveAppearanceTenantKey();
          if (config.tenantId) {
            localStorage.setItem('mart_last_tenant_id', config.tenantId);
          }
          try {
            const appearance = await window.posApi!.getAppearanceSettings?.();
            if (appearance) {
              const scheme = normalizeColorScheme(appearance.colorScheme);
              const locale = normalizeUiLocale(
                (appearance as { locale?: string }).locale,
              );
              writeCachedAppearance(tenantKey, scheme, locale);
              writeCachedLocale(locale, tenantKey);
              applyColorScheme(scheme);
              await setMartLocale(locale, { scopeKey: tenantKey });
            }
          } catch {
            applyCachedAppearance(tenantKey);
          }
          setSession(existing);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = (): void => {
    void window.posApi!.logout().then(() => setSession(null));
  };

  if (booting) {
    return (
      <div className="boot-screen">
        <p>Loading CNP Mart POS…</p>
      </div>
    );
  }

  if (session === null) {
    return (
      <>
        <UpdateBanner />
        <LoginPage onLoggedIn={setSession} />
      </>
    );
  }

  return (
    <MartAppProvider port={port}>
      <UpdateBanner />
      <AppShell
        brand="CNP Mart POS"
        onLogout={handleLogout}
        initialModule="billing"
        billingSlot={<PosBillingPage session={session} embedded />}
        printersSlot={<PrinterSettingsPage />}
      />
    </MartAppProvider>
  );
}
