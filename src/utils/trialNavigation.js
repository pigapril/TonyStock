import { DEFAULT_LOCALE, LOCALE_CODES, getCanonicalLocale } from '../locales/localeConfig';

const localePattern = LOCALE_CODES.map(locale => locale.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const ALLOWED_STATIC_ROUTES = [
  'market-sentiment',
  'tw-market-sentiment',
  'sentiment-indicators',
  'momentum',
  'watchlist'
];
const staticRoutePattern = ALLOWED_STATIC_ROUTES.join('|');
const allowedReturnPathPrefix = new RegExp(`^/(${localePattern})/(priceanalysis|${staticRoutePattern})(?:\\?|$)`);
const exactPriceAnalysisPath = new RegExp(`^/(${localePattern})/priceanalysis$`);
const exactStaticReturnPath = new RegExp(`^/(${localePattern})/(${staticRoutePattern})$`);
const VALID_TRIAL_SOURCE = /^[a-z0-9_]{1,64}$/;

const localeFor = (language) => getCanonicalLocale(language) || DEFAULT_LOCALE;

// Carry only analysis inputs through the trial flow, never arbitrary redirect URLs.
export function buildAnalysisReturnPath(language, { stockCode, years, backTestDate } = {}) {
  const query = new URLSearchParams();
  const symbol = String(stockCode || '').trim().toUpperCase();
  if (/^[A-Z0-9^][A-Z0-9.^=_-]{0,31}$/.test(symbol)) query.set('stockCode', symbol);
  if (years && Number.isFinite(Number(years)) && Number(years) > 0) query.set('years', String(Number(years)));
  if (/^\d{4}-\d{2}-\d{2}$/.test(backTestDate || '')) {
    const date = new Date(`${backTestDate}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === backTestDate) query.set('backTestDate', backTestDate);
  }
  const search = query.toString();
  return `/${localeFor(language)}/priceanalysis${search ? `?${search}` : ''}`;
}

export function buildTrialReturnPath(language, pathname, search = '') {
  if (typeof pathname !== 'string' || !pathname || pathname.length > 2048) return null;
  const normalizedPath = pathname.replace(/\/+$/, '');
  if (exactPriceAnalysisPath.test(normalizedPath)) {
    const params = new URLSearchParams(search || '');
    return buildAnalysisReturnPath(language, Object.fromEntries(params));
  }
  const staticMatch = normalizedPath.match(exactStaticReturnPath);
  if (staticMatch) {
    return `/${localeFor(language)}/${staticMatch[2]}`;
  }
  return null;
}

export function getTrialReturnPath(search, language) {
  const candidate = new URLSearchParams(search || '').get('returnTo');
  if (!candidate || candidate.length > 2048 || !allowedReturnPathPrefix.test(candidate)) return null;
  let url;
  try {
    url = new URL(candidate, 'https://local.invalid');
  } catch {
    return null;
  }
  if (url.hash) return null;
  if (exactPriceAnalysisPath.test(url.pathname)) {
    return buildAnalysisReturnPath(language, Object.fromEntries(url.searchParams));
  }
  const staticMatch = url.pathname.match(exactStaticReturnPath);
  if (staticMatch) {
    return `/${localeFor(language)}/${staticMatch[2]}`;
  }
  return null;
}

export const getAnalysisReturnPath = getTrialReturnPath;

export function getReturnPathRoute(returnPath) {
  if (typeof returnPath !== 'string' || !returnPath) return null;
  let url;
  try {
    url = new URL(returnPath, 'https://local.invalid');
  } catch {
    return null;
  }
  if (exactPriceAnalysisPath.test(url.pathname)) return 'priceanalysis';
  const staticMatch = url.pathname.match(exactStaticReturnPath);
  return staticMatch ? staticMatch[2] : null;
}

export function sanitizeTrialSource(source) {
  if (typeof source !== 'string') return null;
  const trimmed = source.trim();
  return VALID_TRIAL_SOURCE.test(trimmed) ? trimmed : null;
}

export function getTrialSource(search) {
  return sanitizeTrialSource(new URLSearchParams(search || '').get('source'));
}

export function withTrialContext(destination, { returnPath, source } = {}) {
  const safeSource = sanitizeTrialSource(source);
  if (!returnPath && !safeSource) return destination;
  const queryStart = destination.indexOf('?');
  const basePath = queryStart >= 0 ? destination.slice(0, queryStart) : destination;
  const query = new URLSearchParams(queryStart >= 0 ? destination.slice(queryStart + 1) : '');
  if (returnPath) query.set('returnTo', returnPath);
  if (safeSource) query.set('source', safeSource);
  const serialized = query.toString();
  return serialized ? `${basePath}?${serialized}` : basePath;
}

export function withAnalysisReturnPath(destination, returnPath) {
  return withTrialContext(destination, { returnPath });
}
