import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { getMartLocale, useTranslation } from '@mart/i18n';
import { useDataPort } from '../context';
import {
  filterHelpTopics,
  getHelpTopics,
  HELP_CATEGORY_LABELS,
  searchHelpTopics,
  type HelpCategory,
  type HelpTopic,
} from '../help/helpTopics';
import { MODULE_LABELS, type MartModule, type MartOperator } from '../types';

const CATEGORY_ORDER: HelpCategory[] = [
  'start',
  'selling',
  'parties',
  'stock',
  'money',
  'settings',
];

const ROLE_ORDER = [
  'SUPERADMIN',
  'MART_ADMIN',
  'STORE_MANAGER',
  'CASHIER',
  'SALESMAN',
  'DELIVERY_AGENT',
  'CUSTOMER',
] as const;

export interface HelpPageProps {
  onNavigate: (module: MartModule) => void;
  hasPrinters?: boolean;
}

function groupOperatorsByRole(operators: MartOperator[]): Array<{ role: string; names: string[] }> {
  const map = new Map<string, string[]>();
  for (const role of ROLE_ORDER) map.set(role, []);
  for (const op of operators) {
    if (op.isActive === false) continue;
    const role = String(op.role || '').toUpperCase();
    const name = op.fullName?.trim();
    if (!name) continue;
    const list = map.get(role) ?? [];
    list.push(name);
    map.set(role, list);
  }
  return ROLE_ORDER.map((role) => ({
    role,
    names: map.get(role) ?? [],
  })).filter((row) => row.role !== 'CUSTOMER' || row.names.length > 0);
}

export function HelpPage({ onNavigate, hasPrinters = false }: HelpPageProps): JSX.Element {
  const { t } = useTranslation();
  const port = useDataPort();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HelpCategory | 'all'>('all');
  const categoryLabel = (id: HelpCategory): string =>
    t(`help.categories.${id}`, { defaultValue: HELP_CATEGORY_LABELS[id] });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [operators, setOperators] = useState<MartOperator[]>([]);
  const [operatorsLoading, setOperatorsLoading] = useState(false);
  const [operatorsError, setOperatorsError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const locale = getMartLocale();
  const available = useMemo(
    () =>
      filterHelpTopics(getHelpTopics(locale), {
        hasPrinters,
        mode: port.mode,
      }),
    [hasPrinters, locale, port.mode],
  );

  const filtered = useMemo(() => {
    const searched = searchHelpTopics(available, query);
    if (category === 'all') return searched;
    return searched.filter((t) => t.category === category);
  }, [available, query, category]);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  useEffect(() => {
    if (filtered.length === 0) {
      setActiveId(null);
      return;
    }
    if (!activeId || !filtered.some((t) => t.id === activeId)) {
      setActiveId(filtered[0].id);
    }
  }, [filtered, activeId]);

  useEffect(() => {
    if (!port.listOperators) {
      setOperators([]);
      setOperatorsError(null);
      return;
    }
    let cancelled = false;
    setOperatorsLoading(true);
    setOperatorsError(null);
    void port
      .listOperators()
      .then((rows) => {
        if (!cancelled) setOperators(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          setOperators([]);
          setOperatorsError(err instanceof Error ? err.message : 'Could not load users');
        }
      })
      .finally(() => {
        if (!cancelled) setOperatorsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [port]);

  const usersByRole = useMemo(() => groupOperatorsByRole(operators), [operators]);
  const active = filtered.find((t) => t.id === activeId) ?? filtered[0] ?? null;
  const showRoleUsers = active?.id === 'roles-features';

  const openTopic = (topic: HelpTopic): void => {
    setActiveId(topic.id);
    if (topic.module) onNavigate(topic.module);
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && active) {
      event.preventDefault();
      openTopic(active);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length === 0) return;
      const idx = Math.max(
        0,
        filtered.findIndex((t) => t.id === active?.id),
      );
      const next =
        event.key === 'ArrowDown'
          ? filtered[(idx + 1) % filtered.length]
          : filtered[(idx - 1 + filtered.length) % filtered.length];
      setActiveId(next.id);
    }
  };

  return (
    <div className="mart-page help-page mart-page--fill">
      <div className="help-hero mart-page-head">
        <div className="help-hero__copy">
          <h2>{t('help.title')}</h2>
          <p className="help-hero__sub">
            Search a feature → read what it is and why you use it → open the screen in one click.
          </p>
        </div>
        <label className="help-search">
          <span className="help-search__label">{t('common.search')}</span>
          <input
            ref={searchRef}
            className="mart-input help-search__input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder={t('help.searchPlaceholder')}
            aria-label={t('help.searchPlaceholder')}
          />
        </label>
      </div>

      <div className="help-cats" role="tablist" aria-label={t('help.title')}>
        <button
          type="button"
          role="tab"
          aria-selected={category === 'all'}
          className={`help-cat${category === 'all' ? ' is-active' : ''}`}
          onClick={() => setCategory('all')}
        >
          {t('help.all')}
        </button>
        {CATEGORY_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={category === id}
            className={`help-cat${category === id ? ' is-active' : ''}`}
            onClick={() => setCategory(id)}
          >
            {categoryLabel(id)}
          </button>
        ))}
      </div>

      <div className="help-layout">
        <aside className="help-list" aria-label="Feature list">
          {filtered.length === 0 ? (
            <p className="mart-muted help-empty">{t('help.noMatch', { query })}</p>
          ) : (
            filtered.map((topic) => (
              <button
                key={topic.id}
                type="button"
                className={`help-list__item${topic.id === active?.id ? ' is-active' : ''}`}
                onClick={() => setActiveId(topic.id)}
                onDoubleClick={() => openTopic(topic)}
              >
                <strong>{topic.title}</strong>
                <span>{categoryLabel(topic.category)}</span>
              </button>
            ))
          )}
        </aside>

        <section className="help-detail" aria-live="polite">
          {active ? (
            <>
              <header className="help-detail__head">
                <div>
                  <p className="help-detail__cat">{categoryLabel(active.category)}</p>
                  <h3>{active.title}</h3>
                </div>
                {active.module ? (
                  <button
                    type="button"
                    className="mart-btn mart-btn--sm help-open"
                    onClick={() => openTopic(active)}
                  >
                    {t('help.openModule', {
                      name: t(`modules.${active.module}`, {
                        defaultValue: MODULE_LABELS[active.module],
                      }),
                    })}
                  </button>
                ) : null}
              </header>

              <dl className="help-facts">
                <div>
                  <dt>{t('help.where')}</dt>
                  <dd>{active.where}</dd>
                </div>
                <div>
                  <dt>{t('help.what')}</dt>
                  <dd>{active.what}</dd>
                </div>
                <div>
                  <dt>{t('help.why')}</dt>
                  <dd>{active.why}</dd>
                </div>
              </dl>

              <div className="help-how">
                <h4>{t('help.how')}</h4>
                <ol>
                  {active.how.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>

              {showRoleUsers ? (
                <div className="help-role-users">
                  <h4>Users in this store (from database)</h4>
                  {operatorsLoading ? (
                    <p className="mart-muted">Loading user names…</p>
                  ) : operatorsError ? (
                    <p className="mart-muted">{operatorsError}</p>
                  ) : !port.listOperators ? (
                    <p className="mart-muted">User list is available in online Admin.</p>
                  ) : (
                    <ul className="help-role-users__list">
                      {usersByRole.map((row) => (
                        <li key={row.role}>
                          <strong>{row.role}</strong>
                          <span>
                            {row.names.length > 0 ? row.names.join(', ') : '— no users —'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}

              {active.module ? (
                <p className="help-hint">
                  Tip: press Enter in search, or double-click a feature in the list, to jump there.
                </p>
              ) : null}
            </>
          ) : (
            <p className="mart-muted">{t('help.pickFeature')}</p>
          )}
        </section>
      </div>
    </div>
  );
}
