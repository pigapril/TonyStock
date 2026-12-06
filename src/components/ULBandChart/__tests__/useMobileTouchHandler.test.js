import React from 'react';
import { render, act } from '@testing-library/react';
import { mapPanDeltaBetweenCharts, useMobileTouchHandler } from '../useMobileTouchHandler';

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

  it('單指平移只在開始時清一次聯動圖表，並保留同 canvas Hammer listener，結束時呼叫 onPanComplete', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const onPanComplete = jest.fn();
    const onClearLinkedCharts = jest.fn();
    const bubbleTouchStart = jest.fn();
    const bubbleTouchMove = jest.fn();
    chart.canvas.addEventListener('touchstart', bubbleTouchStart);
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
    // Hammer.js 與這些 listener 同掛在 Canvas；不得用 stopImmediatePropagation 將其攔截。
    expect(bubbleTouchStart).toHaveBeenCalledTimes(1);
    expect(bubbleTouchMove).toHaveBeenCalledTimes(2);
    expect(chart.pan).toHaveBeenNthCalledWith(1, { x: -20, y: 0 }, undefined, 'none');
    expect(chart.pan).toHaveBeenNthCalledWith(2, { x: -20, y: 0 }, undefined, 'none');
    expect(onPanComplete).toHaveBeenCalledTimes(1);
    expect(onPanComplete).toHaveBeenCalledWith(chart);
  });


  it('主圖的單指起點、雙指加入、雙指移動與放開事件都會送達 Hammer listener', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const hammerTouchStart = jest.fn();
    const hammerTouchMove = jest.fn();
    const hammerTouchEnd = jest.fn();
    chart.canvas.addEventListener('touchstart', hammerTouchStart);
    chart.canvas.addEventListener('touchmove', hammerTouchMove);
    chart.canvas.addEventListener('touchend', hammerTouchEnd);

    render(<Harness chartRef={chartRef} />);

    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 120, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchstart', [
      { clientX: 120, clientY: 100 },
      { clientX: 220, clientY: 100 }
    ]);
    dispatchTouch(chart.canvas, 'touchmove', [
      { clientX: 110, clientY: 100 },
      { clientX: 230, clientY: 100 }
    ]);
    dispatchTouch(chart.canvas, 'touchend', [{ clientX: 110, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchend', []);

    expect(hammerTouchStart).toHaveBeenCalledTimes(2);
    expect(hammerTouchMove).toHaveBeenCalledTimes(1);
    expect(hammerTouchEnd).toHaveBeenCalledTimes(2);
  });

  it('長壓 500ms 後放開手指會保留 tooltip，同時讓 Hammer 收到 touchend；後續點擊、雙指或 touchcancel 會清除', () => {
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
    // 長按 touchend 仍需交給 Hammer.js 清除內部 pointer 狀態。
    expect(bubbleTouchEnd).toHaveBeenCalledTimes(1);
    expect(onPanComplete).not.toHaveBeenCalled();

    // 一般點擊放開：不再保留，允許 bubble touchend 清除
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    expect(chart.$preserveTooltipOnTouchEnd).toBe(false);
    dispatchTouch(chart.canvas, 'touchend', []);
    expect(bubbleTouchEnd).toHaveBeenCalledTimes(2);

    // 雙指縮放開始：清除聯動狀態並暫停 tooltip，放開後恢復
    dispatchTouch(chart.canvas, 'touchstart', [
      { clientX: 100, clientY: 100 },
      { clientX: 200, clientY: 100 }
    ]);
    expect(onClearLinkedCharts).toHaveBeenCalledTimes(2); // 一般 tap + pinch start
    expect(chart.options.plugins.tooltip.enabled).toBe(false);
    dispatchTouch(chart.canvas, 'touchend', []);
    expect(chart.options.plugins.tooltip.enabled).toBe(true);

    // touchcancel：清除聯動狀態
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 120, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchcancel', []);
    expect(onClearLinkedCharts).toHaveBeenCalledTimes(4); // tap + pinch + pan start + touchcancel
    expect(onPanComplete).toHaveBeenCalledTimes(1);
  });


  it('樂活通道作為拖曳起點時，按 plotArea 寬度比例代理給五線譜主圖，自己不執行 pan', () => {
    const bandChart = createMockChart();
    const mainChart = createMockChart();
    charts.push(bandChart, mainChart);
    bandChart.chartArea = { left: 50, right: 250, top: 0, bottom: 180 };
    mainChart.chartArea = { left: 10, right: 290, top: 0, bottom: 180 };
    const bandRef = { current: bandChart };
    const onPanComplete = jest.fn();
    const onAfterPanFrame = jest.fn();

    render(
      <Harness
        chartRef={bandRef}
        options={{
          getPanTarget: () => mainChart,
          onPanComplete,
          onAfterPanFrame,
          allowPinch: false
        }}
      />
    );

    dispatchTouch(bandChart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(bandChart.canvas, 'touchmove', [{ clientX: 130, clientY: 100 }]);
    dispatchTouch(bandChart.canvas, 'touchend', []);

    expect(mapPanDeltaBetweenCharts(-20, bandChart, mainChart)).toBe(-28);
    expect(mainChart.pan).toHaveBeenCalledWith({ x: -28, y: 0 }, undefined, 'none');
    expect(bandChart.pan).not.toHaveBeenCalled();
    expect(onAfterPanFrame).toHaveBeenCalledWith(mainChart);
    expect(onPanComplete).toHaveBeenCalledWith(mainChart);
  });


  it('代理 pan 會先把 CSS clientX 位移換成來源圖的邏輯座標，再按 plotArea 比例換算主圖座標', () => {
    const sourceChart = createMockChart();
    const targetChart = createMockChart();
    sourceChart.width = 300;
    targetChart.width = 300;
    sourceChart.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 200 });
    targetChart.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
    sourceChart.chartArea = { left: 50, right: 250, top: 0, bottom: 180 };
    targetChart.chartArea = { left: 10, right: 290, top: 0, bottom: 180 };

    expect(mapPanDeltaBetweenCharts(-20, sourceChart, targetChart)).toBe(-14);
    // 主圖自己作為 pan owner 時也要將 client CSS px 換成 Chart.js 邏輯 px。
    expect(mapPanDeltaBetweenCharts(-20, sourceChart, sourceChart)).toBe(-10);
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

  it('單指平移途中補第二指會立即 flush onPanComplete，避免主附圖 X 軸不同步', () => {
    const chart = createMockChart();
    charts.push(chart);
    const chartRef = { current: chart };
    const onPanComplete = jest.fn();

    render(<Harness chartRef={chartRef} options={{ onPanComplete }} />);

    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    dispatchTouch(chart.canvas, 'touchmove', [{ clientX: 120, clientY: 100 }]);
    expect(chart.pan).toHaveBeenCalledWith({ x: -30, y: 0 }, undefined, 'none');

    // 未放開直接補上第二指
    dispatchTouch(chart.canvas, 'touchstart', [
      { clientX: 120, clientY: 100 },
      { clientX: 200, clientY: 100 }
    ]);
    expect(onPanComplete).toHaveBeenCalledTimes(1);
    expect(onPanComplete).toHaveBeenCalledWith(chart);

    // 全部離場不應重複觸發
    dispatchTouch(chart.canvas, 'touchend', []);
    expect(onPanComplete).toHaveBeenCalledTimes(1);
  });

  it('follower 的 tooltip.enabled=false 在 tap、pinch 與 touchcancel 後都不會被覆寫為 true', () => {
    const band = createMockChart();
    charts.push(band);
    band.options.plugins.tooltip.enabled = false;
    const bandRef = { current: band };

    render(
      <Harness
        chartRef={bandRef}
        options={{
          getPanTarget: () => null,
          allowPinch: false
        }}
      />
    );

    dispatchTouch(band.canvas, 'touchstart', [{ clientX: 100, clientY: 80 }]);
    dispatchTouch(band.canvas, 'touchend', []);
    expect(band.options.plugins.tooltip.enabled).toBe(false);

    dispatchTouch(band.canvas, 'touchstart', [
      { clientX: 80, clientY: 80 },
      { clientX: 160, clientY: 80 }
    ]);
    dispatchTouch(band.canvas, 'touchend', []);
    expect(band.options.plugins.tooltip.enabled).toBe(false);

    dispatchTouch(band.canvas, 'touchstart', [{ clientX: 100, clientY: 80 }]);
    dispatchTouch(band.canvas, 'touchcancel', []);
    expect(band.options.plugins.tooltip.enabled).toBe(false);
  });

  it('長壓選點改依 X scale 時間值找最近有效資料，不依賴 dataset label 字串或 50px 門檻', () => {
    const chart = createMockChart();
    charts.push(chart);
    chart.chartArea = { left: 0, right: 300, top: 0, bottom: 200 };
    chart.data = {
      labels: ['2026-03-06', '2026-03-13', '2026-03-20'],
      datasets: [
        { label: '週通道上緣', data: [110, 112, 115] },
        { label: '週收盤', data: [100, 104, 108] }
      ]
    };
    const t0 = new Date(2026, 2, 6).getTime();
    const t2 = new Date(2026, 2, 20).getTime();
    chart.scales = {
      x: {
        parse: (label) => {
          const [y, m, d] = label.split('-').map(Number);
          return new Date(y, m - 1, d).getTime();
        },
        getValueForPixel: (px) => t0 + ((px / 300) * (t2 - t0))
      }
    };
    chart.getDatasetMeta = jest.fn(() => ({
      data: [
        { x: 0, y: 120 },
        { x: 150, y: 100 },
        { x: 300, y: 80 }
      ]
    }));

    const chartRef = { current: chart };
    render(<Harness chartRef={chartRef} />);

    // 觸控於 x=210（距 index 1 為 60px、距 index 2 為 90px，舊版 50px 門檻會失敗）
    dispatchTouch(chart.canvas, 'touchstart', [{ clientX: 210, clientY: 100 }]);
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(chart.setActiveElements).toHaveBeenCalledWith([
      { datasetIndex: 0, index: 1 },
      { datasetIndex: 1, index: 1 }
    ]);
  });

  it('canvasReadyKey 變動時立即對新 canvas 重新綁定，不須等待 500ms 輪詢', () => {
    const chart1 = createMockChart();
    const chart2 = createMockChart();
    charts.push(chart1, chart2);
    const chartRef = { current: chart1 };

    const { rerender } = render(<Harness chartRef={chartRef} options={{ canvasReadyKey: 1 }} />);

    chartRef.current = chart2;
    rerender(<Harness chartRef={chartRef} options={{ canvasReadyKey: 2 }} />);

    const ev = dispatchTouch(chart2.canvas, 'touchstart', [{ clientX: 150, clientY: 100 }]);
    expect(ev.defaultPrevented).toBe(true);
  });
});
