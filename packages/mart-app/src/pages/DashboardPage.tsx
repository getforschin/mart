import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useTranslation } from '@mart/i18n';
import { MartLoader } from '../components/MartLoader';
import { useDataPort } from '../context';
import { formatDateTimeDisplay } from '../dateFormat';
import type {
  MartDashboard,
  MartDashboardHourlyPoint,
  MartDashboardLowStockItem,
  MartDashboardPaymentMix,
  MartModule,
} from '../types';
import { MODULE_LABELS } from '../types';

export interface DashboardPageProps {
  onNavigate?: (module: MartModule) => void;
}

function money(value: unknown): string {
  return `₹${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function moneyExact(value: unknown): string {
  return `₹${Number(value ?? 0).toFixed(2)}`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function useTweenNumber(target: number, enabled: boolean): number {
  const [display, setDisplay] = useState(target);
  const prevRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || prefersReducedMotion() || target === prevRef.current) {
      setDisplay(target);
      prevRef.current = target;
      return;
    }

    const from = prevRef.current;
    const to = target;
    const duration = 380;
    const start = performance.now();

    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (to - from) * eased);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
      }
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    };
  }, [target, enabled]);

  return display;
}

function OrdersPulseChart({ points }: { points: MartDashboardHourlyPoint[] }): JSX.Element {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 160 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = (): void => {
      const rect = el.getBoundingClientRect();
      setSize({
        width: Math.max(240, Math.round(rect.width) || 640),
        height: Math.max(96, Math.round(rect.height) || 160),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const width = size.width;
  const height = size.height;
  const pad = { top: 10, right: 8, bottom: 20, left: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const maxOrders = Math.max(1, ...points.map((p) => p.orders));
  const active = points.filter((p) => p.orders > 0 || p.hour <= new Date().getHours());
  const series = active.length > 0 ? active : points;

  const coords = series.map((p, i) => {
    const x = pad.left + (series.length <= 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
    const y = pad.top + innerH - (p.orders / maxOrders) * innerH;
    return { ...p, x, y };
  });

  const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const area =
    coords.length > 0
      ? `${line} L${coords[coords.length - 1].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`
      : '';

  const tickEvery = Math.max(1, Math.ceil(series.length / 8));

  return (
    <div className="dash-chart-wrap" ref={wrapRef}>
      <svg className="dash-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Today orders by hour">
        <defs>
          <linearGradient id="dashOrdersFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2f6b4f" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#2f6b4f" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = pad.top + innerH * (1 - t);
          return (
            <line
              key={t}
              x1={pad.left}
              x2={width - pad.right}
              y1={y}
              y2={y}
              className="dash-chart__grid"
            />
          );
        })}
        {area ? <path d={area} fill="url(#dashOrdersFill)" /> : null}
        {line ? <path d={line} className="dash-chart__line" fill="none" /> : null}
        {coords.map((c) =>
          c.orders > 0 ? (
            <g key={c.hour} className="dash-chart__point">
              <circle cx={c.x} cy={c.y} r={4.5} className="dash-chart__dot" />
              <title>
                {c.label}: {c.orders} order{c.orders === 1 ? '' : 's'} · {moneyExact(c.sales)}
              </title>
            </g>
          ) : null,
        )}
        {coords.map((c, i) =>
          i % tickEvery === 0 || i === coords.length - 1 ? (
            <text key={`t-${c.hour}`} x={c.x} y={height - 6} textAnchor="middle" className="dash-chart__tick">
              {c.label.slice(0, 2)}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

function PaymentMixBars({ rows }: { rows: MartDashboardPaymentMix[] }): JSX.Element {
  const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0) || 1;
  if (rows.length === 0) {
    return <p className="mart-muted dash-empty">No payments yet today.</p>;
  }
  return (
    <div className="dash-mix">
      {rows.map((row) => {
        const pct = Math.round((Number(row.amount) / total) * 100);
        return (
          <div key={row.channel} className="dash-mix__row">
            <div className="dash-mix__meta">
              <span>{row.channel}</span>
              <strong>
                {moneyExact(row.amount)} · {pct}%
              </strong>
            </div>
            <div className="dash-mix__track">
              <div className="dash-mix__fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DashKpi({
  label,
  value,
  hint,
  primary,
  alert,
  index,
  onClick,
}: {
  label: string;
  value: string;
  hint: string;
  primary?: boolean;
  alert?: boolean;
  index: number;
  onClick?: () => void;
}): JSX.Element {
  const className = [
    'dash-kpi',
    'dash-reveal',
    primary ? 'dash-kpi--primary' : '',
    alert ? 'dash-kpi--alert' : '',
    onClick ? 'dash-kpi--action' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = { '--dash-reveal-delay': `${index * 40}ms` } as CSSProperties;

  if (onClick) {
    return (
      <button type="button" className={className} style={style} onClick={onClick}>
        <span className="dash-kpi__label">{label}</span>
        <strong className="dash-kpi__value">{value}</strong>
        <span className="dash-kpi__hint">{hint}</span>
      </button>
    );
  }

  return (
    <article className={className} style={style}>
      <span className="dash-kpi__label">{label}</span>
      <strong className="dash-kpi__value">{value}</strong>
      <span className="dash-kpi__hint">{hint}</span>
    </article>
  );
}

export function DashboardPage({ onNavigate }: DashboardPageProps = {}): JSX.Element {
  const { t } = useTranslation();
  const port = useDataPort();
  const [data, setData] = useState<MartDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [asOf, setAsOf] = useState<Date | null>(null);
  const [justUpdated, setJustUpdated] = useState(false);
  const hasLoadedOnce = useRef(false);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const next = await port.getDashboard();
        setData(next);
        setAsOf(new Date());
        if (hasLoadedOnce.current) {
          setJustUpdated(true);
          window.setTimeout(() => setJustUpdated(false), 1600);
        }
        hasLoadedOnce.current = true;
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [port],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  const todayNet = Number(data?.todayNetSales ?? data?.totalSales ?? data?.salesTotal ?? 0);
  const todayOrders = Number(data?.todayOrderCount ?? data?.todayInvoiceCount ?? 0);
  const newCustomers = Number(data?.newCustomersThisMonth ?? 0);
  const lowStock = Number(data?.lowStockCount ?? 0);
  const outOfStock = Number(data?.outOfStockCount ?? 0);
  const discountToday = Number(data?.discountTotalToday ?? 0);
  const hourly = (data?.todayHourlyOrders as MartDashboardHourlyPoint[] | undefined) ?? [];
  const paymentMix = (data?.paymentMixToday as MartDashboardPaymentMix[] | undefined) ?? [];
  const lowStockItems = (data?.lowStockItems as MartDashboardLowStockItem[] | undefined) ?? [];
  const recentSales = data?.recentSales ?? [];

  const tweenReady = Boolean(data) && !loading;
  const displayNet = useTweenNumber(todayNet, tweenReady);
  const displayOrders = useTweenNumber(todayOrders, tweenReady);
  const displayCustomers = useTweenNumber(newCustomers, tweenReady);
  const displayLowStock = useTweenNumber(lowStock, tweenReady);

  const peakHour = useMemo(() => {
    if (!hourly.length) return null;
    return hourly.reduce((best, row) => (row.orders > best.orders ? row : best), hourly[0]);
  }, [hourly]);

  const nowLabel = formatDateTimeDisplay(asOf ?? new Date());

  const go = (module: MartModule): void => {
    onNavigate?.(module);
  };

  const salesHint =
    discountToday > 0
      ? `Discounts ${money(discountToday)} · sales minus returns`
      : 'Sales minus returns';

  const quickActions: Array<{ id: MartModule; label: string }> = [
    { id: 'billing', label: t(`modules.billing`, { defaultValue: MODULE_LABELS.billing }) },
    { id: 'stock', label: t(`modules.stock`, { defaultValue: MODULE_LABELS.stock }) },
    { id: 'sales', label: t(`modules.sales`, { defaultValue: MODULE_LABELS.sales }) },
    { id: 'purchases', label: t(`modules.purchases`, { defaultValue: MODULE_LABELS.purchases }) },
  ];

  return (
    <div className="mart-page mart-page--fill dash">
      <div className="dash-toolbar">
        <div className="dash-toolbar__left">
          <span className="dash-toolbar__title">Today</span>
          <time className="dash-asof" dateTime={(asOf ?? new Date()).toISOString()}>
            {nowLabel}
          </time>
          {justUpdated ? <span className="dash-live" aria-live="polite">Updated</span> : null}
        </div>
        <div className="dash-toolbar__right">
          <span className="dash-mode">{port.mode === 'offline' ? 'POS' : 'Central'}</span>
          <button
            type="button"
            className="dash-refresh"
            onClick={() => void load('refresh')}
            disabled={refreshing || loading}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error ? <p className="mart-error dash-error">{error}</p> : null}
      {loading && !data ? <MartLoader label="Loading dashboard…" /> : null}

      {!loading || data ? (
        <div className="dash-main">
          <div className="dash-kpis">
            <DashKpi
              index={0}
              label="Today's net sales"
              value={money(Math.round(displayNet))}
              hint={salesHint}
              primary
              onClick={onNavigate ? () => go('sales') : undefined}
            />
            <DashKpi
              index={1}
              label="Today's orders"
              value={String(Math.round(displayOrders))}
              hint={peakHour && peakHour.orders > 0 ? `Peak ${peakHour.label}` : 'Bills + returns'}
              onClick={onNavigate ? () => go('sales') : undefined}
            />
            <DashKpi
              index={2}
              label="New customers"
              value={String(Math.round(displayCustomers))}
              hint="This month"
              onClick={onNavigate ? () => go('customers') : undefined}
            />
            <DashKpi
              index={3}
              label="Low stock"
              value={String(Math.round(displayLowStock))}
              hint={
                outOfStock > 0
                  ? `${outOfStock} lot(s) at zero · dead stock excluded`
                  : 'Active assortment only'
              }
              alert={lowStock > 0}
              onClick={onNavigate ? () => go('stock') : undefined}
            />
          </div>

          <div className="dash-body">
            <section className="dash-panel dash-panel--chart dash-reveal" style={{ '--dash-reveal-delay': '120ms' } as CSSProperties}>
              <header className="dash-panel__head">
                <h3>Orders today</h3>
                {onNavigate ? (
                  <button type="button" className="dash-link" onClick={() => go('sales')}>
                    View sales →
                  </button>
                ) : null}
              </header>
              {hourly.length === 0 ? (
                <div className="dash-empty-block">
                  <p className="mart-muted">No orders yet today.</p>
                  {onNavigate ? (
                    <button type="button" className="dash-cta" onClick={() => go('billing')}>
                      Start a bill
                    </button>
                  ) : null}
                </div>
              ) : (
                <OrdersPulseChart points={hourly} />
              )}
            </section>

            <section className="dash-panel dash-reveal" style={{ '--dash-reveal-delay': '160ms' } as CSSProperties}>
              <header className="dash-panel__head">
                <h3>Payment mix</h3>
              </header>
              <PaymentMixBars rows={paymentMix} />
            </section>

            <section
              className="dash-panel dash-panel--attention dash-reveal"
              style={{ '--dash-reveal-delay': '200ms' } as CSSProperties}
            >
              <header className="dash-panel__head">
                <h3>Needs attention</h3>
                {onNavigate ? (
                  <button type="button" className="dash-link" onClick={() => go('stock')}>
                    Stock →
                  </button>
                ) : null}
              </header>
              {lowStockItems.length === 0 ? (
                <p className="mart-muted dash-empty">No stock alerts.</p>
              ) : (
                <ul className="dash-list">
                  {lowStockItems.slice(0, 4).map((item) => (
                    <li key={`${item.productId}-${item.sku}`}>
                      <button
                        type="button"
                        className="dash-list__btn"
                        onClick={onNavigate ? () => go('stock') : undefined}
                        disabled={!onNavigate}
                      >
                        <div>
                          <strong>{item.productName}</strong>
                          <span className="mart-muted">{item.sku}</span>
                        </div>
                        <span className={`dash-qty ${item.quantityOnHand <= 0 ? 'dash-qty--out' : ''}`}>
                          {item.quantityOnHand}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {onNavigate ? (
                <div className="dash-quick">
                  <span className="dash-quick__label">Quick</span>
                  {quickActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      className="dash-quick__btn"
                      onClick={() => go(action.id)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </section>
          </div>

          <section className="dash-panel dash-panel--bills dash-reveal" style={{ '--dash-reveal-delay': '240ms' } as CSSProperties}>
            <header className="dash-panel__head">
              <h3>Latest bills</h3>
              {onNavigate ? (
                <button type="button" className="dash-link" onClick={() => go('sales')}>
                  All sales →
                </button>
              ) : null}
            </header>
            {recentSales.length === 0 ? (
              <div className="dash-empty-block dash-empty-block--inline">
                <p className="mart-muted">No sales yet.</p>
                {onNavigate ? (
                  <button type="button" className="dash-cta" onClick={() => go('billing')}>
                    Start a bill
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="dash-bills">
                <table className="mart-table dash-bills__table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Pay</th>
                      <th>Amount</th>
                      <th>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentSales.slice(0, 4).map((row) => (
                      <tr
                        key={row.id}
                        className={onNavigate ? 'dash-bills__row--action' : undefined}
                        onClick={onNavigate ? () => go('sales') : undefined}
                        onKeyDown={
                          onNavigate
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  go('sales');
                                }
                              }
                            : undefined
                        }
                        tabIndex={onNavigate ? 0 : undefined}
                        role={onNavigate ? 'link' : undefined}
                      >
                        <td>{row.invoiceNumber ?? row.id.slice(0, 8)}</td>
                        <td>{row.paymentChannel}</td>
                        <td>{moneyExact(row.finalPayable)}</td>
                        <td>{String(row.createdAt).slice(11, 16) || String(row.createdAt).slice(0, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
