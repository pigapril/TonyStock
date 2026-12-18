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

export function PageViewTracker() {
  const { pathname, search } = useLocation();
  const normalizedPath = normalizeAnalyticsPathname(pathname);
  const latestSearchRef = useRef(search);
  latestSearchRef.current = search;

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const dataLayer = ensureDataLayer();
    const pageLocation = buildAnalyticsPageLocation(
      window.location.origin,
      normalizedPath,
      latestSearchRef.current
    );

    dataLayer.push({
      event: 'page_view',
      page_path: normalizedPath,
      page_location: pageLocation,
      page_title: document.title
    });
  }, [normalizedPath]);

  return null;
}
