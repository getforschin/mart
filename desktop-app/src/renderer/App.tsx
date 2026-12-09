import { useEffect, useMemo, useState } from 'react';
import { AppShell, MartAppProvider } from '@mart/app';
import '@mart/app/styles.css';
import { PosSession } from '../../shared/types';
import { UpdateBanner } from './components/UpdateBanner';
import { LoginPage } from './pages/LoginPage';
import { PosBillingPage } from './pages/PosBillingPage';
import { PrinterSettingsPage } from './pages/PrinterSettingsPage';
import { createOfflinePort } from './ports/offlinePort';
import './styles/global.css';

export default function App(): JSX.Element {
  const [session, setSession] = useState<PosSession | null>(null);
  const [booting, setBooting] = useState(true);
  const port = useMemo(() => createOfflinePort(), []);

  useEffect(() => {
    void window
      .posApi!.getSession()
      .then((existing) => setSession(existing))
      .finally(() => setBooting(false));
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
