import { useEffect, useState } from 'react';
import { BrandMark, authNoticeMessage, consumeAuthNotice } from '@mart/app';
import { AppMetaInfo, PosConfig, PosFacility, PosSession } from '../../shared/types';

interface LoginPageProps {
  onLoggedIn: (session: PosSession) => void;
}

function humanizeLoginError(error: unknown): string {
  const raw = error instanceof Error ? error.message.trim() : '';
  if (!raw) return 'Sign-in failed. Please try again.';

  // Electron wraps IPC failures: "Error invoking remote method 'pos:login': Error: …"
  const ipcMatch = raw.match(/Error invoking remote method '[^']+':\s*(?:Error:\s*)?(.+)$/i);
  const message = (ipcMatch?.[1] ?? raw).trim();

  if (/invalid username or password|invalid credentials|unauthorized/i.test(message)) {
    return 'Wrong username or password. Please try again.';
  }
  if (/center\/facility is not available|facility/i.test(message)) {
    return 'Selected center is not available. Choose another store and try again.';
  }
  if (/username, password, and center are required/i.test(message)) {
    return 'Enter username, password, and store to continue.';
  }
  return message.length > 160 ? 'Sign-in failed. Please try again.' : message;
}

export function LoginPage({ onLoggedIn }: LoginPageProps): JSX.Element {
  const [config, setConfig] = useState<PosConfig | null>(null);
  const [appMeta, setAppMeta] = useState<AppMetaInfo | null>(null);
  const [facilities, setFacilities] = useState<PosFacility[]>([]);
  const [facilityId, setFacilityId] = useState('');
  const [username, setUsername] = useState('cashier');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingLogs, setExportingLogs] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  useEffect(() => {
    setSessionNotice(authNoticeMessage(consumeAuthNotice()));
    void Promise.all([
      window.posApi!.getConfig(),
      window.posApi!.getFacilities(),
      window.posApi!.getAppMeta(),
    ]).then(([cfg, facs, meta]) => {
      setConfig(cfg);
      setFacilities(facs);
      setAppMeta(meta);
      if (facs.length > 0) {
        setFacilityId(facs[0].id);
      }
    });
  }, []);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setSessionNotice(null);
    try {
      const session = await window.posApi!.login({ username, password, facilityId });
      onLoggedIn(session);
    } catch (err) {
      setError(humanizeLoginError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <BrandMark size={52} />
          <div>
            <h1>{config?.shopName ?? 'CNP Mart POS'}</h1>
            <p>Point of Sale — Easy Retail For You</p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="login-form">
          {sessionNotice ? (
            <div className="login-notice" role="status" aria-live="polite">
              {sessionNotice}
            </div>
          ) : null}
          <label>
            Center / Store
            <select
              value={facilityId}
              onChange={(e) => setFacilityId(e.target.value)}
              required
            >
              {facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Username
            <input
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="username"
              aria-invalid={error ? true : undefined}
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="current-password"
              aria-invalid={error ? true : undefined}
              required
            />
          </label>

          {error !== null && (
            <div className="login-error" role="alert" aria-live="assertive">
              <span className="login-error__icon" aria-hidden="true">
                !
              </span>
              <div>
                <strong>Couldn’t sign in</strong>
                <p>{error}</p>
              </div>
            </div>
          )}

          <button type="submit" className="btn btn--primary btn--block" disabled={loading}>
            {loading ? 'Signing in…' : 'Login to POS'}
          </button>
        </form>

        <div className="login-hint">
          <p>
            <strong>Demo:</strong> cashier / admin123
          </p>
          <p>
            <strong>Manager:</strong> manager / manager123
          </p>
        </div>

        <div className="login-support">
          <button
            type="button"
            className="btn btn--ghost btn--block"
            disabled={exportingLogs}
            onClick={() => {
              if (!window.posApi?.exportDiagnosticsBundle) return;
              setExportingLogs(true);
              setExportNote(null);
              void window.posApi
                .exportDiagnosticsBundle()
                .then((result) => setExportNote(result.message))
                .catch((err: unknown) =>
                  setExportNote(err instanceof Error ? err.message : 'Export failed'),
                )
                .finally(() => setExportingLogs(false));
            }}
          >
            {exportingLogs ? 'Preparing logs…' : 'Export support logs'}
          </button>
          {exportNote ? <p className="login-support__note">{exportNote}</p> : null}
          <p className="login-support__hint">
            If something breaks on this PC, export logs and send the folder to support — no password
            needed.
          </p>
        </div>

        {appMeta ? (
          <p className="login-version" title="Installed POS build">
            {appMeta.productName} {appMeta.label}
          </p>
        ) : null}
      </div>
    </div>
  );
}
