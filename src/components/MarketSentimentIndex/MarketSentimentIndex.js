import { socialImagePath } from '../../utils/socialMetadata';
import React, { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { handleApiError } from '../../utils/errorHandler';
import { Analytics } from '../../utils/analytics';
import { useAuth } from '../Auth/useAuth';
import { useDialog } from '../Common/Dialog/useDialog';
import { fetchFreeTrialEligibility } from '../../services/freeTrialService';
import { canSeeFreeTrial } from '../../utils/freeTrialRollout';
import { buildTrialReturnPath, withTrialContext } from '../../utils/trialNavigation';
import './MarketSentimentIndex.css';

import MarketSentimentGauge from './MarketSentimentGauge';
import { Dialog } from '../Common/Dialog/Dialog';
import { FeatureUpgradeDialog } from '../Common/Dialog/FeatureUpgradeDialog';
import PageContainer from '../PageContainer/PageContainer';
import { getSentiment } from '../../utils/sentimentUtils';
import { useAdContext } from '../Common/InterstitialAdModal/AdContext';
import { useTranslation } from 'react-i18next';
import { useToastManager } from '../Watchlist/hooks/useToastManager';
import { Toast } from '../Watchlist/components/Toast';
import { formatPrice } from '../../utils/priceUtils';
import enhancedApiClient from '../../utils/enhancedApiClient';
import { getCompositeComparisonSnapshots } from './comparisonSnapshots';
import { useDeferredFeature } from '../../hooks/useDeferredFeature';
import {
  extremeFearPulsePlugin,
  generateHistoryLegendLabels,
  restrictedWindowMaskPlugin,
  selectedSnapshotDatePlugin
} from './historyChartPlugins';
import { US_MARKET_SENTIMENT_CONFIG } from './marketConfigs';
import { adaptDetailPayload, adaptHistoryPayload, adaptSummaryPayload } from './sentimentAdapters';
import { extractRecentExtremes, selectHistoricalLowPoints } from './historicalLowPointUtils';
import { getIntlLocale } from '../../locales/localeConfig';
import { getMarketSentimentUiCopy, resolveMarketLocaleText } from './marketLocaleCopy';
import { getIndicatorSectionCopy } from './indicatorSectionCopy';
import { MARKET_SENTIMENT_TOUR_STORAGE_KEY } from './tourStorageKey';
import {
  findIndicatorEntry,
  getDuplicateIndicatorKeyGroups,
  getIndicatorKeysMissingTranslations,
  getIndicatorValueByKey,
  getUnconfiguredIndicatorKeys,
  mergeIndicatorEntriesByNormalizedKey,
  normalizeIndicatorKey,
  orderIndicatorEntries
} from './indicatorOrdering';

const getHeroViewFromSearch = (search) => (new URLSearchParams(search || '').get('view') === 'history' ? 'history' : 'current');

const MarketSentimentDescriptionSection = lazy(() => import('./MarketSentimentDescriptionSection'));
const DeferredHistoryWorkspace = lazy(() => import('./DeferredHistoryWorkspace'));
const IndicatorItem = lazy(() => import('../IndicatorItem/IndicatorItem'));
const MarketSentimentTour = lazy(() => import('./MarketSentimentTour'));

const HeroReferenceStrip = React.memo(function HeroReferenceStrip({
  comparisonSnapshots,
  currentLang,
  formattedRestrictionCutoffDate,
  isRestrictedPreview,
  t
}) {
  if (!comparisonSnapshots.previousDay && !comparisonSnapshots.previousWeek && !comparisonSnapshots.previousMonth && !comparisonSnapshots.previousQuarter) {
    return null;
  }

  return (
    <div className="panel-reference-block" aria-label={t('marketSentiment.gauge.comparison.ariaLabel')}>
      <span className="panel-reference-label">
        {isRestrictedPreview
          ? t('marketSentiment.dataLimitation.historicalSnapshotLabel', { date: formattedRestrictionCutoffDate })
          : getMarketSentimentUiCopy('recentReference', currentLang)}
      </span>
      <div className="panel-comparison-strip">
        {comparisonSnapshots.previousDay && (
          <div className="panel-comparison-card">
            <span className="panel-comparison-label">
              {t('marketSentiment.gauge.comparison.previousDay')}
            </span>
            <div className="panel-comparison-valueGroup">
              <span className="panel-comparison-score">
                {comparisonSnapshots.previousDay.score}
              </span>
              <span className={`panel-comparison-sentiment sentiment-${comparisonSnapshots.previousDay.sentimentKey.split('.').pop()}`}>
                {comparisonSnapshots.previousDay.sentimentLabel}
              </span>
            </div>
          </div>
        )}
        {comparisonSnapshots.previousWeek && (
          <div className="panel-comparison-card">
            <span className="panel-comparison-label">
              {t('marketSentiment.gauge.comparison.previousWeek')}
            </span>
            <div className="panel-comparison-valueGroup">
              <span className="panel-comparison-score">
                {comparisonSnapshots.previousWeek.score}
              </span>
              <span className={`panel-comparison-sentiment sentiment-${comparisonSnapshots.previousWeek.sentimentKey.split('.').pop()}`}>
                {comparisonSnapshots.previousWeek.sentimentLabel}
              </span>
            </div>
          </div>
        )}
        {comparisonSnapshots.previousMonth && (
          <div className="panel-comparison-card">
            <span className="panel-comparison-label">
              {t('marketSentiment.gauge.comparison.previousMonth')}
            </span>
            <div className="panel-comparison-valueGroup">
              <span className="panel-comparison-score">
                {comparisonSnapshots.previousMonth.score}
              </span>
              <span className={`panel-comparison-sentiment sentiment-${comparisonSnapshots.previousMonth.sentimentKey.split('.').pop()}`}>
                {comparisonSnapshots.previousMonth.sentimentLabel}
              </span>
            </div>
          </div>
        )}
        {comparisonSnapshots.previousQuarter && (
          <div className="panel-comparison-card panel-comparison-card--desktopOnly">
            <span className="panel-comparison-label">
              {t('marketSentiment.gauge.comparison.previousQuarter')}
            </span>
            <div className="panel-comparison-valueGroup">
              <span className="panel-comparison-score">
                {comparisonSnapshots.previousQuarter.score}
              </span>
              <span className={`panel-comparison-sentiment sentiment-${comparisonSnapshots.previousQuarter.sentimentKey.split('.').pop()}`}>
                {comparisonSnapshots.previousQuarter.sentimentLabel}
              </span>
            </div>
          </div>
        )}
      </div>
      {isRestrictedPreview && (
        <div className="panel-reference-cta">
          <p className="panel-reference-cta__text">
            {t('marketSentiment.dataLimitation.currentCardNote')}
          </p>
        </div>
      )}
    </div>
  );
});

const HeroExplainerCard = React.memo(function HeroExplainerCard({
  gaugeExplainerCopy,
  isMobileSummaryExpanded,
  isMobileViewport,
  onToggleExpand
}) {
  return (
    <div className={`panel-market-summary ${isMobileSummaryExpanded ? 'is-expanded' : ''}`}>
      {isMobileViewport && (
        <button
          type="button"
          className="panel-market-summary__toggle"
          onClick={onToggleExpand}
          aria-expanded={isMobileSummaryExpanded}
        >
          <span className="panel-market-summary__toggleLabel">
            {gaugeExplainerCopy.title}
          </span>
          <span className="panel-market-summary__toggleIcon" aria-hidden="true">
            {isMobileSummaryExpanded ? '−' : '+'}
          </span>
        </button>
      )}
      <div className="panel-explainer-card">
        <h3 className="panel-explainer-title">
          {gaugeExplainerCopy.title}
        </h3>
        <p className="panel-explainer-subtitle">
          {gaugeExplainerCopy.subtitle}
        </p>
        <div className="panel-explainer-sections">
          {gaugeExplainerCopy.sections.map((section) => (
            <div key={section.title} className="panel-explainer-section">
              <h4 className="panel-explainer-sectionTitle">{section.title}</h4>
              <p className="panel-explainer-body">
                {section.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

function hasSeenMarketSentimentTour() {
  try {
    return window.localStorage.getItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY) === '1';
  } catch (error) {
    return true;
  }
}

function formatChartDateISO(value) {
  if (!value) {
    return null;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

// 新增：獲取時間單位的函數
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

// 創建一個映射，將原始 key 映射到翻譯鍵中使用的簡化 key
const INDICATOR_TRANSLATION_KEY_MAP = {
  'AAII Bull-Bear Spread': 'indicators.aaiiSpread',
  'CBOE Put/Call Ratio 5-Day Avg': 'indicators.cboeRatio',
  'Market Momentum': 'indicators.marketMomentum',
  'VIX MA50': 'indicators.vixMA50',
  'Safe Haven Demand': 'indicators.safeHaven',
  'Junk Bond Spread': 'indicators.junkBond',
  "S&P 500 COT Index": 'indicators.cotIndex',
  'NAAIM Exposure Index': 'indicators.naaimIndex',
  'Margin_Short_Ratio': 'indicators.marginShortRatio',
  'TW_Market_Momentum': 'indicators.twMarketMomentum',
  'ETA_Deviation_189d': 'indicators.etaDeviation189d',
  'tw_vix': 'indicators.twVix',
  'pcr_ratio': 'indicators.twPcr',
  'usd_twd': 'indicators.usdTwd',
  'margin_maintenance_ratio': 'indicators.marginMaintenanceRatio',
  'fini_futures': 'indicators.finiFutures',
  'market_breadth': 'indicators.marketBreadth',
  'margin_short_ratio': 'indicators.marginShortRatio',
  'tw_market_momentum': 'indicators.twMarketMomentum',
  'eta_deviation_189d': 'indicators.etaDeviation189d',
};

const INDICATOR_TRANSLATION_KEY_MAP_NORMALIZED = Object.fromEntries(
  Object.entries(INDICATOR_TRANSLATION_KEY_MAP)
    .map(([key, translationKey]) => [normalizeIndicatorKey(key), translationKey])
);
const warnedUnconfiguredIndicatorKeys = new Set();

function getTrendDirection(delta, threshold = 3) {
  if (delta > threshold) {
    return 'up';
  }

  if (delta < -threshold) {
    return 'down';
  }

  return 'flat';
}

const getDefaultTimeRangeByViewport = () => {
  if (typeof window !== 'undefined' && window.innerWidth <= 768) {
    return '5Y';
  }

  return '10Y';
};

const EARLIEST_HISTORY_DATE = new Date('2010-01-01');

const getTimeRangeBounds = (timeRange, endDate = new Date()) => {
  const rangeEnd = new Date(endDate);
  const rangeStart = new Date(endDate);

  switch (timeRange) {
    case '1M':
      rangeStart.setMonth(rangeEnd.getMonth() - 1);
      break;
    case '3M':
      rangeStart.setMonth(rangeEnd.getMonth() - 3);
      break;
    case '6M':
      rangeStart.setMonth(rangeEnd.getMonth() - 6);
      break;
    case '1Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 1);
      break;
    case '2Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 2);
      break;
    case '3Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 3);
      break;
    case '5Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 5);
      break;
    case '10Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 10);
      break;
    case '20Y':
      rangeStart.setFullYear(rangeEnd.getFullYear() - 20);
      break;
    default:
      return {
        start: new Date(EARLIEST_HISTORY_DATE),
        end: rangeEnd
      };
  }

  return {
    start: rangeStart < EARLIEST_HISTORY_DATE ? new Date(EARLIEST_HISTORY_DATE) : rangeStart,
    end: rangeEnd
  };
};

const MarketSentimentIndex = ({ marketConfig = US_MARKET_SENTIMENT_CONFIG }) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast, toast, hideToast } = useToastManager();
  const { user, loading: authLoading, checkAuthStatus } = useAuth();
  const { dialog, openDialog } = useDialog();
  const isAuthenticated = Boolean(user);
  const trialAccountKey = user?.id || user?.userId || user?.email;
  const pendingTrialAfterLoginRef = useRef(null);
  const [eligibleTrialAccount, setEligibleTrialAccount] = useState(null);
  const [checkedTrialAccount, setCheckedTrialAccount] = useState(null);
  const [sentimentData, setSentimentData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [upgradeDialog, setUpgradeDialog] = useState({ isOpen: false, type: null, context: {} });
  const [lockedRangePrompt, setLockedRangePrompt] = useState(null);
  const [selectedTimeRange, setSelectedTimeRange] = useState(() => getDefaultTimeRangeByViewport());
  const userChangedTimeRangeRef = useRef(false);
  const appliedRestrictedDefaultRef = useRef(false);
  const [indicatorsData, setIndicatorsData] = useState({});
  const [indicatorTrendData, setIndicatorTrendData] = useState({});
  const [directTrendSummaries, setDirectTrendSummaries] = useState(null);
  const [historicalData, setHistoricalData] = useState([]);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const { requestAdDisplay, requestTrialPromotion, setPromotionBlocker } = useAdContext();
  const currentLang = i18n.language;
  const pageRoutePath = `/${i18n.language}/${marketConfig.routePath}`;
  const isTaiwanMarket = marketConfig.routePath === 'tw-market-sentiment';
  const historyPromotionSource = isTaiwanMarket ? 'tw_market_sentiment_history' : 'us_market_sentiment_history';
  const ctaTrialSource = isTaiwanMarket ? 'tw_market_sentiment_cta' : 'us_market_sentiment_cta';
  const marketReturnPath = buildTrialReturnPath(currentLang, pageRoutePath);
  const historyPromotionRequestedRef = useRef(false);

  // SEO keys with fallback to shared defaults (so missing TW translations degrade to US copy
  // rather than rendering "marketSentiment.tw.pageTitle" literally).
  const seoConfig = marketConfig.seo || {};
  const seoTitle = t(seoConfig.pageTitleKey || 'marketSentiment.pageTitle', { defaultValue: t('marketSentiment.pageTitle') });
  const seoDescription = t(seoConfig.pageDescriptionKey || 'marketSentiment.pageDescription', { defaultValue: t('marketSentiment.pageDescription') });
  const seoKeywords = t(seoConfig.keywordsKey || 'marketSentiment.keywords', { defaultValue: t('marketSentiment.keywords') });
  const seoSubtitle = t(seoConfig.pageSubtitleKey || 'marketSentiment.pageSubtitle', { defaultValue: t('marketSentiment.pageSubtitle') });
  const seoHeading = t(seoConfig.headingKey || 'marketSentiment.heading', { defaultValue: t('marketSentiment.heading') });
  const seoOgImage = socialImagePath(pageRoutePath, currentLang);
  const faqKeyPrefix = seoConfig.faqKeyPrefix || 'marketSentiment.enhancedDescription.content.faq';
  const benchmarkSeriesLabel = marketConfig.benchmarkAxisLabel
    ? resolveMarketLocaleText(marketConfig.benchmarkAxisLabel, currentLang)
    : t('marketSentiment.chart.spyPriceLabel');
  const historicalFearLowLabel = getMarketSentimentUiCopy('historicalFearLows', currentLang);
  const isVisibleIndicator = useCallback((indicator) => {
    if (!indicator) {
      return false;
    }

    const weight = Number(indicator.weight);
    return Number.isFinite(weight) && weight > 0;
  }, []);

  const getVisibleIndicatorEntries = useCallback((data) => (
    Object.entries(data || {}).filter(
      ([key, indicator]) => key !== 'Investment Grade Bond Yield'
        && key !== 'Junk Bond Yield'
        && isVisibleIndicator(indicator)
    )
  ), [isVisibleIndicator]);

  const currentIndicatorEntries = useMemo(
    () => orderIndicatorEntries(getVisibleIndicatorEntries(indicatorsData), marketConfig.indicatorOrder),
    [getVisibleIndicatorEntries, indicatorsData, marketConfig.indicatorOrder]
  );

  // 檢查用戶計劃
  const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
  const userPlan = user?.plan || 'free';
  const effectiveUserPlan = isTemporaryFreeMode ? 'pro' : userPlan;
  const isProUser = effectiveUserPlan === 'pro';
  const isRestrictedPreview = Boolean(sentimentData?.isRestricted);
  // Show the free-trial CTA to signed-in users only after eligibility has been
  // confirmed for this exact account. While the check is pending, showing
  // "Try Pro free" would promise a destination that still routes to plans.
  const showFreeTrialCta = !authLoading && (
    !user || Boolean(
      trialAccountKey
      && checkedTrialAccount === trialAccountKey
      && eligibleTrialAccount === trialAccountKey
    )
  );

  // 新增滑桿相關狀態
  const [sliderMinMax, setSliderMinMax] = useState([0, 0]); // [minTimestamp, maxTimestamp]
  const [currentSliderRange, setCurrentSliderRange] = useState([0, 0]); // [startTimestamp, endTimestamp]

  const [heroView, setHeroView] = useState(() => getHeroViewFromSearch(location.search));
  const prevLocationSearchRef = useRef(location.search);

  useEffect(() => {
    if (location.search === prevLocationSearchRef.current) return;
    prevLocationSearchRef.current = location.search;
    if (getHeroViewFromSearch(location.search) === 'history') {
      setHeroView('history');
    }
  }, [location.search]);
  const [selectedIndicatorKey, setSelectedIndicatorKey] = useState(null);
  const [isMobileIndicatorSheetOpen, setIsMobileIndicatorSheetOpen] = useState(false);
  const [isIndicatorWorkspaceActivated, setIsIndicatorWorkspaceActivated] = useState(false);
  const historyChartRef = useRef(null);
  const historyChartContainerRef = useRef(null);
  const historyOverlayCardRef = useRef(null);
  const historyOverlayFrameRef = useRef(null);
  const indicatorDetailViewportRef = useRef(null);
  const indicatorCardListRef = useRef(null);
  const marketWorkspaceRef = useRef(null);
  const historicalFetchStartedRef = useRef(false);
  const [historyOverlayPosition, setHistoryOverlayPosition] = useState({ top: '50%', left: '50%' });
  const [historyOverlayMode, setHistoryOverlayMode] = useState('hidden');
  const [isMobileViewport, setIsMobileViewport] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  ));
  const [isMobileSummaryExpanded, setIsMobileSummaryExpanded] = useState(false);
  const [showTour, setShowTour] = useState(false);
  const autoTourTriggeredRef = useRef(false);
  const hasBlockingOverlay = showTour || upgradeDialog.isOpen || isMobileIndicatorSheetOpen || Boolean(lockedRangePrompt);

  useEffect(() => {
    historyPromotionRequestedRef.current = false;
  }, [marketConfig.routePath, trialAccountKey]);

  useEffect(() => {
    setPromotionBlocker?.('market-sentiment', hasBlockingOverlay);
    return () => setPromotionBlocker?.('market-sentiment', false);
  }, [hasBlockingOverlay, setPromotionBlocker]);
  const [selectedSnapshotDate, setSelectedSnapshotDate] = useState(null);
  const [historicalSnapshot, setHistoricalSnapshot] = useState(null);
  const [isLoadingSnapshot, setIsLoadingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState(null);
  const isHistoricalSnapshotActive = Boolean(selectedSnapshotDate && historicalSnapshot);
  const snapshotCacheRef = useRef(new Map());
  const snapshotAbortRef = useRef(null);
  const shouldLoadHistoricalData = heroView === 'history' || isIndicatorWorkspaceActivated || isMobileIndicatorSheetOpen;
  const shouldLoadIndicatorTrend = isIndicatorWorkspaceActivated || isMobileIndicatorSheetOpen;
  const shouldLoadDescriptionSection = useDeferredFeature({
    timeoutMs: 1500,
    useIdleCallback: true,
    triggerOnInteraction: true
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth <= 768);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!isMobileViewport) {
      setIsMobileIndicatorSheetOpen(false);
    }
  }, [isMobileViewport]);

  useEffect(() => {
    // The initial render returns a page-level loading shell before the detail
    // workspace exists. Re-run this effect after the summary request finishes
    // so the observer can attach to the newly-mounted detail viewport.
    if (loading || isIndicatorWorkspaceActivated) {
      return undefined;
    }

    const node = indicatorDetailViewportRef.current;

    if (!node) {
      return undefined;
    }

    // Keep the detail usable in browsers and test environments without
    // IntersectionObserver instead of leaving its fallback visible forever.
    if (typeof IntersectionObserver === 'undefined') {
      setIsIndicatorWorkspaceActivated(true);
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setIsIndicatorWorkspaceActivated(true);
          observer.disconnect();
        }
      });
    }, {
      threshold: 0.25,
      rootMargin: '0px'
    });

    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [isIndicatorWorkspaceActivated, loading]);

  useEffect(() => {
    if (!isMobileViewport || !isMobileIndicatorSheetOpen) {
      return undefined;
    }

    const originalOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsMobileIndicatorSheetOpen(false);
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileIndicatorSheetOpen, isMobileViewport]);

  useEffect(() => {
    // Resolve the session before choosing Pro vs Free. These routes are also
    // available to guests, so mounting before auth settles must not fetch the
    // Free endpoint for a returning Pro user.
    if (authLoading) {
      return undefined;
    }

    let isMounted = true;

    async function fetchSentimentData() {
      try {
        setLoading(true);

        // 根據用戶計劃選擇不同的端點
        // 在臨時免費模式下，所有用戶都使用 Pro 端點
        const shouldUsePro = isTemporaryFreeMode || isProUser;
        const endpoint = shouldUsePro ? marketConfig.summaryEndpointPro : marketConfig.summaryEndpointFree;
        const response = await enhancedApiClient.get(endpoint);

        if (isMounted) {
          const adaptedSummary = adaptSummaryPayload(response.data, marketConfig);
          setSentimentData(adaptedSummary);
          setIndicatorsData(adaptedSummary?.indicators || {});
          setTimeout(() => {
            setIsDataLoaded(true);
          }, 100);
        }
      } catch (error) {
        // ✅ 修正 403 處理邏輯
        if (error.response?.status === 403) {
          console.warn('MarketSentiment: 403 Forbidden on Pro endpoint. Falling back to Free data.');

          // 1. 同步用戶狀態
          if (checkAuthStatus) {
            checkAuthStatus().catch(err => {
              console.error('Failed to refresh auth status:', err);
            });
          }

          // 2. 顯示升級對話框 (保持不變)
          setUpgradeDialog({
            isOpen: true,
            type: 'marketSentimentAccess',
            context: {
              feature: 'currentData',
              source: 'apiError'
            }
          });

          // 3. 【關鍵修正】自動降級：嘗試抓取免費版資料作為背景顯示
          try {
            const freeResponse = await enhancedApiClient.get(marketConfig.summaryEndpointFree);
            if (isMounted && freeResponse.data) {
              const adaptedSummary = adaptSummaryPayload(freeResponse.data, marketConfig);
              setSentimentData(adaptedSummary);
              setIndicatorsData(adaptedSummary?.indicators || {});
              setIsDataLoaded(true);
            }
          } catch (fallbackError) {
            console.error('Failed to fetch fallback free data:', fallbackError);
            setSentimentData(null); // 真的失敗才設為 null
          }
        } else {
          handleApiError(error, showToast, t);
          setSentimentData(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    fetchSentimentData();

    return () => {
      isMounted = false;
    };
  }, [authLoading, checkAuthStatus, isProUser, isTemporaryFreeMode, marketConfig, showToast, t]);

  useEffect(() => {
    if (
      loading
      || !sentimentData
      || upgradeDialog.isOpen
      || dialog?.isOpen
      || showTour
      || autoTourTriggeredRef.current
      || getHeroViewFromSearch(location.search) === 'history'
      || hasSeenMarketSentimentTour()
    ) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      autoTourTriggeredRef.current = true;
      setShowTour(true);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [dialog?.isOpen, loading, location.search, sentimentData, showTour, upgradeDialog.isOpen]);

  useEffect(() => {
    if (!shouldLoadHistoricalData || historicalFetchStartedRef.current) {
      return;
    }

    if (marketConfig.historyMode === 'single') {
      historicalFetchStartedRef.current = true;
    }

    async function fetchHistoricalData() {
      try {
        const response = await enhancedApiClient.get(marketConfig.historyEndpoint, {
          params: marketConfig.historyMode === 'range' ? { range: selectedTimeRange } : undefined,
          skipAuthHandling: true,
          maxRetries: 1,
          retryDelay: 250
        });
        const formattedData = adaptHistoryPayload(response.data)
          .filter((item) => item.compositeScore != null);
        setHistoricalData(formattedData);
      } catch (error) {
        if (error?.response?.status === 401) {
          setHistoricalData([]);
          return;
        }

        handleApiError(error, showToast, t);
      }
    }

    fetchHistoricalData();
  }, [marketConfig.historyEndpoint, marketConfig.historyMode, selectedTimeRange, shouldLoadHistoricalData, showToast, t]);

  const latestAvailableHistoryTimestamp = useMemo(() => {
    if (historicalData.length === 0) {
      return 0;
    }

    return historicalData[historicalData.length - 1].date.getTime();
  }, [historicalData]);

  const latestHistoryDomainEnd = useMemo(() => {
    if (historicalData.length === 0) {
      return 0;
    }

    return isRestrictedPreview ? Date.now() : latestAvailableHistoryTimestamp;
  }, [historicalData, isRestrictedPreview, latestAvailableHistoryTimestamp]);

  useEffect(() => {
    if (!isRestrictedPreview) {
      appliedRestrictedDefaultRef.current = false;
      return;
    }

    if (!userChangedTimeRangeRef.current && !appliedRestrictedDefaultRef.current) {
      appliedRestrictedDefaultRef.current = true;
      setSelectedTimeRange('1Y');
    }
  }, [isRestrictedPreview]);

  useEffect(() => {
    if (historicalData.length === 0 || latestHistoryDomainEnd === 0) {
      return;
    }

    const earliestAvailableTs = Math.max(historicalData[0].date.getTime(), EARLIEST_HISTORY_DATE.getTime());
    const maxAvailableTs = Math.max(latestHistoryDomainEnd, earliestAvailableTs);
    const { start, end } = getTimeRangeBounds(selectedTimeRange, new Date(maxAvailableTs));
    const windowStartTs = Math.max(start.getTime(), earliestAvailableTs);
    const windowEndTs = Math.min(end.getTime(), maxAvailableTs);
    const safeStartTs = Math.min(windowStartTs, windowEndTs);

    setSliderMinMax([safeStartTs, windowEndTs]);
    setCurrentSliderRange([safeStartTs, windowEndTs]);
  }, [historicalData, latestHistoryDomainEnd, selectedTimeRange]);

  useEffect(() => {
    if (!sentimentData) {
      setIndicatorTrendData({});
      setDirectTrendSummaries(null);
    }
  }, [sentimentData]);

  useEffect(() => {
    const matchingCurrentEntry = findIndicatorEntry(currentIndicatorEntries, selectedIndicatorKey);
    const activeCurrentIndicatorKey = matchingCurrentEntry?.[0] || currentIndicatorEntries[0]?.[0] || null;
    const canLoadIndicatorTrend = Boolean(
      sentimentData
      && activeCurrentIndicatorKey
      && selectedIndicatorKey === activeCurrentIndicatorKey
      && shouldLoadIndicatorTrend
      && !isHistoricalSnapshotActive
    );

    if (!canLoadIndicatorTrend || getIndicatorValueByKey(indicatorTrendData, activeCurrentIndicatorKey)) {
      return;
    }

    let cancelled = false;

    async function fetchIndicatorTrendData() {
      try {
        const response = await enhancedApiClient.get(marketConfig.detailEndpoint, {
          params: {
            [marketConfig.detailQueryParam]: activeCurrentIndicatorKey,
            ...(marketConfig.detailIncludesRange ? { range: selectedTimeRange } : {})
          },
          skipAuthHandling: true,
          maxRetries: 1,
          retryDelay: 250
        });

        const normalized = adaptDetailPayload(response.data).history
          .map((item) => ({
            date: new Date(item.date),
            value: item.value != null ? parseFloat(item.value) : null,
            percentileRank: item.percentileRank != null ? parseFloat(item.percentileRank) : null
          }))
          .filter((item) => item.percentileRank != null)
          .sort((a, b) => a.date - b.date);

        if (!cancelled) {
          setIndicatorTrendData((prev) => ({
            ...prev,
            [activeCurrentIndicatorKey]: normalized
          }));
        }
      } catch (error) {
        const isCanceled = error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError';
        const isUnauthorized = error?.response?.status === 401;

        if (!cancelled && !isCanceled && !isUnauthorized) {
          console.error(`Failed to fetch indicator trend data for ${activeCurrentIndicatorKey}:`, error);
          setIndicatorTrendData((prev) => ({
            ...prev,
            [activeCurrentIndicatorKey]: []
          }));
        } else if (!cancelled && isUnauthorized) {
          setIndicatorTrendData((prev) => ({
            ...prev,
            [activeCurrentIndicatorKey]: []
          }));
        }
      }
    }

    fetchIndicatorTrendData();

    return () => {
      cancelled = true;
    };
  }, [currentIndicatorEntries, indicatorTrendData, isHistoricalSnapshotActive, marketConfig.detailEndpoint, marketConfig.detailIncludesRange, marketConfig.detailQueryParam, selectedIndicatorKey, selectedTimeRange, sentimentData, shouldLoadIndicatorTrend]);

  useEffect(() => {
    if (!sentimentData || !marketConfig.trendSummaryEndpoint || directTrendSummaries !== null) {
      return undefined;
    }

    const node = indicatorCardListRef.current;

    if (!node || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    let cancelled = false;

    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();

      enhancedApiClient.get(marketConfig.trendSummaryEndpoint, {
        skipAuthHandling: true,
        maxRetries: 1,
        retryDelay: 250
      }).then((response) => {
        if (!cancelled && response.data?.directions) {
          setDirectTrendSummaries(response.data.directions);
        }
      }).catch(() => {
        // Silently fail — trend icons fall back to default flat
      });
    }, {
      rootMargin: '200px 0px',
      threshold: 0
    });

    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [directTrendSummaries, marketConfig.trendSummaryEndpoint, sentimentData]);

  const handleLockedRangeClick = useCallback((rangeValue) => {
    const end = new Date();
    const start = new Date(end);
    start.setMonth(end.getMonth() - 1);
    const formatter = new Intl.DateTimeFormat(getIntlLocale(currentLang), {
      month: 'short',
      day: 'numeric'
    });
    Analytics.marketSentiment.restrictedFeatureClicked({
      feature: `timeRange_${rangeValue}`,
      userPlan: effectiveUserPlan
    });
    setLockedRangePrompt({
      range: rangeValue,
      startLabel: formatter.format(start),
      endLabel: formatter.format(end)
    });
  }, [currentLang, effectiveUserPlan]);

  const handleResetToSafeRange = useCallback(() => {
    userChangedTimeRangeRef.current = true;
    if (selectedTimeRange === '6M' && historicalData.length > 0 && latestHistoryDomainEnd > 0) {
      const earliestAvailableTs = Math.max(historicalData[0].date.getTime(), EARLIEST_HISTORY_DATE.getTime());
      const maxAvailableTs = Math.max(latestHistoryDomainEnd, earliestAvailableTs);
      const { start, end } = getTimeRangeBounds('6M', new Date(maxAvailableTs));
      const windowStartTs = Math.max(start.getTime(), earliestAvailableTs);
      const windowEndTs = Math.min(end.getTime(), maxAvailableTs);
      const safeStartTs = Math.min(windowStartTs, windowEndTs);
      setSliderMinMax([safeStartTs, windowEndTs]);
      setCurrentSliderRange([safeStartTs, windowEndTs]);
      return;
    }
    setSelectedTimeRange('6M');
  }, [historicalData, latestHistoryDomainEnd, selectedTimeRange]);

  const handleTimeRangeChange = (e) => {
    const nextRange = e.target.value;
    if (isRestrictedPreview && nextRange === '1M') {
      handleLockedRangeClick('1M');
      return;
    }
    userChangedTimeRangeRef.current = true;
    Analytics.marketSentiment.changeTimeRange({
      timeRange: nextRange,
      currentIndicator: 'composite'
    });
    setSelectedTimeRange(nextRange);
  };

  const filteredData = useMemo(() => {
    if (!historicalData || historicalData.length === 0 || currentSliderRange[0] === 0) {
      return [];
    }
    return historicalData.filter(item => {
      const itemTime = item.date.getTime();
      return itemTime >= currentSliderRange[0] && itemTime <= currentSliderRange[1];
    });
  }, [historicalData, currentSliderRange]);

  const restrictionCutoffDate = useMemo(() => {
    if (sentimentData?.restrictionCutoffDate) {
      return new Date(sentimentData.restrictionCutoffDate);
    }

    if (isRestrictedPreview && latestAvailableHistoryTimestamp) {
      return new Date(latestAvailableHistoryTimestamp);
    }

    return null;
  }, [isRestrictedPreview, latestAvailableHistoryTimestamp, sentimentData?.restrictionCutoffDate]);

  const formattedRestrictionCutoffDate = useMemo(() => {
    if (!restrictionCutoffDate || !Number.isFinite(restrictionCutoffDate.getTime())) {
      return '';
    }

    return restrictionCutoffDate.toLocaleDateString(getIntlLocale(currentLang), {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }, [currentLang, restrictionCutoffDate]);

  const historyRestrictionWindow = useMemo(() => {
    if (!isRestrictedPreview || !restrictionCutoffDate || currentSliderRange[1] === 0) {
      return null;
    }

    const [rangeStart, rangeEnd] = currentSliderRange;
    const cutoffTs = restrictionCutoffDate.getTime();

    if (cutoffTs >= rangeEnd) {
      return null;
    }

    const totalRange = rangeEnd - rangeStart;
    if (totalRange <= 0) {
      return null;
    }

    return {
      rangeStart,
      rangeEnd,
      fullyLocked: cutoffTs <= rangeStart
    };
  }, [currentSliderRange, isRestrictedPreview, restrictionCutoffDate]);

  const historicalLowPoints = useMemo(() => {
    if (historicalData.length === 0) {
      return [];
    }

    return selectHistoricalLowPoints(historicalData, (item) => item.compositeScore)
      .map((item) => ({
        date: item.date,
        label: item.date.toLocaleDateString(getIntlLocale(currentLang), { year: 'numeric', month: 'short' }),
        value: Math.round(item.score),
        meta: item.date.toLocaleDateString(getIntlLocale(currentLang))
      }));
  }, [currentLang, historicalData]);

  // 獲取時間單位
  const timeUnit = useMemo(() => {
    if (filteredData.length < 2) {
      return 'month';
    }

    return getTimeUnit(filteredData.map(item => item.date));
  }, [filteredData]);

  // 構建圖表數據
  const chartData = useMemo(() => ({
    datasets: [
      {
        label: t('marketSentiment.chart.compositeIndexLabel'),
        yAxisID: 'left-axis',
        data: filteredData.map((item) => ({
          x: item.date,
          y: item.compositeScore
        })),
        borderColor: '#9D00FF',
        backgroundColor: (context) => {
          const chart = context.chart;
          const { ctx, chartArea } = chart;
          if (!chartArea) return null;

          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);

          // 0% (頂部 - 極度貪婪): #D24A93 (rgb(210, 74, 147))
          gradient.addColorStop(0, 'rgba(210, 74, 147, 0.6)');
          // 25% (樂觀): #F0B8CE (rgb(240, 184, 206)), alpha 0.4
          gradient.addColorStop(0.25, 'rgba(240, 184, 206, 0.5)');
          // 50% (中性):rgb(255, 255, 255) (rgb(112, 128, 144))
          gradient.addColorStop(0.5, 'rgb(166, 170, 210, 0.4)');
          // 75% (悲觀):rgb(121, 91, 213) (rgb(91, 155, 213))
          gradient.addColorStop(0.75, 'rgba(91, 155, 213, 0.3)');
          // 100% (底部 - 極度恐懼): #0000FF (rgb(0, 0, 255))
          gradient.addColorStop(1, 'rgba(0, 0, 255, 0)');
          return gradient;
        },
        fill: true,
        tension: 0.4,
        pointRadius: 0,
      },
      ...(filteredData.some((item) => item.spyClose != null) ? [{
        label: benchmarkSeriesLabel,
        yAxisID: 'right-axis',
        data: filteredData.map((item) => ({
          x: item.date,
          y: item.spyClose
        })),
        borderColor: 'rgb(66, 66, 66)',
        backgroundColor: 'rgba(0, 0, 0, 0)',
        fill: false,
        tension: 0.4, // 增加曲線的平滑度
        pointRadius: 0,
      }] : []),
      {
        label: historicalFearLowLabel,
        yAxisID: 'left-axis',
        pulseMarker: true,
        order: 10,
        data: historicalLowPoints
          .filter((item) => filteredData.some((entry) => entry.date.getTime() === item.date.getTime()))
          .map((item) => ({
            x: item.date,
            y: item.value,
            meta: item.meta
          })),
        showLine: false,
        pointRadius: 6,
        pointHoverRadius: 9,
        pointHitRadius: 14,
        pointBorderWidth: 3,
        pointHoverBorderWidth: 4,
        pointBackgroundColor: '#fff7ed',
        pointBorderColor: '#f97316',
        pointHoverBackgroundColor: '#ffedd5',
        pointHoverBorderColor: '#ea580c',
        pointStyle: 'circle',
        parsing: false,
      },
    ],
  }), [benchmarkSeriesLabel, currentLang, filteredData, historicalLowPoints, t]);



  const navigateToSubscriptionPlans = useCallback((feature, source) => {
    const state = {
      reason: 'market_sentiment_latest_data',
      feature,
      from: pageRoutePath,
      message: t('subscription.marketSentimentContext.notification'),
      context: {
        cutoffDate: formattedRestrictionCutoffDate
      },
      source
    };

    navigate(`/${currentLang}/subscription-plans`, { state });
  }, [currentLang, formattedRestrictionCutoffDate, navigate, pageRoutePath, t]);

  useEffect(() => {
    if (!isAuthenticated || !trialAccountKey || !isRestrictedPreview) {
      setEligibleTrialAccount(null);
      setCheckedTrialAccount(null);
      return undefined;
    }

    if (!canSeeFreeTrial(user?.email)) {
      setEligibleTrialAccount(null);
      setCheckedTrialAccount(trialAccountKey);
      if (pendingTrialAfterLoginRef.current) {
        const pending = pendingTrialAfterLoginRef.current;
        pendingTrialAfterLoginRef.current = null;
        navigateToSubscriptionPlans(pending.feature, pending.source);
      }
      return undefined;
    }

    let abandoned = false;
    setEligibleTrialAccount(null);
    setCheckedTrialAccount(null);
    fetchFreeTrialEligibility()
      .then((result) => {
        if (abandoned) return;

        const eligible = result?.eligible === true;
        setEligibleTrialAccount(eligible ? trialAccountKey : null);
        setCheckedTrialAccount(trialAccountKey);
        if (pendingTrialAfterLoginRef.current) {
          const pending = pendingTrialAfterLoginRef.current;
          pendingTrialAfterLoginRef.current = null;
          if (eligible) {
            navigate(withTrialContext(`/${currentLang}/payment/free-trial`, {
              returnPath: marketReturnPath,
              source: ctaTrialSource
            }));
          } else {
            navigateToSubscriptionPlans(pending.feature, pending.source);
          }
        }
      })
      .catch(() => {
        if (abandoned) return;

        setEligibleTrialAccount(null);
        setCheckedTrialAccount(trialAccountKey);
        if (pendingTrialAfterLoginRef.current) {
          const pending = pendingTrialAfterLoginRef.current;
          pendingTrialAfterLoginRef.current = null;
          navigateToSubscriptionPlans(pending.feature, pending.source);
        }
      });

    return () => { abandoned = true; };
  }, [ctaTrialSource, currentLang, isAuthenticated, isRestrictedPreview, marketReturnPath, navigate, navigateToSubscriptionPlans, trialAccountKey, user?.email]);

  useEffect(() => {
    if (!isAuthenticated && pendingTrialAfterLoginRef.current && (!dialog?.isOpen || dialog.type !== 'auth')) {
      pendingTrialAfterLoginRef.current = false;
    }
  }, [dialog?.isOpen, dialog?.type, isAuthenticated]);

  const handleRestrictedFeatureClick = useCallback((feature, source = 'marketSentimentIndex') => {
    Analytics.marketSentiment.restrictedFeatureClicked({
      feature,
      userPlan: effectiveUserPlan
    });

    if (!isAuthenticated) {
      pendingTrialAfterLoginRef.current = { feature, source };
      openDialog('auth', {
        customTitle: t('home.hero.trialLoginTitle'),
        customDescription: t('home.hero.trialLoginPrompt'),
        variant: 'proTrial'
      });
      return;
    }

    if (trialAccountKey && eligibleTrialAccount === trialAccountKey) {
      navigate(withTrialContext(`/${currentLang}/payment/free-trial`, {
        returnPath: marketReturnPath,
        source: ctaTrialSource
      }));
      return;
    }

    navigateToSubscriptionPlans(feature, source);
  }, [checkedTrialAccount, ctaTrialSource, currentLang, effectiveUserPlan, eligibleTrialAccount, isAuthenticated, marketReturnPath, navigate, navigateToSubscriptionPlans, openDialog, t, trialAccountKey]);

  const handleDelayBannerClick = useCallback(() => {
    handleRestrictedFeatureClick('currentData', 'marketSentimentDelayBanner');
  }, [handleRestrictedFeatureClick]);

  // 新的升級對話框處理函數
  const handleUpgradeDialogClose = useCallback(() => {
    setUpgradeDialog({ isOpen: false, type: null, context: {} });
  }, []);

  const handleUpgradeDialogUpgrade = useCallback(() => {
    Analytics.marketSentiment.upgradeClicked({
      source: upgradeDialog.context.source || 'marketSentimentUpgradeDialog',
      feature: upgradeDialog.context.feature
    });
    handleUpgradeDialogClose();
    navigateToSubscriptionPlans(upgradeDialog.context.feature || 'currentData', upgradeDialog.context.source || 'marketSentimentUpgradeDialog');
  }, [handleUpgradeDialogClose, navigateToSubscriptionPlans, upgradeDialog.context]);

  const restrictionCutoffDateStr = useMemo(() => {
    if (sentimentData?.restrictionCutoffDate) {
      return formatChartDateISO(sentimentData.restrictionCutoffDate);
    }
    return restrictionCutoffDate ? formatChartDateISO(restrictionCutoffDate) : null;
  }, [restrictionCutoffDate, sentimentData?.restrictionCutoffDate]);

  const handleClearHistoricalSnapshot = useCallback(() => {
    if (snapshotAbortRef.current) {
      snapshotAbortRef.current.abort();
      snapshotAbortRef.current = null;
    }
    setSelectedSnapshotDate(null);
    setHistoricalSnapshot(null);
    setSnapshotError(null);
    setIsLoadingSnapshot(false);
  }, []);

  useEffect(() => () => {
    if (snapshotAbortRef.current) {
      snapshotAbortRef.current.abort();
      snapshotAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    snapshotCacheRef.current.clear();
    handleClearHistoricalSnapshot();
  }, [effectiveUserPlan, handleClearHistoricalSnapshot, marketConfig.marketKey]);

  const scrollToIndicatorsWorkspace = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const workspaceNode = marketWorkspaceRef.current;
    if (!workspaceNode) {
      return;
    }
    const rect = workspaceNode.getBoundingClientRect();
    const targetTop = Math.max(0, (window.scrollY || 0) + rect.top - 80);
    if (typeof window.scrollTo === 'function') {
      try {
        window.scrollTo({ top: targetTop, behavior: 'smooth' });
      } catch (_err) {
        // Ignore unimplemented/unsupported scrollTo in non-browser environments
      }
    }
  }, []);

  const handleSelectHistoricalDate = useCallback(async (rawDateStr) => {
    const dateStr = formatChartDateISO(rawDateStr);
    if (!dateStr || !marketConfig.snapshotEndpoint) {
      return;
    }

    if (isRestrictedPreview && restrictionCutoffDateStr && dateStr > restrictionCutoffDateStr) {
      handleRestrictedFeatureClick('currentData', 'marketSentimentHistorySnapshotClick');
      return;
    }

    if (selectedSnapshotDate === dateStr && historicalSnapshot && !snapshotError) {
      scrollToIndicatorsWorkspace();
      return;
    }

    const cacheKey = `${marketConfig.marketKey}:${effectiveUserPlan}:${dateStr}`;
    const cachedSnapshot = snapshotCacheRef.current.get(cacheKey);

    setSelectedSnapshotDate(dateStr);
    setSnapshotError(null);

    if (cachedSnapshot) {
      if (snapshotAbortRef.current) {
        snapshotAbortRef.current.abort();
        snapshotAbortRef.current = null;
      }
      setIsLoadingSnapshot(false);
      setHistoricalSnapshot(cachedSnapshot);
      scrollToIndicatorsWorkspace();
      return;
    }

    if (snapshotAbortRef.current) {
      snapshotAbortRef.current.abort();
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    snapshotAbortRef.current = controller;
    setIsLoadingSnapshot(true);

    try {
      const response = await enhancedApiClient.get(marketConfig.snapshotEndpoint, {
        params: { date: dateStr },
        ...(controller ? { signal: controller.signal } : {}),
        skipAuthHandling: true,
        maxRetries: 0
      });

      if (snapshotAbortRef.current !== controller) {
        return;
      }

      const adapted = adaptSummaryPayload(response.data, marketConfig);
      snapshotCacheRef.current.set(cacheKey, adapted);
      setHistoricalSnapshot(adapted);
      setSnapshotError(null);
      scrollToIndicatorsWorkspace();
    } catch (error) {
      const isCanceled = error?.code === 'ERR_CANCELED'
        || error?.name === 'CanceledError'
        || error?.name === 'AbortError'
        || controller?.signal?.aborted;
      if (isCanceled || snapshotAbortRef.current !== controller) {
        return;
      }

      if (error?.response?.status === 403) {
        handleClearHistoricalSnapshot();
        handleRestrictedFeatureClick('currentData', 'marketSentimentHistorySnapshotClick');
        return;
      }

      setSnapshotError(getMarketSentimentUiCopy('snapshotLoadError', currentLang));
    } finally {
      if (snapshotAbortRef.current === controller) {
        snapshotAbortRef.current = null;
        setIsLoadingSnapshot(false);
      }
    }
  }, [
    currentLang,
    effectiveUserPlan,
    handleClearHistoricalSnapshot,
    handleRestrictedFeatureClick,
    historicalSnapshot,
    isRestrictedPreview,
    marketConfig,
    restrictionCutoffDateStr,
    scrollToIndicatorsWorkspace,
    selectedSnapshotDate,
    snapshotError
  ]);

  // 修改圖表選項
  const chartOptions = useMemo(() => ({
    onHover: (event, elements, chart) => {
      const target = event?.native?.target;
      if (!target) return;
      const area = chart?.chartArea;
      const x = event?.x;
      const y = event?.y;
      const insidePlot = Boolean(area && x >= area.left && x <= area.right && y >= area.top && y <= area.bottom);
      target.style.cursor = insidePlot ? 'pointer' : 'default';
    },
    onClick: (event, elements, chart) => {
      if (!chart || typeof chart.getElementsAtEventForMode !== 'function') {
        return;
      }

      const matched = chart.getElementsAtEventForMode(event, 'index', { intersect: false }, false);
      const preferred = matched.find((item) => item.datasetIndex === 0) || matched[0];
      const rawPoint = preferred
        ? chart.data?.datasets?.[preferred.datasetIndex]?.data?.[preferred.index]
        : null;
      const clickedDateStr = formatChartDateISO(rawPoint?.x);

      if (clickedDateStr) {
        handleSelectHistoricalDate(clickedDateStr);
        return;
      }

      // 若免費用戶點在右側被鎖定遮罩區間（沒有資料點），透過 X 軸座標判斷是否超過截斷日並導向升級
      if (isRestrictedPreview && restrictionCutoffDate && event?.x != null) {
        const area = chart.chartArea;
        if (area && event.x >= area.left && event.x <= area.right) {
          const xValue = chart.scales?.x?.getValueForPixel?.(event.x);
          if (Number.isFinite(xValue) && xValue > restrictionCutoffDate.getTime()) {
            handleRestrictedFeatureClick('currentData', 'marketSentimentHistorySnapshotClick');
          }
        }
      }
    },
    scales: {
      x: {
        type: 'time',
        min: currentSliderRange[0] || undefined,
        max: currentSliderRange[1] || undefined,
        time: {
          unit: timeUnit,
          tooltipFormat: 'yyyy-MM-dd',
          displayFormats: {
            year: 'yyyy',
            month: "MMM''yy",
            day: 'd MMM'
          }
        },
        ticks: {
          maxTicksLimit: 6,
          autoSkip: true,
          maxRotation: 45,
          minRotation: 0
        }
      },
      'left-axis': {
        position: 'left',
        min: 0,
        max: 100,
        title: {
          display: true,
          text: t('marketSentiment.chart.compositeIndexAxisLabel'),
        },
        ticks: {
          callback: function (value, index, values) {
            return formatPrice(value);
          }
        }
      },
      'right-axis': {
        position: 'right',
        title: {
          display: filteredData.some((item) => item.spyClose != null),
          text: benchmarkSeriesLabel,
        },
        grid: {
          drawOnChartArea: false,
        },
        display: filteredData.some((item) => item.spyClose != null),
        ticks: {
          callback: function (value, index, values) {
            return formatPrice(value);
          }
        }
      },
    },
    plugins: {
      annotation: false,
      selectedSnapshotDate: {
        enabled: Boolean(selectedSnapshotDate),
        selectedDate: selectedSnapshotDate
      },
      restrictedWindowMask: {
        enabled: Boolean(isRestrictedPreview && restrictionCutoffDate),
        cutoffDate: restrictionCutoffDate,
        fillColor: '#f8fafc',
        lineColor: 'rgba(37, 99, 235, 0.88)',
        lineWidth: 1.5
      },
      legend: {
        labels: {
          usePointStyle: true,
          generateLabels: generateHistoryLegendLabels
        }
      },
      tooltip: {
        mode: 'index',
        intersect: false,
        callbacks: {
          label: function (tooltipItem) {
            let label = tooltipItem.dataset.label || '';
            if (label) {
              label += ': ';
            }
            if (tooltipItem.dataset.label === historicalFearLowLabel) {
              const rawPoint = tooltipItem.raw || {};
              return `${label}${rawPoint.meta || ''} (${formatPrice(tooltipItem.parsed.y)})`;
            }
            if (tooltipItem.parsed.y !== null) {
              label += formatPrice(tooltipItem.parsed.y);
            }
            return label;
          }
        }
      },
      zoom: {
        pan: {
          enabled: true,
          mode: 'x',
        },
        zoom: {
          wheel: {
            enabled: true,
          },
          pinch: {
            enabled: true,
          },
          mode: 'x',
        },
      },
    },
    responsive: true,
    maintainAspectRatio: false,
  }), [benchmarkSeriesLabel, currentLang, currentSliderRange, filteredData, handleRestrictedFeatureClick, handleSelectHistoricalDate, isRestrictedPreview, restrictionCutoffDate, selectedSnapshotDate, timeUnit, t]);

  // 定義用於結構化數據的 JSON-LD
  const marketSentimentJsonLd = useMemo(() => {
    const pageSchema = {
      "@type": "WebPage",
      "name": seoTitle,
      "description": seoDescription,
      "url": `${window.location.origin}${pageRoutePath}`,
      "inLanguage": currentLang,
      "keywords": seoKeywords,
      "mainEntity": {
        "@type": "Article",
        "headline": seoHeading,
        "author": {
          "@type": "Organization",
          "name": "Sentiment Inside Out"
        },
        "publisher": {
          "@type": "Organization",
          "name": "Sentiment Inside Out",
          "logo": {
            "@type": "ImageObject",
            "url": `${window.location.origin}/logo.png`
          }
        },
        // Use a stable fallback when live data is absent — rendering `new Date()` every render
        // created a moving `datePublished`, which hurts freshness signals.
        "datePublished": sentimentData?.compositeScoreLastUpdate
          ? new Date(sentimentData.compositeScoreLastUpdate).toISOString()
          : '2024-01-01T00:00:00Z',
        "dateModified": sentimentData?.compositeScoreLastUpdate
          ? new Date(sentimentData.compositeScoreLastUpdate).toISOString()
          : '2024-01-01T00:00:00Z',
        "image": `${window.location.origin}${seoOgImage}`
      },
      "potentialAction": {
        "@type": "SearchAction",
        "target": `${window.location.origin}${pageRoutePath}?timeRange={timeRange}&indicator={indicator}`,
        "query-input": "required name=timeRange,indicator"
      }
    };

    const faqItems = [
      {
        question: t('marketSentiment.enhancedDescription.content.tips.basicUsage'),
        answer: `${t('marketSentiment.enhancedDescription.content.tips.tip1')} ${t('marketSentiment.enhancedDescription.content.tips.tip2')} ${t('marketSentiment.enhancedDescription.content.tips.tip3')}`
      },
      ...Array.from({ length: 10 }, (_, index) => ({
        question: t(`${faqKeyPrefix}.q${index + 1}`, {
          defaultValue: t(`marketSentiment.enhancedDescription.content.faq.q${index + 1}`)
        }),
        answer: t(`${faqKeyPrefix}.a${index + 1}`, {
          defaultValue: t(`marketSentiment.enhancedDescription.content.faq.a${index + 1}`)
        })
      }))
    ];

    return {
      "@context": "https://schema.org",
      "@graph": [
        pageSchema,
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
  }, [currentLang, pageRoutePath, t, sentimentData?.compositeScoreLastUpdate, seoTitle, seoDescription, seoKeywords, seoHeading, seoOgImage, faqKeyPrefix]);

  const handleSliderChange = (newRange) => {
    setCurrentSliderRange(newRange);
    // Analytics event for slider change can be added here if needed
    /* Analytics.marketSentiment.sliderRangeChanged({
      startDate: new Date(newRange[0]).toISOString().split('T')[0],
      endDate: new Date(newRange[1]).toISOString().split('T')[0],
      currentIndicator: 'composite'
    }); */
  };

  const currentCompositeScore = sentimentData?.totalScore != null ? Math.round(sentimentData.totalScore) : null;
  const currentCompositeSentimentKey = useMemo(
    () => getSentiment(currentCompositeScore),
    [currentCompositeScore]
  );
  const currentCompositeSentimentLabel = useMemo(
    () => t(currentCompositeSentimentKey),
    [currentCompositeSentimentKey, t]
  );
  const gaugeExplainerVariant = isRestrictedPreview ? 'snapshot' : 'current';
  const gaugeExplainerCopy = useMemo(() => ({
    title: marketConfig.buildGaugeExplainerCopy
      ? marketConfig.buildGaugeExplainerCopy({ currentLang, currentCompositeScore, currentCompositeSentimentLabel }).title
      : t(`marketSentiment.gauge.explainer.${gaugeExplainerVariant}.title`, {
      date: formattedRestrictionCutoffDate,
      score: currentCompositeScore,
      sentiment: currentCompositeSentimentLabel
    }),
    subtitle: marketConfig.buildGaugeExplainerCopy
      ? marketConfig.buildGaugeExplainerCopy({ currentLang, currentCompositeScore, currentCompositeSentimentLabel }).subtitle
      : t(`marketSentiment.gauge.explainer.${gaugeExplainerVariant}.subtitle`, {
      date: formattedRestrictionCutoffDate,
      score: currentCompositeScore,
      sentiment: currentCompositeSentimentLabel
    }),
    sections: marketConfig.buildGaugeExplainerCopy
      ? marketConfig.buildGaugeExplainerCopy({ currentLang, currentCompositeScore, currentCompositeSentimentLabel }).sections
      : ['section1', 'section2', 'section3'].map((sectionKey) => ({
        title: t(`marketSentiment.gauge.explainer.${gaugeExplainerVariant}.${sectionKey}.title`, {
          date: formattedRestrictionCutoffDate,
          score: currentCompositeScore,
          sentiment: currentCompositeSentimentLabel
        }),
        body: t(`marketSentiment.gauge.explainer.${gaugeExplainerVariant}.${sectionKey}.body`, {
          date: formattedRestrictionCutoffDate,
          score: currentCompositeScore,
          sentiment: currentCompositeSentimentLabel
        })
      }))
  }), [currentCompositeScore, currentCompositeSentimentLabel, currentLang, formattedRestrictionCutoffDate, gaugeExplainerVariant, marketConfig, t]);

  const comparisonSnapshots = useMemo(() => {
    if (sentimentData?.comparisonSnapshots) {
      return Object.fromEntries(
        Object.entries(sentimentData.comparisonSnapshots).map(([key, snapshot]) => {
          if (!snapshot || snapshot.score == null) {
            return [key, null];
          }

          const sentimentKey = getSentiment(snapshot.score);
          return [key, {
            ...snapshot,
            sentimentKey,
            sentimentLabel: t(sentimentKey)
          }];
        })
      );
    }

    return getCompositeComparisonSnapshots({
      currentScore: currentCompositeScore,
      historicalData,
      referenceDate: sentimentData?.compositeScoreLastUpdate,
      t
    });
  }, [currentCompositeScore, historicalData, sentimentData?.comparisonSnapshots, sentimentData?.compositeScoreLastUpdate, t]);
  const gaugeSupplementaryContent = useMemo(() => (
    <HeroReferenceStrip
      comparisonSnapshots={comparisonSnapshots}
      currentLang={currentLang}
      formattedRestrictionCutoffDate={formattedRestrictionCutoffDate}
      isRestrictedPreview={isRestrictedPreview}
      t={t}
    />
  ), [comparisonSnapshots, currentLang, formattedRestrictionCutoffDate, isRestrictedPreview, t]);
  const recentExtremes = useMemo(() => {
    if (sentimentData?.recentExtremes && (sentimentData.recentExtremes.recentLow || sentimentData.recentExtremes.recentHigh)) {
      return sentimentData.recentExtremes;
    }
    if (historicalData.length > 0) {
      return extractRecentExtremes(historicalData, (item) => item.compositeScore);
    }
    return null;
  }, [historicalData, sentimentData?.recentExtremes]);
  const handleToggleMobileSummary = useCallback(() => {
    setIsMobileSummaryExpanded((prev) => !prev);
  }, []);

  const handleEnsureHeroView = useCallback((nextView) => {
    if (nextView) {
      setHeroView(nextView);
    }
  }, []);

  const displayedIndicatorsData = useMemo(
    () => (isHistoricalSnapshotActive ? (historicalSnapshot.indicators || {}) : indicatorsData),
    [historicalSnapshot, indicatorsData, isHistoricalSnapshotActive]
  );

  const formattedSelectedSnapshotDate = useMemo(() => {
    const raw = historicalSnapshot?.resolvedDate || selectedSnapshotDate;
    if (!raw) return '';
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    return parsed.toLocaleDateString(getIntlLocale(currentLang), {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }, [currentLang, historicalSnapshot?.resolvedDate, selectedSnapshotDate]);

  const indicatorSectionCopy = getIndicatorSectionCopy({
    isHistoricalSnapshotActive,
    isRestrictedPreview,
    formattedSelectedSnapshotDate,
    formattedRestrictionCutoffDate
  });

  const snapshotComparisonMeta = useMemo(() => {
    if (!isHistoricalSnapshotActive) {
      return null;
    }
    const snapshotScore = historicalSnapshot?.totalScore != null
      ? Math.round(Number(historicalSnapshot.totalScore))
      : null;
    const sentimentKey = getSentiment(snapshotScore);
    const hasTodayComparison = !isRestrictedPreview && currentCompositeScore != null;
    return {
      score: snapshotScore,
      sentimentKey,
      sentimentLabel: t(sentimentKey),
      tone: sentimentKey.split('.').pop(),
      todayScore: hasTodayComparison ? currentCompositeScore : null,
      todaySentimentLabel: hasTodayComparison ? currentCompositeSentimentLabel : null,
      todayTone: hasTodayComparison ? currentCompositeSentimentKey.split('.').pop() : null
    };
  }, [
    currentCompositeScore,
    currentCompositeSentimentKey,
    currentCompositeSentimentLabel,
    historicalSnapshot,
    isHistoricalSnapshotActive,
    isRestrictedPreview,
    t
  ]);

  const indicatorEntries = useMemo(
    () => getVisibleIndicatorEntries(displayedIndicatorsData),
    [displayedIndicatorsData, getVisibleIndicatorEntries]
  );

  const sortedIndicatorEntries = useMemo(
    () => orderIndicatorEntries(indicatorEntries, marketConfig.indicatorOrder),
    [indicatorEntries, marketConfig.indicatorOrder]
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') {
      return;
    }

    const unconfiguredKeys = new Set(
      getUnconfiguredIndicatorKeys(indicatorEntries, marketConfig.indicatorOrder).map(normalizeIndicatorKey)
    );
    const keysMissingTranslations = new Set(
      getIndicatorKeysMissingTranslations(indicatorEntries, INDICATOR_TRANSLATION_KEY_MAP_NORMALIZED)
        .map(normalizeIndicatorKey)
    );

    indicatorEntries.forEach(([key]) => {
      const normalizedKey = normalizeIndicatorKey(key);
      const missingConfiguration = [];
      if (unconfiguredKeys.has(normalizedKey)) {
        missingConfiguration.push('indicatorOrder');
      }
      if (keysMissingTranslations.has(normalizedKey)) {
        missingConfiguration.push('INDICATOR_TRANSLATION_KEY_MAP');
      }
      if (missingConfiguration.length === 0) {
        return;
      }

      const warningKey = `${marketConfig.marketKey}:${normalizedKey}:missing-config`;
      if (warnedUnconfiguredIndicatorKeys.has(warningKey)) {
        return;
      }

      warnedUnconfiguredIndicatorKeys.add(warningKey);
      console.warn(
        `[MarketSentimentIndex] Indicator key "${key}" for market "${marketConfig.marketKey}" is missing `
        + `${missingConfiguration.join(' and ')}. Add the missing frontend configuration before release; API labels are ignored.`
      );
    });

    getDuplicateIndicatorKeyGroups(indicatorEntries).forEach(({ normalizedKey, keys }) => {
      const warningKey = `${marketConfig.marketKey}:${normalizedKey}:duplicate-alias`;
      if (warnedUnconfiguredIndicatorKeys.has(warningKey)) {
        return;
      }

      warnedUnconfiguredIndicatorKeys.add(warningKey);
      console.warn(
        `[MarketSentimentIndex] Multiple indicator keys for "${normalizedKey}" in market "${marketConfig.marketKey}": `
        + `${keys.join(', ')}. Check the API payload to avoid duplicate cards.`
      );
    });
  }, [indicatorEntries, marketConfig.indicatorOrder, marketConfig.marketKey]);

  useEffect(() => {
    if (isHistoricalSnapshotActive) {
      if (!selectedIndicatorKey && sortedIndicatorEntries.length > 0) {
        setSelectedIndicatorKey(sortedIndicatorEntries[0][0]);
      }
      return;
    }

    if (currentIndicatorEntries.length === 0) {
      return;
    }

    const matchingCurrentEntry = findIndicatorEntry(currentIndicatorEntries, selectedIndicatorKey);

    if (!matchingCurrentEntry) {
      setSelectedIndicatorKey(currentIndicatorEntries[0][0]);
    } else if (matchingCurrentEntry[0] !== selectedIndicatorKey) {
      // Reconcile case aliases to today's raw API key before detail/trend requests.
      setSelectedIndicatorKey(matchingCurrentEntry[0]);
    }
  }, [currentIndicatorEntries, isHistoricalSnapshotActive, selectedIndicatorKey, sortedIndicatorEntries]);

  const selectedIndicatorEntry = useMemo(() => {
    if (!selectedIndicatorKey) {
      return sortedIndicatorEntries[0] || null;
    }

    return findIndicatorEntry(sortedIndicatorEntries, selectedIndicatorKey)
      || sortedIndicatorEntries[0]
      || null;
  }, [selectedIndicatorKey, sortedIndicatorEntries]);

  const handleIndicatorCardSelect = useCallback((key) => {
    setSelectedIndicatorKey(key);
    setIsIndicatorWorkspaceActivated(true);

    if (isMobileViewport) {
      setIsMobileIndicatorSheetOpen(true);
    }
  }, [isMobileViewport]);

  const getIndicatorLabel = useCallback((key) => {
    const translationKey = INDICATOR_TRANSLATION_KEY_MAP_NORMALIZED[normalizeIndicatorKey(key)];
    // API-provided labels are intentionally ignored: frontend locale resources own indicator names.
    return translationKey ? t(translationKey) : String(key);
  }, [t]);

  const getIndicatorDetailSummary = useCallback((key) => {
    const displayedIndicator = getIndicatorValueByKey(displayedIndicatorsData, key);
    const currentIndicator = getIndicatorValueByKey(indicatorsData, key);
    if (displayedIndicator?.detailSummary || currentIndicator?.detailSummary) {
      return displayedIndicator?.detailSummary || currentIndicator?.detailSummary;
    }
    const translationKey = INDICATOR_TRANSLATION_KEY_MAP_NORMALIZED[normalizeIndicatorKey(key)];
    if (!translationKey) {
      return getMarketSentimentUiCopy('genericIndicatorDetailSummary', currentLang);
    }
    const descriptionKey = translationKey.replace(/^indicators\./, '');
    return t(`marketSentiment.descriptions.${descriptionKey}.detailDescription`);
  }, [currentLang, displayedIndicatorsData, indicatorsData, t]);

  const indicatorTrendSummaries = useMemo(() => {
    const trendEndDate = isRestrictedPreview && restrictionCutoffDate
      ? restrictionCutoffDate
      : (latestAvailableHistoryTimestamp ? new Date(latestAvailableHistoryTimestamp) : new Date());
    const { start, end } = getTimeRangeBounds('1M', trendEndDate);
    const startTs = start.getTime();
    const endTs = end.getTime();

    const fromHistory = Object.fromEntries(
      Object.entries(indicatorTrendData).map(([key, points]) => {
        const trendPoints = (points || []).filter((point) => {
          const pointTs = point.date instanceof Date ? point.date.getTime() : new Date(point.date).getTime();
          return pointTs >= startTs && pointTs <= endTs && point.percentileRank != null;
        });

        if (trendPoints.length < 2) {
          return [key, {
            direction: 'flat',
            label: t('marketSentiment.indicators.trend.flat'),
            icon: '→'
          }];
        }

        const firstPoint = trendPoints[0];
        const lastPoint = trendPoints[trendPoints.length - 1];
        const direction = getTrendDirection((lastPoint.percentileRank ?? 0) - (firstPoint.percentileRank ?? 0));

        return [key, {
          direction,
          label: t(`marketSentiment.indicators.trend.${direction}`),
          icon: direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→'
        }];
      })
    );

    if (!directTrendSummaries) {
      return fromHistory;
    }

    const directTrendEntries = Object.fromEntries(Object.entries(directTrendSummaries).map(([key, direction]) => [key, {
        direction,
        label: t(`marketSentiment.indicators.trend.${direction}`),
        icon: direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→'
    }]));

    return mergeIndicatorEntriesByNormalizedKey(fromHistory, directTrendEntries);
  }, [directTrendSummaries, indicatorTrendData, isRestrictedPreview, latestAvailableHistoryTimestamp, restrictionCutoffDate, t]);

  const indicatorSentimentDistribution = useMemo(() => {
    const counts = {
      extremeFear: 0,
      fear: 0,
      neutral: 0,
      greed: 0,
      extremeGreed: 0
    };

    indicatorEntries.forEach(([, indicator]) => {
      if (indicator?.percentileRank == null) {
        return;
      }

      const sentimentKey = getSentiment(Math.round(indicator.percentileRank));
      const tone = sentimentKey.split('.').pop();

      if (Object.prototype.hasOwnProperty.call(counts, tone)) {
        counts[tone] += 1;
      }
    });

    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const fearSide = counts.extremeFear + counts.fear;
    const greedSide = counts.greed + counts.extremeGreed;

    let insightKey = 'mixed';

    if (fearSide - greedSide >= 2) {
      insightKey = 'fearDominant';
    } else if (greedSide - fearSide >= 2) {
      insightKey = 'greedDominant';
    } else if (counts.neutral >= Math.max(fearSide, greedSide)) {
      insightKey = 'balanced';
    }

    return {
      counts,
      total,
      insightKey
    };
  }, [indicatorEntries]);

  const updateHistoryOverlayPosition = useCallback(() => {
    const chart = historyChartRef.current;
    const chartArea = chart?.chartArea;
    const xScale = chart?.scales?.x;
    const overlayCard = historyOverlayCardRef.current;

    if (!chart || !chartArea || !xScale || !restrictionCutoffDate || !historyRestrictionWindow) {
      return;
    }

    const cutoffPixel = xScale.getPixelForValue(restrictionCutoffDate);
    const maskStart = Math.max(chartArea.left, Math.min(cutoffPixel, chartArea.right));
    const maskedWidth = Math.max(0, chartArea.right - maskStart);
    const nextMode = (() => {
      if (maskedWidth >= 220 || historyRestrictionWindow.fullyLocked) {
        return 'expanded';
      }
      if (maskedWidth >= 120) {
        return 'compact';
      }
      if (maskedWidth >= 84) {
        return 'minimal';
      }
      return 'hidden';
    })();

    setHistoryOverlayMode((prev) => (prev === nextMode ? prev : nextMode));

    if (nextMode === 'hidden') {
      return;
    }

    const cardWidth = overlayCard?.offsetWidth || (nextMode === 'minimal' ? 116 : nextMode === 'compact' ? 176 : 248);
    const cardHeight = overlayCard?.offsetHeight || (nextMode === 'minimal' ? 36 : nextMode === 'compact' ? 88 : 164);
    const horizontalPadding = 12;
    const verticalPadding = 12;

    const preferredLeft = maskedWidth > 0
      ? maskStart + maskedWidth / 2
      : (chartArea.left + chartArea.right) / 2;
    const preferredTop = (chartArea.top + chartArea.bottom) / 2;

    const minLeft = chartArea.left + (cardWidth / 2) + horizontalPadding;
    const maxLeft = chartArea.right - (cardWidth / 2) - horizontalPadding;
    const minTop = chartArea.top + (cardHeight / 2) + verticalPadding;
    const maxTop = chartArea.bottom - (cardHeight / 2) - verticalPadding;

    const nextLeft = minLeft <= maxLeft
      ? Math.min(Math.max(preferredLeft, minLeft), maxLeft)
      : (chartArea.left + chartArea.right) / 2;
    const nextTop = minTop <= maxTop
      ? Math.min(Math.max(preferredTop, minTop), maxTop)
      : (chartArea.top + chartArea.bottom) / 2;

    setHistoryOverlayPosition((prev) => (
      prev.top === nextTop && prev.left === nextLeft
        ? prev
        : { top: nextTop, left: nextLeft }
    ));
  }, [historyRestrictionWindow, restrictionCutoffDate]);

  const scheduleHistoryOverlayUpdate = useCallback(() => {
    if (historyOverlayFrameRef.current) {
      cancelAnimationFrame(historyOverlayFrameRef.current);
    }

    historyOverlayFrameRef.current = requestAnimationFrame(() => {
      historyOverlayFrameRef.current = null;
      updateHistoryOverlayPosition();
    });
  }, [updateHistoryOverlayPosition]);

  useEffect(() => {
    if (heroView !== 'history' || !historyRestrictionWindow) {
      setHistoryOverlayMode('hidden');
    }
  }, [heroView, historyRestrictionWindow]);

  useEffect(() => {
    if (heroView !== 'history') {
      return undefined;
    }

    scheduleHistoryOverlayUpdate();

    const node = historyChartContainerRef.current;
    let observer;
    const handleViewportChange = () => {
      scheduleHistoryOverlayUpdate();
    };

    if (node && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        scheduleHistoryOverlayUpdate();
      });
      observer.observe(node);
    }

    window.addEventListener('resize', handleViewportChange, { passive: true });
    window.addEventListener('scroll', handleViewportChange, { passive: true });

    return () => {
      if (historyOverlayFrameRef.current) {
        cancelAnimationFrame(historyOverlayFrameRef.current);
        historyOverlayFrameRef.current = null;
      }
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange);
      observer?.disconnect();
    };
  }, [chartData, chartOptions, currentSliderRange, heroView, historyOverlayMode, historyRestrictionWindow, scheduleHistoryOverlayUpdate]);

  const renderPageShell = (state = 'loading') => (
    <PageContainer
      title={seoTitle}
      description={seoDescription}
      keywords={seoKeywords}
      ogImage={seoOgImage}
      ogImageWidth={1200}
      ogImageHeight={630}
      ogUrl={`${window.location.origin}${pageRoutePath}`}
    >
      <div className={`market-sentiment-shell market-sentiment-shell--${state}`} aria-hidden={state === 'loading' ? 'true' : undefined}>
        <div className="market-sentiment-shell__hero" />
        <div className="market-sentiment-shell__workspace" />
        {state === 'loading' ? (
          <div className="market-sentiment-shell__loading">
            <div className="loading-spinner">
              <div className="spinner"></div>
              <span>{t('common.loading')}</span>
            </div>
          </div>
        ) : (
          <div className="market-sentiment-shell__errorCopy">
            <span>{t('marketSentiment.error.fetchFailed')}</span>
          </div>
        )}
      </div>
    </PageContainer>
  );

  const renderHistoryWorkspaceFallback = () => (
    <div className="hero-history-workspace hero-panel-transition hero-panel-transition--history hero-history-workspace--loading" aria-busy="true">
      <div className="history-workspace__controls hero-history-workspace__controls">
        <div className="history-workspace__controlsFallback" />
      </div>
      <div className="indicator-chart hero-history-workspace__chart hero-history-workspace__chartSkeleton" />
      <div className="slider-container hero-history-workspace__slider hero-history-workspace__sliderSkeleton">
        <div className="hero-history-workspace__sliderBar" />
        <div className="slider-labels">
          <span>----</span>
          <span>----</span>
        </div>
      </div>
    </div>
  );

  const renderIndicatorDetailFallback = () => (
    <div className="indicator-detail-skeleton" aria-busy="true">
      <div className="indicator-detail-skeleton__headline" />
      <div className="indicator-detail-skeleton__body" />
      <div className="indicator-detail-skeleton__chart" />
    </div>
  );

  // 1. 檢查載入狀態
  if (loading) {
    return renderPageShell('loading');
  }

  // 2. 新增：在載入完成後，檢查 sentimentData 是否存在
  // 如果 API 請求失敗，sentimentData 會是 null
  if (!sentimentData) {
    return renderPageShell('error');
  }

  return (
    <PageContainer
      title={seoTitle}
      description={seoDescription}
      keywords={seoKeywords}
      ogImage={seoOgImage}
      ogImageWidth={1200}
      ogImageHeight={630}
      ogUrl={`${window.location.origin}${pageRoutePath}`}
      jsonLd={marketSentimentJsonLd}
    >
      <div className="market-sentiment-view">
        <div className="composite-page-layout">
          <section className="overview-hero">
            <div className="left-panel">
              <div className="panel-header">
                <h1 className="panel-title">
                  <span className="panel-title-brand">Sentiment Inside Out (SIO)</span>
                  <span className="panel-title-index">
                    {resolveMarketLocaleText(marketConfig.titleIndex, currentLang)}
                  </span>
                </h1>
                <p className="panel-description">{seoSubtitle}</p>
                <button
                  type="button"
                  className="ms-tour-launch"
                  onClick={() => setShowTour(true)}
                >
                  {getMarketSentimentUiCopy('tourStart', currentLang)}
                </button>
              </div>

              <div
                className="hero-workspace__tabs"
                data-active-view={heroView}
                role="tablist"
                aria-label={getMarketSentimentUiCopy('sentimentViewsAria', currentLang)}
              >
                <button
                  className={`hero-workspace__tab ${heroView === 'current' ? 'active' : ''}`}
                  onClick={() => {
                    setHeroView('current');
                    handleClearHistoricalSnapshot();
                  }}
                  role="tab"
                  aria-selected={heroView === 'current'}
                >
                  {getMarketSentimentUiCopy('latestMarketSentiment', currentLang)}
                </button>
                <button
                  className={`hero-workspace__tab ${heroView === 'history' ? 'active' : ''}`}
                  onClick={() => {
                    const switchingToHistory = heroView !== 'history';
                    setHeroView('history');
                    requestAdDisplay('marketSentimentHeroHistory', 1);
                    const knownIneligible = Boolean(
                      trialAccountKey
                      && checkedTrialAccount === trialAccountKey
                      && eligibleTrialAccount !== trialAccountKey
                    );
                    if (
                      switchingToHistory
                      && !historyPromotionRequestedRef.current
                      && isAuthenticated
                      && !isProUser
                      && !isTemporaryFreeMode
                      && isRestrictedPreview
                      && !hasBlockingOverlay
                      && !dialog?.isOpen
                      && canSeeFreeTrial(user?.email)
                      && !knownIneligible
                    ) {
                      const requested = requestTrialPromotion?.(historyPromotionSource, location.pathname, {
                        returnPath: marketReturnPath
                      });
                      if (requested !== false) {
                        historyPromotionRequestedRef.current = true;
                      }
                    }
                  }}
                  role="tab"
                  aria-selected={heroView === 'history'}
                >
                  {getMarketSentimentUiCopy('history', currentLang)}
                </button>
              </div>

              {isRestrictedPreview && (
                <div className="market-sentiment-delay-banner">
                  <div className="market-sentiment-delay-banner__copy">
                    <h2 className="market-sentiment-delay-banner__title">
                      {t('marketSentiment.dataLimitation.bannerTitle', { date: formattedRestrictionCutoffDate })}
                    </h2>
                    <p className="market-sentiment-delay-banner__body">
                      {t('marketSentiment.dataLimitation.bannerBody')}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="market-sentiment-delay-banner__button"
                    onClick={handleDelayBannerClick}
                  >
                    {t(showFreeTrialCta
                      ? 'marketSentiment.dataLimitation.freeTrialForLatest'
                      : 'marketSentiment.dataLimitation.upgradeForLatest')}
                  </button>
                </div>
              )}

              <div className="gauge-sentiment-container">
                {heroView === 'current' ? (
                  <div className="gauge-sentiment-layout hero-panel-transition hero-panel-transition--current">
                    <div className="gauge-panel-slot">
                      <MarketSentimentGauge
                        sentimentData={sentimentData}
                        isDataLoaded={isDataLoaded}
                        showAnalysisResult={false}
                        showLastUpdate={false}
                        showScaleTicks={true}
                        headlineText={isRestrictedPreview
                          ? (marketConfig.snapshotGaugeHeadlineFormatter
                            ? marketConfig.snapshotGaugeHeadlineFormatter({ currentLang, formattedRestrictionCutoffDate })
                            : t(marketConfig.snapshotGaugeHeadlineKey || 'marketSentiment.dataLimitation.snapshotGaugeHeadline', { date: formattedRestrictionCutoffDate }))
                          : resolveMarketLocaleText(marketConfig.currentGaugeHeadline, currentLang)}
                        supplementaryContent={gaugeSupplementaryContent}
                        recentExtremes={recentExtremes}
                        currentPointDate={sentimentData?.compositeScoreLastUpdate || restrictionCutoffDate}
                      />
                    </div>
                    <HeroExplainerCard
                      gaugeExplainerCopy={gaugeExplainerCopy}
                      isMobileSummaryExpanded={isMobileSummaryExpanded}
                      isMobileViewport={isMobileViewport}
                      onToggleExpand={handleToggleMobileSummary}
                    />
                  </div>
                ) : (
                  <Suspense fallback={renderHistoryWorkspaceFallback()}>
                    <DeferredHistoryWorkspace
                      selectedTimeRange={selectedTimeRange}
                      handleTimeRangeChange={handleTimeRangeChange}
                      isRestrictedPreview={isRestrictedPreview}
                      formattedRestrictionCutoffDate={formattedRestrictionCutoffDate}
                      snapshotHintText={isRestrictedPreview && formattedRestrictionCutoffDate
                        ? getMarketSentimentUiCopy('clickChartHintRestricted', currentLang).replace('{{date}}', formattedRestrictionCutoffDate)
                        : getMarketSentimentUiCopy('clickChartHint', currentLang)}
                      historyChartContainerRef={historyChartContainerRef}
                      historyChartRef={historyChartRef}
                      chartData={chartData}
                      chartOptions={chartOptions}
                      historyRestrictionWindow={historyRestrictionWindow}
                      historyOverlayMode={historyOverlayMode}
                      historyOverlayPosition={historyOverlayPosition}
                      historyOverlayCardRef={historyOverlayCardRef}
                      showFreeTrialCta={showFreeTrialCta}
                      handleRestrictedFeatureClick={handleRestrictedFeatureClick}
                      historicalData={historicalData}
                      sliderMinMax={sliderMinMax}
                      currentSliderRange={currentSliderRange}
                      handleSliderChange={handleSliderChange}
                      filteredDataCount={filteredData.length}
                      lockedRanges={isRestrictedPreview ? ['1M'] : []}
                      onLockedRangeClick={handleLockedRangeClick}
                      onResetToSafeRange={handleResetToSafeRange}
                    />
                  </Suspense>
                )}
              </div>

            </div>
          </section>

          <section ref={marketWorkspaceRef} className="market-workspace">
            <div className="market-workspace__header">
              <div className="market-workspace__intro">
                <h2 className="market-workspace__title">
                  {t(indicatorSectionCopy.titleKey, indicatorSectionCopy.titleOptions)}
                </h2>
                <p className="market-workspace__description">
                  {t(indicatorSectionCopy.descriptionKey)}
                </p>
              </div>
            </div>

            {selectedSnapshotDate && (
              <div className="market-snapshot-banner" role="status" aria-live="polite">
                <div className="market-snapshot-banner__info">
                  {!isLoadingSnapshot && !snapshotError && snapshotComparisonMeta ? (
                    <span className="market-snapshot-banner__sentence">
                      {(snapshotComparisonMeta.todayScore != null
                        ? getMarketSentimentUiCopy('historicalRecordBannerWithToday', currentLang)
                        : getMarketSentimentUiCopy('historicalRecordBanner', currentLang)
                      )
                        .split(/({{date}}|{{result}}|{{todayResult}})/)
                        .map((part, idx) => {
                          if (part === '{{date}}') {
                            return (
                              <strong key={idx} className="market-snapshot-banner__date">
                                {formattedSelectedSnapshotDate}
                              </strong>
                            );
                          }
                          if (part === '{{result}}') {
                            return (
                              <span key={idx} className={`market-snapshot-banner__score sentiment-${snapshotComparisonMeta.tone}`}>
                                {`${snapshotComparisonMeta.score ?? '-'} (${snapshotComparisonMeta.sentimentLabel})`}
                              </span>
                            );
                          }
                          if (part === '{{todayResult}}') {
                            return (
                              <span key={idx} className={`market-snapshot-banner__score sentiment-${snapshotComparisonMeta.todayTone}`}>
                                {`${snapshotComparisonMeta.todayScore} (${snapshotComparisonMeta.todaySentimentLabel})`}
                              </span>
                            );
                          }
                          return <React.Fragment key={idx}>{part}</React.Fragment>;
                        })}
                    </span>
                  ) : (
                    <>
                      <span className="market-snapshot-banner__badge">
                        {getMarketSentimentUiCopy('viewingHistoricalSnapshot', currentLang)}
                      </span>
                      <strong className="market-snapshot-banner__date">
                        {formattedSelectedSnapshotDate}
                      </strong>
                      {isLoadingSnapshot && (
                        <span className="market-snapshot-banner__status">
                          {getMarketSentimentUiCopy('loadingSnapshot', currentLang)}
                        </span>
                      )}
                      {!isLoadingSnapshot && snapshotError && (
                        <span className="market-snapshot-banner__error">{snapshotError}</span>
                      )}
                    </>
                  )}
                </div>
                <button
                  type="button"
                  className="market-snapshot-banner__reset"
                  onClick={handleClearHistoricalSnapshot}
                >
                  {getMarketSentimentUiCopy(isRestrictedPreview ? 'backToLatestAvailable' : 'backToToday', currentLang)}
                </button>
              </div>
            )}

              <div className="market-workspace__body">
                <div className="indicators-workspace">
                  {isRestrictedPreview && !isHistoricalSnapshotActive && (
                    <div className="market-workspace__restriction">
                      <div className="market-workspace__restrictionCopy">
                        <span className="market-workspace__restrictionEyebrow">
                          {t('marketSentiment.dataLimitation.compositionEyebrow')}
                        </span>
                        <p className="market-workspace__restrictionText">
                          {t('marketSentiment.dataLimitation.compositionBody', { date: formattedRestrictionCutoffDate })}
                        </p>
                      </div>
                    </div>
                  )}

                    <div className={`indicators-workspace__list ${isLoadingSnapshot ? 'is-loading-snapshot' : ''}`}>
                      <div ref={indicatorCardListRef} className="indicator-card-list">
                        {sortedIndicatorEntries.map(([key, ind]) => {
                          const rawPercentile = ind?.percentileRank;
                          const percentile = rawPercentile != null && rawPercentile !== '' && Number.isFinite(Number(rawPercentile))
                            ? Math.round(Number(rawPercentile))
                            : null;
                          const sentimentKey = getSentiment(percentile);
                          const tone = sentimentKey.split('.').pop();
                          const isSelected = selectedIndicatorEntry?.[0] === key;
                          const indicatorTrendSummary = getIndicatorValueByKey(indicatorTrendSummaries, key);
                          const rawBaselinePercentile = getIndicatorValueByKey(indicatorsData, key)?.percentileRank;
                          const baselinePercentile = rawBaselinePercentile != null && rawBaselinePercentile !== '' && Number.isFinite(Number(rawBaselinePercentile))
                            ? Math.round(Number(rawBaselinePercentile))
                            : null;
                          const showTodayBaseline = isHistoricalSnapshotActive && !isRestrictedPreview && baselinePercentile != null;
                          const todayLabel = showTodayBaseline
                            ? getMarketSentimentUiCopy('compareTodayLabel', currentLang)
                            : '';

                          return (
                            <button
                              key={key}
                              type="button"
                              data-indicator-key={key}
                              className={`indicator-summary-card ${isSelected ? 'is-selected' : ''}`}
                              onClick={() => handleIndicatorCardSelect(key)}
                            >
                              <div className="indicator-summary-card__top">
                                <div className="indicator-summary-card__heading">
                                  <span className="indicator-summary-card__name">{getIndicatorLabel(key)}</span>
                                </div>
                                <div className="indicator-summary-card__scoreColumn">
                                  <span className="indicator-summary-card__score">
                                    {percentile != null ? `${percentile}%` : '-'}
                                  </span>
                                  {showTodayBaseline && (
                                    <span className="indicator-summary-card__todayBaseline">
                                      {`${todayLabel} ${baselinePercentile}%`}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="indicator-summary-card__meter" aria-hidden="true">
                                <div
                                  className={`indicator-summary-card__meterFill sentiment-${tone}`}
                                  style={{ width: `${Math.max(0, Math.min(percentile ?? 0, 100))}%` }}
                                />
                                {showTodayBaseline && (
                                  <span
                                    className="indicator-summary-card__baselineMarker"
                                    style={{ left: `${Math.max(0, Math.min(baselinePercentile, 100))}%` }}
                                    title={`${todayLabel}: ${baselinePercentile}%`}
                                  />
                                )}
                              </div>
                              <div className="indicator-summary-card__footer">
                                <span className={`indicator-summary-card__sentiment sentiment-${tone}`}>
                                  {t(sentimentKey)}
                                </span>
                                {!isHistoricalSnapshotActive && (
                                  <span className={`indicator-summary-card__trend trend-${indicatorTrendSummary?.direction || 'flat'}`}>
                                    <span className="indicator-summary-card__trendIcon" aria-hidden="true">
                                      {indicatorTrendSummary?.icon || '→'}
                                    </span>
                                    <span>{indicatorTrendSummary?.label || t('marketSentiment.indicators.trend.flat')}</span>
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="indicator-distribution-card">
                        <span className="indicator-distribution-card__eyebrow">
                          {t(`marketSentiment.indicators.summary.${(isHistoricalSnapshotActive || isRestrictedPreview) ? 'snapshotEyebrow' : 'currentEyebrow'}`, {
                            date: isHistoricalSnapshotActive ? formattedSelectedSnapshotDate : formattedRestrictionCutoffDate
                          })}
                        </span>
                        <p className="indicator-distribution-card__text">
                          {t(`marketSentiment.indicators.summary.${(isHistoricalSnapshotActive || isRestrictedPreview) ? 'snapshotLine' : 'currentLine'}`, {
                            date: isHistoricalSnapshotActive ? formattedSelectedSnapshotDate : formattedRestrictionCutoffDate,
                            total: indicatorSentimentDistribution.total,
                            extremeFear: indicatorSentimentDistribution.counts.extremeFear,
                            fear: indicatorSentimentDistribution.counts.fear,
                            neutral: indicatorSentimentDistribution.counts.neutral,
                            greed: indicatorSentimentDistribution.counts.greed,
                            extremeGreed: indicatorSentimentDistribution.counts.extremeGreed
                          })}
                        </p>
                        <p className="indicator-distribution-card__insight">
                          {t(`marketSentiment.indicators.summary.${(isHistoricalSnapshotActive || isRestrictedPreview) ? 'snapshotInsight' : 'currentInsight'}.${indicatorSentimentDistribution.insightKey}`, {
                            date: isHistoricalSnapshotActive ? formattedSelectedSnapshotDate : formattedRestrictionCutoffDate
                          })}
                        </p>
                      </div>
                    </div>

                    <div ref={indicatorDetailViewportRef} className="indicators-workspace__detail">
                      {selectedIndicatorEntry && (
                        <>
                          <div className="indicators-workspace__detailIntro">
                            <h3 className="indicators-workspace__detailTitle">
                              {getIndicatorLabel(selectedIndicatorEntry[0])}
                            </h3>
                            <p className="indicators-workspace__detailSummary">
                              {getIndicatorDetailSummary(selectedIndicatorEntry[0])}
                            </p>
                          </div>
                          {isIndicatorWorkspaceActivated ? (
                            <Suspense fallback={renderIndicatorDetailFallback()}>
                              <IndicatorItem
                                key={selectedIndicatorEntry[0]}
                                indicatorKey={selectedIndicatorEntry[0]}
                                indicator={selectedIndicatorEntry[1]}
                                indicatorLabel={getIndicatorLabel(selectedIndicatorEntry[0])}
                                selectedTimeRange={selectedTimeRange}
                                handleTimeRangeChange={handleTimeRangeChange}
                                historicalSPYData={historicalData}
                                detailEndpoint={marketConfig.detailEndpoint}
                                detailQueryParam={marketConfig.detailQueryParam}
                                detailIncludesRange={marketConfig.detailIncludesRange}
                                benchmarkSeriesLabel={benchmarkSeriesLabel}
                    benchmarkAxisLabel={marketConfig.benchmarkAxisLabel ? resolveMarketLocaleText(marketConfig.benchmarkAxisLabel, currentLang) : null}
                                isRestrictedPreview={isRestrictedPreview}
                                restrictionCutoffDate={sentimentData?.restrictionCutoffDate}
                                selectedSnapshotDate={isHistoricalSnapshotActive ? (historicalSnapshot?.resolvedDate || selectedSnapshotDate) : null}
                                lockedRanges={isRestrictedPreview ? ['1M'] : []}
                                onLockedRangeClick={handleLockedRangeClick}
                              />
                            </Suspense>
                          ) : renderIndicatorDetailFallback()}
                        </>
                      )}
                    </div>
                </div>
              </div>
          </section>

          {isMobileViewport && isMobileIndicatorSheetOpen && selectedIndicatorEntry && (
            <div
              className="indicator-mobile-sheet-overlay"
              role="dialog"
              aria-modal="true"
              aria-labelledby="indicator-mobile-sheet-title"
              onClick={() => setIsMobileIndicatorSheetOpen(false)}
            >
              <div
                className="indicator-mobile-sheet"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="indicator-mobile-sheet__grabber" aria-hidden="true" />
                  <div className="indicator-mobile-sheet__header">
                  <div className="indicator-mobile-sheet__headerText">
                    <span className="indicator-mobile-sheet__eyebrow">
                      {isRestrictedPreview
                        ? t('marketSentiment.indicators.mobileEyebrowSnapshot', { date: formattedRestrictionCutoffDate })
                        : t('marketSentiment.indicators.mobileEyebrowCurrent')}
                    </span>
                    <h3
                      id="indicator-mobile-sheet-title"
                      className="indicator-mobile-sheet__title"
                    >
                      {getIndicatorLabel(selectedIndicatorEntry[0])}
                    </h3>
                  </div>
                  <button
                    type="button"
                    className="indicator-mobile-sheet__close"
                    onClick={() => setIsMobileIndicatorSheetOpen(false)}
                    aria-label={getMarketSentimentUiCopy('closeIndicatorDetail', currentLang)}
                  >
                    ×
                  </button>
                </div>

                <div className="indicator-mobile-sheet__body">
                  <div className="indicators-workspace__detailIntro indicators-workspace__detailIntro--sheet">
                    <h3 className="indicators-workspace__detailTitle">
                      {getIndicatorLabel(selectedIndicatorEntry[0])}
                    </h3>
                    <p className="indicators-workspace__detailSummary">
                      {getIndicatorDetailSummary(selectedIndicatorEntry[0])}
                    </p>
                  </div>
                  <Suspense fallback={renderIndicatorDetailFallback()}>
                    <IndicatorItem
                      key={`mobile-${selectedIndicatorEntry[0]}`}
                      indicatorKey={selectedIndicatorEntry[0]}
                      indicator={selectedIndicatorEntry[1]}
                      indicatorLabel={getIndicatorLabel(selectedIndicatorEntry[0])}
                      selectedTimeRange={selectedTimeRange}
                      handleTimeRangeChange={handleTimeRangeChange}
                      historicalSPYData={historicalData}
                      detailEndpoint={marketConfig.detailEndpoint}
                      detailQueryParam={marketConfig.detailQueryParam}
                      detailIncludesRange={marketConfig.detailIncludesRange}
                      benchmarkSeriesLabel={benchmarkSeriesLabel}
                      benchmarkAxisLabel={marketConfig.benchmarkAxisLabel ? resolveMarketLocaleText(marketConfig.benchmarkAxisLabel, currentLang) : null}
                      isRestrictedPreview={isRestrictedPreview}
                      restrictionCutoffDate={sentimentData?.restrictionCutoffDate}
                      selectedSnapshotDate={isHistoricalSnapshotActive ? (historicalSnapshot?.resolvedDate || selectedSnapshotDate) : null}
                      lockedRanges={isRestrictedPreview ? ['1M'] : []}
                      onLockedRangeClick={handleLockedRangeClick}
                    />
                  </Suspense>
                </div>
              </div>
            </div>
          )}

          {marketConfig.showDescriptionSection && shouldLoadDescriptionSection ? (
            <Suspense fallback={null}>
              <MarketSentimentDescriptionSection
                activeIndicator={selectedIndicatorEntry ? selectedIndicatorEntry[0] : 'composite'}
                currentView="indicators"
                indicatorsData={indicatorsData}
                className="learn-layout"
                faqKeyPrefix={faqKeyPrefix}
              />
            </Suspense>
          ) : null}
        </div>
      </div>
      {/* Feature Upgrade Dialog */}
      <FeatureUpgradeDialog
        isOpen={upgradeDialog.isOpen}
        type={upgradeDialog.type}
        context={upgradeDialog.context}
        onClose={handleUpgradeDialogClose}
        onUpgrade={handleUpgradeDialogUpgrade}
      />

      <Dialog
        open={Boolean(lockedRangePrompt)}
        onClose={() => setLockedRangePrompt(null)}
        title={t('marketSentiment.dataLimitation.locked1mDialogTitle')}
        maxWidth="sm"
        className="locked-range-dialog"
      >
        {lockedRangePrompt && (
          <div className="locked-range-dialog__body">
            <p className="locked-range-dialog__text">
              {t('marketSentiment.dataLimitation.locked1mDialogBody', {
                start: lockedRangePrompt.startLabel,
                end: lockedRangePrompt.endLabel
              })}
            </p>
            <div className="locked-range-dialog__actions">
              <button
                type="button"
                className="locked-range-dialog__primary"
                onClick={() => {
                  setLockedRangePrompt(null);
                  handleRestrictedFeatureClick('currentData', 'marketSentimentLockedRange1M');
                }}
              >
                {showFreeTrialCta
                  ? t('marketSentiment.dataLimitation.freeTrialForLatest')
                  : t('marketSentiment.dataLimitation.upgradeForLatest')}
              </button>
              <button
                type="button"
                className="locked-range-dialog__secondary"
                onClick={() => setLockedRangePrompt(null)}
              >
                {t('marketSentiment.dataLimitation.locked1mDialogDismiss')}
              </button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Toast notifications */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={hideToast}
        />
      )}

      {showTour && (
        <Suspense fallback={null}>
          <MarketSentimentTour
            currentLang={currentLang}
            onEnsureHeroView={handleEnsureHeroView}
            onFinish={() => setShowTour(false)}
          />
        </Suspense>
      )}
    </PageContainer>
  );
};

export default MarketSentimentIndex;
