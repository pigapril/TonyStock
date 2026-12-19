import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Line } from 'react-chartjs-2';
import { Tooltip } from 'chart.js';
import './IndicatorItem.css';
import TimeRangeSelector from '../Common/TimeRangeSelector/TimeRangeSelector';
import { filterDataByTimeRange } from '../../utils/timeUtils';
import { getSentiment } from '../../utils/sentimentUtils';
import { useTranslation } from 'react-i18next';
import { useToastManager } from '../Watchlist/hooks/useToastManager';
import { handleApiError } from '../../utils/errorHandler';
import { Toast } from '../Watchlist/components/Toast';
import { formatPrice } from '../../utils/priceUtils';
import enhancedApiClient from '../../utils/enhancedApiClient';
import { ensureHomeChartsRegistered } from '../../utils/homeChartRegistry';
import { buildIndicatorTimeline, dateKey, indicatorTooltipPosition } from './indicatorTimeline';
import { restrictedWindowMaskPlugin } from '../../utils/restrictedWindowMaskPlugin';

const EARLIEST_HISTORY_DATE = new Date('2010-01-01');
ensureHomeChartsRegistered();
Tooltip.positioners.indicatorDate = indicatorTooltipPosition;

export const indicatorCrosshairPlugin = {
  id: 'indicatorCrosshair',
  afterEvent(chart, args) {
    const pluginOpts = chart?.options?.plugins?.indicatorCrosshair;
    if (!pluginOpts?.enabled) {
      if (chart.$indicatorCrosshair) {
        chart.$indicatorCrosshair = null;
        args.changed = true;
      }
      return;
    }

    const event = args?.event;
    if (!event) {
      return;
    }

    if (event.type === 'mouseout') {
      if (chart.$indicatorCrosshair) {
        chart.$indicatorCrosshair = null;
        args.changed = true;
      }
      return;
    }

    if (event.type === 'mousemove') {
      const area = chart.chartArea;
      const inArea = Boolean(
        area
        && event.x >= area.left
        && event.x <= area.right
        && event.y >= area.top
        && event.y <= area.bottom
      );
      if (!inArea) {
        if (chart.$indicatorCrosshair) {
          chart.$indicatorCrosshair = null;
          args.changed = true;
        }
        return;
      }

      const prev = chart.$indicatorCrosshair;
      if (!prev || prev.x !== event.x || prev.y !== event.y) {
        chart.$indicatorCrosshair = { x: event.x, y: event.y };
        args.changed = true;
      }
    }
  },
  afterDatasetsDraw(chart, _args, pluginOptions) {
    if (!pluginOptions?.enabled || !chart?.chartArea) {
      return;
    }

    const { ctx, chartArea, scales } = chart;
    const { left, right, top, bottom } = chartArea;
    if (right <= left || bottom <= top) {
      return;
    }

    const xScale = scales?.x;
    const leftScale = scales?.['left-axis'];
    const rightScale = scales?.['right-axis'];

    const ref = pluginOptions.reference;
    if (ref) {
      const isLeftVisible = typeof chart.isDatasetVisible === 'function' ? chart.isDatasetVisible(0) : true;
      const isRightVisible = typeof chart.isDatasetVisible === 'function' ? chart.isDatasetVisible(1) : true;

      let yPixel = null;
      if (isLeftVisible && Number.isFinite(ref.value) && leftScale) {
        yPixel = leftScale.getPixelForValue(ref.value);
      } else if (isRightVisible && Number.isFinite(ref.percentileRank) && rightScale) {
        yPixel = rightScale.getPixelForValue(ref.percentileRank);
      }

      let xPixel = null;
      if (ref.isHistorical && ref.date && xScale) {
        const ts = Date.parse(ref.date);
        if (Number.isFinite(ts)) {
          const candidateX = xScale.getPixelForValue(ts);
          if (Number.isFinite(candidateX) && candidateX >= left && candidateX <= right) {
            xPixel = candidateX;
          }
        }
      }

      const refColor = ref.isHistorical ? 'rgba(124, 58, 237, 0.72)' : 'rgba(13, 148, 136, 0.52)';

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();

      if (Number.isFinite(yPixel) && yPixel >= top && yPixel <= bottom) {
        ctx.beginPath();
        ctx.strokeStyle = refColor;
        ctx.lineWidth = ref.isHistorical ? 1.5 : 1.25;
        ctx.setLineDash([5, 4]);
        ctx.moveTo(left, yPixel);
        ctx.lineTo(right, yPixel);
        ctx.stroke();
      }

      if (Number.isFinite(xPixel)) {
        ctx.beginPath();
        ctx.strokeStyle = 'rgba(124, 58, 237, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.moveTo(xPixel, top);
        ctx.lineTo(xPixel, bottom);
        ctx.stroke();

        if (Number.isFinite(yPixel) && yPixel >= top && yPixel <= bottom) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.fillStyle = '#7c3aed';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.arc(xPixel, yPixel, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    const crosshair = chart.$indicatorCrosshair;
    if (crosshair && crosshair.x >= left && crosshair.x <= right && crosshair.y >= top && crosshair.y <= bottom) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.moveTo(crosshair.x, top);
      ctx.lineTo(crosshair.x, bottom);
      ctx.moveTo(left, crosshair.y);
      ctx.lineTo(right, crosshair.y);
      ctx.stroke();
      ctx.restore();
    }
  }
};

// 新增：獲取時間單位的函數
function getTimeUnit(dates) {
  if (!dates || dates.length < 2) {
    return 'month';
  }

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

function getTimeRangeBounds(timeRange, endDate = new Date()) {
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
}

function IndicatorItem({
  indicatorKey,
  indicator,
  indicatorLabel = null,
  selectedTimeRange,
  handleTimeRangeChange,
  historicalSPYData,
  detailEndpoint = '/api/indicator-history',
  detailQueryParam = 'indicator',
  detailIncludesRange = false,
  benchmarkSeriesLabel = null,
  benchmarkAxisLabel = null,
  isInsideModal,
  isRestrictedPreview = false,
  restrictionCutoffDate = null,
  selectedSnapshotDate = null,
  lockedRanges = [],
  onLockedRangeClick
}) {
  const { t } = useTranslation();
  const { showToast, toast, hideToast } = useToastManager();
  const indicatorName = useMemo(() => {
    if (indicatorLabel) {
      return indicatorLabel;
    }
    const keyMap = {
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
    const translationKey = keyMap[indicatorKey] || indicatorKey;
    return t(translationKey);
  }, [indicatorKey, indicatorLabel, t]);

  const [historicalData, setHistoricalData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isTooltipVisible, setIsTooltipVisible] = useState(false);
  const chartRef = useRef(null);
  const chartContainerRef = useRef(null);
  const restrictionCardRef = useRef(null);
  const [restrictionOverlayPosition, setRestrictionOverlayPosition] = useState({ top: '50%', left: '50%' });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setHistoricalData([]);

    enhancedApiClient
      .get(detailEndpoint, {
        params: {
          [detailQueryParam]: indicatorKey,
          ...(detailIncludesRange ? { range: selectedTimeRange } : {})
        },
        signal: controller.signal,
      })
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        const rawHistory = Array.isArray(response.data)
          ? response.data
          : (response.data?.history || []);
        const formattedData = rawHistory.map((item) => ({
          date: new Date(item.date),
          value: parseFloat(item.value),
          percentileRank:
            item.percentileRank !== null && item.percentileRank !== undefined
              ? parseFloat(item.percentileRank)
              : null,
        }));
        setHistoricalData(formattedData);
      })
      .catch((error) => {
        if (controller.signal.aborted) {
          return;
        } else {
          handleApiError(error, showToast, t);
          setHistoricalData([]);
        }
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [detailEndpoint, detailIncludesRange, detailQueryParam, indicatorKey, selectedTimeRange, t, showToast]);

  const filteredData = React.useMemo(() => {
    return filterDataByTimeRange(historicalData, selectedTimeRange);
  }, [historicalData, selectedTimeRange]);

  const filteredSPYData = React.useMemo(() => {
    return filterDataByTimeRange(historicalSPYData, selectedTimeRange);
  }, [historicalSPYData, selectedTimeRange]);

  const hasBenchmarkSeries = useMemo(
    () => filteredSPYData.some((item) => item.spyClose != null),
    [filteredSPYData]
  );

  const timeline = useMemo(() => buildIndicatorTimeline(
    historicalData, historicalSPYData,
    [...filteredData, ...filteredSPYData].map((row) => row.date)
  ), [historicalData, historicalSPYData, filteredData, filteredSPYData]);

  const latestAvailableTimestamp = useMemo(() => {
    return Math.max(0, ...historicalData.map((row) => row.date.getTime()).filter(Number.isFinite),
      ...historicalSPYData.map((row) => new Date(row.date).getTime()).filter(Number.isFinite));
  }, [historicalData, historicalSPYData]);

  const visibleRange = useMemo(() => {
    const domainEnd = isRestrictedPreview ? new Date() : (latestAvailableTimestamp ? new Date(latestAvailableTimestamp) : new Date());
    const { start, end } = getTimeRangeBounds(selectedTimeRange, domainEnd);
    return {
      min: start.getTime(),
      max: end.getTime()
    };
  }, [isRestrictedPreview, latestAvailableTimestamp, selectedTimeRange]);

  const cutoffDateObject = useMemo(() => {
    if (!restrictionCutoffDate) {
      return null;
    }

    return new Date(restrictionCutoffDate);
  }, [restrictionCutoffDate]);

  const chartRestrictionOverlay = useMemo(() => {
    if (!isRestrictedPreview || !cutoffDateObject || !visibleRange.max) {
      return null;
    }

    const cutoffTs = cutoffDateObject.getTime();
    if (cutoffTs >= visibleRange.max) {
      return null;
    }

    const totalRange = visibleRange.max - visibleRange.min;
    if (totalRange <= 0) {
      return null;
    }

    const leftRatio = cutoffTs <= visibleRange.min ? 0 : (cutoffTs - visibleRange.min) / totalRange;
    const hiddenRatio = Math.max(0, 1 - leftRatio);

    return {
      left: `${Math.max(0, leftRatio) * 100}%`,
      width: `${hiddenRatio * 100}%`,
      compact: hiddenRatio < 0.26
    };
  }, [cutoffDateObject, isRestrictedPreview, visibleRange]);

  const updateRestrictionOverlayPosition = useCallback(() => {
    const chart = chartRef.current;
    const chartArea = chart?.chartArea;
    const xScale = chart?.scales?.x;
    const overlayCard = restrictionCardRef.current;

    if (!chart || !chartArea || !xScale || !cutoffDateObject) {
      return;
    }

    const cutoffPixel = xScale.getPixelForValue(cutoffDateObject);
    const maskStart = Math.max(chartArea.left, Math.min(cutoffPixel, chartArea.right));
    const maskedWidth = Math.max(0, chartArea.right - maskStart);
    const cardWidth = overlayCard?.offsetWidth || 160;
    const cardHeight = overlayCard?.offsetHeight || 96;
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

    setRestrictionOverlayPosition((prev) => (
      prev.top === nextTop && prev.left === nextLeft
        ? prev
        : { top: nextTop, left: nextLeft }
    ));
  }, [cutoffDateObject]);

  const timeUnit = getTimeUnit(filteredData.map(item => item.date));

  const referenceLineConfig = useMemo(() => {
    const validTimeline = timeline.filter((item) => item && (item.value != null || item.percentileRank != null));
    if (selectedSnapshotDate) {
      const normalizedTarget = dateKey(selectedSnapshotDate);
      const exactOrPrior = [...validTimeline]
        .reverse()
        .find((item) => dateKey(item.date) <= normalizedTarget);
      const matched = exactOrPrior || validTimeline[0] || null;
      const numericVal = matched?.value != null ? Number(matched.value)
        : (indicator?.value != null ? Number(indicator.value) : null);
      const numericPct = matched?.percentileRank != null ? Number(matched.percentileRank)
        : (indicator?.percentileRank != null ? Number(indicator.percentileRank) : null);
      return {
        isHistorical: true,
        date: matched?.date || normalizedTarget,
        value: Number.isFinite(numericVal) ? numericVal : null,
        percentileRank: Number.isFinite(numericPct) ? numericPct : null
      };
    }

    const latestRow = validTimeline[validTimeline.length - 1] || null;
    const latestVal = latestRow?.value != null ? Number(latestRow.value)
      : (indicator?.value != null ? Number(indicator.value) : null);
    const latestPct = latestRow?.percentileRank != null ? Number(latestRow.percentileRank)
      : (indicator?.percentileRank != null ? Number(indicator.percentileRank) : null);
    if (!Number.isFinite(latestVal) && !Number.isFinite(latestPct)) {
      return null;
    }
    return {
      isHistorical: false,
      date: latestRow?.date || null,
      value: Number.isFinite(latestVal) ? latestVal : null,
      percentileRank: Number.isFinite(latestPct) ? latestPct : null
    };
  }, [indicator?.percentileRank, indicator?.value, selectedSnapshotDate, timeline]);

  const chartData = useMemo(() => ({
    datasets: [
      {
        label: indicatorName,
        yAxisID: 'left-axis',
        data: timeline.map((item) => ({
          x: item.date,
          y: item.value,
        })),
        borderColor: 'rgba(75,192,192,1)',
        fill: false,
        tension: 0.1,
        pointRadius: 0,
        spanGaps: true,
      },
      {
        label: t('indicatorItem.fearGreedScoreLabel'),
        yAxisID: 'right-axis',
        data: timeline.map((item) => ({
          x: item.date,
          y: item.percentileRank,
        })),
        borderColor: 'rgba(153,102,255,1)',
        fill: false,
        tension: 0.1,
        pointRadius: 0,
        spanGaps: true,
      },
      ...(hasBenchmarkSeries ? [{
        label: benchmarkSeriesLabel || benchmarkAxisLabel || t('indicatorItem.spyPriceLabel'),
        yAxisID: 'spy-axis',
        data: timeline.map((item) => ({
          x: item.date,
          y: item.spyClose,
        })),
        borderColor: 'rgb(66, 66, 66)',
        backgroundColor: 'rgba(255, 255, 255, 0)',
        fill: false,
        tension: 0.4,
        pointRadius: 0,
        spanGaps: true,
      }] : []),
    ],
  }), [benchmarkAxisLabel, benchmarkSeriesLabel, timeline, hasBenchmarkSeries, indicatorName, t]);

  // 圖表選項
  const chartOptions = useMemo(() => ({
    interaction: { mode: 'index', axis: 'x', intersect: false },
    scales: {
      x: {
        type: 'time',
        min: visibleRange.min || undefined,
        max: visibleRange.max || undefined,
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
          maxRotation: 0,
          minRotation: 0
        }
      },
      'left-axis': {
        position: 'left',
        title: {
          display: true,
          text: indicatorName,
        },
        ticks: {
          callback: function(value, index, values) {
            return formatPrice(value);
          }
        }
      },
      'right-axis': {
        position: 'right',
        title: {
          display: true,
          text: t('indicatorItem.fearGreedScoreLabel'),
        },
        grid: {
          drawOnChartArea: false,
        },
        ticks: {
          callback: function(value, index, values) {
            // Right-axis always shows percentile rank (0-100)
            return Math.round(value) + '%';
          }
        }
      },
      'spy-axis': {
        position: 'right',
        title: {
          display: hasBenchmarkSeries,
          text: benchmarkAxisLabel || benchmarkSeriesLabel || t('indicatorItem.spyPriceLabel'),
        },
        grid: {
          drawOnChartArea: false,
        },
        display: !isInsideModal && hasBenchmarkSeries,
        ticks: {
          callback: function(value, index, values) {
            return formatPrice(value);
          }
        }
      },
    },
    plugins: {
      zoom: false,
      annotation: false,
      restrictedWindowMask: {
        enabled: Boolean(isRestrictedPreview && cutoffDateObject),
        cutoffDate: cutoffDateObject,
        fillColor: '#f8fafc',
        lineColor: 'rgba(37, 99, 235, 0.88)',
        lineWidth: 1.5
      },
      indicatorCrosshair: {
        enabled: true,
        reference: referenceLineConfig
      },
      tooltip: {
        mode: 'index',
        axis: 'x',
        intersect: false,
        position: 'indicatorDate',
        caretSize: 0,
        caretPadding: 0,
        cornerRadius: 6,
        animation: false,
        displayColors: false,
        callbacks: {
          title: (items) => timeline[items[0]?.dataIndex]?.date || '',
          label: () => '',
          afterBody: function(items) {
            const row = timeline[items[0]?.dataIndex];
            if (!row) return [];
            const lines = [];
            const observation = row.latestIndicator;
            const price = row.latestBenchmark;
            const stamp = (source) => dateKey(source.date) === row.date ? ''
              : ` (${t('indicatorItem.asOfLabel', { date: dateKey(source.date) })})`;
            if (this.chart.isDatasetVisible(0)) {
              lines.push(`${indicatorName}: ${observation ? formatPrice(observation.value) + stamp(observation) : t('indicatorItem.notAvailable')}`);
            }
            if (this.chart.isDatasetVisible(1)) {
              lines.push(`${t('indicatorItem.fearGreedScoreLabel')}: ${observation?.percentileRank != null ? Math.round(observation.percentileRank) + '%' + stamp(observation) : t('indicatorItem.notAvailable')}`);
            }
            if (hasBenchmarkSeries && this.chart.isDatasetVisible(2)) {
              lines.push(`${benchmarkSeriesLabel || benchmarkAxisLabel || t('indicatorItem.spyPriceLabel')}: ${price ? formatPrice(price.spyClose) + stamp(price) : t('indicatorItem.notAvailable')}`);
            }
            return lines;
          }
        }
      },
    },
    responsive: true,
    maintainAspectRatio: false,
  }), [benchmarkAxisLabel, benchmarkSeriesLabel, cutoffDateObject, hasBenchmarkSeries, indicatorName, isInsideModal, isRestrictedPreview, referenceLineConfig, t, timeline, timeUnit, visibleRange.max, visibleRange.min]);

  useEffect(() => {
    if (!chartRestrictionOverlay) {
      return undefined;
    }

    let frameId = requestAnimationFrame(() => {
      updateRestrictionOverlayPosition();
    });

    const node = chartContainerRef.current;
    let observer;

    if (node && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        cancelAnimationFrame(frameId);
        frameId = requestAnimationFrame(() => {
          updateRestrictionOverlayPosition();
        });
      });
      observer.observe(node);
    }

    return () => {
      cancelAnimationFrame(frameId);
      observer?.disconnect();
    };
  }, [chartData, chartOptions, chartRestrictionOverlay, selectedTimeRange, updateRestrictionOverlayPosition]);

  // 計算市場情緒鍵
  const sentimentKey = useMemo(() =>
    getSentiment(indicator.percentileRank !== null && indicator.percentileRank !== undefined ? Math.round(indicator.percentileRank) : null),
    [indicator.percentileRank]
  );
  // 翻譯市場情緒
  const sentiment = t(sentimentKey);
  // 獲取原始情緒（用於 CSS class）
  const rawSentiment = sentimentKey.split('.').pop();

  const handleMouseEnter = (event) => {
    setIsTooltipVisible(true);
  };

  const handleMouseLeave = () => {
    setIsTooltipVisible(false);
  };

  const handleTouchStartForTooltip = (event) => {
    event.stopPropagation();
    setIsTooltipVisible(true);
  };

  const handleTouchEndForTooltip = () => {
      setIsTooltipVisible(false);
  };

  return (
    <div className={`indicator-item indicator-item--${rawSentiment}`}>
      <h3>{indicatorName}</h3>
      {!loading ? (
        <div className="indicator-item__content">
          <div className="analysis-result">
            <div className="analysis-item">
              <span className="analysis-label">{t('indicatorItem.latestDataLabel')}</span>
              <span className="analysis-value">
                {indicator.value ? indicator.value.toFixed(2) : t('indicatorItem.notAvailable')}
              </span>
            </div>
            <div className="analysis-item"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onTouchStart={handleTouchStartForTooltip}
              onTouchEnd={handleTouchEndForTooltip}
            >
              <span className="analysis-label">
                <span className="interactive-label">{t('indicatorItem.fearGreedScoreLabel')}</span>
              </span>
              <span className="analysis-value">
                {indicator.percentileRank !== null && indicator.percentileRank !== undefined ? Math.round(indicator.percentileRank) : t('indicatorItem.notAvailable')}
              </span>
              {isTooltipVisible && (
                <div 
                  className="tooltip"
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  {t('indicatorItem.fearGreedTooltip')}
                </div>
              )}
            </div>
            <div className="analysis-item">
              <span className="analysis-label">{t('indicatorItem.marketSentimentLabel')}</span>
              <span className={`analysis-value sentiment-${rawSentiment}`}>{sentiment}</span>
            </div>
          </div>
          <p className="indicator-item__updatedAt">
            {t('indicatorItem.updatedDateLabel')}: {' '}
            {dateKey(indicator.date)
              ? <time dateTime={dateKey(indicator.date)}>{dateKey(indicator.date)}</time>
              : t('indicatorItem.notAvailable')}
          </p>
          <TimeRangeSelector
            selectedTimeRange={selectedTimeRange}
            handleTimeRangeChange={handleTimeRangeChange}
            lockedRanges={lockedRanges}
            onLockedRangeClick={onLockedRangeClick}
          />
          <div ref={chartContainerRef} className="indicator-chart">
            {filteredData.length > 0 ? (
              <>
                <Line ref={chartRef} data={chartData} options={chartOptions} plugins={[restrictedWindowMaskPlugin, indicatorCrosshairPlugin]} />
                {chartRestrictionOverlay && (
                  <div
                    className={`indicator-chart__restriction${chartRestrictionOverlay.compact ? ' is-compact' : ''}`}
                    style={restrictionOverlayPosition}
                  >
                    <div ref={restrictionCardRef} className="indicator-chart__restrictionCard">
                      <span className="indicator-chart__restrictionEyebrow">
                        {t('marketSentiment.dataLimitation.overlayEyebrow')}
                      </span>
                      <strong className="indicator-chart__restrictionTitle">
                        {chartRestrictionOverlay.compact
                          ? t('marketSentiment.dataLimitation.overlayCompactTitle')
                          : t('marketSentiment.dataLimitation.overlayTitle')}
                      </strong>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="chart-placeholder">{t('indicatorItem.noData')}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="indicator-item__loadingShell" role="status" aria-live="polite">
          <div className="indicator-item__loadingMetrics" aria-hidden="true">
            <div className="indicator-item__loadingMetric">
              <span className="indicator-item__skeleton indicator-item__skeleton--label" />
              <span className="indicator-item__skeleton indicator-item__skeleton--value" />
            </div>
            <div className="indicator-item__loadingMetric">
              <span className="indicator-item__skeleton indicator-item__skeleton--label" />
              <span className="indicator-item__skeleton indicator-item__skeleton--value" />
            </div>
            <div className="indicator-item__loadingMetric">
              <span className="indicator-item__skeleton indicator-item__skeleton--label" />
              <span className="indicator-item__skeleton indicator-item__skeleton--value indicator-item__skeleton--valueShort" />
            </div>
          </div>
          <div className="indicator-item__loadingRange" aria-hidden="true">
            <span className="indicator-item__skeleton indicator-item__skeleton--range" />
          </div>
          <div className="indicator-item__loadingChart" aria-hidden="true">
            <span className="indicator-item__loadingChartGlow" />
            <span className="indicator-item__loadingChartGrid" />
          </div>
        </div>
      )}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={hideToast}
        />
      )}
    </div>
  );
}

export default IndicatorItem;
