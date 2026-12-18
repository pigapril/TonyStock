import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useDeferredFeature } from '../../../hooks/useDeferredFeature';
import { ensureGoogleTagManager } from '../../../utils/deferredScripts';
import { getLocaleConfig } from '../../../locales/localeConfig';

const DEFAULT_INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'];

export function getTagManagerDeferConfig(pathname = '') {
  const normalizedPath = pathname.toLowerCase();
  const pathSegments = normalizedPath.split('/').filter(Boolean);
  const hasLocalePrefix = pathSegments.length > 0 && Boolean(getLocaleConfig(pathSegments[0]));
  const routeSegments = hasLocalePrefix ? pathSegments.slice(1) : pathSegments;
  const normalizedRoute = `/${routeSegments.join('/')}`;
  const isPaymentRoute = /^\/payment(?:\/|$)/.test(normalizedRoute);
  // Analysis routes keep deferred loading for CWV while listening to scroll
  // and falling back after 8 seconds so short reads are not dropped.
  const isAnalysisRoute = hasLocalePrefix
    && /^\/(?:priceanalysis|market-sentiment|sentiment-indicators)(?:\/|$)/.test(normalizedRoute);
  const isLocalizedRoot = hasLocalePrefix && routeSegments.length === 0;

  if (isPaymentRoute) {
    return {
      timeoutMs: 0,
      minDelayMs: 0,
      useIdleCallback: false,
      triggerOnInteraction: false,
      interactionEvents: DEFAULT_INTERACTION_EVENTS
    };
  }

  if (isLocalizedRoot) {
    return {
      timeoutMs: 10000,
      minDelayMs: 3500,
      useIdleCallback: true,
      triggerOnInteraction: false,
      interactionEvents: DEFAULT_INTERACTION_EVENTS
    };
  }

  if (isAnalysisRoute) {
    return {
      timeoutMs: 8000,
      useIdleCallback: false,
      triggerOnInteraction: true,
      interactionEvents: DEFAULT_INTERACTION_EVENTS
    };
  }

  return {
    timeoutMs: 1000,
    minDelayMs: 2500,
    useIdleCallback: true,
    triggerOnInteraction: true,
    interactionEvents: DEFAULT_INTERACTION_EVENTS
  };
}

export function DeferredTagManager({
  containerId = 'GTM-NR4P4S7W',
  environment = process.env.NODE_ENV
}) {
  const location = useLocation();
  const config = getTagManagerDeferConfig(location.pathname || '');
  const shouldLoadTagManager = useDeferredFeature(config);

  useEffect(() => {
    if (!shouldLoadTagManager || environment !== 'production') {
      return;
    }

    Promise.resolve(ensureGoogleTagManager(containerId)).catch((error) => {
      console.warn('Failed to defer-load Google Tag Manager:', error);
    });
  }, [containerId, environment, shouldLoadTagManager]);

  return null;
}

export default DeferredTagManager;
