import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';

const mockAuthState = {
  user: null,
  clearAuthState: jest.fn()
};
const mockSubscriptionState = {
  userPlan: null,
  freeTrialEligible: false
};
let mockIsMobile = false;
const mockTriggerCheck = jest.fn();

jest.mock('react-responsive', () => ({
  useMediaQuery: () => mockIsMobile
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key) => key, i18n: { language: 'zh-TW' } }),
  withTranslation: () => (Component) => (props) => <Component t={(key) => key} {...props} />
}));
jest.mock('react-helmet-async', () => ({
  Helmet: () => null
}));
jest.mock('../components/Auth/useAuth', () => ({
  useAuth: () => mockAuthState
}));
jest.mock('../components/Subscription/SubscriptionContext', () => ({
  useSubscription: () => mockSubscriptionState,
  SubscriptionProvider: ({ children }) => <>{children}</>
}));
jest.mock('../components/Common/Dialog/useDialog', () => ({
  useDialog: () => ({ dialog: { isOpen: false }, openDialog: jest.fn() })
}));
jest.mock('../components/Common/Dialog/DialogContext', () => ({
  DialogProvider: ({ children }) => <>{children}</>
}));
jest.mock('../components/Common/InterstitialAdModal/AdContext', () => ({
  AdProvider: ({ children }) => <>{children}</>
}));
jest.mock('../components/Watchlist/hooks/useToastManager', () => ({
  useToastManager: () => ({ showToast: jest.fn(), toast: null, hideToast: jest.fn() })
}));
jest.mock('../hooks/useSmartNavigation', () => ({
  useSmartNavigation: () => ({
    shouldUseSideNav: false,
    navRef: { current: null },
    triggerCheck: mockTriggerCheck,
    resetNavigation: jest.fn()
  })
}));
jest.mock('../components/NewFeatureBadge/useNewFeatureNotification', () => ({
  useNewFeatureNotification: () => ({ hasNewFeature: false, markFeatureAsSeen: jest.fn() }),
  FEATURES: { WATCHLIST: 'watchlist' }
}));
jest.mock('../hooks/useDeferredFeature', () => ({
  useDeferredFeature: () => false
}));
jest.mock('../api/setupApiClient', () => ({
  initializeApiClient: jest.fn()
}));
jest.mock('../services/adBlockingService', () => ({
  __esModule: true,
  default: { initialize: jest.fn(), cleanup: jest.fn() }
}));
jest.mock('../utils/robotsHandler', () => ({
  setupRobotsProtection: jest.fn()
}));
jest.mock('../utils/freeStockListUtils', () => ({
  initializeFreeStockList: jest.fn().mockResolvedValue(undefined)
}));
jest.mock('../components/Common/BrandLogo/BrandLogo', () => () => <div data-testid="brand-logo" />);
jest.mock('../components/LanguageSwitcher/LanguageSwitcher', () => () => <div data-testid="language-switcher" />);
jest.mock('../components/Auth/AuthStatusIndicator', () => ({
  AuthStatusIndicator: () => <div data-testid="auth-status" />
}));
jest.mock('../components/Common/PageViewTracker', () => ({
  PageViewTracker: () => null,
  normalizeAnalyticsPathname: (pathname) => (pathname || '').replace(/\/+$/, '') || '/'
}));
jest.mock('../components/Common/Footer/Footer', () => ({
  Footer: () => <footer data-testid="footer" />
}));
jest.mock('../components/Common/DeferredTagManager/DeferredTagManager', () => () => null);
jest.mock('../components/Common/RouteLocaleGate/RouteLocaleGate', () => ({ children }) => <>{children}</>);
jest.mock('../components/MarketPulse/MarketPulse', () => () => null);
jest.mock('../components/Home/loadHomePage', () => ({
  HomePage: () => <div data-testid="home-page" />
}));

import { AppContent, InitialRedirect, LocalePathRedirect } from '../App';

function RedirectLocationProbe() {
  const location = useLocation();
  const navigationType = useNavigationType();
  return (
    <div
      data-testid="redirect-location"
      data-pathname={location.pathname}
      data-search={location.search}
      data-hash={location.hash}
      data-navigation-type={navigationType}
    />
  );
}

const renderNav = (path = '/zh-TW/') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/:lang/*" element={<AppContent />} />
    </Routes>
  </MemoryRouter>
);

describe('Top navigation and sidebar free-trial label', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.scrollTo = jest.fn();
    mockIsMobile = false;
    mockAuthState.user = null;
    mockSubscriptionState.userPlan = null;
    mockSubscriptionState.freeTrialEligible = false;
  });

  it('shows nav.freeTrial linking to subscription-plans for eligible signed-in Free users in desktop and side nav', () => {
    mockAuthState.user = { id: 'free-1', email: 'new@example.com', plan: 'free' };
    mockSubscriptionState.userPlan = { type: 'free' };
    mockSubscriptionState.freeTrialEligible = true;

    const { rerender } = renderNav();
    const desktopLink = screen.getByRole('link', { name: 'nav.freeTrial' });
    expect(desktopLink).toHaveAttribute('href', '/zh-TW/subscription-plans');
    expect(desktopLink).toHaveClass('nav-free-trial-link');
    expect(screen.queryByRole('link', { name: 'nav.subscription' })).not.toBeInTheDocument();

    mockIsMobile = true;
    rerender(
      <MemoryRouter initialEntries={['/zh-TW/']}>
        <Routes>
          <Route path="/:lang/*" element={<AppContent />} />
        </Routes>
      </MemoryRouter>
    );
    const sideNavLink = screen.getByRole('link', { name: 'nav.freeTrial' });
    expect(sideNavLink).toHaveAttribute('href', '/zh-TW/subscription-plans');
    expect(sideNavLink).toHaveClass('nav-free-trial-link');
  });

  it.each([
    ['guest', null, null, false],
    ['ineligible Free user', { id: 'free-2', email: 'used@example.com', plan: 'free' }, { type: 'free' }, false],
    ['Pro user', { id: 'pro-1', email: 'pro@example.com', plan: 'pro' }, { type: 'pro' }, true]
  ])('keeps nav.subscription for %s', (_label, user, userPlan, freeTrialEligible) => {
    mockAuthState.user = user;
    mockSubscriptionState.userPlan = userPlan;
    mockSubscriptionState.freeTrialEligible = freeTrialEligible;

    renderNav();
    const link = screen.getByRole('link', { name: 'nav.subscription' });
    expect(link).toHaveAttribute('href', '/zh-TW/subscription-plans');
    expect(link).not.toHaveClass('nav-free-trial-link');
    expect(screen.queryByRole('link', { name: 'nav.freeTrial' })).not.toBeInTheDocument();
  });
});

describe('InitialRedirect', () => {
  it('preserves query parameters and hash when redirecting the root path to the initial locale', async () => {
    render(
      <MemoryRouter initialEntries={['/?utm_source=google&utm_campaign=launch&token=secret#home-methodology']}>
        <Routes>
          <Route path="/" element={<InitialRedirect />} />
          <Route path="/:lang/*" element={<RedirectLocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    const redirectedLocation = await screen.findByTestId('redirect-location');
    expect(redirectedLocation.dataset.pathname).toMatch(/^\/[^/]+$/);
    expect(redirectedLocation.dataset.search).toBe('?utm_source=google&utm_campaign=launch&token=secret');
    expect(redirectedLocation.dataset.hash).toBe('#home-methodology');
    expect(redirectedLocation.dataset.navigationType).toBe('REPLACE');
  });

  it('redirects a plain root path without adding an empty query or hash', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<InitialRedirect />} />
          <Route path="/:lang/*" element={<RedirectLocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    const redirectedLocation = await screen.findByTestId('redirect-location');
    expect(redirectedLocation.dataset.pathname).toMatch(/^\/[^/]+$/);
    expect(redirectedLocation.dataset.search).toBe('');
    expect(redirectedLocation.dataset.hash).toBe('');
    expect(redirectedLocation.dataset.navigationType).toBe('REPLACE');
  });
});

describe('LocalePathRedirect', () => {
  it('redirects locale-less /sentiment-indicators paths with the browser locale prefix', async () => {
    const originalLanguage = Object.getOwnPropertyDescriptor(window.navigator, 'language');
    Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'zh-TW' });

    try {
      render(
        <MemoryRouter initialEntries={['/sentiment-indicators/cboe-put-call-ratio?utm=1#top']}>
          <Routes>
            <Route path="/sentiment-indicators/*" element={<LocalePathRedirect />} />
            <Route path="/:lang/*" element={<RedirectLocationProbe />} />
          </Routes>
        </MemoryRouter>
      );

      const redirectedLocation = await screen.findByTestId('redirect-location');
      expect(redirectedLocation.dataset.pathname).toBe('/zh-TW/sentiment-indicators/cboe-put-call-ratio');
      expect(redirectedLocation.dataset.search).toBe('?utm=1');
      expect(redirectedLocation.dataset.hash).toBe('#top');
      expect(redirectedLocation.dataset.navigationType).toBe('REPLACE');
    } finally {
      if (originalLanguage) {
        Object.defineProperty(window.navigator, 'language', originalLanguage);
      }
    }
  });
});

function ScrollNavigationHarness() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate('/en/sentiment-indicators/cnn-fear-greed/#cnn-faq')}>
        go-hash
      </button>
      <button type="button" onClick={() => navigate('/en/sentiment-indicators/cnn-fear-greed/')}>
        clear-hash
      </button>
      <button type="button" onClick={() => navigate('/en/priceanalysis/')}>
        go-other-page
      </button>
      <button type="button" onClick={() => navigate('/en/about/#team')}>
        go-other-with-hash
      </button>
      <AppContent />
    </>
  );
}

describe('AppContent scroll reset on route change', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.scrollTo = jest.fn();
  });

  it('does not scroll to top on same-page hash changes or back-navigation clearing hash, but scrolls on new routes without hash', () => {
    render(
      <MemoryRouter initialEntries={['/en/sentiment-indicators/cnn-fear-greed/']}>
        <Routes>
          <Route path="/:lang/*" element={<ScrollNavigationHarness />} />
        </Routes>
      </MemoryRouter>
    );

    window.scrollTo.mockClear();

    fireEvent.click(screen.getByRole('button', { name: 'go-hash' }));
    expect(window.scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'clear-hash' }));
    expect(window.scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'go-other-with-hash' }));
    expect(window.scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'go-other-page' }));
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });
});
