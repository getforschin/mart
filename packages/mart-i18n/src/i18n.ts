import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import hi from './locales/hi.json';
import {
  normalizeLocale,
  readCachedLocale,
  resolveLocaleScopeKey,
  writeCachedLocale,
  type MartLocale,
} from './localeStorage';

let initialized = false;

export function getMartI18n() {
  return i18n;
}

export function initMartI18n(options?: { locale?: MartLocale }): typeof i18n {
  const initial =
    options?.locale ??
    readCachedLocale(resolveLocaleScopeKey()) ??
    ('en' as MartLocale);

  if (!initialized) {
    void i18n.use(initReactI18next).init({
      resources: {
        en: { translation: en },
        hi: { translation: hi },
      },
      lng: initial,
      fallbackLng: 'en',
      interpolation: { escapeValue: false },
      returnNull: false,
    });
    initialized = true;
  } else if (i18n.language !== initial) {
    void i18n.changeLanguage(initial);
  }

  return i18n;
}

export async function setMartLocale(
  locale: MartLocale,
  opts?: { scopeKey?: string; persist?: boolean },
): Promise<MartLocale> {
  const next = normalizeLocale(locale);
  if (!initialized) initMartI18n({ locale: next });
  await i18n.changeLanguage(next);
  if (opts?.persist !== false) {
    writeCachedLocale(next, opts?.scopeKey);
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'hi' ? 'hi' : 'en';
  }
  return next;
}

export function getMartLocale(): MartLocale {
  return normalizeLocale(i18n.language || 'en');
}

export { i18n };
