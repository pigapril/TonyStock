import { lazyWithPreload } from '../../utils/lazyWithPreload';

// Share one module promise between the initial-route preloader and the route.
export const HomePage = lazyWithPreload(
  () => import('./Home').then(module => ({ default: module.Home }))
);
