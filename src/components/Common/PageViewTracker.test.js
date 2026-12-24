import React, { useState } from 'react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  DEFAULT_SPA_TITLE_WAIT_MS,
  PageViewTracker,
  announceAnalyticsPageTitle,
  normalizeAnalyticsPathname,
  resetAnnouncedAnalyticsPageTitles,
  sanitizeAnalyticsSearch,
  useAnalyticsPageTitle
} from './PageViewTracker';

function NavigationControls({ targets }) {
  const navigate = useNavigate();

  return (
    <div>
      {targets.map(({ label, to }) => (
        <button key={label} type="button" onClick={() => navigate(to)}>
          {label}
        </button>
      ))}
    </div>
  );
}

describe('PageViewTracker', () => {
  beforeEach(() => {
    delete window.dataLayer;
    resetAnnouncedAnalyticsPageTitles();
    document.title = 'Sentiment Inside Out';
  });

  it('queues a page_view even before GTM bootstraps dataLayer', () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/priceanalysis']}>
        <Routes>
          <Route path="*" element={<PageViewTracker />} />
        </Routes>
      </MemoryRouter>
    );

    expect(window.dataLayer).toEqual([
      {
        event: 'page_view',
        page_path: '/zh-TW/priceanalysis',
        page_location: `${window.location.origin}/zh-TW/priceanalysis`,
        page_title: 'Sentiment Inside Out'
      }
    ]);
  });

  it('uses a resolved route title for the first page_view before a protected or lazy page mounts', () => {
    document.title = 'Sentiment Inside Out - Market Sentiment Analysis';

    render(
      <React.StrictMode>
        <MemoryRouter initialEntries={['/zh-TW/watchlist']}>
          <PageViewTracker resolvedTitle="我的追蹤清單 | Sentiment Inside Out" />
        </MemoryRouter>
      </React.StrictMode>
    );

    expect(window.dataLayer).toEqual([
      {
        event: 'page_view',
        page_path: '/zh-TW/watchlist',
        page_location: `${window.location.origin}/zh-TW/watchlist`,
        page_title: '我的追蹤清單 | Sentiment Inside Out'
      }
    ]);
  });

  it('uses a resolved route title immediately on SPA navigation without waiting for the lazy page', () => {
    function ResolvedTitleTracker() {
      const { pathname } = useLocation();
      const resolvedTitle = pathname === '/zh-TW/subscription-plans'
        ? '訂閱方案 | Sentiment Inside Out'
        : '';

      return <PageViewTracker resolvedTitle={resolvedTitle} />;
    }

    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment']}>
        <ResolvedTitleTracker />
        <NavigationControls targets={[{ label: 'Plans', to: '/zh-TW/subscription-plans' }]} />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Plans' }));

    expect(window.dataLayer).toHaveLength(2);
    expect(window.dataLayer[1]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/subscription-plans',
      page_location: `${window.location.origin}/zh-TW/subscription-plans`,
      page_title: '訂閱方案 | Sentiment Inside Out'
    });
  });

  it('tracks a route revisit when an intermediate route is canceled before its title is ready', () => {
    jest.useFakeTimers();
    try {
      document.title = 'Title A';

      render(
        <MemoryRouter initialEntries={['/zh-TW/a']}>
          <PageViewTracker titleWaitMs={500} />
          <NavigationControls
            targets={[
              { label: 'Go B', to: '/zh-TW/b' },
              { label: 'Return A', to: '/zh-TW/a' }
            ]}
          />
        </MemoryRouter>
      );

      expect(window.dataLayer).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Go B' }));
      expect(window.dataLayer).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Return A' }));

      act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(window.dataLayer).toHaveLength(2);
      expect(window.dataLayer[1]).toEqual({
        event: 'page_view',
        page_path: '/zh-TW/a',
        page_location: `${window.location.origin}/zh-TW/a`,
        page_title: 'Title A'
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not emit duplicate page_view events on hash-only or query-only changes on the same normalized pathname', () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/priceanalysis']}>
        <PageViewTracker />
        <NavigationControls
          targets={[
            { label: 'Hash A', to: '/zh-TW/priceanalysis#chart' },
            { label: 'Hash B', to: '/zh-TW/priceanalysis#summary' },
            { label: 'Query AAPL', to: '/zh-TW/priceanalysis?stockCode=AAPL&years=3.5&backTestDate=2026-01-01' },
            { label: 'Query TSLA', to: '/zh-TW/priceanalysis?stockCode=TSLA&utm_source=google' },
            { label: 'Trailing Slash', to: '/zh-TW/priceanalysis/' }
          ]}
        />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Hash A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hash B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Query AAPL' }));
    fireEvent.click(screen.getByRole('button', { name: 'Query TSLA' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trailing Slash' }));

    expect(window.dataLayer).toHaveLength(1);
    expect(window.dataLayer[0]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/priceanalysis',
      page_location: `${window.location.origin}/zh-TW/priceanalysis`,
      page_title: 'Sentiment Inside Out'
    });
  });

  it('emits a new page_view when normalized pathname changes and keeps only allowlisted attribution params', () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/priceanalysis?stockCode=AAPL&utm_source=blog']}>
        <PageViewTracker />
        <NavigationControls
          targets={[
            { label: 'Same Path Query', to: '/zh-TW/priceanalysis?stockCode=TSLA' },
            {
              label: 'Plans With ReturnTo',
              to: '/zh-TW/subscription-plans?returnTo=%2Fzh-TW%2Fpriceanalysis%3FstockCode%3DAAPL&source=upgrade&UTM_CAMPAIGN=launch'
            },
            { label: 'Sentiment', to: '/zh-TW/market-sentiment/' }
          ]}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Same Path Query' }));
    announceAnalyticsPageTitle('/zh-TW/subscription-plans', 'Subscription Plans');
    fireEvent.click(screen.getByRole('button', { name: 'Plans With ReturnTo' }));
    announceAnalyticsPageTitle('/zh-TW/market-sentiment', 'Market Sentiment');
    fireEvent.click(screen.getByRole('button', { name: 'Sentiment' }));

    expect(window.dataLayer).toEqual([
      {
        event: 'page_view',
        page_path: '/zh-TW/priceanalysis',
        page_location: `${window.location.origin}/zh-TW/priceanalysis?utm_source=blog`,
        page_title: 'Sentiment Inside Out'
      },
      {
        event: 'page_view',
        page_path: '/zh-TW/subscription-plans',
        page_location: `${window.location.origin}/zh-TW/subscription-plans?utm_campaign=launch`,
        page_title: 'Subscription Plans'
      },
      {
        event: 'page_view',
        page_path: '/zh-TW/market-sentiment',
        page_location: `${window.location.origin}/zh-TW/market-sentiment`,
        page_title: 'Market Sentiment'
      }
    ]);
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/AAPL|TSLA|returnTo|upgrade/);
  });

  it('preserves explicit marketing attribution params with canonical lowercase keys and duplicate values while stripping all other params', () => {
    const query = [
      'UTM_SOURCE=newsletter',
      'utm_source=partner',
      'utm_medium=email',
      'Utm_Campaign=spring_2026',
      'utm_term=sentiment',
      'utm_content=cta_top',
      'UTM_ID=cmp-42',
      'GCLID=g-123',
      'fbclid=fb-456',
      'stockCode=NVDA',
      'years=5',
      'backTestDate=2025-12-31',
      'returnTo=%2Fzh-TW%2Fpriceanalysis%3FstockCode%3DNVDA',
      'source=price_analysis',
      'email=private@example.com',
      'token=secret-token',
      'orderId=ORD-99',
      'redemptionCode=PROMO50',
      'extra=untrusted'
    ].join('&');

    render(
      <MemoryRouter initialEntries={[`/zh-TW/priceanalysis/?${query}`]}>
        <PageViewTracker />
      </MemoryRouter>
    );

    expect(window.dataLayer).toEqual([
      {
        event: 'page_view',
        page_path: '/zh-TW/priceanalysis',
        page_location: `${window.location.origin}/zh-TW/priceanalysis?utm_source=newsletter&utm_source=partner&utm_medium=email&utm_campaign=spring_2026&utm_term=sentiment&utm_content=cta_top&utm_id=cmp-42&gclid=g-123&fbclid=fb-456`,
        page_title: 'Sentiment Inside Out'
      }
    ]);
    expect(JSON.stringify(window.dataLayer)).not.toMatch(
      /NVDA|years|backTestDate|returnTo|price_analysis|private@example\.com|secret-token|ORD-99|PROMO50|untrusted/
    );
  });

  it.each([
    ['/zh-TW/priceanalysis/', '/zh-TW/priceanalysis', '/zh-TW/priceanalysis'],
    ['/zh-TW/', '/zh-TW', '/zh-TW'],
    ['/', '/', '/'],
    ['/zh-TW/priceanalysis/?stockCode=AAPL&years=3.5', '/zh-TW/priceanalysis', '/zh-TW/priceanalysis'],
    ['/zh-TW/priceanalysis/?stockCode=AAPL&utm_source=google', '/zh-TW/priceanalysis', '/zh-TW/priceanalysis?utm_source=google']
  ])('normalizes trailing slash for analytics reporting without mutating browser URL (%s)', (initialEntry, expectedPath, expectedLocationSuffix) => {
    const originalHref = window.location.href;

    render(
      <MemoryRouter initialEntries={[initialEntry]}>
        <PageViewTracker />
      </MemoryRouter>
    );

    expect(window.dataLayer).toEqual([
      {
        event: 'page_view',
        page_path: expectedPath,
        page_location: `${window.location.origin}${expectedLocationSuffix}`,
        page_title: 'Sentiment Inside Out'
      }
    ]);
    expect(window.location.href).toBe(originalHref);
  });

  it('normalizes root, trailing slashes, and marketing search helpers cleanly', () => {
    expect(normalizeAnalyticsPathname('/')).toBe('/');
    expect(normalizeAnalyticsPathname('///')).toBe('/');
    expect(normalizeAnalyticsPathname('/en/about///')).toBe('/en/about');
    expect(sanitizeAnalyticsSearch('?stockCode=SPY&email=a@b.com')).toBe('');
    expect(sanitizeAnalyticsSearch('?GCLID=1&gclid=2&token=abc')).toBe('?gclid=1&gclid=2');
  });

  it.each([
    ['/zh-TW/payment/card-trial/result?merchantTradeNo=private&status=success&utm_source=google&gclid=g1', '/zh-TW/payment/card-trial/result'],
    ['/zh-TW/payment?merchantTradeNo=private&token=secret&fbclid=fb1', '/zh-TW/payment'],
    ['/zh-TW/payment/?merchantTradeNo=private&utm_campaign=paid#done', '/zh-TW/payment'],
    ['/zh-TW/payment/free-trial?returnTo=%2Fzh-TW%2Fpriceanalysis%3FstockCode%3DAAPL&source=home&utm_source=ads', '/zh-TW/payment/free-trial'],
    ['/payment/result/?rtnCode=1&merchantTradeNo=private&orderId=ORD1&redemptionCode=SAVE', '/payment/result']
  ])('clears all query parameters and fragments from payment page views (%s)', (initialEntry, expectedPath) => {
    render(<MemoryRouter initialEntries={[initialEntry]}><PageViewTracker /></MemoryRouter>);

    expect(window.dataLayer[0]).toEqual({
      event: 'page_view',
      page_path: expectedPath,
      page_location: `${window.location.origin}${expectedPath}`,
      page_title: 'Sentiment Inside Out'
    });
    expect(window.dataLayer[0].page_location).not.toMatch(/[?#]/);
    expect(JSON.stringify(window.dataLayer)).not.toMatch(
      /private|secret|utm_source|gclid|fbclid|utm_campaign|AAPL|ORD1|SAVE/
    );
  });

  it('preserves allowlisted marketing query parameters on routes whose slug merely contains payment', () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/articles/payment-guide?utm_source=newsletter&stockCode=AAPL&token=secret']}>
        <PageViewTracker />
      </MemoryRouter>
    );

    expect(window.dataLayer[0]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/articles/payment-guide',
      page_location: `${window.location.origin}/zh-TW/articles/payment-guide?utm_source=newsletter`,
      page_title: 'Sentiment Inside Out'
    });
    expect(JSON.stringify(window.dataLayer)).not.toMatch(/AAPL|secret/);
  });

  it('waits for async useAnalyticsPageTitle across lazy SPA routes even if document.title is unchanged', async () => {
    document.title = '美股恐懼貪婪指數｜整合 8 項指標的市場情緒分析 | Sentiment Inside Out';

    function DelayedTitleRoute({ title, ready }) {
      useAnalyticsPageTitle(ready ? title : '');
      return null;
    }

    function Harness() {
      const [momentumReady, setMomentumReady] = useState(false);
      const [plansReady, setPlansReady] = useState(false);
      return (
        <>
          <PageViewTracker titleWaitMs={5000} />
          <NavigationControls
            targets={[
              { label: 'Momentum', to: '/zh-TW/momentum' },
              { label: 'Plans', to: '/zh-TW/subscription-plans' }
            ]}
          />
          <button type="button" onClick={() => setMomentumReady(true)}>Mount Momentum</button>
          <button type="button" onClick={() => setPlansReady(true)}>Mount Plans</button>
          <Routes>
            <Route
              path="/zh-TW/market-sentiment"
              element={<DelayedTitleRoute title="美股恐懼貪婪指數｜整合 8 項指標的市場情緒分析 | Sentiment Inside Out" ready />}
            />
            <Route
              path="/zh-TW/momentum"
              element={<DelayedTitleRoute title="市場動能儀表板｜ETF 排名與強勢分類 | Sentiment Inside Out" ready={momentumReady} />}
            />
            <Route
              path="/zh-TW/subscription-plans"
              element={<DelayedTitleRoute title="訂閱方案 | Sentiment Inside Out" ready={plansReady} />}
            />
          </Routes>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment?utm_source=redaction_verify']}>
        <Harness />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);
    expect(window.dataLayer[0]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/market-sentiment',
      page_location: `${window.location.origin}/zh-TW/market-sentiment?utm_source=redaction_verify`,
      page_title: '美股恐懼貪婪指數｜整合 8 項指標的市場情緒分析 | Sentiment Inside Out'
    });

    fireEvent.click(screen.getByRole('button', { name: 'Momentum' }));
    expect(window.dataLayer).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Mount Momentum' }));
    expect(window.dataLayer).toHaveLength(2);
    expect(window.dataLayer[1]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/momentum',
      page_location: `${window.location.origin}/zh-TW/momentum`,
      page_title: '市場動能儀表板｜ETF 排名與強勢分類 | Sentiment Inside Out'
    });

    fireEvent.click(screen.getByRole('button', { name: 'Plans' }));
    expect(window.dataLayer).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Mount Plans' }));
    expect(window.dataLayer).toHaveLength(3);
    expect(window.dataLayer[2]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/subscription-plans',
      page_location: `${window.location.origin}/zh-TW/subscription-plans`,
      page_title: '訂閱方案 | Sentiment Inside Out'
    });
  });

  it('does not suffer from the 1-page domino lag when previous route updated document.title after initial emit', async () => {
    document.title = 'Default Shell Title';

    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment']}>
        <PageViewTracker titleWaitMs={5000} />
        <NavigationControls targets={[{ label: 'Momentum', to: '/zh-TW/momentum' }]} />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);
    expect(window.dataLayer[0].page_title).toBe('Default Shell Title');

    // Simulate Helmet finishing the initial route's title update after initial page_view already fired.
    document.title = 'Market Sentiment Late Title';

    // Navigating to /zh-TW/momentum must wait for Momentum's own title rather than immediately emitting Market Sentiment's.
    fireEvent.click(screen.getByRole('button', { name: 'Momentum' }));
    expect(window.dataLayer).toHaveLength(1);

    announceAnalyticsPageTitle('/zh-TW/momentum', 'Momentum Dashboard');
    expect(window.dataLayer).toHaveLength(2);
    expect(window.dataLayer[1]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/momentum',
      page_location: `${window.location.origin}/zh-TW/momentum`,
      page_title: 'Momentum Dashboard'
    });
  });

  it('emits immediately when revisiting a previously announced route', () => {
    announceAnalyticsPageTitle('/zh-TW/market-sentiment', 'Market Sentiment');
    announceAnalyticsPageTitle('/zh-TW/momentum', 'Momentum Dashboard');

    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment']}>
        <PageViewTracker />
        <NavigationControls targets={[{ label: 'Momentum', to: '/zh-TW/momentum' }]} />
      </MemoryRouter>
    );

    document.title = 'Market Sentiment';
    fireEvent.click(screen.getByRole('button', { name: 'Momentum' }));

    expect(window.dataLayer).toHaveLength(2);
    expect(window.dataLayer[1]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/momentum',
      page_location: `${window.location.origin}/zh-TW/momentum`,
      page_title: 'Momentum Dashboard'
    });
  });

  it('waits for async document.title MutationObserver update when route does not use useAnalyticsPageTitle', async () => {
    document.title = 'Market Sentiment';

    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment']}>
        <PageViewTracker />
        <NavigationControls targets={[{ label: 'Momentum', to: '/zh-TW/momentum' }]} />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Momentum' }));
    expect(window.dataLayer).toHaveLength(1);

    document.title = 'Momentum Dashboard';

    await waitFor(() => {
      expect(window.dataLayer).toHaveLength(2);
    });
    expect(window.dataLayer[1]).toEqual({
      event: 'page_view',
      page_path: '/zh-TW/momentum',
      page_location: `${window.location.origin}/zh-TW/momentum`,
      page_title: 'Momentum Dashboard'
    });
  });

  it('falls back after titleWaitMs when destination route keeps the same document.title', () => {
    jest.useFakeTimers();
    try {
      document.title = 'Shared Title';

      render(
        <MemoryRouter initialEntries={['/zh-TW/about']}>
          <PageViewTracker />
          <NavigationControls targets={[{ label: 'Legal', to: '/zh-TW/legal' }]} />
        </MemoryRouter>
      );

      expect(window.dataLayer).toHaveLength(1);

      fireEvent.click(screen.getByRole('button', { name: 'Legal' }));
      expect(window.dataLayer).toHaveLength(1);

      act(() => {
        jest.advanceTimersByTime(DEFAULT_SPA_TITLE_WAIT_MS - 1);
      });
      expect(window.dataLayer).toHaveLength(1);

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(window.dataLayer).toHaveLength(2);
      expect(window.dataLayer[1]).toEqual({
        event: 'page_view',
        page_path: '/zh-TW/legal',
        page_location: `${window.location.origin}/zh-TW/legal`,
        page_title: 'Shared Title'
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels stale pending page_view emission on rapid route changes', async () => {
    document.title = 'Title A';

    render(
      <MemoryRouter initialEntries={['/zh-TW/a']}>
        <PageViewTracker titleWaitMs={500} />
        <NavigationControls
          targets={[
            { label: 'Go B', to: '/zh-TW/b' },
            { label: 'Go C', to: '/zh-TW/c' }
          ]}
        />
      </MemoryRouter>
    );

    expect(window.dataLayer).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Go B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Go C' }));
    announceAnalyticsPageTitle('/zh-TW/c', 'Title C');

    expect(window.dataLayer.map((entry) => [entry.page_path, entry.page_title])).toEqual([
      ['/zh-TW/a', 'Title A'],
      ['/zh-TW/c', 'Title C']
    ]);
  });
});
