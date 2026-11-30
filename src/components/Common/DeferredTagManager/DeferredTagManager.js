import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useDeferredFeature } from '../../../hooks/useDeferredFeature';
import { ensureGoogleTagManager } from '../../../utils/deferredScripts';
import { getLocaleConfig } from '../../../locales/localeConfig';

const DEFAULT_INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
const ANALYSIS_INTERACTION_EVENTS = ['pointerdown', 'keydown', 'touchstart'];

export function getTagManagerDeferConfig(pathname = '') {
  const normalizedPath = pathname.toLowerCase();
  const pathSegments = normalizedPath.split('/').filter(Boolean);
  const hasLocalePrefix = pathSegments.length > 0 && Boolean(getLocaleConfig(pathSegments[0]));
  const routeSegments = hasLocalePrefix ? pathSegments.slice(1) : pathSegments;
  const normalizedRoute = `/${routeSegments.join('/')}`;
  // Only these already interaction-first routes use the 45-second strategy.
  // TW sentiment and Momentum retain the shorter automatic fallback so short,
  // scroll-only desktop visits are still included in analytics.
  const isAnalysisRoute = hasLocalePrefix
    && /^\/(?:priceanalysis|market-sentiment|sentiment-indicators)(?:\/|$)/.test(normalizedRoute);
  const isLocalizedRoot = hasLocalePrefix && routeSegments.length === 0;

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
      timeoutMs: 45000,
      useIdleCallback: false,
      triggerOnInteraction: true,
      interactionEvents: ANALYSIS_INTERACTION_EVENTS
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
