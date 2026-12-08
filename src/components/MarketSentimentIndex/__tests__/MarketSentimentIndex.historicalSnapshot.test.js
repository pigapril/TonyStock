import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';

import i18n from '../../../i18n';
import { getIntlLocale } from '../../../locales/localeConfig';
import { DialogProvider } from '../../Common/Dialog/DialogContext';
import MarketSentimentIndex from '../MarketSentimentIndex';
import { TW_MARKET_SENTIMENT_CONFIG } from '../marketConfigs';
import { MARKET_SENTIMENT_TOUR_STORAGE_KEY } from '../tourStorageKey';

const mockNavigate = jest.fn();
const mockToastApi = {
  showToast: jest.fn(),
  toast: null,
  hideToast: jest.fn()
};
const mockAdContext = {
  requestAdDisplay: jest.fn()
};
const mockAuthState = {
  user: { id: 'u-pro', plan: 'pro', email: 'pro@example.com' },
  loading: false,
  checkAuthStatus: jest.fn()
};

let capturedLineProps = null;

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate
}));

jest.mock('react-chartjs-2', () => ({
  Line: require('react').forwardRef((props, ref) => {
    capturedLineProps = props;
    return <div ref={ref} data-testid="mock-history-line-chart" />;
  })
}));

jest.mock('../../PageContainer/PageContainer', () => ({
  __esModule: true,
  default: ({ children }) => <div data-testid="page-container">{children}</div>
}));

jest.mock('../../Common/Dialog/FeatureUpgradeDialog', () => ({
  FeatureUpgradeDialog: ({ isOpen }) => (isOpen ? <div data-testid="upgrade-dialog" /> : null)
}));

jest.mock('../../Watchlist/hooks/useToastManager', () => ({
  useToastManager: () => mockToastApi
}));

jest.mock('../../Common/InterstitialAdModal/AdContext', () => ({
  useAdContext: () => mockAdContext
}));

jest.mock('../../Auth/useAuth', () => ({
  useAuth: () => mockAuthState
}));

jest.mock('../../../utils/enhancedApiClient', () => ({
  get: jest.fn()
}));

jest.mock('../../../services/freeTrialService', () => ({
  fetchFreeTrialEligibility: jest.fn().mockResolvedValue({ eligible: false })
}));

jest.mock('../MarketSentimentGauge', () => () => <div data-testid="market-sentiment-gauge" />);
jest.mock('../MarketSentimentDescriptionSection', () => ({
  __esModule: true,
  default: () => <div data-testid="market-sentiment-description" />
}));
jest.mock('../../IndicatorItem/IndicatorItem', () => ({
  __esModule: true,
  default: () => <div data-testid="indicator-item" />
}));

const mockEnhancedApiClient = require('../../../utils/enhancedApiClient');

const TestWrapper = ({ children }) => (
  <MemoryRouter>
    <I18nextProvider i18n={i18n}>
      <DialogProvider>{children}</DialogProvider>
    </I18nextProvider>
  </MemoryRouter>
);

const proSummaryPayload = {
  totalScore: 68,
  compositeScoreLastUpdate: '2026-03-31',
  indicators: {
    'VIX MA50': { percentileRank: 70, value: 14.2, weight: 2 },
    'AAII Bull-Bear Spread': { percentileRank: 60, value: 10.5, weight: 2 }
  }
};

const freeSummaryPayload = {
  ...proSummaryPayload,
  totalScore: 45,
  isRestricted: true,
  restrictionCutoffDate: '2026-01-31',
  indicators: {
    'VIX MA50': { percentileRank: 45, value: 20.1, weight: 2 },
    'AAII Bull-Bear Spread': { percentileRank: 50, value: 2.0, weight: 2 }
  }
};

const historyListPayload = [
  { date: '2025-12-26', compositeScore: 22, spyClose: 575 },
  { date: '2026-03-20', compositeScore: 61, spyClose: 590 }
];

const formatTestDate = (date) => new Date(date).toLocaleDateString(getIntlLocale(i18n.language), {
  year: 'numeric',
  month: 'short',
  day: 'numeric'
});

function createMockChart(points) {
  return {
    chartArea: { left: 0, right: 500, top: 0, bottom: 200 },
    data: {
      datasets: [
        { data: points.map((p) => ({ x: new Date(p.date), y: p.compositeScore })) }
      ]
    },
    scales: {
      x: {
        getValueForPixel: (px) => (px > 350 ? new Date('2026-03-20').getTime() : new Date('2025-12-26').getTime())
      }
    },
    getElementsAtEventForMode: (event) => {
      const idx = event?.index ?? 0;
      return [{ datasetIndex: 0, index: idx }];
    }
  };
}

describe('MarketSentimentIndex historical single-day snapshot', () => {
  const originalIntersectionObserver = global.IntersectionObserver;
  let originalScrollTo;

  beforeAll(() => {
    global.IntersectionObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    };
  });

  afterAll(() => {
    global.IntersectionObserver = originalIntersectionObserver;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    capturedLineProps = null;
    mockAuthState.user = { id: 'u-pro', plan: 'pro', email: 'pro@example.com' };
    mockAuthState.loading = false;
    window.localStorage.setItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY, '1');
    originalScrollTo = window.scrollTo;
    window.scrollTo = jest.fn();
  });

  afterEach(() => {
    window.scrollTo = originalScrollTo;
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
  });

  it('switches indicator cards to selected date snapshot with today comparison, caches repeats, and resets on Back to today', async () => {
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({
          data: {
            ...proSummaryPayload,
            indicators: {
              'AAII Bull-Bear Spread': proSummaryPayload.indicators['AAII Bull-Bear Spread'],
              'VIX MA50': proSummaryPayload.indicators['VIX MA50']
            }
          }
        });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: '22.00',
            indicators: {
              'VIX MA50': { percentileRank: 15, value: 28.4, weight: 2 },
              'AAII Bull-Bear Spread': { percentileRank: 20, value: -18.0, weight: 2 }
            }
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { container } = render(
      <TestWrapper>
        <MarketSentimentIndex />
      </TestWrapper>
    );

    await waitFor(() => {
      expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument();
    });

    expect(container.querySelector('.market-workspace__title')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.currentTitle')
    );
    expect(container.querySelector('.market-workspace__description')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.currentDescription')
    );

    // 非歷史快照模式下不應顯示今日副標籤或基線刻度
    expect(container.querySelector('.indicator-summary-card__todayBaseline')).not.toBeInTheDocument();
    expect(container.querySelector('.indicator-summary-card__baselineMarker')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));

    await waitFor(() => {
      expect(screen.getByTestId('mock-history-line-chart')).toBeInTheDocument();
      expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0);
    });

    const mockChart = createMockChart(historyListPayload);
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });

    await waitFor(() => {
      expect(mockEnhancedApiClient.get).toHaveBeenCalledWith(
        '/api/market-sentiment-snapshot',
        expect.objectContaining({ params: { date: '2025-12-26' } })
      );
      expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
    });

    expect(container.querySelector('.market-workspace__title')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.snapshotTitle', { date: formatTestDate('2025-12-26') })
    );
    expect(container.querySelector('.market-workspace__description')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.snapshotDescription')
    );

    // 狀態列顯示完整歷史紀錄句型（包含日期、當時情緒指數與今日對照）
    expect(container.querySelector('.market-snapshot-banner__sentence')).toBeInTheDocument();
    const bannerScores = Array.from(container.querySelectorAll('.market-snapshot-banner__score'))
      .map((node) => node.textContent);
    expect(bannerScores.some((text) => text.includes('22'))).toBe(true);
    expect(bannerScores.some((text) => text.includes('68'))).toBe(true);
    expect(container.querySelector('.market-snapshot-banner__delta')).not.toBeInTheDocument();

    // 不應再於圖表正下方顯示跳轉列或跳轉按鈕
    expect(container.querySelector('.hero-history-workspace__snapshot-bar')).not.toBeInTheDocument();
    expect(container.querySelector('.hero-history-workspace__jumpBtn')).not.toBeInTheDocument();

    // 卡片數值切換成 2025-12-26 快照，主數值維持歷史百分位、下方顯示今日副標籤，移除底部冗長比較，保留今日基線刻度
    const scores = Array.from(container.querySelectorAll('.indicator-summary-card__score'))
      .map((node) => node.textContent);
    expect(Array.from(container.querySelectorAll('.indicator-summary-card')).map((card) => card.dataset.indicatorKey))
      .toEqual(['VIX MA50', 'AAII Bull-Bear Spread']);
    expect(scores).toEqual(['15%', '20%']);
    const todayBaselines = Array.from(container.querySelectorAll('.indicator-summary-card__scoreColumn .indicator-summary-card__todayBaseline'))
      .map((node) => node.textContent);
    expect(todayBaselines).toHaveLength(2);
    expect(todayBaselines[0]).toMatch(/(Today|今日|오늘)\s+70%/);
    expect(todayBaselines[1]).toMatch(/(Today|今日|오늘)\s+60%/);
    expect(container.querySelector('.indicator-summary-card__comparison')).not.toBeInTheDocument();
    Array.from(container.querySelectorAll('.indicator-summary-card__footer')).forEach((footer) => {
      expect(footer.textContent).not.toContain('→');
    });
    const baselineMarkers = container.querySelectorAll('.indicator-summary-card__baselineMarker');
    expect(baselineMarkers).toHaveLength(2);
    expect(baselineMarkers[0].style.left).toBe('70%');
    expect(baselineMarkers[1].style.left).toBe('60%');

    // 點「回到今日」恢復今日數值且隱藏快照列、今日副標籤與基線刻度
    fireEvent.click(container.querySelector('.market-snapshot-banner__reset'));
    expect(container.querySelector('.market-snapshot-banner')).not.toBeInTheDocument();
    expect(container.querySelector('.indicator-summary-card__score')).toHaveTextContent('70%');
    expect(container.querySelector('.indicator-summary-card__todayBaseline')).not.toBeInTheDocument();
    expect(container.querySelector('.indicator-summary-card__baselineMarker')).not.toBeInTheDocument();

    // 再點一次同一天應命中前端快取，不重發 API
    const snapshotCallsBefore = mockEnhancedApiClient.get.mock.calls.filter(
      ([url]) => url === '/api/market-sentiment-snapshot'
    ).length;
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });
    await waitFor(() => {
      expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
    });
    const snapshotCallsAfter = mockEnhancedApiClient.get.mock.calls.filter(
      ([url]) => url === '/api/market-sentiment-snapshot'
    ).length;
    expect(snapshotCallsAfter).toBe(snapshotCallsBefore);
  });

  it('allows a snapshot-only indicator to be selected on mobile and falls back to the first current indicator on reset', async () => {
    const originalInnerWidthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });

    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({
          data: {
            ...proSummaryPayload,
            indicators: {
              'AAII Bull-Bear Spread': proSummaryPayload.indicators['AAII Bull-Bear Spread'],
              'VIX MA50': proSummaryPayload.indicators['VIX MA50']
            }
          }
        });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: 22,
            indicators: {
              'AAII Bull-Bear Spread': { percentileRank: 24, value: -12.0, weight: 2 },
              'Market Momentum': {
                label: 'Retired API label must not override the product name',
                percentileRank: 18,
                value: -8.4,
                weight: 1
              },
              'VIX MA50': { percentileRank: 16, value: 26.5, weight: 2 }
            }
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    try {
      const { container } = render(
        <TestWrapper>
          <MarketSentimentIndex />
        </TestWrapper>
      );

      await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
      await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

      const mockChart = createMockChart(historyListPayload);
      await act(async () => {
        capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
      });

      await waitFor(() => {
        expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
        expect(container.querySelector('[data-indicator-key="Market Momentum"]')).toBeInTheDocument();
      });
      expect(Array.from(container.querySelectorAll('.indicator-summary-card')).map((card) => card.dataset.indicatorKey))
        .toEqual(['Market Momentum', 'VIX MA50', 'AAII Bull-Bear Spread']);

      fireEvent.click(container.querySelector('[data-indicator-key="Market Momentum"]'));

      await waitFor(() => {
        expect(container.querySelector('#indicator-mobile-sheet-title')).toHaveTextContent(
          i18n.t('indicators.marketMomentum')
        );
      });
      expect(screen.queryByText('Retired API label must not override the product name')).not.toBeInTheDocument();
      expect(mockEnhancedApiClient.get.mock.calls.some(([url]) => url === '/api/indicator-history')).toBe(false);

      fireEvent.click(container.querySelector('.market-snapshot-banner__reset'));

      await waitFor(() => {
        expect(container.querySelector('.market-snapshot-banner')).not.toBeInTheDocument();
        const firstCurrentCard = container.querySelector('[data-indicator-key="VIX MA50"]');
        expect(firstCurrentCard).toHaveClass('is-selected');
        expect(container.querySelector('#indicator-mobile-sheet-title').textContent)
          .toBe(firstCurrentCard.querySelector('.indicator-summary-card__name').textContent);
      });
      expect(Array.from(container.querySelectorAll('.indicator-summary-card')).map((card) => card.dataset.indicatorKey))
        .toEqual(['VIX MA50', 'AAII Bull-Bear Spread']);

      await waitFor(() => {
        const indicatorHistoryCalls = mockEnhancedApiClient.get.mock.calls.filter(
          ([url]) => url === '/api/indicator-history'
        );
        expect(indicatorHistoryCalls.some(([, config]) => config?.params?.indicator === 'VIX MA50')).toBe(true);
        expect(indicatorHistoryCalls.some(([, config]) => config?.params?.indicator === 'Market Momentum')).toBe(false);
      });
    } finally {
      if (originalInnerWidthDescriptor) {
        Object.defineProperty(window, 'innerWidth', originalInnerWidthDescriptor);
      }
    }
  });

  it('reconciles a historical TW key alias to today’s raw API key before fetching indicator history', async () => {
    const originalInnerWidthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });

    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/tw-market-sentiment') {
        return Promise.resolve({
          data: {
            market: { key: 'tw' },
            totalScore: 55,
            compositeScoreLastUpdate: '2026-03-20',
            indicators: {
              tw_market_momentum: { percentileRank: 62, value: 3.2, weight: 2 },
              tw_vix: { percentileRank: 35, value: 18.2, weight: 3 }
            }
          }
        });
      }
      if (url === '/api/tw-composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/tw-market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: 44,
            indicators: {
              TW_Market_Momentum: { percentileRank: 48, value: -1.2, weight: 2 },
              tw_vix: { percentileRank: 66, value: 24.1, weight: 3 }
            }
          }
        });
      }
      if (url === '/api/tw-indicator-history') {
        return Promise.resolve({
          data: {
            indicatorId: 'tw_market_momentum',
            history: [
              { date: '2026-03-01', value: 1, percentileRank: 51 },
              { date: '2026-03-20', value: 3.2, percentileRank: 62 }
            ]
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    try {
      const { container } = render(
        <TestWrapper>
          <MarketSentimentIndex marketConfig={TW_MARKET_SENTIMENT_CONFIG} />
        </TestWrapper>
      );

      await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
      await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

      const mockChart = createMockChart(historyListPayload);
      await act(async () => {
        capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
      });

      await waitFor(() => {
        expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
        expect(container.querySelector('[data-indicator-key="TW_Market_Momentum"]')).toBeInTheDocument();
      });
      fireEvent.click(container.querySelector('[data-indicator-key="TW_Market_Momentum"]'));

      await waitFor(() => {
        expect(container.querySelector('#indicator-mobile-sheet-title')).toBeInTheDocument();
      });
      expect(mockEnhancedApiClient.get.mock.calls.some(([url]) => url === '/api/tw-indicator-history')).toBe(false);

      fireEvent.click(container.querySelector('.market-snapshot-banner__reset'));

      await waitFor(() => {
        const historyCalls = mockEnhancedApiClient.get.mock.calls.filter(
          ([url]) => url === '/api/tw-indicator-history'
        );
        expect(historyCalls.some(([, config]) => config?.params?.indicatorId === 'tw_market_momentum')).toBe(true);
        expect(historyCalls.some(([, config]) => config?.params?.indicatorId === 'TW_Market_Momentum')).toBe(false);
        expect(container.querySelector('[data-indicator-key="tw_market_momentum"]')).toHaveClass('is-selected');
      });
    } finally {
      if (originalInnerWidthDescriptor) {
        Object.defineProperty(window, 'innerWidth', originalInnerWidthDescriptor);
      }
    }
  });

  it('aborts the previous pending snapshot request when clicking another date rapidly', async () => {
    const signals = [];
    let resolveSecond;

    mockEnhancedApiClient.get.mockImplementation((url, config) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({ data: proSummaryPayload });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/market-sentiment-snapshot') {
        signals.push(config.signal);
        if (config.params.date === '2025-12-26') {
          return new Promise(() => {});
        }
        return new Promise((resolve) => {
          resolveSecond = resolve;
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { container } = render(
      <TestWrapper>
        <MarketSentimentIndex />
      </TestWrapper>
    );

    await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
    await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

    const mockChart = createMockChart(historyListPayload);
    act(() => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });
    act(() => {
      capturedLineProps.options.onClick({ index: 1 }, [], mockChart);
    });

    expect(signals).toHaveLength(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    await act(async () => {
      resolveSecond({
        data: {
          requestedDate: '2026-03-20',
          resolvedDate: '2026-03-20',
          totalScore: '61.00',
          indicators: {
            'VIX MA50': { percentileRank: 62, value: 15.0, weight: 2 }
          }
        }
      });
    });

    await waitFor(() => {
      expect(container.querySelector('.indicator-summary-card__score')).toHaveTextContent('62%');
    });
  });

  it('allows Free users to inspect dates <= cutoffDate and triggers upgrade flow inside locked window without fetching', async () => {
    mockAuthState.user = null;
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/tw-market-sentiment-free') {
        return Promise.resolve({ data: freeSummaryPayload });
      }
      if (url === '/api/tw-composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/tw-market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: 26,
            indicators: {
              'VIX MA50': { percentileRank: 18, value: 24.5, weight: 2 }
            }
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { container } = render(
      <TestWrapper>
        <MarketSentimentIndex marketConfig={TW_MARKET_SENTIMENT_CONFIG} />
      </TestWrapper>
    );

    await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
    expect(container.querySelector('.market-workspace__title')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.previewTitle', { date: formatTestDate('2026-01-31') })
    );
    expect(container.querySelector('.market-workspace__description')).toHaveTextContent(
      i18n.t('marketSentiment.indicators.previewDescription')
    );
    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
    await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

    const mockChart = createMockChart(historyListPayload);

    // 點擊 2 個月截斷日（2026-01-31）之後的日期 -> 不打 API，彈登入/升級提示
    await act(async () => {
      capturedLineProps.options.onClick({ index: 1 }, [], mockChart);
    });
    expect(mockEnhancedApiClient.get.mock.calls.some(([url]) => url === '/api/tw-market-sentiment-snapshot')).toBe(false);

    // 點擊截斷日之前的日期 -> 正常載入台股快照
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });
    await waitFor(() => {
      expect(mockEnhancedApiClient.get).toHaveBeenCalledWith(
        '/api/tw-market-sentiment-snapshot',
        expect.objectContaining({ params: { date: '2025-12-26' } })
      );
      expect(container.querySelector('.indicator-summary-card__score')).toHaveTextContent('18%');
      expect(container.querySelector('.indicator-summary-card__todayBaseline')).not.toBeInTheDocument();
      expect(container.querySelector('.indicator-summary-card__baselineMarker')).not.toBeInTheDocument();
      expect(container.querySelector('.indicator-summary-card__comparison')).not.toBeInTheDocument();
      expect(container.querySelector('.market-snapshot-banner__delta')).not.toBeInTheDocument();
    });
  });

  it('preserves 0% percentiles and omits Today sublabel and marker when current baseline percentile is missing', async () => {
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({
          data: {
            ...proSummaryPayload,
            indicators: {
              'VIX MA50': { percentileRank: 0, value: 35.0, weight: 2 },
              'AAII Bull-Bear Spread': { percentileRank: null, value: 10.5, weight: 2 }
            }
          }
        });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: '12.00',
            indicators: {
              'VIX MA50': { percentileRank: 0, value: 34.0, weight: 2 },
              'AAII Bull-Bear Spread': { percentileRank: 25, value: -10.0, weight: 2 }
            }
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { container } = render(
      <TestWrapper>
        <MarketSentimentIndex />
      </TestWrapper>
    );

    await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
    await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

    const mockChart = createMockChart(historyListPayload);
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });

    await waitFor(() => {
      expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
    });

    const cards = container.querySelectorAll('.indicator-summary-card');
    expect(cards).toHaveLength(2);

    // 0% 歷史分數與 0% 今日基準皆應正確保留
    expect(cards[0].querySelector('.indicator-summary-card__score')).toHaveTextContent('0%');
    expect(cards[0].querySelector('.indicator-summary-card__todayBaseline')?.textContent).toMatch(/(Today|今日|오늘)\s+0%/);
    expect(cards[0].querySelector('.indicator-summary-card__baselineMarker')?.style.left).toBe('0%');

    // 今日基準缺失時不應顯示今日副標籤與基線刻度
    expect(cards[1].querySelector('.indicator-summary-card__score')).toHaveTextContent('25%');
    expect(cards[1].querySelector('.indicator-summary-card__todayBaseline')).not.toBeInTheDocument();
    expect(cards[1].querySelector('.indicator-summary-card__baselineMarker')).not.toBeInTheDocument();
    expect(container.querySelector('.indicator-summary-card__comparison')).not.toBeInTheDocument();
  });

  it('auto-opens the tour once on first visit when storage key is absent', async () => {
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({ data: proSummaryPayload });
      }
      return Promise.resolve({ data: [] });
    });

    const target = document.createElement('div');
    target.className = 'gauge-panel-slot';
    target.getBoundingClientRect = () => ({ top: 100, left: 40, width: 400, height: 150 });
    document.body.appendChild(target);

    try {
      render(
        <TestWrapper>
          <MarketSentimentIndex />
        </TestWrapper>
      );

      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: /Market sentiment tour|市場情緒分析使用導覽/i })).toBeInTheDocument();
      }, { timeout: 2000 });
    } finally {
      target.remove();
    }
  });

  it('auto-scrolls smoothly to the indicator workspace whenever clicking a valid chart date', async () => {
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment') {
        return Promise.resolve({ data: proSummaryPayload });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      if (url === '/api/market-sentiment-snapshot') {
        return Promise.resolve({
          data: {
            requestedDate: '2025-12-26',
            resolvedDate: '2025-12-26',
            totalScore: 22,
            indicators: {
              'VIX MA50': { percentileRank: 15, value: 25.1, weight: 2 }
            }
          }
        });
      }
      return Promise.resolve({ data: [] });
    });

    const { container } = render(
      <TestWrapper>
        <MarketSentimentIndex />
      </TestWrapper>
    );

    await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
    const workspace = container.querySelector('.market-workspace');
    workspace.getBoundingClientRect = () => ({ top: 420, bottom: 980, left: 0, right: 1000 });

    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
    await waitFor(() => expect(capturedLineProps?.data?.datasets?.[0]?.data?.length).toBeGreaterThan(0));

    const mockChart = createMockChart(historyListPayload);
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });

    await waitFor(() => {
      expect(container.querySelector('.market-snapshot-banner')).toBeInTheDocument();
      expect(window.scrollTo).toHaveBeenCalledWith({ top: 340, behavior: 'smooth' });
    });
    expect(container.querySelector('.hero-history-workspace__snapshot-bar')).not.toBeInTheDocument();

    window.scrollTo.mockClear();
    await act(async () => {
      capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
    });
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 340, behavior: 'smooth' });
  });

  it('draws a dashed crosshair on the history chart on mousemove and hides it inside locked mask or mouseout', async () => {
    mockAuthState.user = null;
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment-free') {
        return Promise.resolve({ data: freeSummaryPayload });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: historyListPayload });
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <TestWrapper>
        <MarketSentimentIndex />
      </TestWrapper>
    );

    await waitFor(() => expect(screen.getByTestId('market-sentiment-gauge')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: /history|歷史趨勢/i }));
    await waitFor(() => expect(capturedLineProps?.plugins?.length).toBeGreaterThan(0));

    const crosshairPlugin = capturedLineProps.plugins.find((plugin) => plugin.id === 'historyCrosshair');
    expect(crosshairPlugin).toBeDefined();

    const ctx = {
      save: jest.fn(),
      restore: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      stroke: jest.fn(),
      setLineDash: jest.fn()
    };

    const chart = {
      options: capturedLineProps.options,
      chartArea: { left: 20, right: 220, top: 10, bottom: 110 },
      scales: { x: { getPixelForValue: () => 150 } },
      ctx
    };

    // 游標位於解鎖區內應記錄並繪製十字線
    const moveInside = { event: { type: 'mousemove', x: 100, y: 60 }, changed: false };
    crosshairPlugin.afterEvent(chart, moveInside);
    expect(moveInside.changed).toBe(true);
    expect(chart.$historyCrosshair).toEqual({ x: 100, y: 60 });

    crosshairPlugin.afterDatasetsDraw(chart);
    expect(ctx.moveTo).toHaveBeenCalledWith(100, 10);
    expect(ctx.lineTo).toHaveBeenCalledWith(100, 110);
    expect(ctx.moveTo).toHaveBeenCalledWith(20, 60);
    expect(ctx.lineTo).toHaveBeenCalledWith(220, 60);

    // 游標移入限制遮罩區（x >= 150）或離開圖表應清除十字線
    const moveMasked = { event: { type: 'mousemove', x: 170, y: 60 }, changed: false };
    crosshairPlugin.afterEvent(chart, moveMasked);
    expect(moveMasked.changed).toBe(true);
    expect(chart.$historyCrosshair).toBeNull();

    chart.$historyCrosshair = { x: 90, y: 50 };
    const mouseOut = { event: { type: 'mouseout' }, changed: false };
    crosshairPlugin.afterEvent(chart, mouseOut);
    expect(mouseOut.changed).toBe(true);
    expect(chart.$historyCrosshair).toBeNull();
  });
});
