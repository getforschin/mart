export interface MartLoaderProps {
  /** page = centered block for whole screens; inline = compact for tables/buttons */
  variant?: 'page' | 'inline';
  label?: string;
  className?: string;
}

export function MartLoader({
  variant = 'page',
  label = 'Loading…',
  className,
}: MartLoaderProps): JSX.Element {
  const rootClass = [
    'mart-loader',
    variant === 'inline' ? 'mart-loader--inline' : 'mart-loader--page',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClass} role="status" aria-live="polite" aria-busy="true">
      <span className="mart-loader__orbit" aria-hidden="true">
        <span className="mart-loader__ring" />
        <span className="mart-loader__core" />
      </span>
      {label ? <span className="mart-loader__label">{label}</span> : null}
    </div>
  );
}
