export { i18n, initMartI18n, getMartI18n, setMartLocale, getMartLocale } from './i18n';
export {
  normalizeLocale,
  readCachedLocale,
  writeCachedLocale,
  resolveLocaleScopeKey,
  intlLocaleFor,
  type MartLocale,
} from './localeStorage';
export {
  displayProductName,
  displayCatalogField,
  catalogSearchBlob,
  type LocalizableProductName,
  type LocalizableCatalogFields,
} from './displayProduct';
export { LanguageSwitcher } from './LanguageSwitcher';
export type { LanguageSwitcherProps } from './LanguageSwitcher';
export { useTranslation, Trans } from 'react-i18next';
