/** Cross-host session auth helpers (admin web + POS shell). */

export const AUTH_NOTICE_KEY = 'mart_auth_notice';

export type AuthNotice = 'expired' | 'idle';

/** Idle logout after this many ms with no user input. */
export const IDLE_LOGOUT_MS = 60 * 60 * 1000; // 1 hour

export function setAuthNotice(reason: AuthNotice): void {
  try {
    sessionStorage.setItem(AUTH_NOTICE_KEY, reason);
  } catch {
    /* private mode / unavailable */
  }
}

/** Read and clear a one-shot notice for the login screen. */
export function consumeAuthNotice(): AuthNotice | null {
  try {
    const value = sessionStorage.getItem(AUTH_NOTICE_KEY);
    sessionStorage.removeItem(AUTH_NOTICE_KEY);
    if (value === 'expired' || value === 'idle') return value;
  } catch {
    /* ignore */
  }
  return null;
}

export function authNoticeMessage(notice: AuthNotice | null): string | null {
  if (notice === 'expired') return 'Your session expired. Please sign in again.';
  if (notice === 'idle') return 'Signed out after 1 hour of inactivity. Please sign in again.';
  return null;
}
