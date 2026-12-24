import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { ensureDataLayer } from '../../utils/deferredScripts';

const PAYMENT_ROUTE_PATTERN = /(?:^|\/)payment(?:\/|$)/i;
const ALLOWED_MARKETING_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'fbclid'
]);

export function normalizeAnalyticsPathname(pathname = '') {
  if (!pathname || pathname === '/') {
    return '/';
  }

  const normalized = pathname.replace(/\/+$/, '');
  return normalized || '/';
}

export function isPaymentAnalyticsPathname(pathname = '') {
  return PAYMENT_ROUTE_PATTERN.test(normalizeAnalyticsPathname(pathname));
}

export function sanitizeAnalyticsSearch(search = '') {
  if (!search) {
    return '';
  }

  const sourceParams = new URLSearchParams(search);
  const allowedParams = new URLSearchParams();

  sourceParams.forEach((value, key) => {
    const normalizedKey = String(key).toLowerCase();
    if (ALLOWED_MARKETING_QUERY_KEYS.has(normalizedKey)) {
      allowedParams.append(normalizedKey, value);
    }
  });

  const serialized = allowedParams.toString();
  return serialized ? `?${serialized}` : '';
}

export function buildAnalyticsPageLocation(origin, pathname, search = '') {
  const normalizedPath = normalizeAnalyticsPathname(pathname);
  if (isPaymentAnalyticsPathname(normalizedPath)) {
    return `${origin}${normalizedPath}`;
  }

  return `${origin}${normalizedPath}${sanitizeAnalyticsSearch(search)}`;
}

export const DEFAULT_SPA_TITLE_WAIT_MS = 2000;

const announcedTitlesByPath = new Map();
const titleListeners = new Set();

export function announceAnalyticsPageTitle(pathname, title) {
  const normalizedPath = normalizeAnalyticsPathname(pathname);
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  if (!cleanTitle) {
    return;
  }

  announcedTitlesByPath.set(normalizedPath, cleanTitle);
  titleListeners.forEach((listener) => {
    listener(normalizedPath, cleanTitle);
  });
}

export function resetAnnouncedAnalyticsPageTitles() {
  announcedTitlesByPath.clear();
  titleListeners.clear();
}

export function useAnalyticsPageTitle(title) {
  const { pathname } = useLocation();

  useEffect(() => {
    announceAnalyticsPageTitle(pathname, title);
  }, [pathname, title]);
}

export function PageViewTracker({
  titleWaitMs = DEFAULT_SPA_TITLE_WAIT_MS,
  resolvedTitle = ''
} = {}) {
  const { pathname, search } = useLocation();
  const normalizedPath = normalizeAnalyticsPathname(pathname);
  const latestSearchRef = useRef(search);
  latestSearchRef.current = search;
  const latestResolvedTitleRef = useRef(resolvedTitle);
  latestResolvedTitleRef.current = resolvedTitle;
  const lastEffectPathRef = useRef(null);
  const hasTrackedInitialRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    // React StrictMode replays mount effects in development. Guard repeated
    // setup for the same navigation, without suppressing a later route revisit.
    if (lastEffectPathRef.current === normalizedPath) {
      return undefined;
    }
    lastEffectPathRef.current = normalizedPath;

    const pageLocation = buildAnalyticsPageLocation(
      window.location.origin,
      normalizedPath,
      latestSearchRef.current
    );

    const pushPageView = (title) => {
      ensureDataLayer().push({
        event: 'page_view',
        page_path: normalizedPath,
        page_location: pageLocation,
        page_title: title
      });
    };
    const currentResolvedTitle = String(latestResolvedTitleRef.current || '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!hasTrackedInitialRef.current) {
      hasTrackedInitialRef.current = true;
      pushPageView(currentResolvedTitle || announcedTitlesByPath.get(normalizedPath) || document.title);
      return undefined;
    }

    if (currentResolvedTitle) {
      pushPageView(currentResolvedTitle);
      return undefined;
    }

    if (announcedTitlesByPath.has(normalizedPath)) {
      pushPageView(announcedTitlesByPath.get(normalizedPath));
      return undefined;
    }

    const titleAtNavigationStart = document.title;
    let emitted = false;
    let observer = null;
    let fallbackTimer = null;
    let onTitleAnnounced = null;

    const cleanup = () => {
      emitted = true;
      if (onTitleAnnounced) {
        titleListeners.delete(onTitleAnnounced);
        onTitleAnnounced = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const emitPageView = (title) => {
      if (emitted) {
        return;
      }
      cleanup();
      pushPageView(title);
    };

    onTitleAnnounced = (announcedPath, announcedTitle) => {
      if (announcedPath === normalizedPath) {
        emitPageView(announcedTitle);
      }
    };
    titleListeners.add(onTitleAnnounced);

    const observerTarget = document.head || document.documentElement;
    if (typeof MutationObserver === 'function' && observerTarget) {
      observer = new MutationObserver(() => {
        if (document.title && document.title !== titleAtNavigationStart) {
          emitPageView(document.title);
        }
      });
      observer.observe(observerTarget, {
        subtree: true,
        childList: true,
        characterData: true
      });
    }

    fallbackTimer = window.setTimeout(() => emitPageView(document.title), titleWaitMs);

    return cleanup;
  }, [normalizedPath, titleWaitMs]);

  return null;
}
