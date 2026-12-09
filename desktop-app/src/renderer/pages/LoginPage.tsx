import { useEffect, useState } from 'react';
import { BrandMark } from '@mart/app';
import { AppMetaInfo, PosConfig, PosFacility, PosSession } from '../../shared/types';

interface LoginPageProps {
  onLoggedIn: (session: PosSession) => void;
}

export function LoginPage({ onLoggedIn }: LoginPageProps): JSX.Element {
  const [config, setConfig] = useState<PosConfig | null>(null);
  const [appMeta, setAppMeta] = useState<AppMetaInfo | null>(null);
  const [facilities, setFacilities] = useState<PosFacility[]>([]);
  const [facilityId, setFacilityId] = useState('');
  const [username, setUsername] = useState('cashier');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingLogs, setExportingLogs] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  useEffect(() => {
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
    try {
      const session = await window.posApi!.login({ username, password, facilityId });
      onLoggedIn(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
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

          {error !== null && <p className="login-error">{error}</p>}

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
