export const restrictedWindowMaskPlugin = {
  id: 'restrictedWindowMask',
  beforeEvent(chart, args) {
    const options = chart?.options?.plugins?.restrictedWindowMask;
    const event = args?.event;

    if (!options?.enabled || !options.cutoffDate || !event) {
      return undefined;
    }

    const xScale = chart.scales?.x;
    const chartArea = chart.chartArea;

    if (!xScale || !chartArea) {
      return undefined;
    }

    const cutoffValue = options.cutoffDate instanceof Date
      ? options.cutoffDate
      : new Date(options.cutoffDate);
    const cutoffPixel = xScale.getPixelForValue(cutoffValue);
    const maskStart = Math.max(chartArea.left, Math.min(cutoffPixel, chartArea.right));
    const isInsideMaskedArea = event.x >= maskStart && event.x <= chartArea.right
      && event.y >= chartArea.top && event.y <= chartArea.bottom;

    if (!isInsideMaskedArea) {
      return undefined;
    }

    if (typeof chart.setActiveElements === 'function') {
      chart.setActiveElements([]);
    }

    if (chart.tooltip && typeof chart.tooltip.setActiveElements === 'function') {
      chart.tooltip.setActiveElements([], { x: event.x, y: event.y });
    }

    chart.draw();
    return false;
  },
  afterDatasetsDraw(chart) {
    const options = chart?.options?.plugins?.restrictedWindowMask;

    if (!options?.enabled || !options.cutoffDate) {
      return;
    }

    const xScale = chart.scales?.x;
    const chartArea = chart.chartArea;

    if (!xScale || !chartArea) {
      return;
    }

    const cutoffValue = options.cutoffDate instanceof Date
      ? options.cutoffDate
      : new Date(options.cutoffDate);
    const cutoffPixel = xScale.getPixelForValue(cutoffValue);
    const maskStart = Math.max(chartArea.left, Math.min(cutoffPixel, chartArea.right));

    if (maskStart >= chartArea.right) {
      return;
    }

    const ctx = chart.ctx;

    ctx.save();
    ctx.fillStyle = options.fillColor || '#f8fafc';
    ctx.fillRect(maskStart, chartArea.top, chartArea.right - maskStart, chartArea.bottom - chartArea.top);

    ctx.beginPath();
    ctx.moveTo(maskStart, chartArea.top);
    ctx.lineTo(maskStart, chartArea.bottom);
    ctx.strokeStyle = options.lineColor || 'rgba(37, 99, 235, 0.88)';
    ctx.lineWidth = options.lineWidth || 1.5;
    ctx.stroke();
    ctx.restore();
  }
};
