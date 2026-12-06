import React from 'react';
import { render, act } from '@testing-library/react';
import {
  clearLinkedCharts,
  createLinkedChartsScheduler,
  findNearestDataIndexByTime,
  linkCharts,
  parseLabelTime,
  syncLinkedChartsAtClientX
} from '../linkedCrosshair';
import { useMobileTouchHandler } from '../../components/ULBandChart/useMobileTouchHandler';

// 圖表面板未來會往下加（更多市場情緒資訊），所以連動不能寫死兩張。
// 這裡用假的 chart 物件驗證：任一張圖的游標事件都會傳到「其他所有」圖上。
function makeChart(labels) {
  const listeners = {};
  const canvas = {
    ownerDocument: { contains: () => true },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 100 }),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => {
      listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
    }
  };

  return {
    canvas,
    listeners,
    chartArea: { left: 0, right: 200, top: 0, bottom: 100 },
    data: { labels, datasets: [{}] },
    scales: {
      x: {
        getValueForPixel: (px) => px * 1000,
        getPixelForValue: (value) => value / 1000
      }
    },
    setActiveElements: jest.fn(),
    tooltip: { setActiveElements: jest.fn() },
    render: jest.fn(),
    $crosshairX: null
  };
}

const fire = (chart, type, clientX) => {
  chart.listeners[type].forEach((fn) => fn({ clientX, clientY: 10 }));
};

describe('linkCharts', () => {
  it('三張圖時，來源圖的游標會同步到另外兩張', () => {
    const charts = [
      makeChart(['2026-03-20']),
      makeChart(['2026-03-20']),
      makeChart(['2026-03-20'])
    ];
    const unlink = linkCharts(() => charts);

    fire(charts[0], 'mousemove', 40);

    expect(charts[0].$crosshairX).toBe(40);
    expect(charts[1].$crosshairX).toBe(40);
    expect(charts[2].$crosshairX).toBe(40);
    expect(charts[1].tooltip.setActiveElements).toHaveBeenCalled();
    expect(charts[2].tooltip.setActiveElements).toHaveBeenCalled();

    unlink();
  });

  it('中間那張圖也能當來源，往上下兩邊同步', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    const unlink = linkCharts(() => charts);

    fire(charts[1], 'mousemove', 80);

    expect(charts[0].$crosshairX).toBe(80);
    expect(charts[2].$crosshairX).toBe(80);

    unlink();
  });

  it('游標離開時所有圖一起清掉標線', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    const unlink = linkCharts(() => charts);

    fire(charts[0], 'mousemove', 40);
    charts[0].listeners.mouseleave.forEach((fn) => fn());

    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[1].$crosshairX).toBeNull();

    unlink();
  });

  it('解除綁定後不再留下監聽器', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    const unlink = linkCharts(() => charts);

    unlink();

    charts.forEach((chart) => {
      expect(chart.listeners.mousemove).toHaveLength(0);
      expect(chart.listeners.mouseleave).toHaveLength(0);
      expect(chart.listeners.touchend).toHaveLength(0);
      expect(chart.listeners.touchcancel).toHaveLength(0);
    });
  });

  it('touchend 若標記保留或已被 preventDefault，則保留整組聯動標線與 tooltip；一般 touchend 與 touchcancel 會清除', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    const unlink = linkCharts(() => charts);

    fire(charts[0], 'touchstart', 50);
    expect(charts[0].$crosshairX).toBe(50);
    expect(charts[1].$crosshairX).toBe(50);

    charts[0].$preserveTooltipOnTouchEnd = true;
    charts[0].listeners.touchend.forEach((fn) => fn({ defaultPrevented: false }));
    expect(charts[0].$crosshairX).toBe(50);
    expect(charts[1].$crosshairX).toBe(50);

    charts[0].$preserveTooltipOnTouchEnd = false;
    charts[0].listeners.touchend.forEach((fn) => fn({ defaultPrevented: true }));
    expect(charts[0].$crosshairX).toBe(50);
    expect(charts[1].$crosshairX).toBe(50);

    // 一般 touchend 清除
    charts[0].listeners.touchend.forEach((fn) => fn({ defaultPrevented: false }));
    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[1].$crosshairX).toBeNull();

    // touchcancel 清除
    fire(charts[0], 'touchstart', 60);
    charts[0].$preserveTooltipOnTouchEnd = true;
    charts[0].listeners.touchcancel.forEach((fn) => fn());
    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[1].$crosshairX).toBeNull();
    expect(charts[0].$preserveTooltipOnTouchEnd).toBe(false);

    unlink();
  });

  it('clearLinkedCharts 與 scheduler.clear() 可一次清除整組聯動圖表', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    charts[0].$crosshairX = 40;
    charts[0].$preserveTooltipOnTouchEnd = true;
    charts[1].$crosshairX = 40;

    clearLinkedCharts(charts);

    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[0].$preserveTooltipOnTouchEnd).toBe(false);
    expect(charts[1].$crosshairX).toBeNull();
  });

  it('多指觸控（pinch）時只清除既有聯動狀態一次，不在縮放期間重建標線或 tooltip', () => {
    const charts = [makeChart(['2026-03-20']), makeChart(['2026-03-20'])];
    const unlink = linkCharts(() => charts);

    fire(charts[0], 'touchstart', 50);
    expect(charts[0].$crosshairX).toBe(50);
    expect(charts[1].$crosshairX).toBe(50);
    charts[0].render.mockClear();
    charts[1].render.mockClear();
    charts[1].tooltip.setActiveElements.mockClear();

    const multiTouchEvent = {
      touches: [
        { clientX: 50, clientY: 10 },
        { clientX: 120, clientY: 10 }
      ]
    };

    // 第二指按下：清一次
    charts[0].listeners.touchstart.forEach((fn) => fn(multiTouchEvent));
    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[1].$crosshairX).toBeNull();
    expect(charts[0].render).toHaveBeenCalledTimes(1);
    expect(charts[1].render).toHaveBeenCalledTimes(1);

    // 後續雙指移動：不再重建標線，也不重複清除／重畫
    charts[0].listeners.touchmove.forEach((fn) => fn(multiTouchEvent));
    charts[0].listeners.touchmove.forEach((fn) => fn(multiTouchEvent));
    expect(charts[0].$crosshairX).toBeNull();
    expect(charts[1].$crosshairX).toBeNull();
    expect(charts[0].render).toHaveBeenCalledTimes(1);
    expect(charts[1].render).toHaveBeenCalledTimes(1);
    expect(charts[1].tooltip.setActiveElements).toHaveBeenCalledTimes(1); // 僅那一次 clearChart([], ...)

    unlink();
  });

  it('與 useMobileTouchHandler 共掛同一 DOM canvas 時，長壓放開保留整組 tooltip，開始平移僅清除一次', () => {
    jest.useFakeTimers();
    const makeDomChart = () => {
      const container = document.createElement('div');
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      document.body.appendChild(container);
      container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
      return {
        canvas,
        container,
        chartArea: { left: 0, right: 200, top: 0, bottom: 100 },
        data: { labels: ['2026-03-20'], datasets: [{ label: '價格', data: [100] }] },
        options: { plugins: { tooltip: { enabled: true } } },
        scales: {
          x: {
            getValueForPixel: () => new Date('2026-03-20').getTime(),
            getPixelForValue: () => 100
          }
        },
        getDatasetMeta: () => ({ data: [{ x: 100, y: 50 }] }),
        setActiveElements: jest.fn(),
        tooltip: { setActiveElements: jest.fn() },
        update: jest.fn(),
        render: jest.fn(),
        pan: jest.fn(),
        $crosshairX: null
      };
    };

    const main = makeDomChart();
    const band = makeDomChart();
    const indicator = makeDomChart();
    const all = [main, band, indicator];
    const scheduler = createLinkedChartsScheduler(() => all, {
      requestFrame: (cb) => { cb(); return 1; },
      cancelFrame: jest.fn(),
      enableTouchListeners: false
    });
    scheduler.schedule();

    const dispatchTouch = (type, touches) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'touches', { value: touches });
      main.canvas.dispatchEvent(ev);
    };

    const Harness = () => {
      useMobileTouchHandler({ current: main }, true, true, {
        onClearLinkedCharts: () => scheduler.clear(),
        onSyncLinkedCharts: (source, clientX) => scheduler.syncAtClientX(source, clientX)
      });
      return null;
    };
    const { unmount } = render(<Harness />);

    try {
      // 按下但未滿 500ms：不應預先觸發任何聯動標線或附圖 tooltip
      dispatchTouch('touchstart', [{ clientX: 100, clientY: 50 }]);
      expect(main.$crosshairX).toBeNull();
      expect(band.$crosshairX).toBeNull();
      expect(indicator.$crosshairX).toBeNull();
      expect(band.render).not.toHaveBeenCalled();

      // 滿 500ms 長壓並放開：三張圖都顯示並保留標線與 tooltip
      act(() => {
        jest.advanceTimersByTime(500);
      });
      main.setActiveElements.mockClear();
      band.setActiveElements.mockClear();
      indicator.setActiveElements.mockClear();

      dispatchTouch('touchend', []);
      expect(main.$crosshairX).toBe(100);
      expect(band.$crosshairX).toBe(100);
      expect(indicator.$crosshairX).toBe(100);
      expect(main.setActiveElements).not.toHaveBeenCalledWith([]);
      expect(band.setActiveElements).not.toHaveBeenCalledWith([]);
      expect(indicator.setActiveElements).not.toHaveBeenCalledWith([]);

      // 開始單指平移：只在平移啟動時清除整組聯動圖表一次，後續 move 不重畫附圖
      dispatchTouch('touchstart', [{ clientX: 100, clientY: 50 }]);
      band.render.mockClear();
      indicator.render.mockClear();

      dispatchTouch('touchmove', [{ clientX: 80, clientY: 50 }]);
      dispatchTouch('touchmove', [{ clientX: 60, clientY: 50 }]);
      expect(main.$crosshairX).toBeNull();
      expect(band.$crosshairX).toBeNull();
      expect(indicator.$crosshairX).toBeNull();
      expect(band.render).toHaveBeenCalledTimes(1);
      expect(indicator.render).toHaveBeenCalledTimes(1);

      // 再次長壓後直接雙指縮放：清除聯動標線且雙指移動期間不再重建
      dispatchTouch('touchend', []);
      dispatchTouch('touchstart', [{ clientX: 100, clientY: 50 }]);
      act(() => {
        jest.advanceTimersByTime(500);
      });
      dispatchTouch('touchend', []);
      expect(band.$crosshairX).toBe(100);

      dispatchTouch('touchstart', [
        { clientX: 80, clientY: 50 },
        { clientX: 140, clientY: 50 }
      ]);
      dispatchTouch('touchmove', [
        { clientX: 70, clientY: 50 },
        { clientX: 150, clientY: 50 }
      ]);
      expect(main.$crosshairX).toBeNull();
      expect(band.$crosshairX).toBeNull();
      expect(indicator.$crosshairX).toBeNull();
    } finally {
      unmount();
      scheduler.destroy();
      all.forEach((c) => c.container.remove());
      jest.useRealTimers();
    }
  });

  it('enableTouchListeners=false 時只記錄 touchstart/end/cancel，並抑制 touchend 後的合成 mousemove，同時保留桌機 mousemove', () => {
    jest.useFakeTimers();
    const main = makeChart(['2026-03-20']);
    const band = makeChart(['2026-03-20']);
    const indicator = makeChart(['2026-03-20']);
    const unlink = linkCharts(() => [main, band, indicator], { enableTouchListeners: false });

    expect(indicator.listeners.touchmove || []).toHaveLength(0);
    expect(indicator.listeners.touchend || []).toHaveLength(1);
    expect(indicator.listeners.touchcancel || []).toHaveLength(1);

    // 模擬桌機純 mousemove（無觸控前置）：正常聯動
    fire(main, 'mousemove', 75);
    expect(main.$crosshairX).toBe(75);
    expect(band.$crosshairX).toBe(75);
    expect(indicator.$crosshairX).toBe(75);
    clearLinkedCharts([main, band, indicator]);

    // 模擬行動裝置輕觸被動 indicator 後瀏覽器補發合成 mousemove：應被抑制不開聯動標線
    indicator.listeners.touchstart.forEach((fn) => fn({ touches: [{ clientX: 80, clientY: 20 }] }));
    jest.advanceTimersByTime(1000); // 長按超過原先 guard 視窗
    indicator.listeners.touchend.forEach((fn) => fn({ touches: [] })); // touchend 後重新啟動 guard
    fire(indicator, 'mousemove', 80);
    expect(main.$crosshairX).toBeNull();
    expect(band.$crosshairX).toBeNull();
    expect(indicator.$crosshairX).toBeNull();

    unlink();
    expect(indicator.listeners.touchstart).toHaveLength(0);
    expect(indicator.listeners.touchend).toHaveLength(0);
    expect(indicator.listeners.touchcancel).toHaveLength(0);
    jest.useRealTimers();
  });


  it('clientX 會依 canvas CSS 寬度換算成 Chart.js 邏輯座標', () => {
    const source = makeChart(['2026-03-20']);
    const target = makeChart(['2026-03-20']);
    source.width = 200;
    source.canvas.width = 200;
    source.canvas.getBoundingClientRect = () => ({ left: 20, top: 0, width: 400, height: 100 });
    source.chartArea = { left: 0, right: 200, top: 0, bottom: 100 };
    source.scales.x.getValueForPixel = (px) => px;
    target.scales.x.getPixelForValue = (value) => value;

    const synced = syncLinkedChartsAtClientX([source, target], source, 120, { includeSource: true });

    expect(synced).toBe(true);
    expect(source.$crosshairX).toBe(50);
    expect(target.$crosshairX).toBe(50);
  });

  it('台北 UTC+8 本地時間下日線主圖與週線通道圖依日期對齊且不偏移 1 天', () => {
    const parseTaipeiMidnight = (dateStr) => new Date(`${dateStr}T00:00:00+08:00`).getTime();
    const dailyLabels = ['2026-03-18', '2026-03-19', '2026-03-20', '2026-03-23'];
    const weeklyLabels = ['2026-03-13', '2026-03-20', '2026-03-27'];
    const minTime = parseTaipeiMidnight('2026-03-13');
    const maxTime = parseTaipeiMidnight('2026-03-27');

    const makeTimeChart = (labels, values, area) => ({
      canvas: {
        ownerDocument: { contains: () => true },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: area.right + 20, height: 100 }),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn()
      },
      chartArea: area,
      data: { labels, datasets: [{ data: values }] },
      scales: {
        x: {
          parse: parseTaipeiMidnight,
          getValueForPixel: (px) => minTime + ((px - area.left) / (area.right - area.left)) * (maxTime - minTime),
          getPixelForValue: (time) => area.left + ((time - minTime) / (maxTime - minTime)) * (area.right - area.left)
        }
      },
      setActiveElements: jest.fn(),
      tooltip: { setActiveElements: jest.fn() },
      render: jest.fn(),
      $crosshairX: null
    });

    const main = makeTimeChart(dailyLabels, [100, 102, 105, 108], { left: 20, right: 300, top: 0, bottom: 100 });
    const band = makeTimeChart(weeklyLabels, [98, 105, 112], { left: 10, right: 210, top: 0, bottom: 100 });
    const indicator = makeTimeChart(dailyLabels, [50, 55, 60, 62], { left: 15, right: 255, top: 0, bottom: 100 });

    // 2026-03-19 22:00+08:00（僅比 3/19 00:00 晚 22h、距 3/20 00:00 差 2h；若誤用 UTC 午夜 3/20 08:00 會偏移）
    const targetTime = new Date('2026-03-20T01:00:00+08:00').getTime();
    expect(parseLabelTime(main, '2026-03-20')).toBe(parseTaipeiMidnight('2026-03-20'));
    expect(findNearestDataIndexByTime(main, targetTime)).toBe(2); // 2026-03-20
    expect(findNearestDataIndexByTime(band, targetTime)).toBe(1); // 2026-03-20 (週線非 index 2)

    const bandPxForMar20 = band.scales.x.getPixelForValue(targetTime);
    const synced = syncLinkedChartsAtClientX([main, band, indicator], band, bandPxForMar20, { includeSource: true });
    expect(synced).toBe(true);

    // band(index 1 = 2026-03-20) 同步到 daily main(index 2 = 2026-03-20) 與 indicator(index 2 = 2026-03-20)
    expect(band.setActiveElements).toHaveBeenCalledWith([{ datasetIndex: 0, index: 1 }]);
    expect(main.setActiveElements).toHaveBeenCalledWith([{ datasetIndex: 0, index: 2 }]);
    expect(indicator.setActiveElements).toHaveBeenCalledWith([{ datasetIndex: 0, index: 2 }]);
  });

  it('主圖與通道圖皆為手機手勢來源時：單指輕觸皆無 tooltip、通道拖曳代理主圖換算 pan、任一圖長壓同步三圖並保留', () => {
    jest.useFakeTimers();
    const parseTaipeiMidnight = (dateStr) => new Date(`${dateStr}T00:00:00+08:00`).getTime();
    const minTime = parseTaipeiMidnight('2026-03-13');
    const maxTime = parseTaipeiMidnight('2026-03-27');

    const makeDomChart = ({ labels, values, area, rectLeft = 0, tooltipEnabled = true }) => {
      const container = document.createElement('div');
      const canvas = document.createElement('canvas');
      container.appendChild(canvas);
      document.body.appendChild(container);
      container.getBoundingClientRect = () => ({ left: rectLeft, top: 0, width: area.right + 20, height: 100 });
      canvas.getBoundingClientRect = () => ({ left: rectLeft, top: 0, width: area.right + 20, height: 100 });
      return {
        canvas,
        container,
        chartArea: area,
        data: { labels, datasets: [{ label: '數列', data: values }] },
        options: { plugins: { tooltip: { enabled: tooltipEnabled } } },
        scales: {
          x: {
            parse: parseTaipeiMidnight,
            getValueForPixel: (px) => minTime + ((px - area.left) / (area.right - area.left)) * (maxTime - minTime),
            getPixelForValue: (time) => area.left + ((time - minTime) / (maxTime - minTime)) * (area.right - area.left)
          }
        },
        setActiveElements: jest.fn(),
        tooltip: { setActiveElements: jest.fn() },
        update: jest.fn(),
        render: jest.fn(),
        pan: jest.fn(),
        $crosshairX: null
      };
    };

    const main = makeDomChart({
      labels: ['2026-03-13', '2026-03-19', '2026-03-20', '2026-03-27'],
      values: [100, 104, 105, 110],
      area: { left: 20, right: 320, top: 0, bottom: 100 }, // width 300
      rectLeft: 10,
      tooltipEnabled: true
    });
    const band = makeDomChart({
      labels: ['2026-03-13', '2026-03-20', '2026-03-27'],
      values: [100, 105, 110],
      area: { left: 10, right: 210, top: 0, bottom: 100 }, // width 200
      rectLeft: 10,
      tooltipEnabled: false
    });
    const indicator = makeDomChart({
      labels: ['2026-03-13', '2026-03-19', '2026-03-20', '2026-03-27'],
      values: [40, 50, 55, 65],
      area: { left: 10, right: 210, top: 0, bottom: 100 },
      rectLeft: 10,
      tooltipEnabled: true
    });
    const all = [main, band, indicator];

    const scheduler = createLinkedChartsScheduler(() => all, {
      requestFrame: (cb) => { cb(); return 1; },
      cancelFrame: jest.fn(),
      enableTouchListeners: false
    });
    scheduler.schedule();

    const onPanComplete = jest.fn();
    const onAfterPanFrame = jest.fn();

    const dispatchTouch = (canvas, type, touches) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'touches', { value: touches });
      canvas.dispatchEvent(ev);
      return ev;
    };

    const Harness = () => {
      useMobileTouchHandler({ current: main }, true, true, {
        getPanTarget: () => main,
        onAfterPanFrame,
        onPanComplete,
        onClearLinkedCharts: () => scheduler.clear(),
        onSyncLinkedCharts: (source, clientX) => scheduler.syncAtClientX(source, clientX, { includeSource: true }),
        allowPinch: true
      });
      useMobileTouchHandler({ current: band }, true, true, {
        getPanTarget: () => main,
        onAfterPanFrame,
        onPanComplete,
        onClearLinkedCharts: () => scheduler.clear(),
        onSyncLinkedCharts: (source, clientX) => scheduler.syncAtClientX(source, clientX, { includeSource: true }),
        allowPinch: false
      });
      return null;
    };
    const { unmount } = render(<Harness />);

    try {
      // 1. 單指輕觸 band 與 main：都不留下 tooltip，也不開標線
      dispatchTouch(band.canvas, 'touchstart', [{ clientX: 120, clientY: 50 }]);
      dispatchTouch(band.canvas, 'touchend', []);
      expect(main.$crosshairX).toBeNull();
      expect(band.$crosshairX).toBeNull();
      expect(indicator.$crosshairX).toBeNull();
      expect(band.options.plugins.tooltip.enabled).toBe(false);

      // 2. 從 band 單指拖曳 -20px → 依寬度比例 300/200 換算為 -30px 代理給 main.pan
      dispatchTouch(band.canvas, 'touchstart', [{ clientX: 120, clientY: 50 }]);
      dispatchTouch(band.canvas, 'touchmove', [{ clientX: 100, clientY: 50 }]);
      dispatchTouch(band.canvas, 'touchend', []);
      expect(band.pan).not.toHaveBeenCalled();
      expect(main.pan).toHaveBeenCalledWith({ x: -30, y: 0 }, undefined, 'none');
      expect(onAfterPanFrame).toHaveBeenCalledWith(main);
      expect(onPanComplete).toHaveBeenCalledWith(main);

      // 3. 從 band 長壓 500ms（x 對應 2026-03-20 中點：rectLeft 10 + area.left 10 + width/2 100 = clientX 120）
      dispatchTouch(band.canvas, 'touchstart', [{ clientX: 120, clientY: 50 }]);
      act(() => {
        jest.advanceTimersByTime(500);
      });
      dispatchTouch(band.canvas, 'touchend', []);

      expect(band.$crosshairX).toBe(110);
      expect(main.$crosshairX).toBe(170);
      expect(indicator.$crosshairX).toBe(110);
      expect(band.setActiveElements).toHaveBeenLastCalledWith([{ datasetIndex: 0, index: 1 }]);
      expect(main.setActiveElements).toHaveBeenLastCalledWith([{ datasetIndex: 0, index: 2 }]);
      expect(indicator.setActiveElements).toHaveBeenLastCalledWith([{ datasetIndex: 0, index: 2 }]);
      expect(band.options.plugins.tooltip.enabled).toBe(false);

      // 4. 在主圖普通輕觸一次 → 清除先前於通道圖長壓保留的三圖 tooltip
      dispatchTouch(main.canvas, 'touchstart', [{ clientX: 180, clientY: 50 }]);
      dispatchTouch(main.canvas, 'touchend', []);
      expect(main.$crosshairX).toBeNull();
      expect(band.$crosshairX).toBeNull();
      expect(indicator.$crosshairX).toBeNull();
    } finally {
      unmount();
      scheduler.destroy();
      all.forEach((c) => c.container.remove());
      jest.useRealTimers();
    }
  });
});

describe('createLinkedChartsScheduler', () => {
  let nextFrameId;
  let pendingFrames;
  let requestFrame;
  let cancelFrame;

  beforeEach(() => {
    nextFrameId = 1;
    pendingFrames = new Map();
    requestFrame = jest.fn((callback) => {
      const id = nextFrameId++;
      pendingFrames.set(id, callback);
      return id;
    });
    cancelFrame = jest.fn((id) => pendingFrames.delete(id));
  });

  const flushFrame = (id) => {
    const callback = pendingFrames.get(id);
    pendingFrames.delete(id);
    callback?.();
  };

  it('coalesces ready notifications and rebinds when a lazy chart mounts later', () => {
    const main = makeChart(['2026-03-20']);
    const band = makeChart(['2026-03-20']);
    const charts = [main, band, null];
    const scheduler = createLinkedChartsScheduler(() => charts, { requestFrame, cancelFrame });

    scheduler.schedule();
    scheduler.schedule();
    scheduler.schedule();

    expect(requestFrame).toHaveBeenCalledTimes(1);
    flushFrame(1);
    expect(main.listeners.mousemove).toHaveLength(1);
    expect(band.listeners.mousemove).toHaveLength(1);

    // Simulate the technical-indicator chunk resolving after the first bind.
    const indicator = makeChart(['2026-03-20']);
    charts[2] = indicator;
    scheduler.schedule();
    scheduler.schedule();

    expect(requestFrame).toHaveBeenCalledTimes(2);
    flushFrame(2);

    // The previous canvas listeners are removed before all three are rebound.
    expect(main.listeners.mousemove).toHaveLength(1);
    expect(band.listeners.mousemove).toHaveLength(1);
    expect(indicator.listeners.mousemove).toHaveLength(1);
    // Rebinding without an active crosshair must not clear initial tooltips.
    expect(main.setActiveElements).not.toHaveBeenCalled();
    expect(main.tooltip.setActiveElements).not.toHaveBeenCalled();

    fire(indicator, 'mousemove', 65);
    expect(main.$crosshairX).toBe(65);
    expect(band.$crosshairX).toBe(65);
    expect(indicator.$crosshairX).toBe(65);

    scheduler.destroy();
    [main, band, indicator].forEach((chart) => {
      expect(chart.listeners.mousemove).toHaveLength(0);
      expect(chart.listeners.mouseleave).toHaveLength(0);
    });
  });

  it('cancels a pending frame and does not bind after destroy', () => {
    const chart = makeChart(['2026-03-20']);
    const scheduler = createLinkedChartsScheduler(() => [chart], { requestFrame, cancelFrame });

    scheduler.schedule();
    scheduler.destroy();

    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(pendingFrames.size).toBe(0);
    expect(chart.listeners.mousemove || []).toHaveLength(0);
  });
});
