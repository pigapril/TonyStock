import React, { useState, useEffect, useCallback, useRef, useMemo, useTransition, lazy, Suspense } from 'react';
import './PriceAnalysis.css';
import PriceAnalysisSummary from './PriceAnalysisSummary';
import PageContainer from '../PageContainer/PageContainer';
import { suggestionMatchesInput } from './suggestionMatch';
import { classifySentiment, getHorizonAlignment, getSignalLadder } from './signalLadder';
import { Analytics } from '../../utils/analytics';
import { trackProductEvent } from '../../utils/productAnalytics';
import { buildAnalysisReturnPath, withAnalysisReturnPath } from '../../utils/trialNavigation';
import { handleApiError } from '../../utils/errorHandler';
import { useMediaQuery } from 'react-responsive';
import { formatPrice } from '../../utils/priceUtils';
import { Toast } from '../Watchlist/components/Toast';
import { useToastManager } from '../Watchlist/hooks/useToastManager';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { useAdContext } from '../../components/Common/InterstitialAdModal/AdContext'; // 導入 useAdContext
import { useDebouncedCallback } from 'use-debounce'; // <--- 引入 useDebouncedCallback
import { useTranslation } from 'react-i18next'; // 1. Import useTranslation
import '../Common/global-styles.css';
import { useDeferredFeature } from '../../hooks/useDeferredFeature';

import enhancedApiClient from '../../utils/enhancedApiClient';
import { useAuth } from '../Auth/useAuth'; // 新增：引入 useAuth
import { useDialog } from '../Common/Dialog/useDialog'; // 新增：引入 useDialog
import { Dialog } from '../Common/Dialog/Dialog';
import { getLohasGuideArticleUrl } from './articleUrl';
import { isStockAllowed, getFreeStockList } from '../../utils/freeStockListUtils'; // 導入免費股票清單檢查函數
import FreeStockList from './FreeStockList'; // 新增：引入免費股票清單組件
import { normalizeHotSearches, readHotSearchesCache, saveHotSearchesCache } from './hotSearchCache';
import watchlistService from '../Watchlist/services/watchlistService'; // 新增：引入 watchlist service
import AddToWatchlistDialog from './AddToWatchlistDialog';
import { TOUR_STORAGE_KEY } from './tourStorageKey';

const DeferredBacktestDatePicker = lazy(() => import('./DeferredBacktestDatePicker'));
const PriceAnalysisChartWorkspace = lazy(() => import('./PriceAnalysisChartWorkspace'));
const PriceAnalysisDescription = lazy(() => import('./PriceAnalysisDescription'));
const PriceAnalysisTour = lazy(() => import('./PriceAnalysisTour'));

function BacktestDatePickerTrigger({ backTestDate, placeholderText, title, onClick }) {
  const label = backTestDate
    ? backTestDate.slice(0, 10).replace(/-/g, '/')
    : placeholderText;

  return (
    <button
      type="button"
      className="pa-date-picker-trigger"
      onClick={onClick}
      title={title}
      aria-label={placeholderText}
      aria-haspopup="dialog"
    >
      {label}
    </button>
  );
}

// 期長預設值。下拉、初始化、實際送出的年數三個地方都吃這一份，避免各寫一次而走鐘。
const PERIOD_YEARS = { short: '0.5', medium: '1.5', long: '3.5' };
const YEARS_TO_PERIOD = { '0.5': 'short', '1.5': 'medium', '3.5': 'long' };

/** 把使用者輸入的年數（可能是全形數字）轉成數值，無效回傳 null。 */
const parseYears = (raw) => {
  const value = parseFloat(String(raw ?? '')
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xFEE0))
    .replace(/[．。]/g, '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
};

// 三顆燈的順序與標籤：短→中→長，跟 signalLadder 的 HORIZON_YEARS 對應。
const HORIZON_OPTIONS = [
  { key: 'short', labelKey: 'priceAnalysis.form.periodShort' },
  { key: 'medium', labelKey: 'priceAnalysis.form.periodMedium' },
  { key: 'long', labelKey: 'priceAnalysis.form.periodLong' }
];

/**
 * 「選一下就完成」的設定組合：期長下拉（或自訂模式本身）＋ 回測日期。
 * 刻意不含自訂年數——那是打字的欄位，由 Enter／移開游標送出，不靠猜使用者打完沒。
 */
const buildAutoKey = (isAdvanced, period, backTestDate) =>
  `${isAdvanced ? 'custom' : period}|${backTestDate}`;

// 輔助函數：決定 X 軸顯示的 timeUnit
function getTimeUnit(dates) {
  const start = new Date(dates[0]);
  const end = new Date(dates[dates.length - 1]);
  const yearDiff = end.getFullYear() - start.getFullYear();

  if (yearDiff > 1) {
    return 'year';
  } else if (yearDiff === 1 || end.getMonth() - start.getMonth() > 3) {
    return 'month';
  } else {
    return 'day';
  }
}

// 新增輔助函數：從翻譯鍵提取後綴
const getSentimentSuffix = (key) => {
  if (!key) return 'neutral'; // 如果沒有 key，返回 'neutral'
  const parts = key.split('.');
  return parts[parts.length - 1]; // 返回最後一部分，例如 'pessimism'
};

// 樂活通道位置：用週線序列的最後一筆比對通道上下緣，與通道圖看到的畫面一致。
// 沒有通道資料（例如未請求 ULBand）時回傳 null，呼叫端要能接受。
export const getChannelState = (weeklyPrices, upperBand, lowerBand) => {
  if (!Array.isArray(weeklyPrices) || !Array.isArray(upperBand) || !Array.isArray(lowerBand)) {
    return null;
  }
  const lastIndex = Math.min(weeklyPrices.length, upperBand.length, lowerBand.length) - 1;
  if (lastIndex < 0) return null;

  // 先擋掉 null/undefined/空字串：Number(null) 是 0，會讓缺值的通道上緣
  // 變成「價格突破 0」而誤報 above。
  const toNumber = (value) => (
    value === null || value === undefined || value === '' ? NaN : Number(value)
  );
  const price = toNumber(weeklyPrices[lastIndex]);
  const upper = toNumber(upperBand[lastIndex]);
  const lower = toNumber(lowerBand[lastIndex]);
  if (!Number.isFinite(price) || !Number.isFinite(upper) || !Number.isFinite(lower)) {
    return null;
  }

  if (price > upper) return 'above';
  if (price < lower) return 'below';
  return 'inside';
};

// 五線譜位階與樂活通道同向到達極端時，才算「兩者同步」。
// 2026-08 回測：只有恐懼側這個組合在歷史上有統計意義，貪婪側沒有，
// 所以兩側共用同一個判定、但文案分開（見 priceAnalysis.combined.*）。
export const getCombinedStateKey = (sentimentKey, channelState) => {
  const level = getSentimentSuffix(sentimentKey);
  if (level === 'extremeFear') {
    return channelState === 'below' ? 'fearConfirmed' : 'fearOnly';
  }
  if (level === 'extremeGreed') {
    return channelState === 'above' ? 'greedConfirmed' : 'greedOnly';
  }
  return null;
};

const PRICE_CHART_LABEL_KEYS = [
  'priceAnalysis.chart.label.price',
  'priceAnalysis.chart.label.trendLine',
  'priceAnalysis.chart.label.minus2sd',
  'priceAnalysis.chart.label.minus1sd',
  'priceAnalysis.chart.label.plus1sd',
  'priceAnalysis.chart.label.plus2sd'
];

const renderDeferredDatePickerFallback = () => (
  <div className="price-analysis-date-picker-skeleton" aria-hidden="true" />
);

const renderChartWorkspaceFallback = (t, displayedHorizonKey, chartCardRef, articleUrl) => (
  <div className="chart-card" ref={chartCardRef}>
    <div className="chart-container">
      <PriceAnalysisSummary t={t} displayedHorizonKey={displayedHorizonKey} articleUrl={articleUrl} />
      <div className="chart-content">
        <div className="chart-loading-indicator chart-loading-indicator--deferred">
          <div className="loading-spinner">
            <div className="spinner"></div>
            <span>{t('priceAnalysis.chart.preparing')}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
);

const renderDescriptionFallback = () => (
  <div className="bottom-description-section" aria-hidden="true">
    <div className="description-card">
      <div className="analysis-value-skeleton analysis-value-skeleton--wide" />
      <div className="analysis-value-skeleton analysis-value-skeleton--wide" />
    </div>
  </div>
);

function hasSeenPriceAnalysisTour() {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
  } catch (error) {
    // 讀不到或無痕封鎖儲存時視為已看過，避免每次進站都卡住使用者
    return true;
  }
}

function isChartAttached(chart) {
  const canvas = chart?.canvas;
  const ownerDocument = canvas?.ownerDocument;

  return Boolean(canvas && ownerDocument?.contains(canvas));
}

/**
 * 價格標準差分析頁面 (PriceAnalysisPage)
 *
 * 專門負責：1) 抓取API資料 2) 處理表單 3) 顯示標準差圖表 or ULBandChart
 */
export function PriceAnalysis() {
  const { t, i18n } = useTranslation(); // 確保引入並使用 useTranslation
  const currentLang = i18n.language; // 取得當前語言
  const [searchParams] = useSearchParams();
  const location = useLocation(); // <--- 獲取 location 物件
  const isMobile = useMediaQuery({ query: '(max-width: 768px)' });
  const { showToast, toast, hideToast } = useToastManager();
  const { requestAdDisplay, requestTrialPromotion } = useAdContext(); // 從 Context 獲取函數
  const { isAuthenticated, user, checkAuthStatus } = useAuth(); // 新增：獲取認證狀態和用戶資訊
  const { dialog, openDialog } = useDialog(); // 新增：獲取對話框功能
  const navigate = useNavigate();

  // 從 URL 參數或預設值初始化狀態
  // 這裡保留所有原本在 App.js 中標準差分析需要的狀態
  const [, setStockCode] = useState(''); // 初始值改為空，由 useEffect 決定
  const [displayStockCode, setDisplayStockCode] = useState(''); // 新增：用於輸入框即時顯示
  const [years, setYears] = useState('');       // 初始值改為空
  const [backTestDate, setBackTestDate] = useState(''); // 初始值改為空
  const [chartData, setChartData] = useState(null);
  const [indicatorRanges, setIndicatorRanges] = useState(null);
  const [loading, setLoading] = useState(false);
  const [displayedStockCode, setDisplayedStockCode] = useState('');
  // 通道圖要跟隨的 x 範圍。一律「讀主圖當下的 scale」再存起來，
  // 不自己另外算，這樣兩張圖不會各自漂移。
  const [showTour, setShowTour] = useState(false);
  const [showOverviewDialog, setShowOverviewDialog] = useState(false);
  const guideArticleUrl = useMemo(() => getLohasGuideArticleUrl(currentLang), [currentLang]);
  const autoTourTriggeredRef = useRef(false);
  const [shouldLoadBacktestDatePicker, setShouldLoadBacktestDatePicker] = useState(false);
  const [bandXRange, setBandXRange] = useState(null);
  const [mainChartReadyTick, setMainChartReadyTick] = useState(0);
  const handleMainChartReady = useCallback(() => {
    setMainChartReadyTick((tick) => tick + 1);
  }, []);

  // 主圖縮放/平移完成後，把它「實際的」軸範圍抄給通道圖。
  const syncBandRange = useCallback(() => {
    const scale = chartRef.current?.scales?.x;
    if (scale && Number.isFinite(scale.min) && Number.isFinite(scale.max)) {
      setBandXRange({ min: scale.min, max: scale.max });
    }
  }, []);
  const [ulbandData, setUlbandData] = useState(null);
  // 修改分析結果狀態，包含 key 和 value
  const [analysisResult, setAnalysisResult] = useState({
    price: null,
    sentimentKey: null, // <-- 新增 sentimentKey
    sentimentValue: null // <-- 原 sentiment 改為 sentimentValue
  });
  // 新增狀態來切換簡易/進階查詢
  const [isAdvancedQuery, setIsAdvancedQuery] = useState(false);
  // 新增狀態來記錄分析期間的選擇
  const [analysisPeriod, setAnalysisPeriod] = useState('long'); // 預設為長期
  // 上一次送出時的設定。記在送出的當下而不是結果回來的當下，載入中改設定才不會被吃掉。
  const lastRunKeyRef = useRef('long|');      // 期長／模式 ＋ 回測日期
  const lastRunYearsRef = useRef(null);       // 上次送出的自訂年數（數值，非自訂時為 null）
  const resumedAnalysisRef = useRef(null);
  const initializedRouteKeyRef = useRef(null);
  const analysisContextRef = useRef(null);
  analysisContextRef.current = {
    years: isAdvancedQuery ? (parseYears(years) || 3.5) : PERIOD_YEARS[analysisPeriod],
    backTestDate
  };

  // 市場代號 → 顯示徽章（旗幟 + 短碼）
  const marketBadgeFor = useCallback((market) => {
    const key = (market || '').toUpperCase();
    switch (key) {
      case 'TW': return { flag: '🇹🇼', label: 'TW' };
      case 'HK': return { flag: '🇭🇰', label: 'HK' };
      case 'US': return { flag: '🇺🇸', label: 'US' };
      case 'JP': return { flag: '🇯🇵', label: 'JP' };
      case 'CN': return { flag: '🇨🇳', label: 'CN' };
      case 'KR': return { flag: '🇰🇷', label: 'KR' };
      default: return key ? { flag: '', label: key } : null;
    }
  }, []);

  // Autocomplete 下拉狀態：使用者輸入中文公司名稱時提供建議
  const [stockSuggestions, setStockSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(-1);
  const stockInputWrapperRef = useRef(null);
  const suggestionItemRefs = useRef([]);
  const [isPending, startTransition] = useTransition(); // 添加 useTransition
  const chartRef = useRef(null); // 新增：圖表 ref 用於程式化控制 tooltip
  const ulbandChartRef = useRef(null); // ULBand 圖表 ref
  const chartCardRef = useRef(null); // 圖表卡片 ref 用於滾動
  const analysisScrollFramesRef = useRef([]);
  const analysisScrollCleanupRef = useRef(null);
  const tooltipTimerRef = useRef(null);
  const analyticsTimerRef = useRef(null);

  const cancelPendingAnalysisScroll = useCallback(() => {
    const hadActiveScroll = Boolean(analysisScrollCleanupRef.current);
    analysisScrollFramesRef.current.forEach((frame) => window.cancelAnimationFrame(frame));
    analysisScrollFramesRef.current = [];
    if (analysisScrollCleanupRef.current) {
      analysisScrollCleanupRef.current();
      analysisScrollCleanupRef.current = null;
    }
    // 以目前位置覆寫正在進行的 smooth scroll，讓 iOS Safari 立即交還捲動控制權。
    if (hadActiveScroll) {
      window.scrollTo(window.scrollX, window.scrollY);
    }
  }, []);

  useEffect(() => () => {
    analysisScrollFramesRef.current.forEach((frame) => window.cancelAnimationFrame(frame));
    analysisScrollFramesRef.current = [];
    analysisScrollCleanupRef.current?.();
    analysisScrollCleanupRef.current = null;
  }, []);

  const analysisSentimentText = useMemo(() => {
    if (!analysisResult.sentimentKey) return null;
    return t(analysisResult.sentimentKey);
  }, [analysisResult.sentimentKey, t]);

  const localizedChartData = useMemo(() => {
    if (!chartData) return null;

    return {
      ...chartData,
      datasets: chartData.datasets.map((dataset, index) => ({
        ...dataset,
        label: t(dataset.labelKey || PRICE_CHART_LABEL_KEYS[index] || dataset.label)
      }))
    };
  }, [chartData, t]);
  const xAxisMax = useMemo(() => {
    if (!chartData?.labels || chartData.labels.length === 0) {
      return undefined;
    }

    const lastDate = new Date(chartData.labels[chartData.labels.length - 1]);
    const firstDate = new Date(chartData.labels[0]);
    const timeRange = lastDate - firstDate;
    const spaceRatio = isMobile ? 0.15 : 0.1;

    return new Date(lastDate.getTime() + timeRange * spaceRatio);
  }, [chartData?.labels, isMobile]);

  const chartAnnotations = useMemo(() => {
    const annotations = {};

    if (!chartData?.labels || chartData.labels.length === 0 || !chartData.datasets) {
      return annotations;
    }

    const lastIndex = chartData.labels.length - 1;
    const lastDate = chartData.labels[lastIndex];

    chartData.datasets.forEach((dataset, index) => {
      if (!dataset.data || dataset.data.length === 0) {
        return;
      }

      // 手機只保留最新價格的標籤與延伸虛線。
      if (isMobile && index !== 0) return;

      const lastValue = dataset.data[lastIndex];

      annotations[`line-${index}`] = {
        type: 'line',
        adjustScaleRange: false,
        yMin: lastValue,
        yMax: lastValue,
        xMin: lastDate,
        xMax: xAxisMax || lastDate,
        borderColor: dataset.borderColor || '#999',
        borderWidth: index === 0 ? 2 : 1,
        borderDash: [5, 5]
      };

      annotations[`label-${index}`] = {
        type: 'label',
        adjustScaleRange: false,
        drawTime: 'afterDraw',
        xScaleID: 'x',
        yScaleID: 'y',
        xValue: xAxisMax || lastDate,
        yValue: lastValue,
        backgroundColor: dataset.borderColor || '#999',
        color: '#fff',
        content: `${formatPrice(lastValue)}`,
        font: {
          size: isMobile ? 11 : 12,
          weight: 'bold'
        },
        padding: {
          top: 2,
          bottom: 2,
          left: isMobile ? 4 : 5,
          right: isMobile ? 4 : 5
        },
        borderRadius: 3,
        position: {
          x: 'end',
          y: 'center'
        },
        // 五條彩色線留在繪圖區內；桌機版黑色價格與相近的「貪婪」數值錯開，手機版僅保留價格標籤故靠右對齊。
        xAdjust: index === 0 ? (isMobile ? -6 : -76) : -26,
        yAdjust: 0
      };
    });

    return annotations;
  }, [chartData?.datasets, chartData?.labels, isMobile, xAxisMax]);
  const yTickLabelFormatter = useCallback((value) => formatPrice(value), []);
  const tooltipLabelFormatter = useCallback((context) => `${context.dataset.label || ''}: ${formatPrice(context.parsed.y)}`, []);
  const tooltipLabelColorFormatter = useCallback((context) => ({
    backgroundColor: context.dataset.borderColor,
    borderColor: context.dataset.borderColor,
    borderWidth: 0
  }), []);
  const tooltipYAlign = useCallback((context) => {
    if (!context.tooltip || !context.tooltip.dataPoints || context.tooltip.dataPoints.length === 0) {
      return 'top';
    }

    const pricePoint = context.tooltip.dataPoints.find(point => point.datasetIndex === 0);
    if (!pricePoint || !pricePoint.element) return 'top';

    const chartArea = context.chart.chartArea;
    if (!chartArea) return 'top';

    const chartHeight = chartArea.bottom - chartArea.top;
    const chartMiddle = chartArea.top + (chartHeight / 2);
    const priceY = pricePoint.element.y;

    return priceY < chartMiddle ? 'top' : 'bottom';
  }, []);
  const tooltipXAlign = useCallback((context) => {
    if (!isMobile) return 'center';

    const pricePoint = context.tooltip?.dataPoints?.find(point => point.datasetIndex === 0);
    if (!pricePoint?.element) return 'center';
    return pricePoint.element.x < context.chart.width / 2 ? 'left' : 'right';
  }, [isMobile]);
  const lineChartZoomOptions = useMemo(() => ({
    pan: {
      enabled: !isMobile,
      mode: 'x',
      modifierKey: undefined,
      onPanStart: () => true,
      onPanComplete: () => syncBandRange()
    },
    zoom: {
      wheel: {
        enabled: !isMobile,
        speed: 0.1
      },
      pinch: {
        enabled: isMobile
      },
      mode: 'x',
      onZoomStart: ({ event }) => {
        if (isMobile && event && event.touches && event.touches.length === 2) {
          event.preventDefault();
          return true;
        }
        return true;
      },
      onZoomComplete: () => syncBandRange()
    },
    limits: {
      x: {
        min: 'original',
        max: 'original'
      }
    }
  }), [isMobile, syncBandRange]);

  const hasChartData = Boolean(chartData || ulbandData);
  const pendingGuestStockCode = searchParams.get('stockCode')?.trim().toUpperCase() || '';
  const showGuestLoginPrompt = !isAuthenticated
    && Boolean(pendingGuestStockCode)
    && !loading
    && (!hasChartData || location.state?.showPendingAnalysisLogin);
  const shouldLoadDescriptionTabs = useDeferredFeature({
    timeoutMs: 1500,
    useIdleCallback: true,
    triggerOnInteraction: true
  });
  const shouldPrefetchWatchlist = useDeferredFeature({
    timeoutMs: 4000,
    useIdleCallback: true,
    triggerOnInteraction: false
  });


  // 新增：熱門搜尋狀態
  const [hotSearches, setHotSearches] = useState(readHotSearchesCache);
  const hotSearchViewportRef = useRef(null);
  const hotSearchGroupRef = useRef(null);
  const [shouldScrollHotSearches, setShouldScrollHotSearches] = useState(false);

  useEffect(() => {
    const viewport = hotSearchViewportRef.current;
    const group = hotSearchGroupRef.current;
    if (!viewport || !group) return undefined;

    const updateOverflow = () => {
      setShouldScrollHotSearches(group.scrollWidth > viewport.clientWidth + 2);
    };
    updateOverflow();

    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(updateOverflow);
      observer.observe(viewport);
      observer.observe(group);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateOverflow);
    return () => window.removeEventListener('resize', updateOverflow);
  }, [hotSearches]);

  // 新增：快速選擇 Tab 狀態
  const [activeQuickSelectTab, setActiveQuickSelectTab] = useState('freeStocks'); // 'freeStocks' 或 'watchlist'
  // 用戶一旦手動切過 tab，就不再自動把免費用戶導回免費清單
  const userManuallyChangedTabRef = useRef(false);

  // 新增：Watchlist 狀態（改為保留分類結構）
  const [watchlistCategories, setWatchlistCategories] = useState([]);
  const [loadingWatchlist, setLoadingWatchlist] = useState(false);
  const [hasLoadedWatchlist, setHasLoadedWatchlist] = useState(false);
  const [addToWatchlistOpen, setAddToWatchlistOpen] = useState(false);
  const [addToWatchlistCategories, setAddToWatchlistCategories] = useState([]);
  const [isLoadingAddToWatchlist, setIsLoadingAddToWatchlist] = useState(false);
  const [isAddingToWatchlist, setIsAddingToWatchlist] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState({}); // 新增：記錄哪些分類被收合
  const clearPostAnalysisTimers = useCallback(() => {
    if (tooltipTimerRef.current) {
      clearTimeout(tooltipTimerRef.current);
      tooltipTimerRef.current = null;
    }

    if (analyticsTimerRef.current) {
      clearTimeout(analyticsTimerRef.current);
      analyticsTimerRef.current = null;
    }
  }, []);

  const resetAnalysisOutputs = useCallback(() => {
    startTransition(() => {
      setChartData(null);
      setIndicatorRanges(null);
      setUlbandData(null);
      setAnalysisResult({ price: null, sentimentKey: null, sentimentValue: null, channelState: null });
      setDisplayedStockCode('');
      setBandXRange(null); // 換標的時不要沿用上一檔的範圍
    });
  }, [startTransition]);

  useEffect(() => {
    clearPostAnalysisTimers();

    const hasRenderedAnalysis = !loading && (chartData || ulbandData);
    if (!hasRenderedAnalysis) {
      return undefined;
    }

    if (chartData && chartRef.current) {
      tooltipTimerRef.current = window.setTimeout(() => {
        const chart = chartRef.current;
        if (!isChartAttached(chart) || !chart.data?.labels?.length) {
          return;
        }

        try {
          const lastIndex = chart.data.labels.length - 1;

          const isLongPeriod = lastRunKeyRef.current.startsWith('long|');
          if ((isMobile || isLongPeriod) && chart.scales?.x && typeof chart.zoomScale === 'function') {
            const fullMin = chart.scales.x.min;
            const fullMax = chart.scales.x.max;
            if (Number.isFinite(fullMin) && Number.isFinite(fullMax) && fullMax > fullMin) {
              // 3.5 年視圖桌機放大兩級、手機三級；較短期長的手機視圖保留 60%。
              // 用 zoomScale 保留完整範圍，重置鍵仍可回到全期。
              const zoomRatio = isLongPeriod ? 0.8 ** (isMobile ? 3 : 2) : 0.6;
              const zoomedMin = fullMax - (fullMax - fullMin) * zoomRatio;
              chart.zoomScale('x', { min: zoomedMin, max: fullMax }, 'default');
            }
          }
          syncBandRange();

          const activeElements = chart.data.datasets.map((dataset, datasetIndex) => ({
            datasetIndex,
            index: lastIndex
          }));

          chart.setActiveElements(activeElements);

          const priceDatasetMeta = chart.getDatasetMeta(0);
          if (priceDatasetMeta?.data?.[lastIndex]) {
            const priceElement = priceDatasetMeta.data[lastIndex];
            chart.tooltip.setActiveElements(activeElements, {
              x: priceElement.x,
              y: priceElement.y
            });
          } else {
            chart.tooltip.setActiveElements(activeElements);
          }

          chart.update('none');
        } catch (error) {
          console.warn('Failed to show tooltip:', error);
        }
      }, 220);
    }

    return clearPostAnalysisTimers;
  }, [chartData, clearPostAnalysisTimers, isMobile, loading, mainChartReadyTick, ulbandData]);

  useEffect(() => {
    if (
      loading
      || !(chartData || ulbandData)
      || addToWatchlistOpen
      || dialog?.isOpen
      || showOverviewDialog
      || showTour
      || autoTourTriggeredRef.current
      || hasSeenPriceAnalysisTour()
    ) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      autoTourTriggeredRef.current = true;
      setShowTour(true);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [addToWatchlistOpen, chartData, dialog?.isOpen, loading, showOverviewDialog, showTour, ulbandData]);

  useEffect(() => clearPostAnalysisTimers, [clearPostAnalysisTimers]);

  // --- Debounced State Setters ---
  // Debounce setStockCode with a 300ms delay
  const debouncedSetStockCode = useDebouncedCallback((value) => {
    setStockCode(value);
  }, 300);

  // --- End Debounced State Setters ---

  // 取得股票名稱搜尋建議（debounced）
  // 不顯示「搜尋中」狀態：避免讓使用者以為一定要等下拉才能繼續操作
  // 舊結果在新結果回來前保留，避免閃爍與「下拉消失再出現」的視覺干擾
  const fetchStockSuggestions = useCallback(async (rawValue) => {
    const value = (rawValue || '').trim();
    if (!value) {
      setStockSuggestions([]);
      setHighlightedSuggestion(-1);
      return;
    }
    try {
      // 走乾淨的公開搜尋端點（不耦合 watchlist、不需登入、無 getUserWatchlist hydration）
      const response = await enhancedApiClient.get('/api/stock-search', {
        params: { keyword: value }
      });
      const results = response?.data?.data?.results ?? [];
      const limited = Array.isArray(results) ? results.slice(0, 10) : [];
      setStockSuggestions(limited);
      setHighlightedSuggestion(limited.length > 0 ? 0 : -1);
    } catch (err) {
      // 失敗時保留舊結果，不主動清空
    }
  }, []);

  const debouncedFetchSuggestions = useDebouncedCallback(fetchStockSuggestions, 250);

  // 處理股票代碼的全形/半形轉換 (現在調用 debounced setter)
  const handleStockCodeChange = (e) => {
    const value = e.target.value;
    const hasNonAscii = /[^\x00-\x7F]/.test(value);

    // 含中文：保留原樣顯示，不做大寫轉換
    if (hasNonAscii) {
      setDisplayStockCode(value);
      debouncedSetStockCode(value);
    } else {
      // 純 ASCII：維持原本的全形 → 半形 + 大寫轉換
      setDisplayStockCode(value.toUpperCase());
      const convertedValue = value.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (char) =>
        String.fromCharCode(char.charCodeAt(0) - 0xFEE0)
      );
      debouncedSetStockCode(convertedValue.toUpperCase());
    }

    // 統一觸發條件：去除空白後 ≥ 2 字元即顯示建議（中文、數字、英文一致行為）
    const trimmed = value.trim();
    if (trimmed.length >= 2) {
      setShowSuggestions(true);
      debouncedFetchSuggestions(trimmed);
    } else {
      setShowSuggestions(false);
      setStockSuggestions([]);
    }
  };

  // runAnalysisForStock 宣告在後面，這裡用 ref 規避 TDZ；render 時會同步最新版本
  const runAnalysisForStockRef = useRef(null);

  const analysisReturnPath = useCallback((stockCode) => buildAnalysisReturnPath(i18n.language, {
    ...analysisContextRef.current, stockCode
  }), [i18n.language]);

  const openAnalysisLogin = useCallback((stockCode, message, { showPendingAnalysis = true } = {}) => {
    const returnPath = analysisReturnPath(stockCode);
    // Replace the current analysis entry rather than adding a duplicate history
    // entry; the selected stock remains in the URL for the post-login resume.
    navigate(returnPath, {
      replace: true,
      state: { resumeAfterLogin: true, showPendingAnalysisLogin: showPendingAnalysis }
    });
    openDialog('auth', { returnPath, message });
  }, [analysisReturnPath, navigate, openDialog]);

  const handleOpenAddToWatchlist = useCallback(async (stockCode) => {
    const symbol = String(stockCode || '').trim().toUpperCase();
    if (!symbol) return;

    if (!isAuthenticated) {
      openAnalysisLogin(symbol, t('protectedRoute.loginRequired'), { showPendingAnalysis: false });
      return;
    }

    const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const isProUser = isTemporaryFreeMode || ['pro', 'premium'].includes(user?.plan);
    if (!isProUser) {
      openDialog('featureUpgrade', {
        feature: 'watchlist',
        stockCode: symbol,
        upgradeUrl: withAnalysisReturnPath(`/${currentLang}/subscription-plans`, analysisReturnPath(symbol))
      });
      return;
    }

    setIsLoadingAddToWatchlist(true);
    try {
      const categories = await watchlistService.refreshCategoriesLite();
      setAddToWatchlistCategories((categories || []).map((category) => ({
        ...category,
        stocks: Array.isArray(category.stocks) ? category.stocks.map((stock) => ({
          ...stock,
          symbol: stock.symbol || stock.stockSymbol || stock.stockCode
        })) : []
      })));
      setAddToWatchlistOpen(true);
    } catch (error) {
      showToast(error.message || t('priceAnalysis.addToWatchlist.loadError', { defaultValue: '無法載入追蹤清單分類，請稍後再試。' }), 'error');
    } finally {
      setIsLoadingAddToWatchlist(false);
    }
  }, [analysisReturnPath, currentLang, isAuthenticated, openAnalysisLogin, openDialog, showToast, t, user?.plan]);

  const handleAddToWatchlist = useCallback(async ({ categoryId, newCategoryName }) => {
    const symbol = String(displayedStockCode || '').trim().toUpperCase();
    if (!symbol || isAddingToWatchlist) return;

    setIsAddingToWatchlist(true);
    try {
      let targetCategoryId = categoryId;
      let currentCategories = addToWatchlistCategories;
      if (newCategoryName) {
        const created = await watchlistService.createCategory(newCategoryName);
        targetCategoryId = created?.category?.id || created?.id || null;
        const refreshedAfterCreate = await watchlistService.refreshCategoriesLite();
        const createdCategory = refreshedAfterCreate.find((category) =>
          (targetCategoryId && category.id === targetCategoryId) || category.name === newCategoryName
        );
        targetCategoryId = createdCategory?.id || targetCategoryId;
        currentCategories = refreshedAfterCreate.map((category) => ({
          ...category,
          stocks: Array.isArray(category.stocks) ? category.stocks.map((stock) => ({
            ...stock,
            symbol: stock.symbol || stock.stockSymbol || stock.stockCode
          })) : []
        }));
        setAddToWatchlistCategories(currentCategories);
      }

      if (!targetCategoryId) {
        throw new Error(t('priceAnalysis.addToWatchlist.categoryError', { defaultValue: '找不到要加入的分類，請重新操作。' }));
      }

      const existingCategory = currentCategories.find((category) => category.id === targetCategoryId);
      const alreadyAdded = (existingCategory?.stocks || []).some((stock) =>
        String(stock.symbol || stock.stockSymbol || stock.stockCode || '').toUpperCase() === symbol
      );
      if (alreadyAdded) {
        showToast(t('priceAnalysis.addToWatchlist.duplicate', { defaultValue: '這檔股票已在所選分類中。' }), 'info');
        setAddToWatchlistOpen(false);
        return;
      }

      try {
        await watchlistService.addStock(targetCategoryId, symbol);
      } catch (addError) {
        // 後端可能已完成 DB commit，只在補報價或刷新快取時失敗；先回查，避免再次新增。
        const latestCategories = await watchlistService.refreshCategoriesLite();
        const persisted = latestCategories.some((category) => category.id === targetCategoryId &&
          (category.stocks || []).some((stock) =>
            String(stock.symbol || stock.stockSymbol || stock.stockCode || '').toUpperCase() === symbol
          ));
        if (!persisted) throw addError;
      }

      await watchlistService.refreshCategoriesLite();
      showToast(t('priceAnalysis.addToWatchlist.success', { defaultValue: '已加入追蹤清單。' }), 'success');
      setAddToWatchlistOpen(false);
    } catch (error) {
      showToast(error.message || t('priceAnalysis.addToWatchlist.addError', { defaultValue: '加入追蹤清單失敗，請稍後再試。' }), 'error');
    } finally {
      setIsAddingToWatchlist(false);
    }
  }, [addToWatchlistCategories, displayedStockCode, isAddingToWatchlist, showToast, t]);

  // 統一 stockAccess 升級對話框的 props：附帶「先查免費標的」與「直接查某檔免費標的」兩個引導
  const buildStockAccessDialogProps = useCallback((stockCode) => ({
    feature: 'stockAccess',
    stockCode,
    allowedStocks: getFreeStockList(),
    upgradeUrl: withAnalysisReturnPath(`/${i18n.language}/subscription-plans`, analysisReturnPath(stockCode)),
    onBrowseFreeStocks: () => {
      userManuallyChangedTabRef.current = true;
      setActiveQuickSelectTab('freeStocks');
    },
    onPickFreeStock: (ticker) => {
      runAnalysisForStockRef.current?.(
        ticker,
        'upgradeDialogFreeChip',
        t('priceAnalysis.toast.invalidYearsFreeStock')
      );
    }
  }), [i18n.language, t, analysisReturnPath]);

  // 免費用戶（且尚未手動切過 tab）預設停在「免費清單」tab，讓新用戶第一眼看到可查的標的
  useEffect(() => {
    if (!user) return;
    if (userManuallyChangedTabRef.current) return;
    const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const isFreeUser = !isTemporaryFreeMode && (user?.plan || 'free') !== 'pro';
    if (isFreeUser) {
      setActiveQuickSelectTab('freeStocks');
    }
  }, [user]);

  // 點選建議：填入代號後立即啟動分析，與熱門搜尋 / 自選股 / 免費清單的點選行為一致
  const handleSuggestionSelect = useCallback((suggestion) => {
    if (!suggestion?.symbol) return;
    const symbol = String(suggestion.symbol).toUpperCase();
    setDisplayStockCode(symbol);
    setStockCode(symbol);
    debouncedSetStockCode.cancel?.();
    debouncedFetchSuggestions.cancel?.();
    setStockSuggestions([]);
    setShowSuggestions(false);
    setHighlightedSuggestion(-1);

    // 與 handleSubmit 對齊：未登入彈登入對話框
    if (!isAuthenticated) {
      openAnalysisLogin(symbol, t('protectedRoute.loginRequired'));
      return;
    }

    // 與 handleSubmit 對齊：權限不足彈升級對話框
    const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const userPlan = user?.plan || 'free';
    const effectiveUserPlan = isTemporaryFreeMode ? 'pro' : userPlan;
    if (!isStockAllowed(symbol, effectiveUserPlan)) {
      openDialog('featureUpgrade', buildStockAccessDialogProps(symbol));
      return;
    }

    runAnalysisForStockRef.current?.(symbol, 'autocompleteSelect');
  }, [
    debouncedFetchSuggestions,
    debouncedSetStockCode,
    isAuthenticated,
    openDialog,
    openAnalysisLogin,
    t,
    user,
    buildStockAccessDialogProps
  ]);

  // 鍵盤導覽：方向鍵移動高亮、Enter 選取、Esc 關閉
  const handleStockInputKeyDown = useCallback((e) => {
    // IME composing 中的 Enter 應交給輸入法確認文字，不視為選建議
    if (e.nativeEvent?.isComposing || e.keyCode === 229) {
      return;
    }

    if (!showSuggestions || stockSuggestions.length === 0) {
      if (e.key === 'Escape') setShowSuggestions(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedSuggestion((prev) => (prev + 1) % stockSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedSuggestion((prev) =>
        prev <= 0 ? stockSuggestions.length - 1 : prev - 1
      );
    } else if (e.key === 'Enter') {
      if (highlightedSuggestion >= 0 && highlightedSuggestion < stockSuggestions.length) {
        const candidate = stockSuggestions[highlightedSuggestion];
        // 只有在建議確實指向使用者打的字時才攔截；否則放行讓 form 送出原始輸入
        if (suggestionMatchesInput(candidate, displayStockCode)) {
          e.preventDefault();
          handleSuggestionSelect(candidate);
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowSuggestions(false);
    }
  }, [displayStockCode, highlightedSuggestion, showSuggestions, stockSuggestions, handleSuggestionSelect]);

  // 高亮項變更時自動捲入視窗
  useEffect(() => {
    if (highlightedSuggestion < 0) return;
    const node = suggestionItemRefs.current[highlightedSuggestion];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedSuggestion]);

  // 點擊輸入框外部時關閉建議下拉
  useEffect(() => {
    if (!showSuggestions) return undefined;
    const handleClickOutside = (event) => {
      if (stockInputWrapperRef.current && !stockInputWrapperRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSuggestions]);



  // 自訂年數：即時更新狀態。這個值只在送出時被讀，不需要 debounce，
  // 而且 debounce 會讓剛打完就按 Enter 的人送出到舊的值。
  const handleYearsChange = (e) => {
    const value = e.target.value;
    if (value === '' || /^[0-9０-９.．。]*$/.test(value)) {
      setYears(value);
    }
  };

  // 打完年數移開游標時，比照 Enter 送出一次；不然 pill 上顯示的數字會跟圖表對不起來。
  const handleYearsBlur = () => {
    const parsed = parseYears(years);
    if (!isAdvancedQuery || !displayedStockCode || parsed === null) return;
    if (parsed !== lastRunYearsRef.current) {
      submitAnalysis();
    }
  };

  // 期長是三顆燈＋一顆「自訂」，選了自訂才在旁邊長出年數輸入框。
  // 自訂的年數要按 Enter 才送出（邊打邊送會每個字打一次 API），其餘即時重算。
  const handlePeriodSelect = (value) => {
    if (value === 'custom') {
      // 預填目前期長的年數，並同步簽章：切到自訂的當下窗口沒變，
      // 不該白打一次 API，等使用者改完年數按 Enter 再送。
      setYears(PERIOD_YEARS[analysisPeriod]);
      setIsAdvancedQuery(true);
      // 切到自訂的當下窗口沒變，兩個 ref 都對齊，才不會白打一次 API
      lastRunKeyRef.current = buildAutoKey(true, analysisPeriod, backTestDate);
      lastRunYearsRef.current = parseYears(PERIOD_YEARS[analysisPeriod]);
      return;
    }
    setIsAdvancedQuery(false);
    setAnalysisPeriod(value);
  };

  // 資料抓取函式
  const fetchStockData = useCallback(async (stock, yrs, testDate, isManualSearch = false) => {
    // setLoading(true) 和清除訊息已移至 handleSubmit

    try {
      const params = { stockCode: stock, years: yrs, backTestDate: testDate };
      if (isManualSearch) { // Add source if it's a manual search
        params.source = 'manual_price_analysis';
      }

      const response = await enhancedApiClient.get('/api/integrated-analysis', {
        params: params,
        timeout: 30000
      });

      const { data } = response.data;
      const { dates, prices, highs, lows, sdAnalysis, weeklyDates, weeklyPrices, upperBand, lowerBand, ma20, horizonSnapshots, marketExtreme } = data;

      // 使用 startTransition 包裹耗時的狀態更新
      startTransition(() => {
        setChartData({
          labels: dates,
          datasets: [
            // 保留翻譯 key，讓切換語言時可即時重繪圖表文字
            { labelKey: PRICE_CHART_LABEL_KEYS[0], label: PRICE_CHART_LABEL_KEYS[0], data: prices, borderColor: '#000000', borderWidth: 2, fill: false, pointRadius: 0 }, // 價格線顏色維持黑色
            { labelKey: PRICE_CHART_LABEL_KEYS[1], label: PRICE_CHART_LABEL_KEYS[1], data: sdAnalysis.trendLine, borderColor: '#708090', borderWidth: 2, fill: false, pointRadius: 0 }, // Neutral
            { labelKey: PRICE_CHART_LABEL_KEYS[2], label: PRICE_CHART_LABEL_KEYS[2], data: sdAnalysis.tl_minus_2sd, borderColor: '#0000FF', borderWidth: 2, fill: false, pointRadius: 0 }, // extremePessimism
            { labelKey: PRICE_CHART_LABEL_KEYS[3], label: PRICE_CHART_LABEL_KEYS[3], data: sdAnalysis.tl_minus_sd, borderColor: '#5B9BD5', borderWidth: 2, fill: false, pointRadius: 0 }, // pessimism
            { labelKey: PRICE_CHART_LABEL_KEYS[4], label: PRICE_CHART_LABEL_KEYS[4], data: sdAnalysis.tl_plus_sd, borderColor: '#F0B8CE', borderWidth: 2, fill: false, pointRadius: 0 }, // optimism
            { labelKey: PRICE_CHART_LABEL_KEYS[5], label: PRICE_CHART_LABEL_KEYS[5], data: sdAnalysis.tl_plus_2sd, borderColor: '#D24A93', borderWidth: 2, fill: false, pointRadius: 0 }  // extremeOptimism
          ],
          timeUnit: getTimeUnit(dates)
        });
        setIndicatorRanges({ highs, lows });

        setUlbandData({ dates: weeklyDates, prices: weeklyPrices, upperBand, lowerBand, ma20 });

        // 計算情緒分析
        if (prices && prices.length > 0 && sdAnalysis) {
          const lastPrice = prices[prices.length - 1];
          // 三個期長共用 classifySentiment，避免各自寫一份判定而漂移（見 signalLadder.js）
          const sentimentKey = classifySentiment(lastPrice, sdAnalysis)
            || 'priceAnalysis.sentiment.neutral';

          // 同時設定 key 和翻譯後的 value
          setAnalysisResult({
            price: formatPrice(lastPrice),
            sentimentKey: sentimentKey,
            sentimentValue: t(sentimentKey), // 保留欄位以兼容舊資料結構
            channelState: getChannelState(weeklyPrices, upperBand, lowerBand),
            alignment: getHorizonAlignment(lastPrice, horizonSnapshots),
            marketExtreme: marketExtreme || null
          });
        } else {
          // 清空時也清空 key 和 value
          setAnalysisResult({ price: null, sentimentKey: null, sentimentValue: null, channelState: null, alignment: null, marketExtreme: null });
        }
      }); // end startTransition

      // 這個更新通常很快，可以在 transition 外部
      setDisplayedStockCode(stock);
      if (prices?.length > 0 && sdAnalysis) {
        trackProductEvent('price_analysis_completed', { source: 'price_analysis' });
        if (isManualSearch) {
          requestTrialPromotion('price_analysis_completed', location.pathname, {
            returnPath: analysisReturnPath(stock)
          });
        }
      }

    } catch (error) {
      // ✅ 新增：403 錯誤攔截 (後端 SSOT 判定無權限)
      if (error.response?.status === 403) {
        console.warn('PriceAnalysis: 403 Forbidden detected, refreshing auth status and showing upgrade dialog.');

        // 1. 強制刷新前端用戶狀態 (修正 stale cache)
        if (checkAuthStatus) {
          checkAuthStatus().catch(err => {
            console.error('Failed to refresh auth status:', err);
          });
        }

        // 2. 顯示升級對話框 (取代原本的錯誤 Toast)
        openDialog('featureUpgrade', buildStockAccessDialogProps(stock));

      // 3. 清除 Loading 狀態並退出，不執行 handleApiError
      setLoading(false);
      return;
      }

      // 錯誤時也用 transition 清空數據
      startTransition(() => {
        setChartData(null);
        setIndicatorRanges(null);
        setUlbandData(null);
        // 清空時也清空 key 和 value
        setAnalysisResult({ price: null, sentimentKey: null, sentimentValue: null });
        setDisplayedStockCode('');
      });
      // 將 t 傳遞給 handleApiError
      handleApiError(error, showToast, t);
    } finally {
      // 即使 transition 未完成，也結束 Loading 狀態，讓 UI 可以響應
      // 注意：如果 transition 非常慢，Loading 可能會比數據出現早消失
      setLoading(false);
    }
  }, [analysisReturnPath, checkAuthStatus, openDialog, showToast, startTransition, t, buildStockAccessDialogProps, requestTrialPromotion, location.pathname]); // 確保 t 在依賴項中

  const resolveAnalysisYears = useCallback((invalidYearsMessage) => {
    if (isAdvancedQuery) {
      const parsedYears = parseYears(years);
      if (parsedYears !== null) {
        return parsedYears;
      }

      if (invalidYearsMessage) {
        showToast(invalidYearsMessage, 'warning');
      }
      return 3.5;
    }

    return parseFloat(PERIOD_YEARS[analysisPeriod] ?? PERIOD_YEARS.long);
  }, [analysisPeriod, isAdvancedQuery, showToast, years]);

  const queueAnalysisEvent = useCallback((payload) => {
    if (analyticsTimerRef.current) {
      clearTimeout(analyticsTimerRef.current);
    }

    analyticsTimerRef.current = window.setTimeout(() => {
      Analytics.stockAnalysis.search(payload);
      analyticsTimerRef.current = null;
    }, 0);
  }, []);

  const beginAnalysisRequest = useCallback(() => {
    clearPostAnalysisTimers();
    cancelPendingAnalysisScroll();
    setLoading(true);
    resetAnalysisOutputs();
    // 手機在送出分析的當下就定位到五線譜區塊，不等 API 回傳。
    // 以圖表卡片頂端為錨點，避免原本對齊卡片底部而把下方技術指標帶進視窗。
    if (isMobile) {
      // 從送出當下就監聽使用者操作，包含兩個 rAF 等待期間，避免手勢比捲動先發生。
      const cancelOnUserInput = () => cancelPendingAnalysisScroll();
      ['touchstart', 'wheel', 'pointerdown', 'keydown'].forEach((eventName) => {
        window.addEventListener(eventName, cancelOnUserInput, { passive: true });
      });
      const cleanup = () => {
        ['touchstart', 'wheel', 'pointerdown', 'keydown'].forEach((eventName) => {
          window.removeEventListener(eventName, cancelOnUserInput);
        });
        window.clearTimeout(cleanupTimer);
      };
      const cleanupTimer = window.setTimeout(() => {
        cleanup();
        if (analysisScrollCleanupRef.current === cleanup) {
          analysisScrollCleanupRef.current = null;
        }
      }, 1400);
      analysisScrollCleanupRef.current = cleanup;

      const firstFrame = window.requestAnimationFrame(() => {
        const secondFrame = window.requestAnimationFrame(() => {
          analysisScrollFramesRef.current = [];
          const card = chartCardRef.current;
          if (!card) return;
          const top = window.pageYOffset + card.getBoundingClientRect().top - 12;
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        });
        analysisScrollFramesRef.current = [secondFrame];
      });
      analysisScrollFramesRef.current = [firstFrame];
    }
    requestAdDisplay('priceAnalysis', 3);
  }, [cancelPendingAnalysisScroll, clearPostAnalysisTimers, isMobile, requestAdDisplay, resetAnalysisOutputs]);

  const runAnalysisForStock = useCallback((nextStockCode, source, invalidYearsMessage) => {
    const upperClickedCode = nextStockCode.toUpperCase();
    const numYearsToFetch = resolveAnalysisYears(invalidYearsMessage);
    // 回測日期現在是獨立設定（收合面板裡自成一欄），不再綁在「進階模式」下，
    // 否則只設日期、沒改期長的使用者會發現日期被默默丟掉。
    const dateToFetch = backTestDate;

    lastRunKeyRef.current = buildAutoKey(isAdvancedQuery, analysisPeriod, backTestDate);
    lastRunYearsRef.current = isAdvancedQuery ? parseYears(years) : null;
    setDisplayStockCode(upperClickedCode);
    setStockCode(upperClickedCode);
    beginAnalysisRequest();
    queueAnalysisEvent({
      stockCode: upperClickedCode,
      years: numYearsToFetch,
      backTestDate: dateToFetch,
      source
    });
    fetchStockData(upperClickedCode, numYearsToFetch, dateToFetch, true);
  }, [analysisPeriod, backTestDate, beginAnalysisRequest, fetchStockData, isAdvancedQuery, queueAnalysisEvent, resolveAnalysisYears, years]);

  // 同步最新的 runAnalysisForStock 至 ref，讓較早宣告的 handleSuggestionSelect 可以呼叫
  runAnalysisForStockRef.current = runAnalysisForStock;

  // 期長下拉和回測日期是「選一下就完成」的控制項，改了直接重算，像 Google 搜尋
  // 的工具列一樣。自訂年數是打字的欄位，交給 Enter（或移開游標）送出，不猜使用者
  // 什麼時候打完。ref 記著上一次送出的組合，所以首次掛載不觸發。
  const autoKey = buildAutoKey(isAdvancedQuery, analysisPeriod, backTestDate);
  useEffect(() => {
    if (lastRunKeyRef.current === autoKey) {
      return undefined;
    }

    // 還沒有結果時先不動 ref：等第一份結果進來這個 effect 會再跑一次，那時才補送。
    if (!displayedStockCode) {
      return undefined;
    }

    // 與其他觸發路徑一致：未登入就彈登入框，而不是改了設定卻默默沒反應
    if (!isAuthenticated) {
      openDialog('auth', {
        returnPath: location.pathname,
        message: t('protectedRoute.loginRequired')
      });
      return undefined;
    }

    // 連續改設定時只跑最後一次，避免一路打 API
    const timer = window.setTimeout(() => {
      runAnalysisForStockRef.current?.(displayedStockCode, 'settingsChange');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [autoKey, displayedStockCode, isAuthenticated, openDialog, location.pathname, t]);


  const fetchWatchlistStocks = useCallback(async () => {
    if (loadingWatchlist || hasLoadedWatchlist) {
      return;
    }

    if (!isAuthenticated || !user) {
      setWatchlistCategories([]);
      setHasLoadedWatchlist(false);
      return;
    }

    const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const userPlan = user?.plan || 'free';
    const isPro = isTemporaryFreeMode || ['pro', 'premium'].includes(userPlan);

    setLoadingWatchlist(true);
    try {
      const categories = isPro
        ? await watchlistService.getCategoriesLite()
        : await watchlistService.getFreePreview();

      const validCategories = [];
      if (Array.isArray(categories)) {
        categories.forEach(category => {
          if (category.stocks && Array.isArray(category.stocks) && category.stocks.length > 0) {
            validCategories.push({
              id: category.id,
              name: category.name,
              stocks: category.stocks.map(stock => {
                const stockCode = stock.symbol || stock.stockCode || stock.stockSymbol;
                const stockName = ['zh-TW', 'zh-HK'].includes(currentLang)
                  ? (stock.name || stock.nameEn || stock.stockName)
                  : (stock.nameEn || stock.name || stock.stockName);

                return {
                  stockCode: stockCode,
                  name: (stockName && stockName !== stockCode) ? stockName : ''
                };
              })
            });
          }
        });
      }

      setWatchlistCategories(validCategories);
      setHasLoadedWatchlist(true);
    } catch (error) {
      console.error('Failed to fetch watchlist:', error);
      setWatchlistCategories([]);
    } finally {
      setLoadingWatchlist(false);
    }
  }, [currentLang, hasLoadedWatchlist, isAuthenticated, loadingWatchlist, user]);

  useEffect(() => {
    if (!shouldPrefetchWatchlist) {
      return;
    }

    if (loading || (!chartData && !ulbandData)) {
      return;
    }

    if (!isAuthenticated || !user) {
      return;
    }

    fetchWatchlistStocks();
  }, [chartData, fetchWatchlistStocks, isAuthenticated, loading, shouldPrefetchWatchlist, ulbandData, user]);

  // 表單送出
  // 送出的共同路徑：Enter、表單 submit、年數欄位移開游標都走這裡
  const submitAnalysis = () => {
    if (!isAuthenticated) {
      openAnalysisLogin(displayStockCode, t('protectedRoute.loginRequired'));
      return;
    }

    const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const userPlan = user?.plan || 'free';
    const effectiveUserPlan = isTemporaryFreeMode ? 'pro' : userPlan;

    if (!isStockAllowed(displayStockCode, effectiveUserPlan)) {
      openDialog('featureUpgrade', buildStockAccessDialogProps(displayStockCode));
      return;
    }

    if (isAdvancedQuery && parseYears(years) === null) {
      showToast(t('priceAnalysis.toast.invalidYears'), 'error');
      return;
    }

    runAnalysisForStock(displayStockCode, 'manual_price_analysis');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitAnalysis();
  };

  // 初始化資料 (componentDidMount 或 URL/location.state 變化時)
  useEffect(() => {
    const isFromWatchlist = location.state?.fromWatchlist;
    const urlStockCode = searchParams.get('stockCode');
    const urlYears = searchParams.get('years');
    const urlBackTestDate = searchParams.get('backTestDate');
    const shouldResume = location.state?.resumeAfterTrial || location.state?.resumeAfterLogin;
    const resumeKey = shouldResume ? `${location.key}:${urlStockCode}:${urlYears}:${urlBackTestDate}` : null;
    const routeInitKey = `${location.key}:${location.pathname}:${location.search}`;

    // The route's initial setup (including the default SPY request and hot
    // searches) must run once per navigation, not again when auth/user changes.
    // A login/trial return is the one exception: it resumes only after auth is
    // confirmed, and only once for this navigation.
    if (initializedRouteKeyRef.current === routeInitKey) {
      if (shouldResume && isAuthenticated && resumedAnalysisRef.current !== resumeKey) {
        const fetchStock = (urlStockCode || 'SPY').toUpperCase();
        const fetchYears = urlYears || '3.5';
        const numYears = parseFloat(fetchYears);
        const fetchDate = urlBackTestDate || '';
        resumedAnalysisRef.current = resumeKey;
        const effectivePlan = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true'
          ? 'pro'
          : (user?.plan || 'free');

        if (Number.isFinite(numYears) && numYears > 0 && isStockAllowed(fetchStock, effectivePlan)) {
          clearPostAnalysisTimers();
          setLoading(true);
          setDisplayStockCode(fetchStock);
          resetAnalysisOutputs();
          fetchStockData(fetchStock, numYears, fetchDate);
        } else if (Number.isFinite(numYears) && numYears > 0) {
          openDialog('featureUpgrade', {
            ...buildStockAccessDialogProps(fetchStock),
            upgradeUrl: withAnalysisReturnPath(`/${i18n.language}/subscription-plans`, buildAnalysisReturnPath(i18n.language, {
              stockCode: fetchStock, years: fetchYears, backTestDate: fetchDate
            }))
          });
        }
      }
      return;
    }
    initializedRouteKeyRef.current = routeInitKey;

    // Auth refreshes can rerun this effect; resume each navigation only once.
    if (resumeKey && resumedAnalysisRef.current === resumeKey) return;

    // 確定要使用的股票代碼、年份和日期 (從 URL 或預設值)
    let fetchStock = urlStockCode || 'SPY';
    let fetchYears = urlYears || '3.5';
    let fetchDate = urlBackTestDate || '';

    // 更新 state 以反映 URL/預設值，讓表單顯示正確
    setStockCode(fetchStock);
    setDisplayStockCode(fetchStock); // <--- 新增：初始化 displayStockCode
    setBackTestDate(fetchDate);
    if (YEARS_TO_PERIOD[fetchYears]) {
      setIsAdvancedQuery(false);
      const initialPeriod = YEARS_TO_PERIOD[fetchYears];
      setAnalysisPeriod(initialPeriod);
      lastRunKeyRef.current = buildAutoKey(false, initialPeriod, fetchDate);
      lastRunYearsRef.current = null;
      setYears(fetchYears);
    } else {
      setIsAdvancedQuery(true);
      setYears(fetchYears);
      lastRunKeyRef.current = buildAutoKey(true, null, fetchDate);
      lastRunYearsRef.current = parseYears(fetchYears);
    }

    // 驗證執行分析所需的參數
    const numYears = parseFloat(fetchYears);
    const areParamsSufficientForFetch = fetchStock && !isNaN(numYears) && numYears > 0;

    // 判斷是否應該自動執行初始查詢
    let shouldAutoFetch = false;
    if (areParamsSufficientForFetch) {
      // 如果參數有效，檢查是否來自 Watchlist 或 股票代碼是 SPY
      if (isFromWatchlist || fetchStock.toUpperCase() === 'SPY') {
        shouldAutoFetch = true;
      }
      if (shouldResume) {
        shouldAutoFetch = false;
        if (isAuthenticated) {
          resumedAnalysisRef.current = resumeKey;
          const effectivePlan = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true' ? 'pro' : (user?.plan || 'free');
          if (isStockAllowed(fetchStock.toUpperCase(), effectivePlan)) {
            shouldAutoFetch = true;
          } else {
            openDialog('featureUpgrade', {
              ...buildStockAccessDialogProps(fetchStock),
              upgradeUrl: withAnalysisReturnPath(`/${i18n.language}/subscription-plans`, buildAnalysisReturnPath(i18n.language, {
                stockCode: fetchStock, years: fetchYears, backTestDate: fetchDate
              }))
            });
          }
        }
      }
    }

    // 根據判斷結果執行操作
    if (shouldAutoFetch) {
      clearPostAnalysisTimers();
      setLoading(true);
      setDisplayStockCode(fetchStock.toUpperCase());
      resetAnalysisOutputs();
      // 執行初始查詢
      fetchStockData(fetchStock, numYears, fetchDate);
    } else if (urlYears && (isNaN(numYears) || numYears <= 0)) {
      console.error("Invalid years parameter from URL:", fetchYears);
      showToast(t('priceAnalysis.toast.invalidYears'), 'error');
      // 清除圖表數據        setChartData(null);
      setUlbandData(null);
      // 清空時也清空 key 和 value
      setAnalysisResult({ price: null, sentimentKey: null, sentimentValue: null });
      setDisplayedStockCode('');
    } else {
      // 非自動查詢情況 (例如直接訪問非 SPY 股票, 刷新非 SPY 股票頁面等)
      // 清除可能殘留的圖表數據 (除非正在手動載入)
      if (!loading) {
        setChartData(null);
        setIndicatorRanges(null);
        setUlbandData(null);
        // 清空時也清空 key 和 value
        setAnalysisResult({ price: null, sentimentKey: null, sentimentValue: null });
        setDisplayedStockCode('');
      }
    }

    // 新增：useEffect 鉤子以獲取熱門搜尋數據
    const fetchHotSearches = async () => {
      try {
        // 使用增強的 API 客戶端，自動處理認證和重試
        const response = await enhancedApiClient.get('/api/hot-searches', {
          timeout: 15000,
          maxRetries: 2, // 減少重試次數以避免過多請求
          retryDelay: 500 // 較短的重試延遲
        });
        // 假設 API 回應格式為 { data: { top_searches: [...] } }
        if (response.data && response.data.data && Array.isArray(response.data.data.top_searches)) {
          const latestSearches = normalizeHotSearches(response.data.data.top_searches);
          if (latestSearches.length > 0) {
            setHotSearches(latestSearches);
            saveHotSearchesCache(latestSearches);
          }
        } else {
          console.warn('Hot searches data is not in expected format:', response.data);
        }
      } catch (error) {
        console.error("Error fetching hot searches:", error); // 添加這行

        // 只在非 403 錯誤時顯示錯誤提示，避免認證問題時的重複提示
        if (error.response?.status !== 403) {
          handleApiError(error, showToast, t);
        }
      }
    };

    fetchHotSearches();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, location.key, location.pathname, location.search, location.state, isAuthenticated, user, fetchStockData, clearPostAnalysisTimers, resetAnalysisOutputs, showToast, t, openDialog, buildStockAccessDialogProps, i18n.language]);

  // 新增：當 watchlist 資料載入完成時，預設全部收合
  useEffect(() => {
    if (watchlistCategories.length > 0) {
      const initialCollapsedState = {};
      watchlistCategories.forEach(category => {
        initialCollapsedState[category.id] = true; // 預設全部收合
      });
      setCollapsedCategories(initialCollapsedState);
    }
  }, [watchlistCategories]);





  // 新增：處理熱門搜尋項目點擊事件
  const handleHotSearchClick = (searchItem) => { // 參數名稱改為 searchItem 以清晰表示它是一個物件
    // 新增：檢查登入狀態
    if (!isAuthenticated) {
      openAnalysisLogin(searchItem.keyword, t('protectedRoute.loginRequired'));
      return;
    }

    // 新增：檢查股票代碼限制
    const isTemporaryFreeMode2 = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const userPlan = user?.plan || 'free'; // 從 auth context 獲取實際用戶計劃
    const effectiveUserPlan2 = isTemporaryFreeMode2 ? 'pro' : userPlan;
    const upperClickedCode = searchItem.keyword.toUpperCase();
    if (!isStockAllowed(upperClickedCode, effectiveUserPlan2)) {
      // 顯示功能升級對話框
      openDialog('featureUpgrade', buildStockAccessDialogProps(upperClickedCode));
      return;
    }

    runAnalysisForStock(upperClickedCode, 'hotSearch', t('priceAnalysis.toast.invalidYearsHotSearch'));
  };

  // 新增：處理免費股票清單點擊事件
  const handleFreeStockClick = (ticker) => {
    // 新增：檢查登入狀態
    if (!isAuthenticated) {
      openAnalysisLogin(ticker, t('protectedRoute.loginRequired'));
      return;
    }

    // 免費股票清單中的股票都是允許的，但仍然檢查一下
    const isTemporaryFreeMode3 = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
    const userPlan = user?.plan || 'free';
    const effectiveUserPlan3 = isTemporaryFreeMode3 ? 'pro' : userPlan;
    const upperClickedCode = ticker.toUpperCase();
    if (!isStockAllowed(upperClickedCode, effectiveUserPlan3)) {
      // 理論上不應該發生，但為了安全起見
      openDialog('featureUpgrade', buildStockAccessDialogProps(upperClickedCode));
      return;
    }

    runAnalysisForStock(upperClickedCode, 'freeStockList', t('priceAnalysis.toast.invalidYearsFreeStock'));
  };

  // 新增：處理 Watchlist Tab 點擊事件
  const handleWatchlistTabClick = () => {
    userManuallyChangedTabRef.current = true;
    // 檢查登入狀態
    if (!isAuthenticated) {
      openDialog('auth', {
        returnPath: location.pathname,
        message: t('priceAnalysis.watchlistQuickAccess.loginRequired')
      });
      return;
    }

    // Free users see the platform-curated preview; Pro users see their personal list.
    setActiveQuickSelectTab('watchlist');

    if (!hasLoadedWatchlist && !loadingWatchlist) {
      fetchWatchlistStocks();
    }
  };

  // 新增：切換 Watchlist 分類收合狀態（帶智能滾動）
  const toggleCategoryCollapse = (categoryId, event) => {
    const isCurrentlyCollapsed = collapsedCategories[categoryId];

    setCollapsedCategories(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId]
    }));

    // 如果是展開操作，滾動到該分類標題
    if (isCurrentlyCollapsed && event?.currentTarget) {
      setTimeout(() => {
        try {
          const element = event.currentTarget;
          if (!element) return;

          const container = element.closest('.quick-select-content');
          if (container && element.offsetTop !== undefined) {
            const elementTop = element.offsetTop;
            container.scrollTo({
              top: elementTop - 8, // 8px 的頂部間距
              behavior: 'smooth'
            });
          }
        } catch (error) {
          console.warn('Smart scroll failed:', error);
        }
      }, 50); // 等待 DOM 更新
    }
  };

  // 新增：處理 Watchlist 股票點擊事件
  const handleWatchlistStockClick = (stockCode) => {
    // 防禦性檢查
    if (!stockCode) {
      console.error('Stock code is undefined');
      return;
    }

    const upperClickedCode = stockCode.toUpperCase();

    runAnalysisForStock(upperClickedCode, 'watchlist');
  };

  // 切換簡易/進階查詢模式

  // 定義用於結構化數據的 JSON-LD
  const priceAnalysisJsonLd = useMemo(() => {
    const appSchema = {
      "@type": "SoftwareApplication",
      "name": t('priceAnalysis.jsonLd.name'),
      "description": t('priceAnalysis.jsonLd.description'),
      "applicationCategory": "BusinessApplication",
      "operatingSystem": "Web",
      "url": `${window.location.origin}/${currentLang}/priceanalysis`,
      "inLanguage": currentLang,
      "potentialAction": {
        "@type": "SearchAction",
        "target": `${window.location.origin}/${currentLang}/priceanalysis?stockCode={stockCode}&years={years}&backTestDate={backTestDate}`,
        "query-input": "required name=stockCode,years,backTestDate"
      }
    };

    const faqItems = [
      {
        question: t('priceAnalysis.description.overview.title'),
        answer: t('priceAnalysis.description.overview.content')
      },
      {
        question: t('priceAnalysis.description.sd.title'),
        answer: [
          t('priceAnalysis.description.sd.point1'),
          t('priceAnalysis.description.sd.point2'),
          t('priceAnalysis.description.sd.point3'),
          t('priceAnalysis.description.sd.point4')
        ].join(' ')
      },
      {
        question: t('priceAnalysis.description.ulband.title'),
        answer: [
          t('priceAnalysis.description.ulband.point1'),
          t('priceAnalysis.description.ulband.point2'),
          t('priceAnalysis.description.ulband.point3')
        ].join(' ')
      },
      {
        question: t('priceAnalysis.description.tips.title'),
        answer: [
          t('priceAnalysis.description.tips.usage'),
          t('priceAnalysis.description.tips.limitation')
        ].join(' ')
      }
    ];

    return {
      "@context": "https://schema.org",
      "@graph": [
        appSchema,
        {
          "@type": "FAQPage",
          "mainEntity": faqItems.map((item) => ({
            "@type": "Question",
            "name": item.question,
            "acceptedAnswer": {
              "@type": "Answer",
              "text": item.answer
            }
          }))
        }
      ]
    };
  }, [t, currentLang]);

  // 兩張價格圖依目前可見期間共用縱軸；縮放時間時，價格軸也跟著調整。
  const sharedPriceRange = useMemo(() => {
    if (!chartData && !ulbandData) return null;
    const hasRange = Number.isFinite(bandXRange?.min) && Number.isFinite(bandXRange?.max);
    let min = Infinity;
    let max = -Infinity;

    const includeSeries = (dates, series) => {
      if (!Array.isArray(dates)) return;
      for (let index = 0; index < dates.length; index += 1) {
        if (hasRange) {
          const time = new Date(dates[index]).getTime();
          if (!Number.isFinite(time) || time < bandXRange.min || time > bandXRange.max) continue;
        }
        for (const values of series) {
          const value = values?.[index];
          if (!Number.isFinite(value)) continue;
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
    };

    if (chartData) includeSeries(chartData.labels, chartData.datasets.map((dataset) => dataset.data));
    if (ulbandData) includeSeries(ulbandData.dates, [ulbandData.prices, ulbandData.upperBand, ulbandData.lowerBand, ulbandData.ma20]);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    const padding = Math.max((max - min) * 0.08, Math.abs(max) * 0.003, 0.01);
    return { min: Math.max(0, min - padding), max: max + padding };
  }, [bandXRange, chartData, ulbandData]);

  // 優化 Line Chart Options
  const hasBandBelow = Boolean(ulbandData);
  const lineChartOptions = useMemo(() => {
    const visibleXRange = Number.isFinite(bandXRange?.min) && Number.isFinite(bandXRange?.max)
      ? { min: bandXRange.min, max: bandXRange.max }
      : null;
    const options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      // 手機由 useMobileTouchHandler 統一掌控觸控，不讓 Chart.js 直接吃 touchstart/touchmove/click 提前開 tooltip；
      // 保留 mousemove/mouseout 以維持窄視窗桌機滑鼠 hover，且不影響 Hammer.js 雙指 pinch。
      ...(isMobile ? { events: ['mousemove', 'mouseout'] } : {}),
      scales: {
        x: {
          type: 'time',
          time: {
            // unit 會在下方動態添加
            displayFormats: { day: 'MM/dd', week: 'MM/dd', month: 'yyyy/MM', quarter: "yyyy/'Q'Q", year: 'yyyy' },
            tooltipFormat: 'yyyy/MM/dd'
          },
          ticks: {
            // 通道圖就疊在正下方且共用時間軸，兩個日期軸會重複又吃掉高度，
            // 所以有通道圖時主圖只留刻度線、不畫文字。
            display: !hasBandBelow,
            maxTicksLimit: isMobile ? 4 : 6,
            autoSkip: true,
            maxRotation: isMobile ? 45 : 0,
            minRotation: isMobile ? 45 : 0,
            font: { size: isMobile ? 10 : 12 }
          },
          // Y 軸依可見資料重算時，仍需保留使用者剛調整的 X 軸範圍。
          ...(visibleXRange || (xAxisMax && { max: xAxisMax }))
        },
        y: {
          position: 'right',
          ...(sharedPriceRange || {}),
          grid: { drawBorder: true },
          ticks: {
            ...(isMobile ? { maxTicksLimit: 5, font: { size: 10 } } : {}),
            callback: yTickLabelFormatter
          }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: true,
          mode: 'index',
          intersect: false,
          usePointStyle: true,
          position: isMobile ? 'priceAnalysisMobile' : 'nearest',
          backgroundColor: '#ffffff',
          titleColor: '#000000',
          bodyColor: '#000000',
          borderColor: '#cccccc',
          borderWidth: 1,
          yAlign: tooltipYAlign,
          xAlign: tooltipXAlign,
          // 手機提示改為斜向避開價格點，箭頭不再指向已偏移的位置。
          caretSize: isMobile ? 0 : 6,
          caretPadding: isMobile ? 64 : 35,
          ...(isMobile ? { padding: 4, bodySpacing: 0, titleMarginBottom: 3 } : {}),
          displayColors: true,
          callbacks: {
            labelColor: tooltipLabelColorFormatter,
            label: tooltipLabelFormatter
          },
          itemSort: (a, b) => b.parsed.y - a.parsed.y
        },

        annotation: {
          annotations: chartAnnotations
        },
        zoom: lineChartZoomOptions
      },
      interaction: { mode: 'index', intersect: false },
      hover: { mode: 'index', intersect: false },
      layout: { padding: { left: 10, right: 15, top: 20, bottom: hasBandBelow ? 4 : 25 } },
      clip: false
    };

    // 動態添加 time unit (如果 chartData 存在)
    if (chartData?.timeUnit) {
      options.scales.x.time.unit = chartData.timeUnit;
    }

    return options;
  }, [bandXRange, chartAnnotations, chartData?.timeUnit, hasBandBelow, isMobile, lineChartZoomOptions, sharedPriceRange, tooltipLabelColorFormatter, tooltipLabelFormatter, tooltipXAlign, tooltipYAlign, xAxisMax, yTickLabelFormatter]);

  return (
    <PageContainer
      // 使用 t() 翻譯 PageContainer props
      title={t('priceAnalysis.pageTitle')}
      description={t('priceAnalysis.pageDescription')}
      keywords={t('priceAnalysis.keywords')}

      ogUrl={`${window.location.origin}/${currentLang}/priceanalysis`}
      ogType="website"
      jsonLd={priceAnalysisJsonLd}
    >

      <div className="price-analysis-view">
        <div className="content-layout-container">
          <div className="dashboard">

            {/* 左側清單：窄欄、無外框、整欄延伸 */}
            <aside className="pa-sidenav">
              <div className="quick-select-section">
                {/* Tab 導航 */}
                <div className="quick-select-tabs">
                  <button
                    className={`quick-select-tab ${activeQuickSelectTab === 'freeStocks' ? 'active' : ''}`}
                    onClick={() => { userManuallyChangedTabRef.current = true; setActiveQuickSelectTab('freeStocks'); }}
                  >
                    {t('priceAnalysis.quickSelect.tabs.freeStocks')}
                  </button>
                  <button
                    className={`quick-select-tab watchlist-tab ${activeQuickSelectTab === 'watchlist' ? 'active' : ''}`}
                    onClick={handleWatchlistTabClick}
                  >
                    {t('priceAnalysis.quickSelect.tabs.watchlist')}
                  </button>
                </div>

                {/* Tab 內容 */}
                <div className="quick-select-content">

                  {activeQuickSelectTab === 'freeStocks' && (
                    <div className="free-stocks-tab-content">
                      <FreeStockList
                        onStockSelect={handleFreeStockClick}
                        className="integrated-free-stock-list"
                        defaultExpandedRegionKey="global"
                      />
                    </div>
                  )}

                  {activeQuickSelectTab === 'watchlist' && (
                    <div className="watchlist-tab-content">
                      {loadingWatchlist ? (
                        <div className="quick-select-loading-state watchlist-loading-state" aria-live="polite" aria-busy="true">
                          <div className="quick-select-loading-header">
                            <div className="quick-select-loading-title-skeleton quick-select-skeleton-block" />
                            <div className="quick-select-loading-subtitle-skeleton quick-select-skeleton-block" />
                          </div>
                          {[0, 1].map((groupIndex) => (
                            <div key={groupIndex} className="quick-select-loading-group watchlist-loading-group">
                              <div className="quick-select-loading-title-skeleton watchlist-loading-category-skeleton quick-select-skeleton-block" />
                              <div className="quick-select-loading-list watchlist-loading-list">
                                {[0, 1, 2].map((itemIndex) => (
                                  <div key={itemIndex} className="quick-select-loading-item watchlist-loading-item">
                                    <div className="quick-select-loading-ticker-skeleton quick-select-skeleton-block" />
                                    <div className="quick-select-loading-name-skeleton quick-select-skeleton-block" />
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : watchlistCategories.length > 0 ? (
                        <div className="watchlist-categories-container">
                          {watchlistCategories.map((category) => (
                            <div key={category.id} className="watchlist-category-group">
                              <h4
                                className={`watchlist-category-title collapsible ${collapsedCategories[category.id] ? 'collapsed' : ''}`}
                                onClick={(e) => toggleCategoryCollapse(category.id, e)}
                                role="button"
                                tabIndex={0}
                                onKeyPress={(e) => e.key === 'Enter' && toggleCategoryCollapse(category.id, e)}
                              >
                                <span className="category-title-text">{category.name}</span>
                                <span className="category-count-badge">{category.stocks.length}</span>
                                <svg
                                  className={`collapse-icon ${collapsedCategories[category.id] ? 'collapsed' : ''}`}
                                  width="16"
                                  height="16"
                                  viewBox="0 0 16 16"
                                  fill="none"
                                >
                                  <path
                                    d="M4 6L8 10L12 6"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                              </h4>
                              {!collapsedCategories[category.id] && (
                                <div className="watchlist-stock-list">
                                  {category.stocks.map((stock, index) => (
                                    <div
                                      key={`${category.id}-${stock.stockCode}-${index}`}
                                      className="watchlist-stock-item"
                                      onClick={() => handleWatchlistStockClick(stock.stockCode)}
                                      role="button"
                                      tabIndex={0}
                                      onKeyPress={(e) => e.key === 'Enter' && handleWatchlistStockClick(stock.stockCode)}
                                    >
                                      <div className="watchlist-stock-info">
                                        <span className="watchlist-stock-ticker">{stock.stockCode}</span>
                                        {stock.name && stock.name !== stock.stockCode && (
                                          <span className="watchlist-stock-name">{stock.name}</span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="watchlist-empty-state">
                          <p className="no-data-text">{t('priceAnalysis.watchlistQuickAccess.noData')}</p>
                          <p className="hint-text">{t('priceAnalysis.watchlistQuickAccess.addStocksHint')}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

            </aside>

            <div className="pa-main">
              <div className="pa-workspace">
                <header className="pa-intro">
                  <h1>{t('priceAnalysis.heading')}</h1>
                  <p>{t('priceAnalysis.subtitle')}</p>
                  <button
                    type="button"
                    className="pa-overview-trigger"
                    onClick={() => setShowOverviewDialog(true)}
                    aria-haspopup="dialog"
                  >
                    <span>{t('priceAnalysis.description.overview.title')}</span>
                    <span className="pa-overview-trigger__chevron" aria-hidden="true">›</span>
                  </button>
                  <button
                    type="button"
                    className="pa-tour-launch"
                    onClick={() => setShowTour(true)}
                    disabled={!chartData || loading}
                    aria-haspopup="dialog"
                  >
                    {t('priceAnalysis.tour.start')}
                  </button>
                </header>
              {/* 查詢列與結果留在右側工作區；寬螢幕時與頁首並排。 */}
              <div className="pa-topbar">
                <form className="pa-searchbar" onSubmit={handleSubmit} role="search">
                  <span className="pa-searchbar__icon" aria-hidden="true">🔍</span>

                  <div className="stock-input-wrapper" ref={stockInputWrapperRef}>
                    <input
                      type="text"
                      className="form-control"
                      onChange={handleStockCodeChange}
                      onKeyDown={handleStockInputKeyDown}
                      onFocus={() => {
                        if (stockSuggestions.length > 0) setShowSuggestions(true);
                      }}
                      // 使用 t() 翻譯 placeholder
                      placeholder={t('priceAnalysis.form.stockCodePlaceholder')}
                      required
                      autoComplete="off"
                      role="combobox"
                      aria-expanded={showSuggestions && stockSuggestions.length > 0}
                      aria-controls="stock-suggestions-listbox"
                      aria-activedescendant={
                        highlightedSuggestion >= 0
                          ? `stock-suggestion-${highlightedSuggestion}`
                          : undefined
                      }
                      // 保持 defaultValue 或 value 的邏輯不變 (如果需要)
                      value={displayStockCode} // 改為受控組件
                    />
                    {loading ? <span className="pa-searchbar__spinner" aria-label={t('priceAnalysis.form.buttonAnalyzing')} /> : null}
                    {showSuggestions && stockSuggestions.length > 0 && (
                      <ul
                        id="stock-suggestions-listbox"
                        className="stock-suggestions"
                        role="listbox"
                      >
                        {stockSuggestions.map((s, idx) => (
                          <li
                            key={`${s.symbol}-${s.market || ''}`}
                            id={`stock-suggestion-${idx}`}
                            ref={(node) => {
                              suggestionItemRefs.current[idx] = node;
                            }}
                            className={`stock-suggestion-item${
                              idx === highlightedSuggestion ? ' is-highlighted' : ''
                            }`}
                            role="option"
                            aria-selected={idx === highlightedSuggestion}
                            onMouseEnter={() => setHighlightedSuggestion(idx)}
                            onMouseDown={(e) => {
                              // 用 mousedown 避免 input 先觸發 blur 關閉下拉
                              e.preventDefault();
                              handleSuggestionSelect(s);
                            }}
                          >
                            <span className="stock-suggestion-symbol">{s.symbol}</span>
                            <span className="stock-suggestion-name">{s.name}</span>
                            {(() => {
                              const badge = marketBadgeFor(s.market);
                              if (!badge || !badge.flag) return null;
                              return (
                                <span
                                  className="stock-suggestion-market"
                                  role="img"
                                  aria-label={badge.label}
                                  title={badge.label}
                                >
                                  {badge.flag}
                                </span>
                              );
                            })()}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* 表單沒有可見的送出按鈕時，瀏覽器只在「只有一個文字欄位」的情況下才
                處理 Enter。這裡有股票代碼、回測日期（自訂時還多一個年數），所以要
                補一顆看不見的 submit，Enter 才會跟 Google 搜尋一樣直接送出。 */}
            <button type="submit" className="pa-hidden-submit" tabIndex={-1} aria-hidden="true" />

            <div className="pa-searchbar__controls">
                    {/* 期長攤成一排，比下拉少一次點擊。三個週期各自的位階放在結果列的
                        「其他週期情緒」，這裡只負責切換。 */}
                    <div
                      className="pa-horizon"
                      role="group"
                      aria-label={t('priceAnalysis.form.analysisPeriodLabel')}
                      title={t('priceAnalysis.form.analysisPeriodHint')}
                    >
                      {HORIZON_OPTIONS.map(({ key, labelKey }) => (
                        <button
                          type="button"
                          key={key}
                          className={`pa-horizon__btn${!isAdvancedQuery && analysisPeriod === key ? ' is-active' : ''}`}
                          aria-pressed={!isAdvancedQuery && analysisPeriod === key}
                          onClick={() => handlePeriodSelect(key)}
                        >
                          {t(labelKey)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={`pa-horizon__btn${isAdvancedQuery ? ' is-active' : ''}`}
                        aria-pressed={isAdvancedQuery}
                        onClick={() => handlePeriodSelect('custom')}
                      >
                        {t('priceAnalysis.form.periodCustom')}
                      </button>
                    </div>

                    {isAdvancedQuery ? (
                      <input
                        type="text"
                        inputMode="decimal"
                        className="pa-years-input"
                        aria-label={t('priceAnalysis.form.yearsPlaceholder')}
                        placeholder={t('priceAnalysis.form.yearsPlaceholder')}
                        onChange={handleYearsChange}
                        onBlur={handleYearsBlur}
                        value={years}
                      />
                    ) : null}

                    {shouldLoadBacktestDatePicker ? (
                      <Suspense fallback={renderDeferredDatePickerFallback()}>
                        <DeferredBacktestDatePicker
                          backTestDate={backTestDate}
                          setBackTestDate={setBackTestDate}
                          placeholderText={t('priceAnalysis.form.backTestDatePlaceholder')}
                          title={t('priceAnalysis.form.backTestDateHint')}
                          autoFocus
                        />
                      </Suspense>
                    ) : (
                      <BacktestDatePickerTrigger
                        backTestDate={backTestDate}
                        placeholderText={t('priceAnalysis.form.backTestDatePlaceholder')}
                        title={t('priceAnalysis.form.backTestDateHint')}
                        onClick={() => setShouldLoadBacktestDatePicker(true)}
                      />
                    )}
                  </div>
                </form>
              </div>

              <div className="pa-hot-search-slot" aria-hidden={hotSearches.length === 0}>
                {hotSearches.length > 0 ? (
                  <>
                    <span className="pa-hot-row__label">{t('priceAnalysis.quickSelect.tabs.hotSearches')}</span>
                    <div
                      className={`pa-hot-row__items${shouldScrollHotSearches ? ' is-scrolling' : ''}`}
                      ref={hotSearchViewportRef}
                    >
                      <div className="pa-hot-row__track">
                        {(shouldScrollHotSearches ? [0, 1] : [0]).map((copyIndex) => (
                          <div
                            key={copyIndex}
                            className="pa-hot-row__group"
                            ref={copyIndex === 0 ? hotSearchGroupRef : null}
                            aria-hidden={copyIndex === 1}
                          >
                            {hotSearches.map((searchItem, index) => (
                              <button
                                type="button"
                                key={`${searchItem.keyword}-${index}`}
                                className="pa-hot-chip"
                                tabIndex={copyIndex === 1 ? -1 : 0}
                                onClick={() => handleHotSearchClick(searchItem)}
                                title={searchItem.name && searchItem.name !== searchItem.keyword
                                  ? `${searchItem.keyword} ${searchItem.name}`
                                  : searchItem.keyword}
                              >
                                <span className="pa-hot-chip__ticker">{searchItem.keyword}</span>
                                {searchItem.name && searchItem.name !== searchItem.keyword ? (
                                  <span className="pa-hot-chip__name">{searchItem.name}</span>
                                ) : null}
                              </button>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                ) : null}
              </div>


              {/* 主圖表區塊 */}
              {hasChartData && !showGuestLoginPrompt ? (
                <Suspense fallback={renderChartWorkspaceFallback(t, isAdvancedQuery ? null : analysisPeriod, chartCardRef, guideArticleUrl)}>
                  <PriceAnalysisChartWorkspace
                    isMobile={isMobile}
                    loading={loading}
                    isPending={isPending}
                    chartRef={chartRef}
                    ulbandChartRef={ulbandChartRef}
                    chartCardRef={chartCardRef}
                    chartData={chartData}
                    indicatorRanges={indicatorRanges}
                    localizedChartData={localizedChartData}
                    lineChartOptions={lineChartOptions}
                    sharedPriceRange={sharedPriceRange}
                    ulbandData={ulbandData}
                    bandXRange={bandXRange}
                    onAfterZoom={syncBandRange}
                    onMainChartReady={handleMainChartReady}
                    displayedStockCode={displayedStockCode}
                    analysisResult={analysisResult}
                    displayedHorizonKey={isAdvancedQuery ? null : analysisPeriod}
                    analysisSentimentText={analysisSentimentText}
                    getSentimentSuffix={getSentimentSuffix}
                    combinedStateKey={getCombinedStateKey(analysisResult.sentimentKey, analysisResult.channelState)}
                    signalLadder={getSignalLadder({
                      sentimentKey: analysisResult.sentimentKey,
                      alignment: analysisResult.alignment,
                      marketExtreme: analysisResult.marketExtreme
                    })}
                    formatPrice={formatPrice}
                    onAddToWatchlist={handleOpenAddToWatchlist}
                    isOpeningAddToWatchlist={isLoadingAddToWatchlist}
                    articleUrl={guideArticleUrl}
                    t={t}
                  />
                </Suspense>
              ) : loading ? (
                renderChartWorkspaceFallback(t, isAdvancedQuery ? null : analysisPeriod, chartCardRef, guideArticleUrl)
              ) : (
                <div className="chart-card" ref={chartCardRef}>
                  <div className="chart-container">
                    <PriceAnalysisSummary t={t} displayedHorizonKey={isAdvancedQuery ? null : analysisPeriod} articleUrl={guideArticleUrl} />
                    <div className="chart-content">
                      <div className={`chart-placeholder${showGuestLoginPrompt ? ' chart-placeholder--guest-login' : ''}`}>
                        {showGuestLoginPrompt ? (
                          <div className="pa-guest-analysis-prompt">
                            <p>{t('priceAnalysis.prompt.loginToAnalyze')}</p>
                            <button
                              type="button"
                              className="pa-guest-analysis-login"
                              onClick={() => openAnalysisLogin(pendingGuestStockCode, t('protectedRoute.loginRequired'))}
                            >
                              {t('userActions.login')}
                            </button>
                          </div>
                        ) : t('priceAnalysis.prompt.enterSymbol')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              </div>

              {/* 說明區塊：跟圖表同一欄，左欄整條讓給清單往下發展 */}
              {shouldLoadDescriptionTabs ? (
                <Suspense fallback={renderDescriptionFallback()}>
                  <PriceAnalysisDescription t={t} articleUrl={guideArticleUrl} />
                </Suspense>
              ) : null}
            </div>
          </div>

          <Dialog
            open={showOverviewDialog}
            onClose={() => setShowOverviewDialog(false)}
            title={t('priceAnalysis.description.overview.title')}
            className="pa-overview-dialog"
            maxWidth="md"
          >
            <p className="pa-overview-dialog__body">
              {t('priceAnalysis.description.overview.content')}
            </p>
            <ul className="pa-overview-dialog__notes">
              <li>{t('priceAnalysis.description.tips.usage')}</li>
              <li>{t('priceAnalysis.description.tips.limitation')}</li>
            </ul>
            <div className="pa-overview-dialog__footer">
              <a
                className="pa-overview-dialog__link"
                href={guideArticleUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>{t('priceAnalysis.description.overview.readMore')}</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          </Dialog>

          <AddToWatchlistDialog
            open={addToWatchlistOpen}
            categories={addToWatchlistCategories}
            stockCode={displayedStockCode}
            stockPriceText={analysisResult?.price != null ? `$${formatPrice(analysisResult.price)}` : null}
            sentimentText={analysisSentimentText}
            sentimentTone={getSentimentSuffix(analysisResult.sentimentKey)}
            saving={isAddingToWatchlist}
            onClose={() => setAddToWatchlistOpen(false)}
            onSubmit={handleAddToWatchlist}
          />


        </div> {/* 結束 content-layout-container */}

        {showTour ? (
          <Suspense fallback={null}>
            <PriceAnalysisTour t={t} onFinish={() => setShowTour(false)} />
          </Suspense>
        ) : null}
      </div>

      {/* 條件式渲染 Toast 元件 */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={hideToast}
        />
      )}
    </PageContainer>
  );
}
