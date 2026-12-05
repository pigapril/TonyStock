import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';

import i18n from '../../../i18n';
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
  });

  afterEach(() => {
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
  });

  it('switches indicator cards to selected date snapshot with today comparison, caches repeats, and resets on Back to today', async () => {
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

    // 卡片數值切換成 2025-12-26 快照，顯示今日基線刻度並比較當時 vs 今日
    expect(container.querySelector('.indicator-summary-card__score')).toHaveTextContent('15%');
    const baselineMarkers = container.querySelectorAll('.indicator-summary-card__baselineMarker');
    expect(baselineMarkers.length).toBeGreaterThanOrEqual(2);
    expect(baselineMarkers[0].style.left).toBe('70%');
    const comparisons = Array.from(container.querySelectorAll('.indicator-summary-card__comparison'))
      .map((node) => node.textContent);
    expect(comparisons.some((text) => text.includes('15%') && text.includes('70%') && text.includes('-55%'))).toBe(true);
    expect(comparisons.some((text) => text.includes('60%') && text.includes('-40%'))).toBe(true);

    // 點「回到今日」恢復今日數值且隱藏快照列
    fireEvent.click(container.querySelector('.market-snapshot-banner__reset'));
    expect(container.querySelector('.market-snapshot-banner')).not.toBeInTheDocument();
    expect(container.querySelector('.indicator-summary-card__score')).toHaveTextContent('70%');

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
      expect(container.querySelector('.indicator-summary-card__comparison')).not.toBeInTheDocument();
      expect(container.querySelector('.market-snapshot-banner__delta')).not.toBeInTheDocument();
    });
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
    const originalScrollTo = window.scrollTo;
    const mockScrollTo = jest.fn();
    window.scrollTo = mockScrollTo;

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

    try {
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
        expect(mockScrollTo).toHaveBeenCalledWith({ top: 340, behavior: 'smooth' });
      });
      expect(container.querySelector('.hero-history-workspace__snapshot-bar')).not.toBeInTheDocument();

      mockScrollTo.mockClear();
      await act(async () => {
        capturedLineProps.options.onClick({ index: 0 }, [], mockChart);
      });
      expect(mockScrollTo).toHaveBeenCalledWith({ top: 340, behavior: 'smooth' });
    } finally {
      window.scrollTo = originalScrollTo;
    }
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
