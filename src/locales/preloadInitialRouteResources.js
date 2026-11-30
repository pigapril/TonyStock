import { commonLocaleLoaders, routeLocaleLoaders } from './localeResources.generated';
import {
  getInitialLanguage,
  getLocaleConfig,
  getLocaleResourceChain,
  stripLocalePrefix,
} from './localeConfig';
import { getRouteLocaleGroups } from './resourceGroups';
import { findIndicatorPage } from '../components/SentimentBoard/indicatorPages';
import { SentimentIndicatorPage } from '../components/SentimentBoard/loadSentimentIndicatorPage';
import { HomePage } from '../components/Home/loadHomePage';

const getBrowserLanguage = () => (
  typeof navigator === 'undefined' ? '' : navigator.language || navigator.userLanguage || ''
);

const getPathname = () => (
  typeof window === 'undefined' ? '' : window.location.pathname
);

const startPreload = loader => {
  try {
    // A preload is opportunistic. A failed background request must not block
    // i18nReady or replace the existing RouteLocaleGate retry UI.
    return Promise.resolve(loader()).catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
};

/**
 * Start downloading the initial page's locale modules before i18next finishes
 * initialization. These imports only warm the module cache; they must not add
 * bundles to the i18next store. The existing loaders remain responsible for
 * calling addResourceBundle after i18nextReady has resolved.
 */
export function preloadInitialRouteResources({
  pathname = getPathname(),
  browserLanguage = getBrowserLanguage(),
} = {}) {
  const language = getInitialLanguage(pathname, browserLanguage);
  const localeChain = getLocaleResourceChain(language);
  const firstSegment = String(pathname || '').split('/').filter(Boolean)[0] || '';
  const hasLocalePrefix = Boolean(getLocaleConfig(firstSegment));
  const pathWithoutLocale = hasLocalePrefix ? stripLocalePrefix(pathname) : '';
  // `/` is the one unprefixed route that is known to redirect directly to the
  // localized homepage. Other unprefixed paths must not trigger feature preloads.
  const isHomeRoute = pathname === '/' || (hasLocalePrefix && pathWithoutLocale === '/');
  const indicatorMatch = pathWithoutLocale.match(/^\/sentiment-indicators\/([^/]+)\/?$/);
  const indicatorPage = indicatorMatch ? findIndicatorPage(indicatorMatch[1]) : null;

  // Only a recognized locale-prefixed route may trigger feature-specific
  // preloads. An unprefixed/unsupported path can be redirected by App and must
  // not accidentally warm a route based on its first URL segment.
  // Phase A targets the indicator-detail URL group identified by the LCP
  // report. Do not opportunistically preload every feature group for other
  // routes (notably the admin route, whose registry intentionally returns all
  // groups for its runtime UI).
  const routeGroups = indicatorPage && hasLocalePrefix
    ? getRouteLocaleGroups(pathname)
    : [];

  const tasks = [];
  localeChain.forEach(locale => {
    const commonLoader = commonLocaleLoaders[locale];
    if (typeof commonLoader === 'function') tasks.push(startPreload(commonLoader));

    routeGroups.forEach(group => {
      const routeLoader = routeLocaleLoaders[locale]?.[group];
      if (typeof routeLoader === 'function') tasks.push(startPreload(routeLoader));
    });
  });

  if (indicatorPage && hasLocalePrefix) {
    tasks.push(startPreload(() => SentimentIndicatorPage.preload()));
  }

  if (isHomeRoute) {
    tasks.push(startPreload(() => HomePage.preload()));
  }

  return Promise.all(tasks);
}
