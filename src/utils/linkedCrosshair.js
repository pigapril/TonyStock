import { Chart as ChartJS } from 'chart.js';

/**
 * 讓上下並排的圖共用一條垂直標線。
 *
 * 各圖的資料粒度可能不同（五線譜與技術指標是日線、樂活通道是週線），所以不能用 index 對應，
 * 必須用「時間值」對應：把游標所在的時間換算成其他圖的像素位置。
 *
 * 只有在 chart.$crosshairX 有值時才畫，對其他圖表沒有影響。
 */
const CROSSHAIR_PLUGIN_ID = 'linkedCrosshair';

const crosshairPlugin = {
  id: CROSSHAIR_PLUGIN_ID,
  afterDatasetsDraw(chart) {
    const x = chart.$crosshairX;
    const area = chart.chartArea;
    if (x == null || !area || x < area.left || x > area.right) {
      return;
    }

    const { ctx } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(90, 101, 114, 0.55)';
    ctx.moveTo(x, area.top);
    ctx.lineTo(x, area.bottom);
    ctx.stroke();
    ctx.restore();
  }
};

let registered = false;

export function ensureCrosshairRegistered() {
  if (registered) {
    return;
  }
  ChartJS.register(crosshairPlugin);
  registered = true;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SYNTHETIC_MOUSE_GUARD_MS = 700;

function isAttached(chart) {
  const canvas = chart?.canvas;
  return Boolean(canvas && canvas.ownerDocument?.contains(canvas));
}

/**
 * 解析 X 軸日期標籤成時間戳（ms）。
 * 優先走 Chart.js X scale parser（與 date-fns parseISO 的本地午夜一致），
 * 避免直接 new Date('YYYY-MM-DD') 走 UTC 在 UTC+8 產生 8 小時／1 天偏移。
 */
export function parseLabelTime(chart, label) {
  if (label == null) {
    return NaN;
  }

  const scaleParse = chart?.scales?.x?.parse;
  if (typeof scaleParse === 'function') {
    const parsed = scaleParse.call(chart.scales.x, label);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  if (label instanceof Date) {
    return label.getTime();
  }
  if (typeof label === 'number') {
    return label;
  }
  if (typeof label === 'string') {
    const match = ISO_DATE_RE.exec(label.trim());
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
    }
    const parsed = Date.parse(label);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return NaN;
}

function hasFiniteDatasetValueAt(datasets, index) {
  return datasets.some((dataset) => {
    const value = dataset?.data?.[index];
    return value !== null && value !== undefined && Number.isFinite(Number(value));
  });
}

/** 找出 labels 中時間最接近 value 且有有效數值的索引。 */
export function findNearestDataIndexByTime(chart, value) {
  const labels = chart?.data?.labels;
  if (!labels?.length || !Number.isFinite(value)) {
    return -1;
  }

  const datasets = Array.isArray(chart?.data?.datasets) ? chart.data.datasets : [];
  const hasAnyFiniteData = datasets.some(
    (dataset) => Array.isArray(dataset?.data) && dataset.data.some(
      (v) => v !== null && v !== undefined && Number.isFinite(Number(v))
    )
  );

  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < labels.length; i += 1) {
    if (hasAnyFiniteData && !hasFiniteDatasetValueAt(datasets, i)) {
      continue;
    }
    const labelTime = parseLabelTime(chart, labels[i]);
    if (!Number.isFinite(labelTime)) {
      continue;
    }
    const gap = Math.abs(labelTime - value);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return best;
}

function resolveTooltipPosition(chart, elements, fallbackX) {
  if (typeof chart.getDatasetMeta === 'function') {
    for (let i = 0; i < elements.length; i += 1) {
      const { datasetIndex, index } = elements[i];
      const meta = chart.getDatasetMeta(datasetIndex);
      const element = meta?.data?.[index];
      if (element && Number.isFinite(element.x) && Number.isFinite(element.y)) {
        return { x: element.x, y: element.y };
      }
    }
  }
  return { x: fallbackX, y: chart.chartArea.top };
}

function clearChart(chart) {
  if (!isAttached(chart)) {
    return;
  }
  chart.$crosshairX = null;
  chart.$preserveTooltipOnTouchEnd = false;
  chart.setActiveElements([]);
  chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
  chart.render();
}

export function clearLinkedCharts(charts) {
  charts.forEach(clearChart);
}

/** 依來源圖表的 clientX 同步整組聯動圖表的垂直標線與 tooltip。 */
export function syncLinkedChartsAtClientX(charts, source, clientX, { includeSource = false } = {}) {
  if (!isAttached(source) || !source.chartArea || !Number.isFinite(clientX)) {
    return false;
  }

  const rect = source.canvas.getBoundingClientRect();
  const logicalCanvasWidth = Number.isFinite(source.width) && source.width > 0
    ? source.width
    : rect.width;
  const clientToChartScale = rect.width > 0 && Number.isFinite(logicalCanvasWidth) && logicalCanvasWidth > 0
    ? logicalCanvasWidth / rect.width
    : 1;
  const px = (clientX - rect.left) * clientToChartScale;
  if (px < source.chartArea.left || px > source.chartArea.right) {
    clearLinkedCharts(charts);
    return false;
  }

  const time = source.scales?.x?.getValueForPixel(px);
  if (!Number.isFinite(time)) {
    return false;
  }

  if (includeSource) {
    applyToTarget(source, time, { crosshairPx: px });
  } else {
    source.$crosshairX = px;
    source.render();
  }

  charts.forEach((target) => {
    if (target !== source) {
      applyToTarget(target, time);
    }
  });
  return true;
}

/** 把 time 對應到目標圖上：畫標線並打開 tooltip。 */
function applyToTarget(target, time, { crosshairPx } = {}) {
  if (!isAttached(target) || !target.chartArea) {
    return;
  }

  const px = Number.isFinite(crosshairPx) ? crosshairPx : target.scales?.x?.getPixelForValue(time);
  if (!Number.isFinite(px)) {
    return;
  }
  target.$crosshairX = px;

  const index = findNearestDataIndexByTime(target, time);
  if (index >= 0) {
    const elements = (target.data?.datasets || []).flatMap((dataset, datasetIndex) => {
      const value = dataset?.data?.[index];
      return value === null || value === undefined || !Number.isFinite(Number(value))
        ? [] : [{ datasetIndex, index }];
    });
    target.setActiveElements(elements);
    target.tooltip?.setActiveElements(elements, resolveTooltipPosition(target, elements, px));
  }
  target.render();
}

/**
 * 綁定同一時間軸上多張圖的滑鼠（與選用觸控）連動。回傳解除綁定的函式。
 * getCharts 每次呼叫時重新取得圖表實例，避免抓到已被換掉的舊實例；
 * 之後往下加新的面板時，只要把它的實例也放進這個陣列就會自動跟著連動。
 */
export function linkCharts(getCharts, { enableTouchListeners = true } = {}) {
  const handlers = [];
  let lastTouchTimestamp = 0;

  const bind = (selfIndex) => {
    const charts = getCharts();
    const self = charts[selfIndex];
    if (!isAttached(self)) {
      return;
    }

    const onMove = (event) => {
      if (event.touches && event.defaultPrevented) {
        return;
      }

      if (!event.touches && !enableTouchListeners && lastTouchTimestamp > 0) {
        if (Date.now() - lastTouchTimestamp < SYNTHETIC_MOUSE_GUARD_MS) {
          return;
        }
      }

      const all = getCharts();
      if (event.touches && event.touches.length > 1) {
        if (all.some((chart) => chart?.$crosshairX != null || chart?.$preserveTooltipOnTouchEnd)) {
          clearLinkedCharts(all);
        }
        return;
      }

      const source = all[selfIndex];

      // 手機沒有 mousemove。通道帶在 follower 模式關掉了浮動 tooltip，
      // 若由本模組接管觸控則跟隨 touchstart/touchmove；交由專用手機手勢控制器時則停用。
      const point = event.touches?.[0] || event;
      syncLinkedChartsAtClientX(all, source, point.clientX);
    };

    const onLeave = () => {
      clearLinkedCharts(getCharts());
    };

    const onTouchEnd = (event) => {
      const source = getCharts()[selfIndex];
      if (event?.defaultPrevented || source?.$preserveTooltipOnTouchEnd) {
        return;
      }
      onLeave();
    };

    const recordPassiveTouch = () => {
      lastTouchTimestamp = Date.now();
    };

    // 先把 canvas 抓在區域變數裡：解除監聽時圖表可能已經被銷毀，
    // 那時 chart.canvas 已是 null，再去讀就會噴 removeEventListener of null。
    const canvas = self.canvas;
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseleave', onLeave);

    if (enableTouchListeners) {
      // passive：只讀座標、不阻止捲動
      canvas.addEventListener('touchstart', onMove, { passive: true });
      canvas.addEventListener('touchmove', onMove, { passive: true });
      canvas.addEventListener('touchend', onTouchEnd, { passive: true });
      canvas.addEventListener('touchcancel', onLeave, { passive: true });
    } else {
      // 專用手機手勢控制器接管時，被動記錄按下與放開時間；合成 mousemove 通常在 touchend 後才出現。
      canvas.addEventListener('touchstart', recordPassiveTouch, { passive: true });
      canvas.addEventListener('touchend', recordPassiveTouch, { passive: true });
      canvas.addEventListener('touchcancel', recordPassiveTouch, { passive: true });
    }

    handlers.push(() => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mouseleave', onLeave);
      if (enableTouchListeners) {
        canvas.removeEventListener('touchstart', onMove);
        canvas.removeEventListener('touchmove', onMove);
        canvas.removeEventListener('touchend', onTouchEnd);
        canvas.removeEventListener('touchcancel', onLeave);
      } else {
        canvas.removeEventListener('touchstart', recordPassiveTouch);
        canvas.removeEventListener('touchend', recordPassiveTouch);
        canvas.removeEventListener('touchcancel', recordPassiveTouch);
      }
    });
  };

  getCharts().forEach((chart, index) => bind(index));

  return () => {
    handlers.forEach((off) => off());
    getCharts().forEach((chart) => {
      // 僅在真的有同步標線時才清除，避免延遲圖表掛載重新綁定時洗掉初始價格 tooltip。
      if (chart?.$crosshairX != null) {
        clearChart(chart);
      }
    });
  };
}

/**
 * Coalesce chart mount/unmount notifications into one animation frame, then
 * replace the previous set of canvas listeners with the currently mounted
 * chart instances. A lazy chart can mount well after the other charts, so the
 * scheduler remains reusable for later notifications.
 */
export function createLinkedChartsScheduler(
  getCharts,
  {
    requestFrame = (callback) => window.requestAnimationFrame(callback),
    cancelFrame = (frameId) => window.cancelAnimationFrame(frameId),
    enableTouchListeners = true
  } = {}
) {
  let frameId = null;
  let unlink = null;

  const resolveEnableTouchListeners = () => (
    typeof enableTouchListeners === 'function' ? Boolean(enableTouchListeners()) : Boolean(enableTouchListeners)
  );

  const schedule = () => {
    if (frameId !== null) return;

    frameId = requestFrame(() => {
      frameId = null;
      unlink?.();
      unlink = linkCharts(getCharts, { enableTouchListeners: resolveEnableTouchListeners() });
    });
  };

  const clear = () => {
    clearLinkedCharts(getCharts());
  };

  const syncAtClientX = (source, clientX, options = {}) => (
    syncLinkedChartsAtClientX(getCharts(), source, clientX, { includeSource: true, ...options })
  );

  const destroy = () => {
    if (frameId !== null) {
      cancelFrame(frameId);
      frameId = null;
    }
    unlink?.();
    unlink = null;
  };

  return { schedule, clear, syncAtClientX, destroy };
}
