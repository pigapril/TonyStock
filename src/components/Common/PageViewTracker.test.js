import React from 'react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import {
  PageViewTracker,
  normalizeAnalyticsPathname,
  sanitizeAnalyticsSearch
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
    fireEvent.click(screen.getByRole('button', { name: 'Plans With ReturnTo' }));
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
        page_title: 'Sentiment Inside Out'
      },
      {
        event: 'page_view',
        page_path: '/zh-TW/market-sentiment',
        page_location: `${window.location.origin}/zh-TW/market-sentiment`,
        page_title: 'Sentiment Inside Out'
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
});
