import { restrictedWindowMaskPlugin } from '../../utils/restrictedWindowMaskPlugin';

export { restrictedWindowMaskPlugin };

function hasExtremeFearMarkerDataset(chart) {
  return chart?.data?.datasets?.some((dataset) => dataset?.pulseMarker);
}

function isChartVisible(chart) {
  const canvas = chart?.canvas;

  if (!canvas || typeof canvas.getBoundingClientRect !== 'function') {
    return false;
  }

  const rect = canvas.getBoundingClientRect();
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth;

  return rect.bottom > 0 && rect.right > 0 && rect.top < viewportHeight && rect.left < viewportWidth;
}

function stopExtremeFearPulse(chart) {
  if (chart?.$extremeFearPulseFrame) {
    cancelAnimationFrame(chart.$extremeFearPulseFrame);
    chart.$extremeFearPulseFrame = null;
  }
}

function startExtremeFearPulse(chart) {
  if (!chart || chart.$extremeFearPulseFrame || !hasExtremeFearMarkerDataset(chart) || document.hidden || !isChartVisible(chart)) {
    return;
  }

  const tick = () => {
    if (!chart?.ctx) {
      stopExtremeFearPulse(chart);
      return;
    }

    if (document.hidden || !isChartVisible(chart)) {
      stopExtremeFearPulse(chart);
      return;
    }

    chart.draw();
    chart.$extremeFearPulseFrame = requestAnimationFrame(tick);
  };

  chart.$extremeFearPulseFrame = requestAnimationFrame(tick);
}

export const extremeFearPulsePlugin = {
  id: 'extremeFearPulse',
  afterInit(chart) {
    startExtremeFearPulse(chart);
  },
  afterUpdate(chart) {
    if (hasExtremeFearMarkerDataset(chart)) {
      startExtremeFearPulse(chart);
    } else {
      stopExtremeFearPulse(chart);
    }
  },
  afterDatasetsDraw(chart) {
    const markerDatasetIndex = chart.data.datasets.findIndex((dataset) => dataset?.pulseMarker);

    if (markerDatasetIndex === -1) {
      return;
    }

    const datasetMeta = chart.getDatasetMeta(markerDatasetIndex);
    const points = datasetMeta?.data || [];

    if (!points.length) {
      return;
    }

    const ctx = chart.ctx;
    const pulse = (Math.sin(performance.now() / 420) + 1) / 2;

    ctx.save();

    points.forEach((point) => {
      if (!point || point.skip) {
        return;
      }

      const { x, y } = point.getProps(['x', 'y'], true);
      const outerRadius = 10 + pulse * 4;
      const innerRadius = 6 + pulse * 2;

      ctx.beginPath();
      ctx.arc(x, y, outerRadius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(245, 158, 11, ${0.08 + pulse * 0.14})`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, innerRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(249, 115, 22, ${0.28 + pulse * 0.28})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    ctx.restore();
  },
  beforeDestroy(chart) {
    stopExtremeFearPulse(chart);
  }
};

export function generateHistoryLegendLabels(chart) {
  return (chart.data.datasets || []).map((dataset, datasetIndex) => {
    const meta = chart.getDatasetMeta(datasetIndex);
    const hidden = meta.hidden === null ? !chart.isDatasetVisible(datasetIndex) : meta.hidden;

    if (dataset?.pulseMarker) {
      return {
        text: dataset.label,
        fillStyle: dataset.pointBackgroundColor,
        strokeStyle: dataset.pointBorderColor,
        lineWidth: dataset.pointBorderWidth,
        pointStyle: 'circle',
        hidden,
        datasetIndex
      };
    }

    return {
      text: dataset.label,
      fillStyle: dataset.borderColor,
      strokeStyle: dataset.borderColor,
      lineWidth: dataset.borderWidth || 2,
      pointStyle: dataset.pointStyle || 'line',
      hidden,
      datasetIndex
    };
  });
}

export const selectedSnapshotDatePlugin = {
  id: 'selectedSnapshotDate',
  afterDatasetsDraw(chart) {
    const pluginOptions = chart?.options?.plugins?.selectedSnapshotDate;
    if (!pluginOptions?.enabled || !pluginOptions?.selectedDate) {
      return;
    }

    const xScale = chart.scales?.x;
    const area = chart.chartArea;
    if (!xScale || !area) {
      return;
    }

    const targetTime = new Date(pluginOptions.selectedDate).getTime();
    if (!Number.isFinite(targetTime)) {
      return;
    }

    const px = xScale.getPixelForValue(targetTime);
    if (!Number.isFinite(px) || px < area.left || px > area.right) {
      return;
    }

    const { ctx } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#7c3aed';
    ctx.moveTo(px, area.top);
    ctx.lineTo(px, area.bottom);
    ctx.stroke();

    const compositePoints = chart.data?.datasets?.[0]?.data;
    const compositeMeta = chart.getDatasetMeta(0)?.data;
    if (Array.isArray(compositePoints) && Array.isArray(compositeMeta) && compositePoints.length > 0) {
      let bestIndex = -1;
      let bestDiff = Infinity;
      for (let i = 0; i < compositePoints.length; i += 1) {
        const ptTime = new Date(compositePoints[i]?.x).getTime();
        if (!Number.isFinite(ptTime)) continue;
        const diff = Math.abs(ptTime - targetTime);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIndex = i;
        }
      }

      const targetElement = bestIndex >= 0 ? compositeMeta[bestIndex] : null;
      if (targetElement && Number.isFinite(targetElement.y)) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(targetElement.x, targetElement.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#7c3aed';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    ctx.restore();
  }
};

export const historyCrosshairPlugin = {
  id: 'historyCrosshair',
  afterEvent(chart, args) {
    const event = args?.event;
    if (!event) {
      return;
    }

    if (event.type === 'mouseout') {
      if (chart.$historyCrosshair) {
        chart.$historyCrosshair = null;
        args.changed = true;
      }
      return;
    }

    if (event.type === 'mousemove') {
      const area = chart.chartArea;
      let inValidArea = Boolean(
        area
        && event.x >= area.left
        && event.x <= area.right
        && event.y >= area.top
        && event.y <= area.bottom
      );

      if (inValidArea) {
        const maskOpts = chart?.options?.plugins?.restrictedWindowMask;
        const xScale = chart.scales?.x;
        if (maskOpts?.enabled && maskOpts.cutoffDate && xScale) {
          const cutoffValue = maskOpts.cutoffDate instanceof Date
            ? maskOpts.cutoffDate
            : new Date(maskOpts.cutoffDate);
          const cutoffPixel = xScale.getPixelForValue(cutoffValue);
          const maskStart = Math.max(area.left, Math.min(cutoffPixel, area.right));
          if (event.x >= maskStart) {
            inValidArea = false;
          }
        }
      }

      if (!inValidArea) {
        if (chart.$historyCrosshair) {
          chart.$historyCrosshair = null;
          args.changed = true;
        }
        return;
      }

      const prev = chart.$historyCrosshair;
      if (!prev || prev.x !== event.x || prev.y !== event.y) {
        chart.$historyCrosshair = { x: event.x, y: event.y };
        args.changed = true;
      }
    }
  },
  afterDatasetsDraw(chart) {
    const crosshair = chart?.$historyCrosshair;
    const area = chart?.chartArea;
    if (!crosshair || !area) {
      return;
    }

    const { left, right, top, bottom } = area;
    if (
      right <= left
      || bottom <= top
      || crosshair.x < left
      || crosshair.x > right
      || crosshair.y < top
      || crosshair.y > bottom
    ) {
      return;
    }

    const { ctx } = chart;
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
};
