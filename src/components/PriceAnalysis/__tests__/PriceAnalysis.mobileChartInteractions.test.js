import React from 'react';
import { render, waitFor } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import PriceAnalysisChartWorkspace from '../PriceAnalysisChartWorkspace';
import ULBandChart from '../../ULBandChart/ULBandChart';

const capturedTouchHandlerCalls = [];
const capturedLineOptions = [];

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k) => k, i18n: { language: 'zh-TW' } })
}));

jest.mock('react-responsive', () => ({
  useMediaQuery: jest.fn(() => true)
}));

jest.mock('../../Auth/useAuth', () => ({
  useAuth: () => ({ user: { plan: 'pro' }, loading: false })
}));

jest.mock('../../Common/Dialog/useDialog', () => ({
  useDialog: () => ({ openDialog: jest.fn() })
}));

jest.mock('../../../hooks/useDeferredFeature', () => ({
  useDeferredFeature: () => true
}));

jest.mock('../../../utils/chartZoomRegistry', () => ({
  ensureChartZoomRegistered: jest.fn()
}));

jest.mock('../../../utils/chartAnnotationRegistry', () => ({
  ensureChartAnnotationRegistered: jest.fn()
}));

jest.mock('../../ULBandChart/useMobileTouchHandler', () => ({
  useMobileTouchHandler: (...args) => {
    capturedTouchHandlerCalls.push(args);
    return null;
  }
}));

jest.mock('react-chartjs-2', () => {
  const ReactLib = require('react');
  return {
    Line: ReactLib.forwardRef(({ options }, ref) => {
      capturedLineOptions.push(options);
      ReactLib.useEffect(() => {
        if (typeof ref === 'function') {
          ref(null);
        }
      }, [ref]);
      return <div data-testid="mock-line" />;
    }),
    Chart: ReactLib.forwardRef((props, ref) => <div data-testid="mock-chart" />)
  };
});

describe('PriceAnalysis 手機版圖表同步與右緣價格標籤回歸', () => {
  beforeEach(() => {
    capturedTouchHandlerCalls.length = 0;
    capturedLineOptions.length = 0;
  });

  it('PriceAnalysisChartWorkspace 會將 onAfterZoom 與 onClearLinkedCharts 傳入 useMobileTouchHandler', async () => {
    const onAfterZoom = jest.fn();
    const chartRef = { current: null };
    const ulbandChartRef = { current: null };
    const chartCardRef = { current: null };

    render(
      <PriceAnalysisChartWorkspace
        isMobile
        loading={false}
        isPending={false}
        chartRef={chartRef}
        ulbandChartRef={ulbandChartRef}
        chartCardRef={chartCardRef}
        chartData={{
          labels: ['2026-03-19', '2026-03-20'],
          datasets: [{ label: '價格', data: [100, 105] }],
          timeUnit: 'day'
        }}
        indicatorRanges={null}
        localizedChartData={null}
        lineChartOptions={{}}
        sharedPriceRange={null}
        ulbandData={{
          dates: ['2026-03-19', '2026-03-20'],
          prices: [100, 105],
          upperBand: [110, 112],
          ma20: [98, 100],
          lowerBand: [90, 92]
        }}
        bandXRange={null}
        onAfterZoom={onAfterZoom}
        onMainChartReady={jest.fn()}
        displayedStockCode="AAPL"
        analysisResult={{ price: 105, sentimentKey: null, sentimentValue: null }}
        displayedHorizonKey="long"
        analysisSentimentText={null}
        getSentimentSuffix={() => ''}
        combinedStateKey={null}
        signalLadder={null}
        formatPrice={(v) => String(v)}
        onAddToWatchlist={jest.fn()}
        isOpeningAddToWatchlist={false}
        t={(k) => k}
      />
    );

    await waitFor(() => {
      const mainCall = capturedTouchHandlerCalls.find(
        ([refArg, isMobileArg, enabledArg]) => refArg === chartRef && isMobileArg === true && enabledArg === true
      );
      expect(mainCall).toBeDefined();
    });

    // 呼叫 onPanComplete 應直接觸發 syncBandRange (onAfterZoom)
    const mainCall = capturedTouchHandlerCalls.find(
      ([refArg, isMobileArg, enabledArg]) => refArg === chartRef && isMobileArg === true && enabledArg === true
    );
    expect(mainCall[3]).toEqual(
      expect.objectContaining({
        getPanTarget: expect.any(Function),
        onAfterPanFrame: expect.any(Function),
        onPanComplete: expect.any(Function),
        onClearLinkedCharts: expect.any(Function),
        onSyncLinkedCharts: expect.any(Function),
        allowPinch: true
      })
    );
    expect(mainCall[3].getPanTarget()).toBe(chartRef.current);

    const bandCall = capturedTouchHandlerCalls.find(
      ([refArg, isMobileArg, enabledArg]) => refArg === ulbandChartRef && isMobileArg === true && enabledArg === true
    );
    expect(bandCall).toBeDefined();
    expect(bandCall[3]).toEqual(
      expect.objectContaining({
        getPanTarget: expect.any(Function),
        onAfterPanFrame: expect.any(Function),
        onPanComplete: expect.any(Function),
        allowPinch: false
      })
    );
    expect(bandCall[3].getPanTarget()).toBe(chartRef.current);

    // 技術指標不應啟用 useMobileTouchHandler（僅 main 與 band 為 enabled=true）
    const enabledHandlerRefs = new Set(
      capturedTouchHandlerCalls
        .filter(([, , enabledArg]) => enabledArg === true)
        .map(([refArg]) => refArg)
    );
    expect(enabledHandlerRefs.size).toBe(2);
    expect(enabledHandlerRefs.has(chartRef)).toBe(true);
    expect(enabledHandlerRefs.has(ulbandChartRef)).toBe(true);

    // 驗證拖曳中 onAfterPanFrame 以 rAF 合併同步附圖 X 軸，手勢結束才 commit 一次 onAfterZoom
    const bandCanvas = document.createElement('canvas');
    document.body.appendChild(bandCanvas);
    const mockMain = { scales: { x: { min: 1000, max: 5000 } } };
    const mockBand = {
      canvas: bandCanvas,
      options: { scales: { x: { min: 0, max: 10000 } } },
      update: jest.fn()
    };
    chartRef.current = mockMain;
    ulbandChartRef.current = mockBand;
    expect(bandCall[3].getPanTarget()).toBe(mockMain);

    const rafCallbacks = [];
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    window.requestAnimationFrame = jest.fn((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    window.cancelAnimationFrame = jest.fn();

    try {
      bandCall[3].onAfterPanFrame();
      bandCall[3].onAfterPanFrame();
      expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
      expect(onAfterZoom).not.toHaveBeenCalled();

      rafCallbacks.shift()();
      expect(mockBand.options.scales.x).toEqual({ min: 1000, max: 5000 });
      expect(mockBand.update).toHaveBeenCalledWith('none');
      expect(onAfterZoom).not.toHaveBeenCalled();

      // 代理 callback 最終仍執行 Workspace 的既有 onAfterZoom／band range sync。
      bandCall[3].onPanComplete();
      expect(onAfterZoom).toHaveBeenCalledTimes(1);
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
      bandCanvas.remove();
    }
  });

  it('保留 ULBandChart follower 手機版自適應右緣價格標籤修正（僅顯示 label-2 且 xAdjust 為 -6）', () => {
    const { useMediaQuery } = require('react-responsive');
    useMediaQuery.mockReturnValue(true);

    render(
      <ULBandChart
        follower
        data={{
          dates: ['2026-03-19', '2026-03-20'],
          prices: [100, 105],
          upperBand: [110, 112],
          ma20: [98, 100],
          lowerBand: [90, 92]
        }}
      />
    );

    const mobileOptions = capturedLineOptions[capturedLineOptions.length - 1];
    const mobileAnnotations = mobileOptions.plugins.annotation.annotations;
    expect(mobileOptions.events).toEqual(['mousemove', 'mouseout']);
    expect(Object.keys(mobileAnnotations)).toEqual(['line-2', 'label-2']);
    expect(mobileAnnotations['label-2']).toEqual(
      expect.objectContaining({
        adjustScaleRange: false,
        position: { x: 'end', y: 'center' },
        xAdjust: -6
      })
    );

    // 桌機版 follower 保持 xAdjust: -76，且維持 Chart.js 預設 events
    useMediaQuery.mockReturnValue(false);
    render(
      <ULBandChart
        follower
        data={{
          dates: ['2026-03-19', '2026-03-20'],
          prices: [100, 105],
          upperBand: [110, 112],
          ma20: [98, 100],
          lowerBand: [90, 92]
        }}
      />
    );
    const desktopOptions = capturedLineOptions[capturedLineOptions.length - 1];
    expect(desktopOptions.events).toBeUndefined();
    expect(desktopOptions.plugins.annotation.annotations['label-2'].xAdjust).toBe(-76);
  });

  it('保留 PriceAnalysis 主圖手機版自適應右緣價格標籤修正（僅保留價格標籤且 xAdjust 為 -6 / 桌機 -76）', () => {
    const source = fs.readFileSync(path.join(__dirname, '../PriceAnalysis.js'), 'utf8');
    expect(source).toContain('if (isMobile && index !== 0) return;');
    expect(source).toContain('xAdjust: index === 0 ? (isMobile ? -6 : -76) : -26');
  });
});
