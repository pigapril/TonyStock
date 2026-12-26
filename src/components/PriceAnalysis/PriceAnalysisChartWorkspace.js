import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Tooltip } from 'chart.js';
import ULBandChart from '../ULBandChart/ULBandChart';
import { useMobileTouchHandler } from '../ULBandChart/useMobileTouchHandler';
import { ensureChartZoomRegistered } from '../../utils/chartZoomRegistry';
import { ensureChartAnnotationRegistered } from '../../utils/chartAnnotationRegistry';
import { useDeferredFeature } from '../../hooks/useDeferredFeature';
import { createLinkedChartsScheduler, ensureCrosshairRegistered } from '../../utils/linkedCrosshair';
import PriceAnalysisSummary from './PriceAnalysisSummary';
import { useAuth } from '../Auth/useAuth';
import { useDialog } from '../Common/Dialog/useDialog';
import { useTranslation } from 'react-i18next';

ensureChartZoomRegistered();
ensureChartAnnotationRegistered();
ensureCrosshairRegistered();

// 手機提示以價格線定位，並往較空的一側移動；上下位置仍由 tooltipYAlign 決定。
Tooltip.positioners.priceAnalysisMobile = function(items, eventPosition) {
  const pricePoint = items.find(({ datasetIndex, element }) => datasetIndex === 0 && element?.hasValue());
  if (!pricePoint) return Tooltip.positioners.nearest.call(this, items, eventPosition);

  const position = pricePoint.element.tooltipPosition();
  const direction = position.x < this.chart.width / 2 ? 1 : -1;
  return { x: position.x + direction * 44, y: position.y };
};

function isChartAttached(chart) {
  const canvas = chart?.canvas;
  const ownerDocument = canvas?.ownerDocument;

  return Boolean(canvas && ownerDocument?.contains(canvas));
}

const MemoizedULBandChart = React.memo(ULBandChart);
const PriceAnalysisChartEnhancements = lazy(() => import('./PriceAnalysisChartEnhancements'));
const TechnicalIndicatorChart = lazy(() => import('./TechnicalIndicatorChart'));

function PriceAnalysisChartWorkspace({
  isMobile,
  loading,
  isPending,
  chartRef,
  ulbandChartRef,
  chartCardRef,
  chartData,
  indicatorRanges,
  localizedChartData,
  lineChartOptions,
  sharedPriceRange,
  ulbandData,
  bandXRange,
  onAfterZoom,
  onMainChartReady,
  displayedStockCode,
  analysisResult,
  displayedHorizonKey,
  analysisSentimentText,
  getSentimentSuffix,
  combinedStateKey,
  signalLadder,
  formatPrice,
  onAddToWatchlist,
  isOpeningAddToWatchlist,
  articleUrl,
  t
}) {
  const hasAnalysisContent = Boolean(loading || chartData || ulbandData);
  const shouldLoadEnhancements = useDeferredFeature({
    timeoutMs: 1800,
    useIdleCallback: true,
    triggerOnInteraction: true
  });
  const shouldLoadTechnicalIndicator = useDeferredFeature({
    timeoutMs: 3000,
    minDelayMs: 1200,
    useIdleCallback: true,
    triggerOnInteraction: true
  });
  const shouldRenderEnhancements = shouldLoadEnhancements && hasAnalysisContent;
  const contentRef = useRef(null);
  const indicatorChartRef = useRef(null);
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;
  const panSyncFrameRef = useRef(null);
  const [mainChartReadyVersion, setMainChartReadyVersion] = useState(0);
  const [bandChartReadyVersion, setBandChartReadyVersion] = useState(0);
  const chartLinkSchedulerRef = useRef(null);
  if (!chartLinkSchedulerRef.current) {
    chartLinkSchedulerRef.current = createLinkedChartsScheduler(
      () => [chartRef.current, ulbandChartRef.current, indicatorChartRef.current],
      { enableTouchListeners: () => !isMobileRef.current }
    );
  }
  const { user, loading: authLoading } = useAuth();
  const { openDialog } = useDialog();
  const { i18n } = useTranslation();
  const canUseAdvancedIndicators = !authLoading && ['pro', 'premium'].includes(user?.plan);
  const [activeIndicator, setActiveIndicator] = useState('ma');

  useEffect(() => {
    if (!canUseAdvancedIndicators && activeIndicator !== 'ma') setActiveIndicator('ma');
  }, [activeIndicator, canUseAdvancedIndicators]);

  const handleIndicatorChange = (indicator) => {
    if (indicator === 'ma' || canUseAdvancedIndicators) {
      setActiveIndicator(indicator);
      return;
    }
    openDialog('featureUpgrade', {
      feature: 'technicalIndicators',
      upgradeUrl: `/${i18n.language}/subscription-plans`
    });
  };

  // Rebind only after Chart.js has actually attached its canvas. This also
  // handles the technical-indicator chunk mounting long after the first two
  // charts; rAF coalesces refs that become ready in the same commit.
  const handleMainChartReady = useCallback((chart) => {
    const changed = chartRef.current !== chart;
    chartRef.current = chart;
    if (changed) {
      setMainChartReadyVersion((version) => version + 1);
    }
    chartLinkSchedulerRef.current?.schedule();
    if (chart) {
      onMainChartReady?.(chart);
    }
  }, [chartRef, onMainChartReady]);

  const handleBandChartReady = useCallback((chart) => {
    const changed = ulbandChartRef.current !== chart;
    ulbandChartRef.current = chart;
    if (changed) {
      setBandChartReadyVersion((version) => version + 1);
    }
    chartLinkSchedulerRef.current?.schedule();
  }, [ulbandChartRef]);

  const handleIndicatorChartReady = useCallback((chart) => {
    indicatorChartRef.current = chart;
    chartLinkSchedulerRef.current?.schedule();
  }, []);

  const handleClearLinkedCharts = useCallback(() => {
    chartLinkSchedulerRef.current?.clear();
  }, []);

  const handleSyncLinkedCharts = useCallback((sourceChart, clientX) => (
    chartLinkSchedulerRef.current?.syncAtClientX(sourceChart, clientX, { includeSource: true })
  ), []);

  const getMainPanTarget = useCallback(() => chartRef.current, [chartRef]);

  const mirrorFollowersToMainX = useCallback(() => {
    const xScale = chartRef.current?.scales?.x;
    if (!xScale || !Number.isFinite(xScale.min) || !Number.isFinite(xScale.max)) {
      return;
    }

    [ulbandChartRef.current, indicatorChartRef.current].forEach((followerChart) => {
      if (!isChartAttached(followerChart) || !followerChart.options?.scales?.x) {
        return;
      }
      followerChart.options.scales.x.min = xScale.min;
      followerChart.options.scales.x.max = xScale.max;
      followerChart.update('none');
    });
  }, [chartRef, ulbandChartRef]);

  const scheduleFollowerPanSync = useCallback(() => {
    if (panSyncFrameRef.current !== null) {
      return;
    }
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      panSyncFrameRef.current = window.requestAnimationFrame(() => {
        panSyncFrameRef.current = null;
        mirrorFollowersToMainX();
      });
    } else {
      mirrorFollowersToMainX();
    }
  }, [mirrorFollowersToMainX]);

  const handlePanComplete = useCallback(() => {
    if (panSyncFrameRef.current !== null) {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(panSyncFrameRef.current);
      }
      panSyncFrameRef.current = null;
    }
    mirrorFollowersToMainX();
    onAfterZoom?.();
  }, [mirrorFollowersToMainX, onAfterZoom]);

  // 手機版由五線譜主圖唯一擁有 pan／pinch；樂活通道只作為手勢起點，將位移換算後代理給主圖。
  // 技術指標圖維持被動同步目標，不掛手勢控制器以保留頁面垂直捲動。
  useMobileTouchHandler(chartRef, isMobile, !loading && Boolean(chartData), {
    getPanTarget: getMainPanTarget,
    onAfterPanFrame: scheduleFollowerPanSync,
    onPanComplete: handlePanComplete,
    onClearLinkedCharts: handleClearLinkedCharts,
    onSyncLinkedCharts: handleSyncLinkedCharts,
    allowPinch: true,
    canvasReadyKey: mainChartReadyVersion
  });

  useMobileTouchHandler(ulbandChartRef, isMobile, !loading && Boolean(ulbandData), {
    getPanTarget: getMainPanTarget,
    onAfterPanFrame: scheduleFollowerPanSync,
    onPanComplete: handlePanComplete,
    onClearLinkedCharts: handleClearLinkedCharts,
    onSyncLinkedCharts: handleSyncLinkedCharts,
    allowPinch: false,
    canvasReadyKey: bandChartReadyVersion
  });

  useEffect(() => {
    chartLinkSchedulerRef.current?.schedule();
  }, [isMobile]);

  useEffect(() => () => {
    if (panSyncFrameRef.current !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(panSyncFrameRef.current);
      panSyncFrameRef.current = null;
    }
    chartLinkSchedulerRef.current?.destroy();
  }, []);

  // 主圖與通道圖是 flex 項目，初次掛載時高度還沒算出來（flex-basis 0），
  // Chart.js 會先用一個接近 0 的尺寸建圖，畫面就被擠成一條。
  // 掛載後補量一次，並讓通道圖套用主圖當下的 x 範圍。
  useEffect(() => {
    if (loading) {
      return undefined;
    }

    const resync = () => {
      const main = chartRef.current;
      const band = ulbandChartRef.current;
      const indicator = indicatorChartRef.current;

      if (isChartAttached(main)) {
        main.resize?.();
      }
      if (isChartAttached(indicator)) {
        indicator.resize?.();
      }
      if (!isChartAttached(band)) {
        return;
      }

      band.resize?.();
      band.update('none');
    };

    // 載入過程中容器會有一段寬度為 0 的時間，Chart.js 在那時建圖就會把
    // chartArea 定成接近 0，之後不會自己修正。用 ResizeObserver 等寬度真的
    // 出現再重新量；rAF 與延遲補跑是給 observer 不可用時的保險。
    const node = contentRef.current;
    let observer;
    if (node && typeof window.ResizeObserver === 'function') {
      observer = new window.ResizeObserver(resync);
      observer.observe(node);
    }

    const raf = window.requestAnimationFrame(resync);
    const timer = window.setTimeout(resync, 400);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  // 依賴刻意不含 bandXRange：縮放後跟著重跑 resize() 會把剛做的縮放洗掉。
  // 範圍同步已經由 xRange prop 負責，這個 effect 只管初次排版的尺寸。
  }, [chartRef, loading, chartData, ulbandData, ulbandChartRef]);

  return (
    <>
    <div className="chart-card" ref={chartCardRef}>
      <div className="chart-container">
        <PriceAnalysisSummary
          hasAnalysisContent={hasAnalysisContent}
          displayedStockCode={displayedStockCode}
          analysisResult={analysisResult}
          displayedHorizonKey={displayedHorizonKey}
          analysisSentimentText={analysisSentimentText}
          getSentimentSuffix={getSentimentSuffix}
          formatPrice={formatPrice}
          onAddToWatchlist={onAddToWatchlist}
          isOpeningAddToWatchlist={isOpeningAddToWatchlist}
          articleUrl={articleUrl}
          t={t}
        />

        <div className="chart-content" ref={contentRef}>
          {loading && (
            <div className="chart-loading-indicator">
              <div className="loading-spinner">
                <div className="spinner"></div>
                <span>{isPending ? t('priceAnalysis.chart.loading.generating') : t('priceAnalysis.chart.loading.fetching')}</span>
              </div>
            </div>
          )}

          {/* 五線譜與樂活通道上下並排，共用同一段時間軸。
              兩者同時到達極端才是有統計基礎的訊號（見 combined-state-note），
              分成兩個分頁會讓使用者得自己在腦中做交集。 */}
          {!loading && (chartData || ulbandData) && (
            <div className="chart-stack">
              {/* 放在 stack 外層：縮放按鈕是絕對定位，掛在主圖裡會被通道圖蓋掉 */}
              {shouldRenderEnhancements ? (
                <Suspense fallback={null}>
                  <PriceAnalysisChartEnhancements
                    isMobile={isMobile}
                    chartRef={chartRef}
                    chartCardRef={chartCardRef}
                    chartData={chartData}
                    onAfterZoom={onAfterZoom}
                  />
                </Suspense>
              ) : null}

              {chartData && (
                <div className="chart-stack__main">
                  <h2 className="chart-stack__title">{t('priceAnalysis.chart.tabs.sd')}</h2>
                  <div className="chart-stack__plot">
                    <Line
                      ref={handleMainChartReady}
                      data={localizedChartData || chartData}
                      options={lineChartOptions}
                    />
                  </div>
                </div>
              )}

              {ulbandData && (
                <div className="chart-stack__band">
                  <h2 className="chart-stack__title">{t('priceAnalysis.chart.tabs.ulband')}</h2>
                  <div className="chart-stack__plot">
                    <MemoizedULBandChart
                      data={ulbandData}
                      follower
                      hideXAxisLabels={Boolean(chartData)}
                      yRange={sharedPriceRange}
                      xRange={bandXRange}
                      onChartReady={handleBandChartReady}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {!loading && !chartData && !ulbandData && (
            <div className="chart-placeholder">{t('priceAnalysis.prompt.enterSymbol')}</div>
          )}
        </div>
      </div>
    </div>

    {!loading && chartData?.labels?.length > 0 && chartData?.datasets?.[0]?.data?.length > 0 ? (
      shouldLoadTechnicalIndicator ? (
        <Suspense fallback={<div className="pa-indicator-placeholder" aria-hidden="true" />}>
          <TechnicalIndicatorChart
            activeIndicator={activeIndicator}
            onIndicatorChange={handleIndicatorChange}
            canUseAdvanced={canUseAdvancedIndicators}
            chartRef={indicatorChartRef}
            onChartReady={handleIndicatorChartReady}
            dates={chartData.labels}
            prices={chartData.datasets[0].data}
            highs={indicatorRanges?.highs}
            lows={indicatorRanges?.lows}
            xRange={bandXRange}
            timeUnit={chartData.timeUnit}
            isMobile={isMobile}
            t={t}
          />
        </Suspense>
      ) : (
        <div className="pa-indicator-placeholder" aria-hidden="true" />
      )
    ) : null}

    {/* 狀態說明放在卡片外面：卡片在桌機是固定高度、手機是固定 490px，
        把這段塞進 header 會直接從圖表身上扣高度——手機實測主圖從 229px
        掉到 131px。放到卡片下方，圖表拿回完整高度，說明也不用收進點擊裡。 */}
    {hasAnalysisContent && combinedStateKey ? (
      <div className={`combined-state-note combined-state-note--${combinedStateKey}`}>
        <span className="combined-state-note__title">
          {t(`priceAnalysis.combined.${combinedStateKey}.title`)}
        </span>
        <span className="combined-state-note__body">
          {t(`priceAnalysis.combined.${combinedStateKey}.body`)}
        </span>

        {/* 條件清單。列出全部、而不是只顯示「已達成幾項」，是因為沒打勾的那幾項
            才是使用者要的資訊：他能看到現在到哪、還差什麼，自己判斷要不要動作。
            條件越多、出現越少（回測：一年 5.8 天 → 1.0 天），所以順序不能調。 */}
        {signalLadder ? (
          <div className="signal-ladder">
            <span className="signal-ladder__heading">{t('priceAnalysis.ladder.heading')}</span>
            <ul className="signal-ladder__list">
              {signalLadder.steps.map((step) => {
                const label = t(`priceAnalysis.ladder.${signalLadder.level}.${step.key}`);
                return (
                  <li
                    key={step.key}
                    className={`signal-ladder__item signal-ladder__item--${step.met ? 'met' : 'pending'}`}
                    // 達成與否只靠顏色與 ✓/○ 表達，讀屏聽不出差別，所以整列給一個標籤
                    aria-label={`${t(step.met ? 'priceAnalysis.ladder.met' : 'priceAnalysis.ladder.notMet')}：${label}`}
                  >
                    <span className="signal-ladder__mark" aria-hidden="true">{step.met ? '✓' : '○'}</span>
                    {label}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    ) : null}
    </>
  );
}

export default PriceAnalysisChartWorkspace;
