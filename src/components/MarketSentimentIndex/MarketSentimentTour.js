import React, { useCallback, useEffect, useState } from 'react';
import { getMarketSentimentUiCopy } from './marketLocaleCopy';
import { MARKET_SENTIMENT_TOUR_STORAGE_KEY } from './tourStorageKey';

export { MARKET_SENTIMENT_TOUR_STORAGE_KEY };

// 依序聚焦：綜合市場情緒 → 歷史趨勢切換 → 點擊圖表看單日快照 → 個別指標卡片
const STEPS = [
  {
    key: 'gauge',
    selector: '.gauge-panel-slot',
    requiredHeroView: 'current',
    titleKey: 'tourStepGaugeTitle',
    bodyKey: 'tourStepGaugeBody'
  },
  {
    key: 'history',
    selector: '.hero-workspace__tabs',
    requiredHeroView: 'history',
    titleKey: 'tourStepHistoryTitle',
    bodyKey: 'tourStepHistoryBody'
  },
  {
    key: 'snapshot',
    selector: '.hero-history-workspace__chart',
    requiredHeroView: 'history',
    titleKey: 'tourStepSnapshotTitle',
    bodyKey: 'tourStepSnapshotBody'
  },
  {
    key: 'indicators',
    selector: '.indicator-card-list',
    requiredHeroView: null,
    titleKey: 'tourStepIndicatorsTitle',
    bodyKey: 'tourStepIndicatorsBody'
  }
];

const CARD_WIDTH = 300;
const CARD_HEIGHT = 200;
const SNAPSHOT_DEMO_EXTRA_HEIGHT = 76;
const CARD_GAP = 14;
const PADDING = 6;

function SnapshotClickDemo() {
  return (
    <div className="ms-tour__demo" aria-hidden="true">
      <svg className="ms-tour__demo-svg" viewBox="0 0 240 60" fill="none">
        <defs>
          <linearGradient id="msTourDemoArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9d00ff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#9d00ff" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path
          d="M8 22 C 36 14, 58 34, 86 44 C 102 49, 110 49, 122 44 C 148 33, 172 18, 232 24 L 232 56 L 8 56 Z"
          fill="url(#msTourDemoArea)"
        />
        <path
          d="M8 22 C 36 14, 58 34, 86 44 C 102 49, 110 49, 122 44 C 148 33, 172 18, 232 24"
          stroke="#9d00ff"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          className="ms-tour__demo-vline"
          x1="108"
          y1="6"
          x2="108"
          y2="56"
          stroke="#7c3aed"
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
        <circle className="ms-tour__demo-ripple" cx="108" cy="46" r="6" />
        <circle cx="108" cy="46" r="4" fill="#7c3aed" stroke="#ffffff" strokeWidth="1.5" />
      </svg>
      <svg className="ms-tour__demo-cursor" viewBox="0 0 24 24" fill="none">
        <path
          d="M6.5 3.5L18.5 11.8L12.6 13.1L15.1 18.6L12.9 19.6L10.4 14.1L6.5 17.2V3.5Z"
          fill="#1d2939"
          stroke="#ffffff"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function readRect(selector) {
  const el = document.querySelector(selector);
  if (!el) {
    return null;
  }
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) {
    return null;
  }
  return {
    top: r.top - PADDING,
    left: r.left - PADDING,
    width: r.width + PADDING * 2,
    height: r.height + PADDING * 2
  };
}

/**
 * 市場情緒頁面使用導覽：依序介紹綜合分數、歷史趨勢、點擊圖表日期全景快照與個別指標。
 */
function MarketSentimentTour({ currentLang, onEnsureHeroView, onFinish }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [missing, setMissing] = useState(false);

  const step = STEPS[index];

  const measure = useCallback(() => {
    setRect(readRect(STEPS[index].selector));
  }, [index]);

  useEffect(() => {
    const currentStep = STEPS[index];
    if (currentStep.requiredHeroView) {
      onEnsureHeroView?.(currentStep.requiredHeroView);
    }

    const scrollToTarget = () => {
      const el = document.querySelector(currentStep.selector);
      if (!el) {
        return;
      }
      const elRect = el.getBoundingClientRect();
      const vh = window.innerHeight || 0;
      if (vh > 0 && elRect.height > vh * 0.65) {
        const topOffset = window.innerWidth <= 768 ? 72 : 84;
        const targetTop = Math.max(0, window.scrollY + elRect.top - topOffset);
        if (typeof window.scrollTo === 'function') {
          try {
            window.scrollTo({ top: targetTop, behavior: 'auto' });
          } catch (error) {
            el.scrollIntoView?.({ block: 'start', behavior: 'auto' });
          }
        } else {
          el.scrollIntoView?.({ block: 'start', behavior: 'auto' });
        }
      } else {
        el.scrollIntoView?.({ block: 'center', behavior: 'auto' });
      }
    };

    scrollToTarget();
    measure();

    // 切到歷史分頁時 DeferredHistoryWorkspace 可能為 lazy 載入，多量測幾次以確保對齊
    const timers = [60, 200, 450, 900].map((delay) => window.setTimeout(() => {
      if (!readRect(currentStep.selector)) {
        return;
      }
      scrollToTarget();
      measure();
    }, delay));

    setMissing(false);
    timers.push(window.setTimeout(() => {
      if (readRect(currentStep.selector)) {
        return;
      }
      if (index < STEPS.length - 1) {
        setIndex(index + 1);
      } else {
        setMissing(true);
      }
    }, 1200));

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [index, measure, onEnsureHeroView]);

  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY, '1');
    } catch (error) {
      // 無痕模式或關閉儲存時忽略
    }
    onFinish();
  }, [onFinish]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        finish();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [finish]);

  if (!rect && !missing) {
    return null;
  }

  const isLast = index === STEPS.length - 1;
  const isSnapshotStep = step.key === 'snapshot';
  const estimatedCardHeight = CARD_HEIGHT + (isSnapshotStep ? SNAPSHOT_DEMO_EXTRA_HEIGHT : 0);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampLeft = (value) => Math.min(Math.max(value, CARD_GAP), Math.max(CARD_GAP, vw - CARD_WIDTH - CARD_GAP));
  const clampTop = (value) => Math.min(Math.max(value, CARD_GAP), Math.max(CARD_GAP, vh - estimatedCardHeight - CARD_GAP));

  let cardTop;
  let cardLeft;
  if (!rect) {
    cardTop = clampTop(vh / 2 - estimatedCardHeight / 2);
    cardLeft = clampLeft(vw / 2 - CARD_WIDTH / 2);
  } else if (vh - (rect.top + rect.height) > estimatedCardHeight + CARD_GAP) {
    cardTop = rect.top + rect.height + CARD_GAP;
    cardLeft = clampLeft(rect.left + rect.width / 2 - CARD_WIDTH / 2);
  } else if (rect.top > estimatedCardHeight + CARD_GAP) {
    cardTop = rect.top - CARD_GAP - estimatedCardHeight;
    cardLeft = clampLeft(rect.left + rect.width / 2 - CARD_WIDTH / 2);
  } else if (rect.left > CARD_WIDTH + CARD_GAP) {
    cardTop = clampTop(rect.top + rect.height / 2 - estimatedCardHeight / 2);
    cardLeft = rect.left - CARD_GAP - CARD_WIDTH;
  } else if (vw - (rect.left + rect.width) > CARD_WIDTH + CARD_GAP) {
    cardTop = clampTop(rect.top + rect.height / 2 - estimatedCardHeight / 2);
    cardLeft = rect.left + rect.width + CARD_GAP;
  } else {
    // 四側皆放不下（例如寬且高的歷史圖表）時，水平置中並靠下方安全距離，避免被推到最右邊緣。
    cardTop = clampTop(vh - estimatedCardHeight - CARD_GAP * 2);
    cardLeft = clampLeft(rect.left + rect.width / 2 - CARD_WIDTH / 2);
  }

  return (
    <div
      className="ms-tour"
      role="dialog"
      aria-modal="true"
      aria-label={getMarketSentimentUiCopy('tourAriaLabel', currentLang)}
    >
      {rect ? (
        <div
          className="ms-tour__spotlight"
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`
          }}
        />
      ) : null}

      <div
        className="ms-tour__card"
        style={{ top: `${cardTop}px`, left: `${cardLeft}px`, width: `${CARD_WIDTH}px` }}
      >
        <span className="ms-tour__progress">{`${index + 1} / ${STEPS.length}`}</span>
        <h4 className="ms-tour__title">{getMarketSentimentUiCopy(step.titleKey, currentLang)}</h4>
        {isSnapshotStep ? <SnapshotClickDemo /> : null}
        <p className="ms-tour__body">{getMarketSentimentUiCopy(step.bodyKey, currentLang)}</p>

        <div className="ms-tour__actions">
          <button type="button" className="ms-tour__skip" onClick={finish}>
            {getMarketSentimentUiCopy('tourSkip', currentLang)}
          </button>
          <div className="ms-tour__nav">
            {index > 0 ? (
              <button type="button" className="ms-tour__back" onClick={() => setIndex(index - 1)}>
                {getMarketSentimentUiCopy('tourBack', currentLang)}
              </button>
            ) : null}
            <button
              type="button"
              className="ms-tour__next"
              onClick={isLast ? finish : () => setIndex(index + 1)}
            >
              {getMarketSentimentUiCopy(isLast ? 'tourDone' : 'tourNext', currentLang)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MarketSentimentTour;
