import React from 'react';
import { render, act } from '@testing-library/react';
import { useMobileTouchHandler } from '../useMobileTouchHandler';

function createMockChart() {
  const container = document.createElement('div');
  const canvas = document.createElement('canvas');
  container.appendChild(canvas);
  document.body.appendChild(container);

  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });

  const chart = {
    canvas,
    container,
    data: {
      labels: ['2026-03-18', '2026-03-19', '2026-03-20'],
      datasets: [
        { label: '價格', data: [100, 105, 110] },
        { label: 'TL', data: [98, 100, 102] }
      ]
    },
    options: {
      plugins: {
        tooltip: { enabled: true }
      }
    },
    getDatasetMeta: jest.fn(() => ({
      data: [
        { x: 50, y: 120 },
        { x: 150, y: 100 },
        { x: 250, y: 80 }
      ]
    })),
    setActiveElements: jest.fn(),
    tooltip: {
      setActiveElements: jest.fn()
    },
    update: jest.fn(),
    pan: jest.fn(),
    $preserveTooltipOnTouchEnd: false
  };

  return chart;
}

function dispatchTouch(canvas, type, touches) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: touches });
  canvas.dispatchEvent(event);
  return event;
}

function Harness({ chartRef, isMobile = true, enabled = true, options }) {
  useMobileTouchHandler(chartRef, isMobile, enabled, options);
  return null;
}

describe('useMobileTouchHandler', () => {
  let charts;

  beforeEach(() => {
    jest.useFakeTimers();
    charts = [];
  });

  afterEach(() => {
    charts.forEach((c) => {
      c.container.remove();
    });
    jest.useRealTimers();
  });

  it('單指平移只在開始時清一次聯動圖表、抑制同 canvas touchmove、結束時呼叫 onPanComplete', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const onPanComplete = jest.fn();
    const onClearLinkedCharts = jest.fn();
    const bubbleTouchMove = jest.fn();
    chart.canvas.addEventListener('touchmove', bubbleTouchMove);

    render(
      <Harness
        chartRef={chartRef}
        options={{ onPanComplete, onClearLinkedCharts }}
      />
    );

    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 130, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 110, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchend', []);

    expect(onClearLinkedCharts).toHaveBeenCalledTimes(1);
    expect(bubbleTouchMove).not.toHaveBeenCalled();
    expect(chart.pan).toHaveBeenNthCalledWith(1, { x: -20, y: 0 }, undefined, 'none');
    expect(chart.pan).toHaveBeenNthCalledWith(2, { x: -20, y: 0 }, undefined, 'none');
    expect(onPanComplete).toHaveBeenCalledTimes(1);
    expect(onPanComplete).toHaveBeenCalledWith(chart);
  });

  it('長壓 500ms 後放開手指會保留 tooltip 並阻擋同 canvas 的 touchend 清除；後續點擊、雙指或 touchcancel 會清除', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const onPanComplete = jest.fn();
    const onClearLinkedCharts = jest.fn();
    const bubbleTouchEnd = jest.fn();
    chart.canvas.addEventListener('touchend', bubbleTouchEnd);

    render(
      <Harness
        chartRef={chartRef}
        options={{ onPanComplete, onClearLinkedCharts }}
      />
    );

    // 長壓顯示 tooltip 並放開
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(chart.setActiveElements).toHaveBeenCalledWith([
      { datasetIndex: 0, index: 1 },
      { datasetIndex: 1, index: 1 }
    ]);

    const endEvent = dispatchTouch(chart.canvas, 'touchend', []);
    expect(endEvent.defaultPrevented).toBe(true);
    expect(chart.$preserveTooltipOnTouchEnd).toBe(true);
    expect(bubbleTouchEnd).not.toHaveBeenCalled();
    expect(onPanComplete).not.toHaveBeenCalled();

    // 一般點擊放開：不再保留，允許 bubble touchend 清除
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    expect(chart.$preserveTooltipOnTouchEnd).toBe(false);
    dispatchTouch(chart.canvas, 'touchend', []);
    expect(bubbleTouchEnd).toHaveBeenCalledTimes(1);

    // 雙指縮放開始：清除聯動狀態並暫停 tooltip，放開後恢復
    dispatchTouch(chart.canvas, 'touchstart', [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 }
    ]);
    expect(onClearLinkedCharts).toHaveBeenCalledTimes(1);
    expect(chart.options.plugins.tooltip.enabled).toBe(false);
    dispatchTouch(chart.canvas, 'touchend', []);
    expect(chart.options.plugins.tooltip.enabled).toBe(true);

    // touchcancel：清除聯動狀態
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 120, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchcancel', []);
    expect(onClearLinkedCharts).toHaveBeenCalledTimes(3); // pinch + pan start + touchcancel
    expect(onPanComplete).toHaveBeenCalledTimes(1);
  });

  it('不傳第四個 options 參數時（獨立 ULBandChart）維持向後相容', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };

    render(<Harness chartRef={chartRef} />);

    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 125, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchend', []);

    expect(chart.setActiveElements).toHaveBeenCalledWith([]);
    expect(chart.pan).toHaveBeenCalledWith({ x: -25, y: 0 }, undefined, 'none');
  });

  it('僅在圖表 canvas 上阻止 contextmenu、selectstart 與 dragstart', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };

    render(<Harness chartRef={chartRef} />);

    ['contextmenu', 'selectstart', 'dragstart'].forEach((type) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      chart.canvas.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
    });
  });

  it('unmount 與 canvas 實例替換時確實移除原始監聽器參考', () => {
    const chart1 = createMockChart();
    const chart2 = createMockChart();
    charts.push(chart1, chart2);
    const chartRef = { current: chart1 };
    const removeSpy1 = jest.spyOn(chart1.canvas, 'removeEventListener');
    const removeSpy2 = jest.spyOn(chart2.canvas, 'removeEventListener');

    const { unmount } = render(<Harness chartRef={chartRef} />);

    // 更換 canvas 實例，輪詢應先以原函式參考清理 chart1
    chartRef.current = chart2;
    act(() => {
      jest.advanceTimersByTime(500);
    });

    const removedTypes1 = removeSpy1.mock.calls.map(([type]) => type);
    expect(removedTypes1).toEqual(
      expect.arrayContaining(['touchstart', 'touchmove', 'touchend', 'touchcancel', 'contextmenu', 'selectstart', 'dragstart'])
    );

    // 確認舊 canvas 不再攔截事件
    const oldEvent = dispatchTouch(chart1.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    expect(oldEvent.defaultPrevented).toBe(false);

    // 確認新 canvas unmount 後不再攔截事件
    unmount();
    const removedTypes2 = removeSpy2.mock.calls.map(([type]) => type);
    expect(removedTypes2).toEqual(
      expect.arrayContaining(['touchstart', 'touchmove', 'touchend', 'touchcancel', 'contextmenu', 'selectstart', 'dragstart'])
    );
    const afterUnmountEvent = dispatchTouch(chart2.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    expect(afterUnmountEvent.defaultPrevented).toBe(false);
  });

  it('雙指縮放轉回單指時不會沿用舊起點誤觸發平移，須全部放開後新手勢才可平移', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const onPanComplete = jest.fn();
    const onClearLinkedCharts = jest.fn();

    render(
      <Harness
        chartRef={chartRef}
        options={{ onPanComplete, onClearLinkedCharts }}
      />
    );

    // 單指按下後立即補上第二指進入雙指縮放
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchstart', [
      { clientX: 150, clientY: 100 },
      { clientX: 220, clientY: 100 }
    ]);

    // 放開其中一指，剩餘一指移動超過 10px：不應誤觸發手動平移
    dispatchTouch(chart.canvas, 'touchend', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 90, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchend', []);

    expect(chart.pan).not.toHaveBeenCalled();
    expect(onPanComplete).not.toHaveBeenCalled();

    // 全部離場後展開新的單指手勢：應恢復正常平移與同步
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 120, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchend', []);

    expect(chart.pan).toHaveBeenCalledWith({ x: -30, y: 0 }, undefined, 'none');
    expect(onPanComplete).toHaveBeenCalledTimes(1);
  });
});
