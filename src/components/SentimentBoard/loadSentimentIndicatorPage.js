import { lazyWithPreload } from '../../utils/lazyWithPreload';

// Share one module promise between the initial-route preloader and the route.
export const SentimentIndicatorPage = lazyWithPreload(
  () => import('./SentimentIndicatorPage')
);
