import { FormEvent, useCallback, useMemo, useState } from 'react';
import { AppShell, MartAppProvider, MartLoader, createOnlinePort } from '@mart/app';
import '@mart/app/styles.css';
import { DownloadsPage } from './pages/DownloadsPage';
import './styles/global.css';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const TENANT_ID = import.meta.env.VITE_TENANT_ID ?? '00000000-0000-0000-0000-000000000001';
const FACILITY_ID = import.meta.env.VITE_FACILITY_ID ?? '00000000-0000-0000-0000-000000000002';

interface AuthSession {
  token: string;
  displayName: string;
  role: string;
  tenantId: string;
}

type AdminView = 'app' | 'downloads';

function readStoredSession(): AuthSession | null {
  const token = localStorage.getItem('mart_token');
  if (!token || token === 'dev') return null;
  return {
    token,
    displayName: localStorage.getItem('mart_display_name') ?? 'Admin',
    role: localStorage.getItem('mart_role') ?? 'MART_ADMIN',
    tenantId: localStorage.getItem('mart_tenant_id') ?? TENANT_ID,
  };
}

function PrintersWebStub(): JSX.Element {
  return (
    <div className="mart-page">
      <h2>Printers</h2>
      <p className="lead">
        Thermal receipt and label printer settings are available on the desktop POS terminal. Use{' '}
        <strong>POS Downloads</strong> above to install the counter app.
      </p>
    </div>
  );
}

export default function App(): JSX.Element {
  const [session, setSession] = useState<AuthSession | null>(() => readStoredSession());
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [view, setView] = useState<AdminView>('app');

  const logout = useCallback(() => {
    localStorage.removeItem('mart_token');
    localStorage.removeItem('mart_display_name');
    localStorage.removeItem('mart_role');
    localStorage.removeItem('mart_tenant_id');
    setSession(null);
    setView('app');
  }, []);

  const onLogin = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!response.ok) {
        throw new Error((await response.text()) || 'Login failed');
      }
      const data = (await response.json()) as {
        token: string;
        user: { fullName: string; role: string; tenantId: string };
      };
      localStorage.setItem('mart_token', data.token);
      localStorage.setItem('mart_display_name', data.user.fullName);
      localStorage.setItem('mart_role', data.user.role);
      localStorage.setItem('mart_tenant_id', data.user.tenantId);
      setSession({
        token: data.token,
        displayName: data.user.fullName,
        role: data.user.role,
        tenantId: data.user.tenantId,
      });
      setPassword('');
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const port = useMemo(() => {
    if (!session) return null;
    return createOnlinePort({
      apiBaseUrl: API_BASE,
      tenantId: session.tenantId || TENANT_ID,
      facilityId: FACILITY_ID,
      getToken: () => localStorage.getItem('mart_token') ?? session.token,
      session: {
        displayName: session.displayName,
        facilityName: 'Central Admin',
        role: session.role,
      },
    });
  }, [session]);

  if (!session || !port) {
    return (
      <div className="admin-login">
        <form className="admin-login__card" onSubmit={(e) => void onLogin(e)}>
          <h1>Mart Admin</h1>
          <p>Sign in with your operator account</p>
          <label>
            Username or email
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {loginError ? <p className="admin-login__error">{loginError}</p> : null}
          <button type="submit" disabled={loggingIn} className="admin-login__submit">
            {loggingIn ? (
              <>
                <MartLoader variant="inline" label="Signing in…" />
              </>
            ) : (
              'Sign in'
            )}
          </button>
          <p className="admin-login__hint">Demo: admin / admin123</p>
        </form>
      </div>
    );
  }

  return (
    <MartAppProvider port={port}>
      <div className="admin-shell-wrap">
        <header className="admin-chrome">
          <div className="admin-chrome__brand">
            <strong>Mart Admin</strong>
            <span>Web POS · Online</span>
          </div>

          <div className="admin-chrome__tabs" role="tablist" aria-label="Admin views">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'app'}
              className={`admin-chrome__tab${view === 'app' ? ' admin-chrome__tab--active' : ''}`}
              onClick={() => setView('app')}
            >
              Admin app
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'downloads'}
              className={`admin-chrome__tab${view === 'downloads' ? ' admin-chrome__tab--active' : ''}`}
              onClick={() => setView('downloads')}
            >
              POS Downloads
            </button>
          </div>

          <div className="admin-chrome__actions">
            <span className="admin-chrome__user" title={session.role}>
              {session.displayName}
            </span>
            <button type="button" className="admin-chrome__logout" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>

        <div className="admin-body">
          {view === 'downloads' ? (
            <DownloadsPage />
          ) : (
            <AppShell
              brand="Mart Admin"
              initialModule="billing"
              onLogout={logout}
              printersSlot={<PrintersWebStub />}
            />
          )}
        </div>
      </div>
    </MartAppProvider>
  );
}
