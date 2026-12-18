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

export const DEFAULT_SPA_TITLE_WAIT_MS = 1200;

export function PageViewTracker({ titleWaitMs = DEFAULT_SPA_TITLE_WAIT_MS } = {}) {
  const { pathname, search } = useLocation();
  const normalizedPath = normalizeAnalyticsPathname(pathname);
  const latestSearchRef = useRef(search);
  latestSearchRef.current = search;
  const hasTrackedInitialRef = useRef(false);
  const lastTrackedTitleRef = useRef('');

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const pageLocation = buildAnalyticsPageLocation(
      window.location.origin,
      normalizedPath,
      latestSearchRef.current
    );

    const pushPageView = (title) => {
      lastTrackedTitleRef.current = title;
      ensureDataLayer().push({
        event: 'page_view',
        page_path: normalizedPath,
        page_location: pageLocation,
        page_title: title
      });
    };

    if (!hasTrackedInitialRef.current) {
      hasTrackedInitialRef.current = true;
      pushPageView(document.title);
      return undefined;
    }

    const previousTitle = lastTrackedTitleRef.current;
    if (document.title && document.title !== previousTitle) {
      pushPageView(document.title);
      return undefined;
    }

    let emitted = false;
    let observer = null;
    let fallbackTimer = null;

    const cleanup = () => {
      emitted = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const emitPageView = () => {
      if (emitted) {
        return;
      }
      cleanup();
      pushPageView(document.title);
    };

    const observerTarget = document.head || document.documentElement;
    if (typeof MutationObserver === 'function' && observerTarget) {
      observer = new MutationObserver(() => {
        if (document.title && document.title !== previousTitle) {
          emitPageView();
        }
      });
      observer.observe(observerTarget, {
        subtree: true,
        childList: true,
        characterData: true
      });
    }

    fallbackTimer = window.setTimeout(emitPageView, titleWaitMs);

    return cleanup;
  }, [normalizedPath, titleWaitMs]);

  return null;
}
