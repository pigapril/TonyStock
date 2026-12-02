import { restrictedWindowMaskPlugin } from './restrictedWindowMaskPlugin';

function createChart(overrides = {}) {
  return {
    options: {
      plugins: {
        restrictedWindowMask: {
          enabled: true,
          cutoffDate: new Date('2024-01-01'),
          fillColor: '#f8fafc',
          lineColor: 'rgba(37, 99, 235, 0.88)',
          lineWidth: 1.5
        }
      }
    },
    scales: {
      x: {
        getPixelForValue: jest.fn(() => 50)
      }
    },
    chartArea: { left: 0, right: 100, top: 10, bottom: 60 },
    setActiveElements: jest.fn(),
    tooltip: { setActiveElements: jest.fn() },
    draw: jest.fn(),
    ctx: {
      save: jest.fn(),
      fillRect: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      stroke: jest.fn(),
      restore: jest.fn()
    },
    ...overrides
  };
}

describe('restrictedWindowMaskPlugin', () => {
  it('blocks tooltip interaction inside the restricted date range', () => {
    const chart = createChart();

    const result = restrictedWindowMaskPlugin.beforeEvent(chart, {
      event: { x: 75, y: 30 }
    });

    expect(result).toBe(false);
    expect(chart.setActiveElements).toHaveBeenCalledWith([]);
    expect(chart.tooltip.setActiveElements).toHaveBeenCalledWith([], { x: 75, y: 30 });
    expect(chart.draw).toHaveBeenCalledTimes(1);
  });

  it('does not block events before the restricted date range', () => {
    const chart = createChart();

    const result = restrictedWindowMaskPlugin.beforeEvent(chart, {
      event: { x: 25, y: 30 }
    });

    expect(result).toBeUndefined();
    expect(chart.setActiveElements).not.toHaveBeenCalled();
    expect(chart.draw).not.toHaveBeenCalled();
  });

  it('draws the restricted overlay from the cutoff to the chart edge', () => {
    const chart = createChart();

    restrictedWindowMaskPlugin.afterDatasetsDraw(chart);

    expect(chart.ctx.fillRect).toHaveBeenCalledWith(50, 10, 50, 50);
    expect(chart.ctx.moveTo).toHaveBeenCalledWith(50, 10);
    expect(chart.ctx.lineTo).toHaveBeenCalledWith(50, 60);
    expect(chart.ctx.stroke).toHaveBeenCalledTimes(1);
    expect(chart.ctx.restore).toHaveBeenCalledTimes(1);
  });

  it('does not draw an overlay when the cutoff is outside the visible chart range', () => {
    const chart = createChart({
      scales: { x: { getPixelForValue: jest.fn(() => 100) } }
    });

    restrictedWindowMaskPlugin.afterDatasetsDraw(chart);

    expect(chart.ctx.fillRect).not.toHaveBeenCalled();
    expect(chart.ctx.stroke).not.toHaveBeenCalled();
  });
});
