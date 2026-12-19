import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n';
import { DialogProvider } from '../../Common/Dialog/DialogContext';
import MarketSentimentIndex from '../MarketSentimentIndex';
import { MARKET_SENTIMENT_TOUR_STORAGE_KEY } from '../tourStorageKey';

let capturedSliderProps = null;
let capturedLineProps = null;

jest.mock('rc-slider', () => (props) => {
  capturedSliderProps = props;
  return <div data-testid="mock-range-slider" data-min={props.min} data-max={props.max} />;
});

jest.mock('react-chartjs-2', () => ({
  Line: require('react').forwardRef((props, ref) => {
    capturedLineProps = props;
    return <div ref={ref} data-testid="mock-history-line-chart" />;
  })
}));

jest.mock('../../PageContainer/PageContainer', () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>
}));
jest.mock('../../Common/Dialog/FeatureUpgradeDialog', () => ({
  FeatureUpgradeDialog: () => null
}));
const mockAuthState = { user: null, loading: false, checkAuthStatus: jest.fn() };
const mockToastState = { showToast: jest.fn(), toast: null, hideToast: jest.fn() };
const mockAdContextState = {
  requestAdDisplay: jest.fn(),
  requestTrialPromotion: jest.fn(),
  setPromotionBlocker: jest.fn()
};

jest.mock('../../Watchlist/hooks/useToastManager', () => ({
  useToastManager: () => mockToastState
}));
jest.mock('../../Common/InterstitialAdModal/AdContext', () => ({
  useAdContext: () => mockAdContextState
}));
jest.mock('../../Auth/useAuth', () => ({
  useAuth: () => mockAuthState
}));
jest.mock('../../../utils/enhancedApiClient', () => ({
  get: jest.fn()
}));
jest.mock('../MarketSentimentGauge', () => () => <div data-testid="market-sentiment-gauge" />);
jest.mock('../MarketSentimentDescriptionSection', () => ({
  __esModule: true,
  default: () => null
}));
jest.mock('../../IndicatorItem/IndicatorItem', () => ({
  __esModule: true,
  default: () => null
}));

const mockEnhancedApiClient = require('../../../utils/enhancedApiClient');

describe('MarketSentimentIndex free-tier history range UX', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedSliderProps = null;
    capturedLineProps = null;
    window.localStorage.setItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY, '1');
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment-free') {
        return Promise.resolve({
          data: {
            totalScore: 63.6,
            compositeScoreLastUpdate: '2026-10-19',
            isRestricted: true,
            restrictionCutoffDate: '2026-10-19',
            indicators: {
              'VIX MA50': { percentileRank: 60, value: 18.2, weight: 2 }
            }
          }
        });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({
          data: [
            { date: '2020-01-02', compositeScore: 45, spyClose: 320 },
            { date: '2026-03-02', compositeScore: 52, spyClose: 560 },
            { date: '2026-08-03', compositeScore: 58, spyClose: 590 },
            { date: '2026-10-19', compositeScore: 63.6, spyClose: 605 }
          ]
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  afterEach(() => {
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
  });

  it('defaults free users to 1Y segmented pills, opens a prompt for locked 1M without switching, syncs slider bounds, and sets 0-100 y-axis', async () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/market-sentiment?view=history']}>
        <I18nextProvider i18n={i18n}>
          <DialogProvider>
            <MarketSentimentIndex />
          </DialogProvider>
        </I18nextProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-history-line-chart')).toBeInTheDocument();
      expect(capturedSliderProps).not.toBeNull();
    });

    // 分段按鈕取代原生 <select>
    expect(document.querySelector('select#timeRange')).not.toBeInTheDocument();
    const oneYearPill = screen.getByRole('button', { name: /Last 1 Year|最近1年/i });
    expect(oneYearPill).toHaveAttribute('aria-pressed', 'true');

    // 左上提示改為最新可用日期，而非今日
    const hint = document.querySelector('.history-workspace__snapshot-hint');
    expect(hint.textContent).toMatch(/2026/);
    expect(hint.textContent).not.toMatch(/compare with today|與今日對照/i);

    // Y 軸固定 0-100，避免異常 0.6-1.0
    expect(capturedLineProps.options.scales['left-axis']).toMatchObject({ min: 0, max: 100 });

    // Slider min/max 同步於當前選擇的 1Y 視窗（handles 對齊 [0%, 100%]）
    expect(capturedSliderProps.value).toEqual([capturedSliderProps.min, capturedSliderProps.max]);

    // 🔒 1M 可點擊且不為 disabled，點擊後保持原圖表並開啟提示彈窗
    const oneMonthPill = screen.getByRole('button', { name: /1M/ });
    expect(oneMonthPill).not.toBeDisabled();
    expect(oneMonthPill).toHaveAttribute('data-locked', 'true');
    fireEvent.click(oneMonthPill);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(oneYearPill).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mock-history-line-chart')).toBeInTheDocument();
  });

  it('renders a locked empty state instead of an empty chart when the slider window falls completely past cutoff', async () => {
    const futureCutoffData = [
      { date: '2020-01-02', compositeScore: 45, spyClose: 320 },
      { date: '2026-01-05', compositeScore: 50, spyClose: 540 }
    ];
    mockEnhancedApiClient.get.mockImplementation((url) => {
      if (url === '/api/market-sentiment-free') {
        return Promise.resolve({
          data: {
            totalScore: 50,
            compositeScoreLastUpdate: '2026-01-05',
            isRestricted: true,
            restrictionCutoffDate: '2026-01-05',
            indicators: {
              'VIX MA50': { percentileRank: 50, value: 19, weight: 2 }
            }
          }
        });
      }
      if (url === '/api/composite-historical-data') {
        return Promise.resolve({ data: futureCutoffData });
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <MemoryRouter initialEntries={['/en/market-sentiment?view=history']}>
        <I18nextProvider i18n={i18n}>
          <DialogProvider>
            <MarketSentimentIndex />
          </DialogProvider>
        </I18nextProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-range-slider')).toBeInTheDocument();
    });

    // 切換到 3M，整段落在 2026-01-05 截斷線之後 -> 改顯示鎖定空狀態卡，不渲染空圖表
    fireEvent.click(screen.getByRole('button', { name: /Last 3 Months|最近3個月/i }));

    await waitFor(() => {
      expect(document.querySelector('.history-empty-locked-state')).toBeInTheDocument();
      expect(screen.queryByTestId('mock-history-line-chart')).not.toBeInTheDocument();
    });

    const resetBtn = screen.getByRole('button', { name: /Back to last 6 months|回到最近 6 個月歷史/i });
    fireEvent.click(resetBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^(Last 6 Months|最近6個月)$/i })).toHaveAttribute('aria-pressed', 'true');
    });
  });
});
