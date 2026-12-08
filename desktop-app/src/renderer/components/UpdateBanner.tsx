import { useEffect, useState } from 'react';
import { PosUpdateStatus } from '../../shared/types';

function shouldShow(status: PosUpdateStatus | null): boolean {
  if (!status) return false;
  if (status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded') {
    return true;
  }
  if (status.state === 'error' && status.message) return true;
  return false;
}

export function UpdateBanner(): JSX.Element | null {
  const [status, setStatus] = useState<PosUpdateStatus | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!window.posApi?.getUpdateStatus) return;
    void window.posApi.getUpdateStatus().then(setStatus).catch(() => undefined);
    const unsub = window.posApi.onUpdateStatus?.(setStatus);
    return () => {
      unsub?.();
    };
  }, []);

  if (!shouldShow(status) || !status) return null;
  if (
    status.availableVersion &&
    dismissedVersion === status.availableVersion &&
    status.state !== 'downloaded' &&
    !status.mandatory
  ) {
    return null;
  }

  const onRestart = (): void => {
    if (!window.posApi?.quitAndInstallUpdate) return;
    setBusy(true);
    void window.posApi
      .quitAndInstallUpdate()
      .then((result) => {
        if (!result.ok) {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  state: 'error',
                  message: result.reason ?? 'Could not install update',
                }
              : prev,
          );
        }
      })
      .finally(() => setBusy(false));
  };

  const openDownload = (): void => {
    if (status.downloadUrl) {
      window.open(status.downloadUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      className={`update-banner update-banner--${status.state}${
        status.mandatory ? ' update-banner--mandatory' : ''
      }`}
      role="status"
    >
      <div className="update-banner__text">
        <strong>
          {status.state === 'downloaded'
            ? 'Update ready'
            : status.state === 'downloading'
              ? 'Downloading update'
              : status.state === 'error'
                ? 'Update notice'
                : 'New version available'}
        </strong>
        <span>
          {status.message ??
            (status.availableVersion
              ? `v${status.availableVersion} is available (you have v${status.currentVersion}).`
              : 'A newer POS build is available.')}
        </span>
        {status.channel === 'portable' ? (
          <span className="update-banner__hint">
            Portable builds do not auto-update — install Setup.exe once from Admin → Downloads.
          </span>
        ) : null}
      </div>
      <div className="update-banner__actions">
        {status.state === 'downloaded' && status.channel === 'nsis' ? (
          <button type="button" className="update-banner__btn" disabled={busy} onClick={onRestart}>
            {busy ? 'Restarting…' : 'Restart & update'}
          </button>
        ) : null}
        {status.downloadUrl && status.channel === 'portable' ? (
          <button type="button" className="update-banner__btn" onClick={openDownload}>
            Open download
          </button>
        ) : null}
        {!status.mandatory ? (
          <button
            type="button"
            className="update-banner__dismiss"
            onClick={() => setDismissedVersion(status.availableVersion ?? status.currentVersion)}
          >
            Later
          </button>
        ) : null}
      </div>
    </div>
  );
}
