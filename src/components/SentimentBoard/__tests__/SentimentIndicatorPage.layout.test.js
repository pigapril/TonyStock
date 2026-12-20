/* eslint-disable testing-library/no-node-access, testing-library/no-container -- 比對載入前後的 DOM 節點與欄位預留，需要直接檢查版面容器。 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import SentimentIndicatorPage from '../SentimentIndicatorPage';
import apiClient from '../../../api/apiClient';

let mockLanguage = 'en';
let mockAuthUser = null;
const mockNavigate = jest.fn();
const mockOpenDialog = jest.fn();
const mockFetchFreeTrialEligibility = jest.fn();
const mockTrackProductEvent = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate
}));
jest.mock('../../../api/apiClient', () => ({ get: jest.fn() }));
let mockLastPageContainerProps = null;
jest.mock('../../PageContainer/PageContainer', () => ({ children, ...props }) => {
  mockLastPageContainerProps = props;
  return <div>{children}</div>;
});
jest.mock('../../Auth/useAuth', () => ({
  useAuth: () => ({ user: mockAuthUser })
}));
jest.mock('../../Common/Dialog/useDialog', () => ({
  useDialog: () => ({ dialog: { isOpen: false, type: null }, openDialog: mockOpenDialog })
}));
jest.mock('../../../services/freeTrialService', () => ({
  fetchFreeTrialEligibility: (...args) => mockFetchFreeTrialEligibility(...args)
}));
jest.mock('../../../utils/freeTrialRollout', () => ({
  canSeeFreeTrial: (email) => Boolean(email)
}));
jest.mock('../../../utils/productAnalytics', () => ({
  trackProductEvent: (...args) => mockTrackProductEvent(...args)
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, options = {}) => {
      const strings = mockLanguage === 'en'
        ? require('../../../locales/en/translation.json')
        : require('../../../locales/zh-TW/translation.json');
      const value = key.split('.').reduce((acc, part) => acc?.[part], strings);
      if (typeof value === 'string') {
        return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token) => (
          options[token] !== undefined ? String(options[token]) : `{{${token}}}`
        ));
      }
      return value !== undefined ? value : (options.defaultValue || key);
    }
  })
}));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const response = (item, userPlan = 'free') => ({ data: { data: { userPlan, groups: [{ items: item ? [item] : [] }] } } });
const bofaReading = {
  id: 'bofa-bull-bear', value: 8.8, date: '2026-10-02', publisher: 'Synthetic Research',
  scale: { min: 0, max: 10 },
  components: { hf_positioning: 0, equity_flows: 0.82 }
};
const renderPage = (slug = 'bofa-bull-bear', suffix = '') => render(
  <MemoryRouter initialEntries={[`/${mockLanguage}/sentiment-indicators/${slug}${suffix}`]}
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Link to={`/${mockLanguage}/sentiment-indicators/cnn-fear-greed`}>Next indicator</Link>
    <Routes><Route path="/:lang/sentiment-indicators/:slug" element={<SentimentIndicatorPage />} /></Routes>
  </MemoryRouter>
);

beforeEach(() => {
  mockLanguage = 'en';
  mockAuthUser = null;
  mockLastPageContainerProps = null;
  apiClient.get.mockReset();
  mockNavigate.mockReset();
  mockOpenDialog.mockReset();
  mockFetchFreeTrialEligibility.mockReset();
  mockTrackProductEvent.mockReset();
});

it.each(['en', 'zh-TW'])('keeps the reading card and component slots mounted while loading (%s)', async language => {
  mockLanguage = language;
  const request = deferred();
  apiClient.get.mockReturnValue(request.promise);
  const { container } = renderPage();
  const card = container.querySelector('.indicator-page__current');
  expect(card).not.toBeNull();
  expect(card).toHaveAttribute('aria-busy', 'true');
  const slots = [...container.querySelectorAll('.indicator-page__componentLive')];
  expect(slots).toHaveLength(6);
  expect(slots.every(slot => slot.textContent === '—')).toBe(true);

  await act(async () => request.resolve(response(bofaReading)));
  expect(container.querySelector('.indicator-page__current')).toBe(card);
  expect(card).toHaveAttribute('aria-busy', 'false');
  expect(card).toHaveTextContent('8.8');
  expect(card).toHaveTextContent('2026-10-02');
  expect([...container.querySelectorAll('.indicator-page__componentLive')]).toEqual(slots);
  expect(slots[0]).toHaveTextContent('0%');
  expect(slots[1]).toHaveTextContent('82%');
});

it.each(['empty', 'null', 'error'])('retains the card and explanation when the API returns %s', async scenario => {
  const request = deferred();
  apiClient.get.mockReturnValue(request.promise);
  const { container } = renderPage();
  const card = container.querySelector('.indicator-page__current');
  expect(card).not.toBeNull();
  await act(async () => {
    if (scenario === 'error') request.reject(new Error('Synthetic offline response'));
    else request.resolve(response(scenario === 'null' ? { ...bofaReading, value: null } : null));
  });
  expect(container.querySelector('.indicator-page__current')).toBe(card);
  expect(card).toHaveAttribute('aria-busy', 'false');
  expect(card.querySelector('.indicator-page__currentValue')).toHaveTextContent('—');
  expect(card.querySelector('.indicator-page__currentMeta')).toHaveTextContent('No data');
  expect(screen.getByRole('heading', { name: 'What is the BofA Bull & Bear Indicator?', exact: true })).toBeInTheDocument();
});

it('does not show the previous indicator while the next request is pending', async () => {
  const next = deferred();
  apiClient.get.mockResolvedValueOnce(response(bofaReading)).mockReturnValueOnce(next.promise);
  const { container } = renderPage();
  await screen.findByText('8.8');
  act(() => screen.getByRole('link', { name: 'Next indicator' }).click());
  await waitFor(() => expect(apiClient.get).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('8.8')).not.toBeInTheDocument();
  expect(container.querySelector('.indicator-page__current')).toHaveAttribute('aria-busy', 'true');
  await act(async () => next.resolve(response({ id: 'cnn-fear-greed', value: 25, date: '2026-10-03' })));
  expect(container.querySelector('.indicator-page__currentValue')).toHaveTextContent('25');
});

it('ignores an old request that finishes after navigating to another indicator', async () => {
  const old = deferred();
  const next = deferred();
  apiClient.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
  const { container } = renderPage();
  act(() => screen.getByRole('link', { name: 'Next indicator' }).click());
  await act(async () => old.resolve(response(bofaReading)));
  expect(screen.queryByText('8.8')).not.toBeInTheDocument();
  await act(async () => next.resolve(response({ id: 'cnn-fear-greed', value: 25, date: '2026-10-03' })));
  expect(container.querySelector('.indicator-page__currentValue')).toHaveTextContent('25');
});

it('does not reserve a current-reading card on a page with no live reading', () => {
  const { container } = renderPage('taiwan-fear-greed');
  expect(container.querySelector('.indicator-page__current')).not.toBeInTheDocument();
  expect(apiClient.get).not.toHaveBeenCalled();
});

it.each(['bofa-bull-bear', 'cnn-fear-greed'])('only adds the SIO history entry and bridge card to the BofA article (%s)', async slug => {
  apiClient.get.mockReturnValue(new Promise(() => {}));
  renderPage(slug);
  const bridge = screen.queryByRole('heading', { name: 'BofA updates once a week. Track US sentiment every trading day.' });
  if (slug === 'bofa-bull-bear') {
    await screen.findByRole('region', { name: '2020 and 2022: SIO showed extreme fear near market bottoms' });
    expect(bridge).toBeInTheDocument();
  } else {
    expect(screen.queryByRole('region', { name: '2020 and 2022: SIO showed extreme fear near market bottoms' })).not.toBeInTheDocument();
    expect(bridge).not.toBeInTheDocument();
  }
});

it('keeps the BofA history anchor available but defers its chart until it approaches the viewport', async () => {
  const originalObserver = global.IntersectionObserver;
  let notifyObserver;
  const observer = { observe: jest.fn(), disconnect: jest.fn() };
  global.IntersectionObserver = jest.fn(callback => {
    notifyObserver = callback;
    return observer;
  });
  apiClient.get.mockReturnValue(new Promise(() => {}));

  try {
    renderPage();
    expect(document.getElementById('sio-history-examples')).toBeInTheDocument();
    expect(screen.queryByRole('region', {
      name: '2020 and 2022: SIO showed extreme fear near market bottoms'
    })).not.toBeInTheDocument();

    await act(async () => notifyObserver([{ isIntersecting: true }]));
    expect(await screen.findByRole('region', {
      name: '2020 and 2022: SIO showed extreme fear near market bottoms'
    })).toBeInTheDocument();
    expect(observer.disconnect).toHaveBeenCalled();
  } finally {
    global.IntersectionObserver = originalObserver;
  }
});

it('uses only the plan-aware sentiment board endpoint for a delayed indicator and offers a clickable Pro CTA', async () => {
  apiClient.get.mockResolvedValue(response({ id: 'vix-ma50', value: 18.2, date: '2026-09-19', publisher: 'CBOE', delayed: true }));
  const { container } = renderPage('vix-ma50');

  expect(await screen.findByText('18.2')).toBeInTheDocument();
  expect(screen.getByText('Historical reading (free plan through 2026-09-19)')).toBeInTheDocument();
  expect(screen.getByText('60d delay')).toBeInTheDocument();
  expect(container.querySelector('.indicator-page__current')).toHaveClass('indicator-page__current--delayed');
  expect(container.querySelector('.indicator-page__currentMeta')).toHaveTextContent('2026-09-19 · CBOE');
  expect(container.querySelector('.indicator-page__currentMeta')).not.toHaveTextContent(
    require('../../../locales/en/translation.json').sentimentBoard.delayedTag
  );

  const ctaButton = screen.getByRole('button', { name: /Try Pro free for today’s latest/ });
  fireEvent.click(ctaButton);
  expect(mockOpenDialog).toHaveBeenCalledWith('auth', expect.objectContaining({
    source: 'indicator_explainer_vix-ma50',
    variant: 'proTrial'
  }));
  expect(screen.getByText(require('../../../locales/en/translation.json').sentimentIndicatorPages.vixMa50.howToRead)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'How should you read it?' })).toBeInTheDocument();
  expect(container.querySelector('.indicator-page__bands')).not.toBeInTheDocument();
  expect(apiClient.get.mock.calls.map(([url]) => url)).toEqual(['/api/sentiment-board']);
  expect(apiClient.get.mock.calls.some(([url]) => /indicator-history|tw-indicator-history/.test(url))).toBe(false);
});

it('supports switching between US and Taiwan readings on market-fear-breadth via ?market=tw', async () => {
  mockLanguage = 'zh-TW';
  apiClient.get.mockResolvedValue({
    data: {
      data: {
        userPlan: 'free',
        groups: [{
          items: [
            { id: 'market-fear-breadth-us', value: 32.1, date: '2026-12-18', publisher: 'Sentiment Inside Out', delayed: false },
            { id: 'market-fear-breadth-tw', value: 2.6, date: '2026-12-18', publisher: 'Sentiment Inside Out', delayed: false }
          ]
        }]
      }
    }
  });

  renderPage('market-fear-breadth', '?market=tw');
  expect(await screen.findByText('2.6')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '台股' })).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(screen.getByRole('button', { name: '美股' }));
  expect(mockNavigate).toHaveBeenCalledWith(
    { pathname: '/zh-TW/sentiment-indicators/market-fear-breadth', search: '?market=us' },
    { replace: true }
  );
});

it('localizes CNN component ratings and Taiwan publisher names', async () => {
  mockLanguage = 'zh-TW';
  apiClient.get.mockResolvedValueOnce(response({
    id: 'cnn-fear-greed',
    value: 40.4,
    date: '2026-12-18',
    publisher: 'CNN',
    components: {
      market_momentum_sp125: { score: 30, rating: 'fear' }
    }
  }));
  const view = renderPage('cnn-fear-greed');
  expect(await screen.findByText('30 · 恐懼')).toBeInTheDocument();
  view.unmount();

  mockLanguage = 'en';
  apiClient.get.mockResolvedValueOnce(response({
    id: 'tw-vix',
    value: 19.2,
    date: '2026-12-18',
    publisher: '臺灣期貨交易所',
    delayed: false
  }));
  renderPage('tw-vix');
  expect(await screen.findByText('2026-12-18 · TAIFEX')).toBeInTheDocument();
});

it('converts decimal return spreads into percentage display units without changing the API value', async () => {
  apiClient.get.mockResolvedValue(response({ id: 'safe-haven-demand', value: 0.025, date: '2026-11-19' }));
  renderPage('safe-haven-demand');

  expect(await screen.findByText('2.5')).toBeInTheDocument();
  expect(screen.getByText('%')).toBeInTheDocument();
  expect(apiClient.get.mock.calls.map(([url]) => url)).toEqual(['/api/sentiment-board']);
});

it.each([
  [8.8, 'Extreme bullish · Sell zone', /BofA is elevated right now/],
  [1.5, 'Extreme bearish · Buy zone', /BofA is depressed right now/],
  [5.0, 'Neutral zone', /Inside BofA’s 2–8 neutral zone/]
])('renders BofA zone badge, sentiment meter, and regime copy for value %s', async (value, zoneLabel, regimePattern) => {
  apiClient.get.mockResolvedValue(response({ ...bofaReading, value }));
  const { container } = renderPage();

  expect(await screen.findByText(zoneLabel)).toBeInTheDocument();
  expect(screen.getByText(regimePattern)).toBeInTheDocument();
  expect(container.querySelector('.indicator-page__meter')).toBeInTheDocument();
  expect(container.querySelectorAll('.indicator-page__componentBar')).toHaveLength(2);
});

it('routes guest and signed-in eligible users from BofA bridge trial CTA and hides trial CTA for Pro', async () => {
  apiClient.get.mockResolvedValue(response(bofaReading, 'free'));
  const view = renderPage();

  const historyLinks = await screen.findAllByRole('link', { name: /Explore SIO historical chart/ });
  expect(historyLinks.length).toBeGreaterThanOrEqual(1);
  historyLinks.forEach((link) => {
    expect(link).toHaveAttribute('href', '/en/market-sentiment?view=history');
  });

  const trialButton = screen.getByRole('button', { name: 'Unlock today’s score · 14-day free trial' });
  fireEvent.click(trialButton);
  expect(mockTrackProductEvent).toHaveBeenCalledWith('bofa_cta_clicked', {
    action: 'start_free_trial',
    placement: 'bofa_explainer_hero',
    source: 'bofa_explainer_hero'
  });
  expect(mockOpenDialog).toHaveBeenCalledWith('auth', expect.objectContaining({
    source: 'bofa_explainer_hero'
  }));

  view.unmount();

  mockAuthUser = { id: 'u1', email: 'user@example.com', plan: 'free' };
  mockFetchFreeTrialEligibility.mockResolvedValue({ eligible: true });
  apiClient.get.mockResolvedValue(response(bofaReading, 'free'));
  const signedInView = renderPage();
  await screen.findByText('8.8');
  await waitFor(() => expect(mockFetchFreeTrialEligibility).toHaveBeenCalledTimes(1));
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole('button', { name: 'Unlock today’s score · 14-day free trial' }));
  expect(mockNavigate).toHaveBeenCalledWith(
    '/en/payment/free-trial?returnTo=%2Fen%2Fmarket-sentiment&source=bofa_explainer_hero'
  );
  signedInView.unmount();

  mockAuthUser = { id: 'u2', email: 'pro@example.com', plan: 'pro' };
  apiClient.get.mockResolvedValue(response(bofaReading, 'pro'));
  renderPage();
  expect(await screen.findByRole('link', { name: /Open today’s US market sentiment/ })).toHaveAttribute(
    'href',
    '/en/market-sentiment'
  );
  expect(screen.queryByRole('button', { name: /free trial/i })).not.toBeInTheDocument();
});

it('renders related sentiment indicators and does not fetch trial eligibility on non-BofA pages', async () => {
  apiClient.get.mockResolvedValue(response(bofaReading));
  renderPage('bofa-bull-bear');
  expect(await screen.findByRole('link', { name: /Open Sentiment Indicator Board & divergences/ })).toHaveAttribute(
    'href',
    '/en/sentiment-indicators'
  );
  fireEvent.click(screen.getByRole('link', { name: /CNN Fear & Greed/ }));
  expect(mockTrackProductEvent).toHaveBeenCalledWith('bofa_cta_clicked', {
    action: 'open_related_indicator',
    placement: 'related_section',
    source: 'cnn-fear-greed'
  });

  mockAuthUser = { id: 'u1', email: 'user@example.com', plan: 'free' };
  apiClient.get.mockResolvedValue(response({ id: 'vix-ma50', value: 18.2, date: '2026-09-19' }));
  renderPage('vix-ma50');
  await screen.findByText('18.2');
  expect(mockFetchFreeTrialEligibility).not.toHaveBeenCalled();
});

it('renders BofA section TOC with valid targets, full brand name, and history-section bridge link', async () => {
  apiClient.get.mockResolvedValue(response(bofaReading));
  const base = document.createElement('base');
  base.href = '/';
  document.head.appendChild(base);

  try {
    renderPage('bofa-bull-bear', '?source=search');
    expect(await screen.findByText(/The Sentiment Inside Out \(SIO\) US Fear & Greed Index/)).toBeInTheDocument();

    const toc = screen.getByRole('navigation', { name: 'Page sections' });
    const links = [...toc.querySelectorAll('a')];
    expect(links).toHaveLength(5);
    links.forEach((link) => {
      const url = new URL(link.href);
      expect(url.pathname).toBe('/en/sentiment-indicators/bofa-bull-bear');
      expect(url.search).toBe('?source=search');
      expect(document.getElementById(url.hash.slice(1))).toBeInTheDocument();
    });

    fireEvent.click(links[0]);
    expect(mockTrackProductEvent).toHaveBeenCalledWith('bofa_cta_clicked', {
      action: 'toc_jump',
      placement: 'toc',
      source: 'bofa-reading'
    });

    const historyBridgeLink = screen.getByRole('link', { name: /Open SIO US sentiment historical chart/ });
    expect(historyBridgeLink).toHaveAttribute('href', '/en/market-sentiment?view=history');
  } finally {
    base.remove();
  }
});

it.each([
  [20, 'Extreme Fear'],
  [30, 'Fear'],
  [50, 'Neutral'],
  [65, 'Greed'],
  [80, 'Extreme Greed'],
])('renders CNN zone badge for value %s (%s)', async (value, expectedLabel) => {
  apiClient.get.mockResolvedValue(response({ id: 'cnn-fear-greed', value, date: '2026-12-18', publisher: 'CNN' }));
  renderPage('cnn-fear-greed');

  expect(await screen.findByText(expectedLabel)).toBeInTheDocument();
});

it('renders CNN TOC, 5 component topic-cluster links, historical milestones, FAQ, related cards, and structured JSON-LD', async () => {
  apiClient.get.mockResolvedValue(response({ id: 'cnn-fear-greed', value: 42, date: '2026-12-18', publisher: 'CNN' }));
  const base = document.createElement('base');
  base.href = '/';
  document.head.appendChild(base);

  try {
    renderPage('cnn-fear-greed');
    await screen.findByText('42');

    const toc = screen.getByRole('navigation', { name: 'Page sections' });
    const tocLinks = [...toc.querySelectorAll('a')];
    expect(tocLinks).toHaveLength(6);
    tocLinks.forEach((link) => {
      const url = new URL(link.href);
      expect(document.getElementById(url.hash.slice(1))).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /Market Momentum/ })).toHaveAttribute('href', '/en/sentiment-indicators/market-momentum/');
    expect(screen.getByRole('link', { name: /Put\/Call Options/ })).toHaveAttribute('href', '/en/sentiment-indicators/cboe-put-call-ratio/');
    expect(screen.getByRole('link', { name: /Market Volatility/ })).toHaveAttribute('href', '/en/sentiment-indicators/vix-ma50/');
    expect(screen.getByRole('link', { name: /Junk Bond Demand/ })).toHaveAttribute('href', '/en/sentiment-indicators/junk-bond-spread/');
    expect(screen.getByRole('link', { name: /Safe Haven Demand/ })).toHaveAttribute('href', '/en/sentiment-indicators/safe-haven-demand/');

    expect(screen.getByText('2025-04-08 · 2.9')).toBeInTheDocument();
    expect(screen.getByText('2023-12-19 · 83.0')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'CNN Fear & Greed Index FAQ' })).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Open Sentiment Indicator Board & divergences/ })).toHaveAttribute('href', '/en/sentiment-indicators/');
    expect(screen.getByRole('link', { name: /BofA Bull & Bear/ })).toHaveAttribute('href', '/en/sentiment-indicators/bofa-bull-bear/');
    expect(screen.getByRole('link', { name: /VIX 50-Day Moving Average/ })).toHaveAttribute('href', '/en/sentiment-indicators/vix-ma50/');
    expect(screen.getByRole('link', { name: /Taiwan Fear & Greed/ })).toHaveAttribute('href', '/en/sentiment-indicators/taiwan-fear-greed/');

    const graphTypes = (mockLastPageContainerProps?.jsonLd?.['@graph'] || []).map((node) => node['@type']);
    expect(graphTypes).toEqual(['BreadcrumbList', 'Article', 'FAQPage']);
    expect(mockFetchFreeTrialEligibility).not.toHaveBeenCalled();
  } finally {
    base.remove();
  }
});
