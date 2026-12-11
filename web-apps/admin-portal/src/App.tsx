import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppShell,
  BrandMark,
  LanguageSwitcher,
  MartAppProvider,
  MartLoader,
  applyCachedAppearance,
  authNoticeMessage,
  consumeAuthNotice,
  createOnlinePort,
  getAppBuildMeta,
  resolveAppearanceTenantKey,
  setAuthNotice,
  useTranslation,
} from '@mart/app';
import '@mart/app/styles.css';
import { DownloadsPage } from './pages/DownloadsPage';
import './styles/global.css';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const TENANT_ID = import.meta.env.VITE_TENANT_ID ?? '00000000-0000-0000-0000-000000000001';
const FACILITY_ID = import.meta.env.VITE_FACILITY_ID ?? '00000000-0000-0000-0000-000000000002';
const BUILD_META = getAppBuildMeta();

applyCachedAppearance(resolveAppearanceTenantKey());

async function readLoginFailure(response: Response): Promise<string> {
  const raw = await response.text();
  if (!raw.trim()) {
    return response.status === 401
      ? 'Wrong username or password. Please try again.'
      : 'Sign-in failed. Please try again.';
  }
  try {
    const parsed = JSON.parse(raw) as { message?: string; errorCode?: string };
    if (parsed.message?.trim()) {
      if (
        /invalid credentials|unauthorized|authentication/i.test(parsed.message) ||
        parsed.errorCode === 'UNAUTHORIZED'
      ) {
        return 'Wrong username or password. Please try again.';
      }
      return parsed.message.trim();
    }
  } catch {
    /* plain-text body */
  }
  if (response.status === 401) {
    return 'Wrong username or password. Please try again.';
  }
  return raw.length > 160 ? 'Sign-in failed. Please try again.' : raw;
}

function humanizeLoginError(error: unknown): string {
  if (!(error instanceof Error) || !error.message.trim()) {
    return 'Sign-in failed. Please try again.';
  }
  const message = error.message.trim();
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return 'Cannot reach the server. Check your internet connection and try again.';
  }
  if (/invalid credentials|unauthorized|wrong username or password/i.test(message)) {
    return 'Wrong username or password. Please try again.';
  }
  return message.length > 160 ? 'Sign-in failed. Please try again.' : message;
}

interface AuthSession {
  token: string;
  displayName: string;
  role: string;
  tenantId: string;
}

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

export default function App(): JSX.Element {
  const { t } = useTranslation();
  const [session, setSession] = useState<AuthSession | null>(() => readStoredSession());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const unauthorizedHandled = useRef(false);

  useEffect(() => {
    if (session) return;
    setSessionNotice(authNoticeMessage(consumeAuthNotice()));
  }, [session]);

  const logout = useCallback(() => {
    localStorage.removeItem('mart_token');
    localStorage.removeItem('mart_display_name');
    localStorage.removeItem('mart_role');
    localStorage.removeItem('mart_user_id');
    localStorage.removeItem('mart_tenant_id');
    setSession(null);
  }, []);

  const handleUnauthorized = useCallback(() => {
    if (unauthorizedHandled.current) return;
    unauthorizedHandled.current = true;
    setAuthNotice('expired');
    logout();
  }, [logout]);

  const onLogin = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    setSessionNotice(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      if (!response.ok) {
        throw new Error(await readLoginFailure(response));
      }
      const data = (await response.json()) as {
        token: string;
        user: { fullName: string; role: string; tenantId: string };
      };
      localStorage.setItem('mart_token', data.token);
      localStorage.setItem('mart_display_name', data.user.fullName);
      localStorage.setItem('mart_role', data.user.role);
      localStorage.setItem('mart_user_id', data.user.id);
      localStorage.setItem('mart_tenant_id', data.user.tenantId);
      localStorage.setItem('mart_last_tenant_id', data.user.tenantId);
      applyCachedAppearance(data.user.tenantId);
      unauthorizedHandled.current = false;
      setSession({
        token: data.token,
        displayName: data.user.fullName,
        role: data.user.role,
        tenantId: data.user.tenantId,
      });
      setPassword('');
    } catch (error) {
      setLoginError(humanizeLoginError(error));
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
      onUnauthorized: handleUnauthorized,
      session: {
        displayName: session.displayName,
        facilityName: 'CNP Mart',
        role: session.role,
      },
    });
  }, [handleUnauthorized, session]);

  if (!session || !port) {
    return (
      <div className="admin-login">
        <div className="admin-login__scene" aria-hidden="true">
          <div className="admin-login__glow admin-login__glow--a" />
          <div className="admin-login__glow admin-login__glow--b" />
          <div className="admin-login__glow admin-login__glow--c" />
          <div className="admin-login__mesh" />
          <div className="admin-login__shelves" />
          <div className="admin-login__leaf admin-login__leaf--1" />
          <div className="admin-login__leaf admin-login__leaf--2" />
          <div className="admin-login__leaf admin-login__leaf--3" />
        </div>
        <div className="admin-login__panel">
          <form className="admin-login__card" onSubmit={(e) => void onLogin(e)}>
            <div className="admin-login__brand">
              <BrandMark size={56} />
              <div>
                <h1>CNP Mart</h1>
                <p>{t('login.signInPrompt')}</p>
                <p className="admin-login__build" title={`Build ${BUILD_META.version}`}>
                  {BUILD_META.label}
                </p>
                <div style={{ marginTop: 8 }}>
                  <LanguageSwitcher />
                </div>
              </div>
            </div>
            {sessionNotice ? (
              <div className="admin-login__notice" role="status" aria-live="polite">
                {sessionNotice}
              </div>
            ) : null}
            <label>
              {t('login.username')}
              <input
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (loginError) setLoginError(null);
                }}
                autoComplete="username"
                aria-invalid={loginError ? true : undefined}
                required
              />
            </label>
            <label>
              {t('login.password')}
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (loginError) setLoginError(null);
                }}
                autoComplete="current-password"
                aria-invalid={loginError ? true : undefined}
                required
              />
            </label>
            {loginError ? (
              <div className="admin-login__error" role="alert" aria-live="assertive">
                <span className="admin-login__error-icon" aria-hidden="true">
                  !
                </span>
                <div>
                  <strong>{t('login.couldNotSignIn')}</strong>
                  <p>{loginError}</p>
                </div>
              </div>
            ) : null}
            <button type="submit" disabled={loggingIn} className="admin-login__submit">
              {loggingIn ? (
                <>
                  <MartLoader variant="inline" label={t('login.signingIn')} />
                </>
              ) : (
                t('login.signIn')
              )}
            </button>
          </form>
          <p className="admin-login__credit">
            Developed by Sachin Kumar · <a href="tel:9540067481">9540067481</a>
          </p>
        </div>
      </div>
    );
  }

  return (
    <MartAppProvider port={port}>
      <div className="admin-shell-wrap">
        <AppShell
          brand="CNP Mart"
          initialModule="billing"
          syncUrl
          onLogout={logout}
          downloadsSlot={<DownloadsPage />}
        />
      </div>
    </MartAppProvider>
  );
}
