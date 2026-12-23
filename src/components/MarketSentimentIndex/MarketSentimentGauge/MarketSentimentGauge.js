import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { getSentiment } from '../../../utils/sentimentUtils';
import { getIntlLocale } from '../../../locales/localeConfig';
import { getMarketSentimentUiCopy } from '../marketLocaleCopy';
import './MarketSentimentGauge.css';

const GAUGE_SEGMENTS = [
  { zone: 'extreme-fear', start: 0, end: 20, color: '#0000FF' },
  { zone: 'fear', start: 20, end: 40, color: '#5B9BD5' },
  { zone: 'neutral', start: 40, end: 60, color: '#708090' },
  { zone: 'greed', start: 60, end: 80, color: '#F0B8CE' },
  { zone: 'extreme-greed', start: 80, end: 100, color: '#D24A93' }
];

const VIEWBOX_DEFAULT = {
  width: 320,
  height: 220,
  cx: 160,
  cy: 168,
  radius: 108
};

const VIEWBOX_COMPACT = {
  width: 320,
  height: 244,
  cx: 160,
  cy: 196,
  radius: 96
};

const VIEWBOX_WIDE = {
  width: 500,
  height: 244,
  cx: 250,
  cy: 192,
  radius: 122
};

const WIDE_STAGE_MIN_WIDTH = 580;

const SCALE_TICKS = [0, 20, 40, 60, 80, 100];

const SEGMENT_GAP_SCORE = 1.3;

const clampScore = (score) => {
  if (score == null || Number.isNaN(score)) return 0;
  return Math.min(100, Math.max(0, score));
};

const scoreToAngle = (score) => 270 + (clampScore(score) * 180) / 100;

const polarToCartesian = (cx, cy, radius, angleInDegrees) => {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians)
  };
};

const describeUpperArc = (cx, cy, radius, startScore, endScore) => {
  const startAngle = scoreToAngle(startScore);
  const endAngle = scoreToAngle(endScore);
  const start = polarToCartesian(cx, cy, radius, startAngle);
  const end = polarToCartesian(cx, cy, radius, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';

  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
};

const getSegmentRenderRange = (segment, index) => {
  const halfGap = SEGMENT_GAP_SCORE / 2;
  const start = index === 0 ? segment.start : segment.start + halfGap;
  const end = index === GAUGE_SEGMENTS.length - 1 ? segment.end : segment.end - halfGap;

  return { start, end };
};

const easeOutQuint = (value) => 1 - ((1 - value) ** 5);

const formatExtremeDate = (rawDate, locale) => {
  if (!rawDate) {
    return '';
  }

  let utcDate = null;
  if (rawDate instanceof Date) {
    if (!Number.isNaN(rawDate.getTime())) {
      utcDate = new Date(Date.UTC(rawDate.getUTCFullYear(), rawDate.getUTCMonth(), rawDate.getUTCDate()));
    }
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(rawDate));
    if (match) {
      utcDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    } else {
      const parsed = new Date(rawDate);
      if (!Number.isNaN(parsed.getTime())) {
        utcDate = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
      }
    }
  }

  if (!utcDate) {
    return '';
  }

  const intlLocale = getIntlLocale(locale);
  const isEnglish = String(locale || '').toLowerCase().startsWith('en');
  return new Intl.DateTimeFormat(intlLocale, isEnglish
    ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }
    : { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' }).format(utcDate);
};

const normalizeExtremeEntry = (entry) => {
  if (!entry || entry.score == null || !entry.date) {
    return null;
  }

  const numericScore = Number(entry.score);
  if (!Number.isFinite(numericScore)) {
    return null;
  }

  return {
    score: Math.round(clampScore(numericScore)),
    date: entry.date
  };
};

const buildExtremePinGeometry = (entry, viewBox) => {
  if (!entry) {
    return null;
  }

  const angle = scoreToAngle(entry.score);
  return {
    angle,
    arcPoint: polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius, angle),
    tickStart: polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius + 9, angle),
    tickEnd: polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius + 17, angle)
  };
};

const buildArcGeometry = (viewBox) => ({
  trackPath: describeUpperArc(viewBox.cx, viewBox.cy, viewBox.radius, 0, 100),
  segmentRenderConfig: GAUGE_SEGMENTS.map((segment, index) => {
    const range = getSegmentRenderRange(segment, index);

    return {
      ...segment,
      segmentPath: describeUpperArc(viewBox.cx, viewBox.cy, viewBox.radius, range.start, range.end),
      hitAreaPath: describeUpperArc(viewBox.cx, viewBox.cy, viewBox.radius, segment.start, segment.end)
    };
  })
});

const clampNumber = (value, min, max) => Math.min(max, Math.max(min, value));

const buildCurrentTagGeometry = (currentAngle, viewBox, hasCurrentLabel) => {
  if (!hasCurrentLabel) {
    return null;
  }

  const angleRad = (currentAngle * Math.PI) / 180;
  const baseOffset = viewBox.width >= VIEWBOX_WIDE.width ? 34 : 32;
  const sideExtra = viewBox.width >= VIEWBOX_WIDE.width ? 14 : 8;
  const tagOffset = baseOffset + (sideExtra * Math.abs(Math.sin(angleRad)));
  const rawPoint = polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius + tagOffset, currentAngle);
  const halfWidth = 42;
  const halfHeight = 12;
  const clampedX = viewBox.width < VIEWBOX_WIDE.width
    ? clampNumber(rawPoint.x, 46, viewBox.width - 46)
    : rawPoint.x;
  const point = { x: clampedX, y: rawPoint.y };

  return {
    point,
    leftPercent: (point.x / viewBox.width) * 100,
    topPercent: (point.y / viewBox.height) * 100,
    box: {
      left: point.x - halfWidth,
      right: point.x + halfWidth,
      top: point.y - halfHeight,
      bottom: point.y + halfHeight,
      centerX: point.x,
      centerY: point.y
    }
  };
};

const buildWideCalloutItem = (pin, side, currentTagBox, viewBox) => {
  if (!pin) {
    return null;
  }

  const cardEdgeX = side === 'low' ? 100 : 400;
  const elbowPoint = polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius + 16, pin.angle);
  const minCenterY = 38;
  const maxCenterY = 204;
  let cardCenterY = clampNumber(elbowPoint.y, minCenterY, maxCenterY);

  if (currentTagBox) {
    const isNearHorizontalZone = side === 'low'
      ? currentTagBox.left <= elbowPoint.x + 26
      : currentTagBox.right >= elbowPoint.x - 26;
    const verticalGap = Math.abs(cardCenterY - currentTagBox.centerY);

    if (isNearHorizontalZone && verticalGap < 34) {
      const pushDownY = clampNumber(currentTagBox.bottom + 24, minCenterY, maxCenterY);
      const pushUpY = clampNumber(currentTagBox.top - 24, minCenterY, maxCenterY);
      cardCenterY = Math.abs(pushDownY - currentTagBox.centerY) >= Math.abs(pushUpY - currentTagBox.centerY)
        ? pushDownY
        : pushUpY;
    }
  }

  const leaderPath = `M ${pin.arcPoint.x.toFixed(1)} ${pin.arcPoint.y.toFixed(1)} L ${elbowPoint.x.toFixed(1)} ${elbowPoint.y.toFixed(1)} L ${cardEdgeX.toFixed(1)} ${cardCenterY.toFixed(1)}`;

  return {
    leaderPath,
    anchorPoint: { x: cardEdgeX, y: cardCenterY },
    cardTopPercent: (cardCenterY / viewBox.height) * 100
  };
};

const buildCompactCalloutItem = (pin, side, viewBox) => {
  if (!pin) {
    return null;
  }

  // 左／右卡片固定錨點貼齊舞台兩側，避開中央圓環與目前分數標籤，同時保留由圓環延伸的引線關係。
  const anchorX = side === 'low' ? 46 : viewBox.width - 46;
  const cardBottomY = 62;
  const elbowPoint = polarToCartesian(viewBox.cx, viewBox.cy, viewBox.radius + 17, pin.angle);
  const elbowX = side === 'low'
    ? Math.min(elbowPoint.x, anchorX + 18)
    : Math.max(elbowPoint.x, anchorX - 18);
  const elbowY = Math.max(cardBottomY + 12, elbowPoint.y);

  const leaderPath = `M ${pin.arcPoint.x.toFixed(1)} ${pin.arcPoint.y.toFixed(1)} L ${elbowX.toFixed(1)} ${elbowY.toFixed(1)} L ${anchorX.toFixed(1)} ${cardBottomY.toFixed(1)}`;

  return {
    leaderPath,
    anchorPoint: { x: anchorX, y: cardBottomY },
    cardTopPercent: (cardBottomY / viewBox.height) * 100
  };
};

const GaugeDefs = React.memo(function GaugeDefs() {
  return (
    <defs>
      <linearGradient id="msiArcGaugeTrack" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#eef2f7" />
        <stop offset="100%" stopColor="#f8fafc" />
      </linearGradient>
      <filter id="msiArcGaugeGlow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="6" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
});

const MarketSentimentGauge = ({
  sentimentData,
  isDataLoaded = false,
  className = '',
  size = 'medium',
  showAnalysisResult = true,
  showLastUpdate = true,
  headlineText = null,
  supplementaryContent = null,
  frameFooterContent = null,
  recentExtremes = null,
  currentPointDate = null,
  currentPointLabel = null,
  currentPointTone = 'accent',
  showScaleTicks = false
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language;
  const containerRef = useRef(null);
  const [activeZone, setActiveZone] = useState(null);
  const [hoveredExtreme, setHoveredExtreme] = useState(null);
  const [isWideStage, setIsWideStage] = useState(false);
  const [labelPosition, setLabelPosition] = useState({ top: 0, left: 0 });
  const [animatedScore, setAnimatedScore] = useState(
    sentimentData?.totalScore == null ? 0 : clampScore(sentimentData.totalScore)
  );
  const isInteractionEnabledRef = useRef(true);
  const animationFrameRef = useRef(null);

  useEffect(() => {
    if (isDataLoaded && sentimentData) {
      const timer = window.setTimeout(() => {
        isInteractionEnabledRef.current = true;
      }, 1200);
      return () => window.clearTimeout(timer);
    }

    isInteractionEnabledRef.current = false;
    return undefined;
  }, [isDataLoaded, sentimentData]);

  useEffect(() => {
    const targetScore = sentimentData?.totalScore == null ? 0 : clampScore(sentimentData.totalScore);
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setAnimatedScore(targetScore);
      return undefined;
    }

    setAnimatedScore((previousScore) => {
      if (Math.abs(targetScore - previousScore) < 0.2) {
        return targetScore;
      }

      const startScore = previousScore;
      const scoreDelta = targetScore - startScore;
      const durationMs = 1600;
      const animationStart = performance.now();

      const animate = (now) => {
        const progress = Math.min((now - animationStart) / durationMs, 1);
        const easedProgress = easeOutQuint(progress);
        setAnimatedScore(startScore + (scoreDelta * easedProgress));

        if (progress < 1) {
          animationFrameRef.current = window.requestAnimationFrame(animate);
        }
      };

      if (animationFrameRef.current) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }

      animationFrameRef.current = window.requestAnimationFrame(animate);

      return previousScore;
    });

    return () => {
      if (animationFrameRef.current) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [sentimentData?.totalScore]);

  const sentimentInfo = useMemo(() => {
    if (animatedScore == null) {
      return {
        sentiment: t('sentiment.neutral'),
        rawSentiment: 'neutral',
        score: 0
      };
    }

    const score = Math.round(animatedScore);
    const sentimentKey = getSentiment(score);

    return {
      sentiment: t(sentimentKey),
      rawSentiment: sentimentKey.split('.').pop(),
      score
    };
  }, [animatedScore, t]);

  const currentAngle = scoreToAngle(animatedScore);

  const normalizedExtremes = useMemo(() => {
    const rawLow = normalizeExtremeEntry(recentExtremes?.recentLow);
    const rawHigh = normalizeExtremeEntry(recentExtremes?.recentHigh);
    const recentLow = sentimentInfo.rawSentiment === 'extremeFear' ? null : rawLow;
    const recentHigh = sentimentInfo.rawSentiment === 'extremeGreed' ? null : rawHigh;
    return {
      recentLow,
      recentHigh,
      hasExtremes: Boolean(recentLow || recentHigh)
    };
  }, [recentExtremes, sentimentInfo.rawSentiment]);

  const resolvedCurrentPointLabel = useMemo(
    () => currentPointLabel || formatExtremeDate(currentPointDate, currentLang) || null,
    [currentPointLabel, currentPointDate, currentLang]
  );

  const hasCurrentLabel = Boolean(resolvedCurrentPointLabel);

  useEffect(() => {
    if (!normalizedExtremes.hasExtremes) {
      setIsWideStage(false);
      return undefined;
    }

    const element = containerRef.current;
    if (!element) {
      return undefined;
    }

    const updateStageWidth = () => {
      const rect = element.getBoundingClientRect();
      setIsWideStage(rect.width >= WIDE_STAGE_MIN_WIDTH);
    };

    updateStageWidth();

    if (typeof window.ResizeObserver !== 'function') {
      return undefined;
    }

    const observer = new window.ResizeObserver(updateStageWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, [normalizedExtremes.hasExtremes]);

  const activeViewBox = useMemo(() => {
    if (normalizedExtremes.hasExtremes && isWideStage) {
      return VIEWBOX_WIDE;
    }
    if (normalizedExtremes.hasExtremes || hasCurrentLabel) {
      return VIEWBOX_COMPACT;
    }
    return VIEWBOX_DEFAULT;
  }, [normalizedExtremes.hasExtremes, hasCurrentLabel, isWideStage]);

  const arcGeometry = useMemo(
    () => buildArcGeometry(activeViewBox),
    [activeViewBox]
  );

  const markerPosition = useMemo(
    () => polarToCartesian(activeViewBox.cx, activeViewBox.cy, activeViewBox.radius, currentAngle),
    [activeViewBox, currentAngle]
  );

  const extremePins = useMemo(() => ({
    lowPin: buildExtremePinGeometry(normalizedExtremes.recentLow, activeViewBox),
    highPin: buildExtremePinGeometry(normalizedExtremes.recentHigh, activeViewBox)
  }), [normalizedExtremes.recentLow, normalizedExtremes.recentHigh, activeViewBox]);

  const currentTagGeometry = useMemo(
    () => buildCurrentTagGeometry(currentAngle, activeViewBox, hasCurrentLabel),
    [currentAngle, activeViewBox, hasCurrentLabel]
  );

  const scaleTickPoints = useMemo(() => {
    if (!showScaleTicks) {
      return [];
    }

    const tickRadius = activeViewBox.radius - 23;
    return SCALE_TICKS.map((value) => {
      const point = polarToCartesian(activeViewBox.cx, activeViewBox.cy, tickRadius, scoreToAngle(value));
      return {
        value,
        x: point.x,
        y: value === 0 || value === 100 ? point.y - 2 : point.y
      };
    });
  }, [showScaleTicks, activeViewBox]);

  const calloutLayout = useMemo(() => {
    if (!normalizedExtremes.hasExtremes) {
      return { low: null, high: null };
    }

    if (isWideStage) {
      return {
        low: buildWideCalloutItem(extremePins.lowPin, 'low', currentTagGeometry?.box || null, activeViewBox),
        high: buildWideCalloutItem(extremePins.highPin, 'high', currentTagGeometry?.box || null, activeViewBox)
      };
    }

    return {
      low: buildCompactCalloutItem(extremePins.lowPin, 'low', activeViewBox),
      high: buildCompactCalloutItem(extremePins.highPin, 'high', activeViewBox)
    };
  }, [normalizedExtremes.hasExtremes, isWideStage, extremePins, currentTagGeometry, activeViewBox]);

  const handleZoneHover = useCallback((event, zone) => {
    if (!isInteractionEnabledRef.current) {
      return;
    }

    const containerRect = event.currentTarget
      .closest('.msiArcGauge__frame')
      .getBoundingClientRect();

    requestAnimationFrame(() => {
      setLabelPosition({
        top: event.clientY - containerRect.top,
        left: event.clientX - containerRect.left
      });
      setActiveZone(zone);
    });
  }, []);

  const handleZoneLeave = useCallback(() => {
    requestAnimationFrame(() => {
      setActiveZone(null);
    });
  }, []);

  const handleZoneClick = useCallback((event, zone) => {
    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!isInteractionEnabledRef.current || !isTouchDevice) {
      return;
    }

    handleZoneHover(event, zone);
    window.setTimeout(() => handleZoneLeave(), 1600);
  }, [handleZoneHover, handleZoneLeave]);

  if (!sentimentData) {
    return (
      <div className={`market-sentiment-gauge ${className} size-${size} loading`}>
        <div className="msiArcGauge__state">
          <div className="loading-spinner">
            <div className="spinner"></div>
            <span>{t('common.loading')}</span>
          </div>
        </div>
      </div>
    );
  }

  if (sentimentData.totalScore == null) {
    return (
      <div className={`market-sentiment-gauge ${className} size-${size} error`}>
        <div className="msiArcGauge__state">
          <span>{t('marketSentiment.error.invalidData')}</span>
        </div>
      </div>
    );
  }

  const isCompactCalloutStage = normalizedExtremes.hasExtremes && !isWideStage;
  const gaugeClasses = [
    'msiArcGauge',
    `msiArcGauge--${sentimentInfo.rawSentiment}`,
    normalizedExtremes.hasExtremes ? 'msiArcGauge--hasExtremes' : '',
    hasCurrentLabel ? 'msiArcGauge--hasCurrentTag' : '',
    normalizedExtremes.hasExtremes && isWideStage ? 'msiArcGauge--wideStage' : '',
    isCompactCalloutStage ? 'msiArcGauge--compactStage' : ''
  ].filter(Boolean).join(' ');

  return (
    <div ref={containerRef} className={`market-sentiment-gauge ${className} size-${size}`} data-testid="msi-arc-gauge-root">
      <section className={gaugeClasses}>
        <div className="msiArcGauge__frame">
          <div className="msiArcGauge__headline">
            {headlineText || getMarketSentimentUiCopy('usGaugeHeadline', currentLang)}
          </div>
          <div className="msiArcGauge__stage">
            <div className="msiArcGauge__arcRegion">
              <div className="msiArcGauge__canvasWrap">
                <svg
                  className="msiArcGauge__svg"
                  viewBox={`0 0 ${activeViewBox.width} ${activeViewBox.height}`}
                  aria-label={`${t('marketSentiment.composite.scoreLabel')} ${sentimentInfo.score}`}
                  data-testid="msi-arc-gauge-svg"
                >
                  <GaugeDefs />

                  <path
                    d={arcGeometry.trackPath}
                    className="msiArcGauge__track"
                  />

                  {arcGeometry.segmentRenderConfig.map((segment) => {
                    return (
                      <g key={segment.zone}>
                        <path
                          d={segment.segmentPath}
                          className="msiArcGauge__segment"
                          style={{ '--msi-segment-color': segment.color }}
                        />
                        <path
                          d={segment.hitAreaPath}
                          className="msiArcGauge__hitArea"
                          onMouseEnter={(event) => handleZoneHover(event, segment.zone)}
                          onMouseLeave={handleZoneLeave}
                          onClick={(event) => handleZoneClick(event, segment.zone)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              handleZoneClick(event, segment.zone);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          aria-label={`${t(`sentiment.${segment.zone.replace(/-./g, (match) => match[1].toUpperCase())}`)} ${t('marketSentiment.gauge.zone')}`}
                        />
                      </g>
                    );
                  })}

                  {extremePins.lowPin && (
                    <g
                      className={`msiArcGauge__extremePin msiArcGauge__extremePin--low${hoveredExtreme === 'low' ? ' is-active' : ''}`}
                      data-testid="msi-arc-gauge-pin-low"
                      aria-hidden="true"
                    >
                      {calloutLayout.low && (
                        <>
                          <path
                            className="msiArcGauge__extremeLeader"
                            d={calloutLayout.low.leaderPath}
                            data-testid="msi-arc-gauge-leader-low"
                          />
                          <circle
                            className="msiArcGauge__extremeLeaderNode"
                            cx={calloutLayout.low.anchorPoint.x}
                            cy={calloutLayout.low.anchorPoint.y}
                            r="2.4"
                          />
                        </>
                      )}
                      <line
                        className="msiArcGauge__extremeTick"
                        x1={extremePins.lowPin.tickStart.x}
                        y1={extremePins.lowPin.tickStart.y}
                        x2={extremePins.lowPin.tickEnd.x}
                        y2={extremePins.lowPin.tickEnd.y}
                      />
                      <circle
                        className="msiArcGauge__extremePinAura"
                        cx={extremePins.lowPin.arcPoint.x}
                        cy={extremePins.lowPin.arcPoint.y}
                        r="8.5"
                      />
                      <circle
                        className="msiArcGauge__extremePinDot"
                        cx={extremePins.lowPin.arcPoint.x}
                        cy={extremePins.lowPin.arcPoint.y}
                        r="4.2"
                      />
                    </g>
                  )}

                  {extremePins.highPin && (
                    <g
                      className={`msiArcGauge__extremePin msiArcGauge__extremePin--high${hoveredExtreme === 'high' ? ' is-active' : ''}`}
                      data-testid="msi-arc-gauge-pin-high"
                      aria-hidden="true"
                    >
                      {calloutLayout.high && (
                        <>
                          <path
                            className="msiArcGauge__extremeLeader"
                            d={calloutLayout.high.leaderPath}
                            data-testid="msi-arc-gauge-leader-high"
                          />
                          <circle
                            className="msiArcGauge__extremeLeaderNode"
                            cx={calloutLayout.high.anchorPoint.x}
                            cy={calloutLayout.high.anchorPoint.y}
                            r="2.4"
                          />
                        </>
                      )}
                      <line
                        className="msiArcGauge__extremeTick"
                        x1={extremePins.highPin.tickStart.x}
                        y1={extremePins.highPin.tickStart.y}
                        x2={extremePins.highPin.tickEnd.x}
                        y2={extremePins.highPin.tickEnd.y}
                      />
                      <circle
                        className="msiArcGauge__extremePinAura"
                        cx={extremePins.highPin.arcPoint.x}
                        cy={extremePins.highPin.arcPoint.y}
                        r="8.5"
                      />
                      <circle
                        className="msiArcGauge__extremePinDot"
                        cx={extremePins.highPin.arcPoint.x}
                        cy={extremePins.highPin.arcPoint.y}
                        r="4.2"
                      />
                    </g>
                  )}

                  <g
                    className={`msiArcGauge__locator msiArcGauge__locator--${sentimentInfo.rawSentiment}`}
                    transform={`translate(${markerPosition.x} ${markerPosition.y})`}
                    aria-hidden="true"
                  >
                    <circle className="msiArcGauge__locatorAura" r="14" />
                    {(showScaleTicks || hasCurrentLabel) && (
                      <g transform={`rotate(${currentAngle})`}>
                        {hasCurrentLabel && (
                          <line
                            className="msiArcGauge__locatorStem"
                            x1="0"
                            y1="-9.5"
                            x2="0"
                            y2="-23"
                          />
                        )}
                        <path
                          className="msiArcGauge__locatorPointer"
                          data-testid="msi-arc-gauge-locator-pointer"
                          d="M -2.8 9.5 L 0 28 L 2.8 9.5 Z"
                        />
                      </g>
                    )}
                    <circle className="msiArcGauge__locatorBody" r="9" />
                    <circle className="msiArcGauge__locatorCore" r="4.25" />
                    <circle className="msiArcGauge__locatorShine" cx="-2.4" cy="-2.8" r="1.7" />
                  </g>

                  {showScaleTicks && (
                    <g
                      className="msiArcGauge__scaleTicks"
                      data-testid="msi-arc-gauge-scale-ticks"
                      aria-hidden="true"
                    >
                      {scaleTickPoints.map((tick) => (
                        <text
                          key={tick.value}
                          className="msiArcGauge__scaleTick"
                          x={tick.x.toFixed(1)}
                          y={tick.y.toFixed(1)}
                        >
                          {tick.value}
                        </text>
                      ))}
                    </g>
                  )}
                </svg>
              </div>

              {currentTagGeometry && (
                <div
                  className={`msiArcGauge__currentTag msiArcGauge__currentTag--${currentPointTone}`}
                  style={{
                    left: `${currentTagGeometry.leftPercent.toFixed(2)}%`,
                    top: `${currentTagGeometry.topPercent.toFixed(2)}%`
                  }}
                  data-testid="msi-arc-gauge-current-tag"
                  aria-hidden="true"
                >
                  {resolvedCurrentPointLabel}
                </div>
              )}

              <div className="msiArcGauge__coreBadge">
                <div className="msiArcGauge__scoreRow">
                  <span className="msiArcGauge__score">{sentimentInfo.score}</span>
                </div>
                <span className={`msiArcGauge__coreStatus msiArcGauge__coreStatus--${sentimentInfo.rawSentiment}`}>
                  {sentimentInfo.sentiment}
                </span>
                {showLastUpdate && sentimentData.compositeScoreLastUpdate && (
                  <div className="msiArcGauge__lastUpdate">
                    {t('marketSentiment.lastUpdateLabel')}: {' '}
                    {new Date(sentimentData.compositeScoreLastUpdate).toLocaleDateString(getIntlLocale(currentLang))}
                  </div>
                )}
              </div>
            </div>

            {normalizedExtremes.hasExtremes && (
              <div
                className="msiArcGauge__extremes"
                role="group"
                aria-label={getMarketSentimentUiCopy('recentExtremesAria', currentLang)}
                data-testid="msi-arc-gauge-extremes"
              >
                {normalizedExtremes.recentLow && (
                  <div
                    className="msiArcGauge__extremeCard msiArcGauge__extremeCard--low"
                    data-testid="msi-arc-gauge-extreme-low"
                    style={calloutLayout.low ? { top: `${calloutLayout.low.cardTopPercent.toFixed(2)}%` } : undefined}
                    tabIndex={0}
                    onMouseEnter={() => setHoveredExtreme('low')}
                    onMouseLeave={() => setHoveredExtreme(null)}
                    onFocus={() => setHoveredExtreme('low')}
                    onBlur={() => setHoveredExtreme(null)}
                  >
                    <span className="msiArcGauge__extremeTop">
                      <span className="msiArcGauge__extremeLabel">
                        <span className="msiArcGauge__extremeDot" aria-hidden="true" />
                        {getMarketSentimentUiCopy('recentLow', currentLang)}
                      </span>
                      <span className="msiArcGauge__extremeScore">
                        {normalizedExtremes.recentLow.score}
                      </span>
                    </span>
                    <span className="msiArcGauge__extremeDate">
                      {formatExtremeDate(normalizedExtremes.recentLow.date, currentLang)}
                    </span>
                  </div>
                )}

                {normalizedExtremes.recentHigh && (
                  <div
                    className="msiArcGauge__extremeCard msiArcGauge__extremeCard--high"
                    data-testid="msi-arc-gauge-extreme-high"
                    style={calloutLayout.high ? { top: `${calloutLayout.high.cardTopPercent.toFixed(2)}%` } : undefined}
                    tabIndex={0}
                    onMouseEnter={() => setHoveredExtreme('high')}
                    onMouseLeave={() => setHoveredExtreme(null)}
                    onFocus={() => setHoveredExtreme('high')}
                    onBlur={() => setHoveredExtreme(null)}
                  >
                    <span className="msiArcGauge__extremeTop">
                      <span className="msiArcGauge__extremeLabel">
                        <span className="msiArcGauge__extremeDot" aria-hidden="true" />
                        {getMarketSentimentUiCopy('recentHigh', currentLang)}
                      </span>
                      <span className="msiArcGauge__extremeScore">
                        {normalizedExtremes.recentHigh.score}
                      </span>
                    </span>
                    <span className="msiArcGauge__extremeDate">
                      {formatExtremeDate(normalizedExtremes.recentHigh.date, currentLang)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {activeZone && (
            <div
              className={`msiArcGauge__tooltip msiArcGauge__tooltip--${activeZone.replace(/-./g, (match) => match[1].toUpperCase())}`}
              style={{
                top: `${labelPosition.top}px`,
                left: `${labelPosition.left}px`
              }}
            >
              {t(`sentiment.${activeZone.replace(/-./g, (match) => match[1].toUpperCase())}`)}
            </div>
          )}

          {frameFooterContent && (
            <div className="msiArcGauge__frameFooter">
              {frameFooterContent}
            </div>
          )}
        </div>
      </section>

      {supplementaryContent && (
        <div className="msiArcGauge__supplement">
          {supplementaryContent}
        </div>
      )}

      {showAnalysisResult && (
        <div className="msiArcGauge__analysis">
          <div className="msiArcGauge__analysisItem">
            <span className="msiArcGauge__analysisLabel">
              {t('marketSentiment.composite.sentimentLabel')}
            </span>
            <span className={`msiArcGauge__analysisValue msiArcGauge__analysisValue--${sentimentInfo.rawSentiment}`}>
              {sentimentInfo.sentiment}
            </span>
          </div>
        </div>
      )}

    </div>
  );
};

MarketSentimentGauge.propTypes = {
  sentimentData: PropTypes.shape({
    totalScore: PropTypes.number,
    compositeScoreLastUpdate: PropTypes.string
  }),
  isDataLoaded: PropTypes.bool,
  className: PropTypes.string,
  size: PropTypes.oneOf(['small', 'medium', 'large']),
  showAnalysisResult: PropTypes.bool,
  showLastUpdate: PropTypes.bool,
  headlineText: PropTypes.node,
  supplementaryContent: PropTypes.node,
  frameFooterContent: PropTypes.node,
  recentExtremes: PropTypes.shape({
    recentLow: PropTypes.shape({
      score: PropTypes.number,
      date: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)])
    }),
    recentHigh: PropTypes.shape({
      score: PropTypes.number,
      date: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)])
    })
  }),
  currentPointDate: PropTypes.oneOfType([PropTypes.string, PropTypes.instanceOf(Date)]),
  currentPointLabel: PropTypes.string,
  currentPointTone: PropTypes.oneOf(['accent', 'muted']),
  showScaleTicks: PropTypes.bool
};

MarketSentimentGauge.defaultProps = {
  sentimentData: null,
  isDataLoaded: false,
  className: '',
  size: 'medium',
  showAnalysisResult: true,
  showLastUpdate: true,
  headlineText: null,
  supplementaryContent: null,
  frameFooterContent: null,
  recentExtremes: null,
  currentPointDate: null,
  currentPointLabel: null,
  currentPointTone: 'accent',
  showScaleTicks: false
};

function areGaugePropsEqual(prevProps, nextProps) {
  return prevProps.sentimentData === nextProps.sentimentData
    && prevProps.isDataLoaded === nextProps.isDataLoaded
    && prevProps.className === nextProps.className
    && prevProps.size === nextProps.size
    && prevProps.showAnalysisResult === nextProps.showAnalysisResult
    && prevProps.showLastUpdate === nextProps.showLastUpdate
    && prevProps.headlineText === nextProps.headlineText
    && prevProps.supplementaryContent === nextProps.supplementaryContent
    && prevProps.frameFooterContent === nextProps.frameFooterContent
    && prevProps.recentExtremes === nextProps.recentExtremes
    && prevProps.currentPointDate === nextProps.currentPointDate
    && prevProps.currentPointLabel === nextProps.currentPointLabel
    && prevProps.currentPointTone === nextProps.currentPointTone
    && prevProps.showScaleTicks === nextProps.showScaleTicks;
}

export default React.memo(MarketSentimentGauge, areGaugePropsEqual);
