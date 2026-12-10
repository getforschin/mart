import type { MartColorScheme } from '../appearance';

export interface ThemeToggleProps {
  colorScheme: MartColorScheme;
  onToggle: () => void;
  disabled?: boolean;
  compact?: boolean;
}

export function ThemeToggle({
  colorScheme,
  onToggle,
  disabled = false,
  compact = false,
}: ThemeToggleProps): JSX.Element {
  const isDark = colorScheme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      className={`mart-theme-toggle${compact ? ' mart-theme-toggle--compact' : ''}`}
      onClick={onToggle}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      <span className="mart-theme-toggle__icon" aria-hidden="true">
        {isDark ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 14.5A8.5 8.5 0 1 1 9.5 3a7 7 0 0 0 11.5 11.5z" />
          </svg>
        )}
      </span>
      {compact ? null : <span className="mart-theme-toggle__text">{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  );
}
