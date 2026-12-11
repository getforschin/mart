import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { getMartLocale, setMartLocale } from './i18n';
import type { MartLocale } from './localeStorage';

export interface LanguageSwitcherProps {
  className?: string;
  style?: CSSProperties;
  /** Called after locale changes (e.g. sync to appearance API). */
  onLocaleChange?: (locale: MartLocale) => void | Promise<void>;
  compact?: boolean;
}

export function LanguageSwitcher({
  className,
  style,
  onLocaleChange,
  compact = false,
}: LanguageSwitcherProps): JSX.Element {
  const { t } = useTranslation();
  const locale = getMartLocale();

  const onChange = async (next: MartLocale): Promise<void> => {
    await setMartLocale(next);
    await onLocaleChange?.(next);
  };

  return (
    <label
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, ...style }}
      title={t('lang.switchAria')}
    >
      {!compact ? <span style={{ fontSize: 12, opacity: 0.8 }}>{t('lang.switch')}</span> : null}
      <select
        aria-label={t('lang.switchAria')}
        value={locale}
        onChange={(e) => {
          void onChange(e.target.value === 'hi' ? 'hi' : 'en');
        }}
        style={{
          fontSize: 13,
          padding: '4px 8px',
          borderRadius: 6,
          border: '1px solid var(--mart-border, #ccc)',
          background: 'var(--mart-surface, #fff)',
          color: 'inherit',
        }}
      >
        <option value="en">{t('lang.en')}</option>
        <option value="hi">{t('lang.hi')}</option>
      </select>
    </label>
  );
}
