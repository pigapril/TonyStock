import ARTICLE_CATALOG from '../../config/articleCatalog';
import { DEFAULT_LOCALE, getCanonicalLocale } from '../../locales/localeConfig';

/**
 * Resolve the localized URL for the LOHAS Five-Line Analysis guide article.
 * Falls back to the default locale when the requested locale has no edition.
 */
export function getLohasGuideArticleUrl(language) {
  const canonical = getCanonicalLocale(language);
  const entry = ARTICLE_CATALOG.find((item) => item.id === '1');
  const targetLocale = entry?.locales?.[canonical] ? canonical : DEFAULT_LOCALE;
  const slug = entry?.locales?.[targetLocale]?.slug || 'analyzing-price-trends-and-sentiment-with-lohas-five-line-analysis';

  return `/${targetLocale}/articles/${encodeURIComponent(slug)}/`;
}
