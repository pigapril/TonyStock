import { useEffect, useRef } from 'react';
import { findNearestDataIndexByTime } from '../../utils/linkedCrosshair';

export function getChartPlotMetrics(chart) {
  const area = chart?.chartArea;
  const rect = chart?.canvas?.getBoundingClientRect?.();
  const logicalCanvasWidth = Number.isFinite(chart?.width) && chart.width > 0
    ? chart.width
    : rect?.width;
  const clientToChartScale = rect?.width > 0 && Number.isFinite(logicalCanvasWidth) && logicalCanvasWidth > 0
    ? logicalCanvasWidth / rect.width
    : 1;

  if (
    area
    && Number.isFinite(area.left)
    && Number.isFinite(area.right)
    && area.right > area.left
  ) {
    return {
      left: area.left,
      right: area.right,
      width: area.right - area.left,
      clientToChartScale
    };
  }

  if (rect && Number.isFinite(rect.width) && rect.width > 0) {
    return {
      left: 0,
      right: logicalCanvasWidth || rect.width,
      width: logicalCanvasWidth || rect.width,
      clientToChartScale
    };
  }

  return null;
}

/**
 * 將來源圖表上的水平觸控位移（clientX delta），依來源與目標圖表的 chartArea 寬度比例
 * 換算成目標圖表的 plotArea 位移，確保不同 Y 軸寬度／內距下跨圖平移仍 1:1 跟手。
 */
export function mapPanDeltaBetweenCharts(deltaX, sourceChart, targetChart) {
  if (!Number.isFinite(deltaX) || deltaX === 0) {
    return 0;
  }
  if (!sourceChart || !targetChart) {
    return deltaX;
  }

  const sourcePlot = getChartPlotMetrics(sourceChart);
  if (!sourcePlot) {
    return deltaX;
  }
  if (sourceChart === targetChart) {
    return deltaX * sourcePlot.clientToChartScale;
  }

  const targetPlot = getChartPlotMetrics(targetChart);
  if (!targetPlot) {
    return deltaX * sourcePlot.clientToChartScale;
  }

  return deltaX * sourcePlot.clientToChartScale * (targetPlot.width / sourcePlot.width);
}

/**
 * 自定義 Hook：處理手機版圖表的長壓顯示 tooltip 和平移功能
 *
 * 新方案：直接在 Canvas 上監聽事件，不使用透明層。
 * 支援 delegated-pan 模式（透過 getPanTarget 將平移代理給唯一 pan owner 主圖）。
 *
 * @param {Object} chartRef - 當前監聽圖表的 Chart.js ref
 * @param {boolean} isMobile - 是否為手機版
 * @param {boolean} enabled - 是否啟用此功能
 * @param {Object} [options] - 選填回呼設定
 * @param {Function} [options.getPanTarget] - 取得唯一執行 chart.pan() 的目標圖表（預設為自身）
 * @param {Function} [options.onAfterPanFrame] - 每次主圖 pan 之後通知（供 rAF 合併同步附圖）
 * @param {Function} [options.onPanComplete] - 單指平移結束時觸發
 * @param {Function} [options.onClearLinkedCharts] - 需清除整組聯動圖表標線／tooltip 時觸發
 * @param {Function} [options.onSyncLinkedCharts] - 長壓定位時同步整組聯動圖表標線／tooltip
 * @param {boolean} [options.allowPinch=true] - 雙指觸控時是否交由本圖表 pinch 並暫關 tooltip
 * @param {*} [options.canvasReadyKey] - 圖表掛載／重建序號，變動時立即嘗試綁定免等輪詢
 */
export const useMobileTouchHandler = (chartRef, isMobile, enabled = true, options = {}) => {
  const touchStateRef = useRef({
    longPressTimer: null,
    touchStartPos: null,
    lastTouchPos: null,
    isLongPress: false,
    isPanning: false,
    fingerCount: 0,
    savedTooltipEnabled: null
  });

  // 追蹤當前綁定的 Canvas 實例與其清理函式
  const currentCanvasRef = useRef(null);
  const cleanupCanvasRef = useRef(null);

  // 追蹤長壓指示器元素
  const indicatorRef = useRef(null);

  // 保存外部回呼與設定，避免參考變動造成重綁事件
  const getPanTargetRef = useRef(options?.getPanTarget);
  const onAfterPanFrameRef = useRef(options?.onAfterPanFrame);
  const onPanCompleteRef = useRef(options?.onPanComplete);
  const onClearLinkedChartsRef = useRef(options?.onClearLinkedCharts);
  const onSyncLinkedChartsRef = useRef(options?.onSyncLinkedCharts);
  const allowPinchRef = useRef(options?.allowPinch ?? true);

  getPanTargetRef.current = options?.getPanTarget;
  onAfterPanFrameRef.current = options?.onAfterPanFrame;
  onPanCompleteRef.current = options?.onPanComplete;
  onClearLinkedChartsRef.current = options?.onClearLinkedCharts;
  onSyncLinkedChartsRef.current = options?.onSyncLinkedCharts;
  allowPinchRef.current = options?.allowPinch ?? true;

  const canvasReadyKey = options?.canvasReadyKey;

  useEffect(() => {
    // 如果不啟用或不是手機版，清理可能殘留的綁定後直接返回
    if (!enabled || !isMobile) {
      if (cleanupCanvasRef.current) {
        cleanupCanvasRef.current();
        cleanupCanvasRef.current = null;
      }
      return;
    }

    // 延遲初始化，確保圖表已渲染
    // 使用重試機制，最多嘗試 3 次
    let retryCount = 0;
    const maxRetries = 3;
    let retryTimerId = null;

    const tryInitialize = () => {
      if (!chartRef.current) {
        retryCount++;
        if (retryCount < maxRetries) {
          // 重試，每次延遲增加
          retryTimerId = setTimeout(tryInitialize, 300 * retryCount);
        }
        return;
      }

      const chart = chartRef.current;
      const canvas = chart.canvas;

      if (!canvas) {
        console.error('Mobile touch handler: Canvas not found');
        return;
      }

      // 檢查是否是同一個 Canvas 實例
      if (currentCanvasRef.current === canvas) {
        // 已經綁定過了，不需要重複綁定
        return;
      }

      // 如果之前綁定過其他 Canvas，先用原監聽器參考完整清理
      if (cleanupCanvasRef.current) {
        cleanupCanvasRef.current();
        cleanupCanvasRef.current = null;
      }

      // 記錄當前 Canvas
      currentCanvasRef.current = canvas;

      const touchState = touchStateRef.current;

      // 創建長壓指示器元素
      const indicator = document.createElement('div');
      indicator.className = 'touch-long-press-indicator';
      indicatorRef.current = indicator;

      // 設置指示器樣式
      const indicatorStyles = `
        position: absolute;
        pointer-events: none;
        z-index: 1000;
        display: none;
        transform: translate(-50%, -50%);
        transition: all 0.1s ease-out;
        width: 20px;
        height: 20px;
        background: rgba(59, 130, 246, 0.3);
        border: 2px solid rgba(59, 130, 246, 0.6);
        border-radius: 50%;
      `;
      indicator.style.cssText = indicatorStyles;

      // 添加 CSS 動畫
      const styleSheet = document.createElement('style');
      styleSheet.textContent = `
        @keyframes touch-indicator-expand {
          0% {
            width: 20px;
            height: 20px;
            opacity: 0.6;
          }
          100% {
            width: 60px;
            height: 60px;
            opacity: 0.3;
          }
        }
        
        @keyframes touch-indicator-pulse {
          0%, 100% {
            transform: translate(-50%, -50%) scale(1);
          }
          50% {
            transform: translate(-50%, -50%) scale(1.1);
          }
        }
        
        .touch-long-press-indicator.expanding {
          animation: touch-indicator-expand 400ms ease-out forwards;
        }
        
        .touch-long-press-indicator.active {
          width: 60px;
          height: 60px;
          background: rgba(59, 130, 246, 0.2);
          border: 3px solid rgba(59, 130, 246, 0.8);
          animation: touch-indicator-pulse 1s ease-in-out infinite;
        }
      `;

      // 將樣式和指示器添加到頁面
      if (!document.getElementById('touch-indicator-styles')) {
        styleSheet.id = 'touch-indicator-styles';
        document.head.appendChild(styleSheet);
      }

      const chartContainer = canvas.parentElement;
      if (chartContainer) {
        chartContainer.style.position = 'relative'; // 確保容器是相對定位
        chartContainer.appendChild(indicator);
      }

      // 輔助函數：顯示指示器
      const showIndicator = (clientX, clientY) => {
        if (!chartContainer) return;
        const rect = chartContainer.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;

        indicator.style.display = 'block';
        indicator.style.left = `${x}px`;
        indicator.style.top = `${y}px`;
        indicator.classList.remove('active');
        indicator.classList.add('expanding');
      };

      // 輔助函數：更新指示器位置
      const updateIndicatorPosition = (clientX, clientY) => {
        if (!chartContainer) return;
        const rect = chartContainer.getBoundingClientRect();
        const x = clientX - rect.left;
        const y = clientY - rect.top;

        indicator.style.left = `${x}px`;
        indicator.style.top = `${y}px`;
      };

      // 輔助函數：激活指示器（長壓成功）
      const activateIndicator = () => {
        indicator.classList.remove('expanding');
        indicator.classList.add('active');
      };

      // 輔助函數：隱藏指示器
      const hideIndicator = () => {
        indicator.style.display = 'none';
        indicator.classList.remove('expanding', 'active');
      };

      const saveAndDisableTooltip = () => {
        if (!allowPinchRef.current || !chart.options?.plugins?.tooltip) {
          return;
        }
        if (touchState.savedTooltipEnabled === null) {
          touchState.savedTooltipEnabled = chart.options.plugins.tooltip.enabled;
        }
        if (chart.options.plugins.tooltip.enabled !== false) {
          chart.options.plugins.tooltip.enabled = false;
        }
      };

      const restoreTooltipEnabled = () => {
        if (touchState.savedTooltipEnabled !== null && chart.options?.plugins?.tooltip) {
          chart.options.plugins.tooltip.enabled = touchState.savedTooltipEnabled;
        }
        touchState.savedTooltipEnabled = null;
      };

      // 輔助函數：依 X scale 時間值找最近有效資料索引（不依賴語系字串或固定 50px 門檻）
      const findNearestDataIndex = (targetChart, point) => {
        const area = targetChart.chartArea;
        if (
          area
          && Number.isFinite(area.left)
          && Number.isFinite(area.right)
          && (point.x < area.left || point.x > area.right)
        ) {
          return -1;
        }

        const scaleTime = targetChart.scales?.x?.getValueForPixel?.(point.x);
        if (Number.isFinite(scaleTime)) {
          return findNearestDataIndexByTime(targetChart, scaleTime);
        }

        // Fallback：給沒有完整 scales.x 的精簡測試 mock，仍不依賴語系字串或 50px 門檻
        const datasets = targetChart.data?.datasets || [];
        for (let datasetIndex = 0; datasetIndex < datasets.length; datasetIndex += 1) {
          const meta = targetChart.getDatasetMeta?.(datasetIndex);
          if (!meta?.data?.length) continue;

          let nearestIndex = -1;
          let minDistance = Infinity;
          meta.data.forEach((element, index) => {
            if (!element || !Number.isFinite(element.x)) return;
            const distance = Math.abs(element.x - point.x);
            if (distance < minDistance) {
              minDistance = distance;
              nearestIndex = index;
            }
          });
          if (nearestIndex !== -1) {
            return nearestIndex;
          }
        }

        return -1;
      };

      // 輔助函數：顯示指定索引的 tooltip（獨立模式無 onSyncLinkedCharts 時使用）
      const showTooltipAtIndex = (targetChart, dataIndex) => {
        if (dataIndex === -1) return;

        const datasets = targetChart.data?.datasets || [];
        const hasFiniteValues = datasets.some(
          (ds) => Array.isArray(ds?.data) && ds.data.some(
            (v) => v !== null && v !== undefined && Number.isFinite(Number(v))
          )
        );
        const activeElements = datasets.flatMap((dataset, datasetIndex) => {
          if (!hasFiniteValues) {
            return [{ datasetIndex, index: dataIndex }];
          }
          const value = dataset?.data?.[dataIndex];
          return value === null || value === undefined || !Number.isFinite(Number(value))
            ? []
            : [{ datasetIndex, index: dataIndex }];
        });

        targetChart.setActiveElements(activeElements);

        let anchorPosition;
        for (let i = 0; i < activeElements.length; i += 1) {
          const meta = targetChart.getDatasetMeta?.(activeElements[i].datasetIndex);
          const element = meta?.data?.[dataIndex];
          if (element && Number.isFinite(element.x) && Number.isFinite(element.y)) {
            anchorPosition = { x: element.x, y: element.y };
            break;
          }
        }

        if (anchorPosition) {
          targetChart.tooltip?.setActiveElements(activeElements, anchorPosition);
        } else {
          targetChart.tooltip?.setActiveElements(activeElements);
        }

        targetChart.update('none');
      };

      // 輔助函數：隱藏 tooltip
      const hideTooltip = (targetChart) => {
        targetChart.$preserveTooltipOnTouchEnd = false;
        targetChart.setActiveElements([]);
        targetChart.tooltip?.setActiveElements([]);
        targetChart.update('none');
      };

      // 輔助函數：清除單圖或整組聯動圖表的標線與 tooltip
      const clearInteraction = () => {
        chart.$preserveTooltipOnTouchEnd = false;
        if (onClearLinkedChartsRef.current) {
          onClearLinkedChartsRef.current();
        } else {
          hideTooltip(chart);
        }
      };

      const resolvePanTarget = () => {
        const delegatedTarget = getPanTargetRef.current?.();
        if (delegatedTarget) {
          return delegatedTarget;
        }
        return getPanTargetRef.current ? null : chart;
      };

      // 輔助函數：由唯一 pan owner 執行平移（附圖只換算 delta 後代理給主圖）
      const panChart = (deltaX) => {
        const panTarget = resolvePanTarget();
        if (!panTarget || typeof panTarget.pan !== 'function') {
          return;
        }

        const scaledDeltaX = mapPanDeltaBetweenCharts(deltaX, chart, panTarget);
        if (!Number.isFinite(scaledDeltaX) || scaledDeltaX === 0) {
          return;
        }

        try {
          panTarget.pan({ x: scaledDeltaX, y: 0 }, undefined, 'none');
          onAfterPanFrameRef.current?.(panTarget);
        } catch (error) {
          console.warn('Failed to pan chart:', error);
        }
      };

      // 輔助函數：長壓顯示或更新聯動 tooltip（成功回傳 true）
      const showLongPressTooltipAt = (clientX, clientY) => {
        if (onSyncLinkedChartsRef.current) {
          const synced = onSyncLinkedChartsRef.current(chart, clientX);
          return synced !== false;
        }

        const rect = canvas.getBoundingClientRect();
        const canvasScaleX = getChartPlotMetrics(chart)?.clientToChartScale || 1;
        const point = {
          x: (clientX - rect.left) * canvasScaleX,
          y: clientY - rect.top
        };
        const dataIndex = findNearestDataIndex(chart, point);
        if (dataIndex === -1) {
          return false;
        }

        showTooltipAtIndex(chart, dataIndex);
        return true;
      };

      // 輔助函數：僅在圖表 canvas 上阻止原生選取、拖曳與長壓選單
      const preventNativeSurfaceBehavior = (e) => {
        e.preventDefault();
      };

      // 處理 touchstart 事件
      const handleTouchStart = (e) => {
        const touches = e.touches;
        touchState.fingerCount = touches.length;

        if (touches.length === 1) {
          // 單指觸控：在 capture 階段即阻斷同 canvas 的 Chart.js／linkedCrosshair touchstart
          e.preventDefault();
          // 不呼叫 stopPropagation / stopImmediatePropagation：主圖的 Hammer.js 必須收到完整 touchstart 序列才能辨識 pinch。
          chart.$preserveTooltipOnTouchEnd = false;

          touchState.touchStartPos = {
            x: touches[0].clientX,
            y: touches[0].clientY
          };
          touchState.lastTouchPos = {
            x: touches[0].clientX,
            y: touches[0].clientY
          };
          touchState.isLongPress = false;
          touchState.isPanning = false;

          // 顯示指示器
          showIndicator(touches[0].clientX, touches[0].clientY);

          // 設置長壓計時器（讀取純數值座標，避免延遲讀取 TouchList）
          touchState.longPressTimer = setTimeout(() => {
            touchState.longPressTimer = null;
            const pressPos = touchState.lastTouchPos || touchState.touchStartPos;
            if (!pressPos) {
              return;
            }

            if (showLongPressTooltipAt(pressPos.x, pressPos.y)) {
              touchState.isLongPress = true;
              activateIndicator();

              if (navigator.vibrate) {
                navigator.vibrate(50);
              }
            }
          }, 500);

        } else if (touches.length >= 2) {
          // 雙指或多指：不攔截，讓主圖 Hammer.js 處理縮放
          const wasPanning = touchState.isPanning;

          // 清除長壓計時器
          if (touchState.longPressTimer) {
            clearTimeout(touchState.longPressTimer);
            touchState.longPressTimer = null;
          }

          // 隱藏指示器
          hideIndicator();

          // 雙指縮放開始時清除既有的聯動標線／tooltip（包含前一次長壓保留的狀態），
          // 並清空單指起點，避免雙指放開一指後殘留手指誤觸發平移。
          clearInteraction();
          touchState.touchStartPos = null;
          touchState.lastTouchPos = null;
          touchState.isLongPress = false;
          touchState.isPanning = false;

          // 僅在允許 pinch 的主圖保存原值後暫關 tooltip，不破壞 follower 的 enabled:false
          saveAndDisableTooltip();

          // 若單指平移到一半補第二指，先同步已完成的平移結果，避免主附圖 X 軸脫鉤
          if (wasPanning) {
            onPanCompleteRef.current?.(resolvePanTarget() || chart);
          }
        }
      };

      // 處理 touchmove 事件
      const handleTouchMove = (e) => {
        const touches = e.touches;

        if (touches.length === 1) {
          // 單指移動一律阻止穿透至同 canvas 的 Chart.js／linkedCrosshair（包含 2→1 殘留手指）
          e.preventDefault();
          // 保留同一 Canvas 上 Hammer.js 的 touchmove；Chart.js 原生 touch 事件已由 options.events 排除。

          if (touchState.fingerCount !== 1 || !touchState.touchStartPos) {
            return;
          }

          const moveDistance = Math.sqrt(
            Math.pow(touches[0].clientX - touchState.touchStartPos.x, 2) +
            Math.pow(touches[0].clientY - touchState.touchStartPos.y, 2)
          );

          if (moveDistance > 10) {
            if (touchState.longPressTimer) {
              clearTimeout(touchState.longPressTimer);
              touchState.longPressTimer = null;
            }

            if (!touchState.isLongPress) {
              // 開始平移 - 隱藏指示器，並只在開始當下清一次整組聯動標線／tooltip
              hideIndicator();

              if (!touchState.isPanning) {
                touchState.isPanning = true;
                clearInteraction();
              }

              const deltaX = touches[0].clientX - touchState.lastTouchPos.x;
              panChart(deltaX);

              touchState.lastTouchPos = {
                x: touches[0].clientX,
                y: touches[0].clientY
              };
            } else {
              // 長壓狀態下移動 - 更新指示器與整組聯動 tooltip
              touchState.lastTouchPos = {
                x: touches[0].clientX,
                y: touches[0].clientY
              };
              updateIndicatorPosition(touches[0].clientX, touches[0].clientY);
              showLongPressTooltipAt(touches[0].clientX, touches[0].clientY);
            }
          }
        } else if (touches.length >= 2) {
          // 雙指移動 - 不攔截，交由主圖 Hammer.js 處理
        }
      };

      // 處理 touchend 事件
      const handleTouchEnd = (e) => {
        touchState.fingerCount = e.touches.length;

        if (touchState.longPressTimer) {
          clearTimeout(touchState.longPressTimer);
          touchState.longPressTimer = null;
        }

        if (e.touches.length === 0) {
          // 所有手指都離開
          const wasLongPress = touchState.isLongPress;
          const wasPanning = touchState.isPanning;
          const wasSingleTap = !wasLongPress && !wasPanning && Boolean(touchState.touchStartPos);

          // 隱藏指示器
          hideIndicator();

          // 長壓結束時保留主圖與聯動圖表的同日期 tooltip／標線，阻止 touchend 觸發清除
          if (wasLongPress) {
            chart.$preserveTooltipOnTouchEnd = true;
            e.preventDefault();
          } else {
            chart.$preserveTooltipOnTouchEnd = false;
            // 普通單指輕觸：主動清除既有（含長壓保留）的聯動標線／tooltip
            if (wasSingleTap) {
              clearInteraction();
            }
          }

          // 還原進入 pinch 前保存的 tooltip.enabled 原值（不硬寫 true）
          restoreTooltipEnabled();

          // 重置狀態
          touchState.touchStartPos = null;
          touchState.lastTouchPos = null;
          touchState.isLongPress = false;
          touchState.isPanning = false;

          // 程式化 chart.pan() 不會觸發 plugin-zoom 的 onPanComplete，在此主動通知同步
          if (wasPanning) {
            onPanCompleteRef.current?.(resolvePanTarget() || chart);
          }
        }
      };

      // 處理 touchcancel 事件
      const handleTouchCancel = () => {
        const wasPanning = touchState.isPanning;

        if (touchState.longPressTimer) {
          clearTimeout(touchState.longPressTimer);
          touchState.longPressTimer = null;
        }

        // 隱藏指示器
        hideIndicator();

        // 取消觸控時一併清除聯動圖表的標線與 tooltip
        clearInteraction();

        // 還原 tooltip.enabled 原值
        restoreTooltipEnabled();

        touchState.touchStartPos = null;
        touchState.lastTouchPos = null;
        touchState.isLongPress = false;
        touchState.isPanning = false;
        touchState.fingerCount = 0;

        if (wasPanning) {
          onPanCompleteRef.current?.(resolvePanTarget() || chart);
        }
      };

      // 直接在 Canvas 上添加事件監聽器
      // 使用 capture 階段，在 Chart.js／linkedCrosshair／Hammer.js 之前攔截單指事件
      canvas.addEventListener('touchstart', handleTouchStart, { passive: false, capture: true });
      canvas.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
      canvas.addEventListener('touchend', handleTouchEnd, { passive: false, capture: true });
      canvas.addEventListener('touchcancel', handleTouchCancel, { passive: false, capture: true });
      canvas.addEventListener('contextmenu', preventNativeSurfaceBehavior);
      canvas.addEventListener('selectstart', preventNativeSurfaceBehavior);
      canvas.addEventListener('dragstart', preventNativeSurfaceBehavior);

      // 儲存清理函數（保留原始監聽器參考）
      cleanupCanvasRef.current = () => {
        if (touchState.longPressTimer) {
          clearTimeout(touchState.longPressTimer);
          touchState.longPressTimer = null;
        }

        restoreTooltipEnabled();

        touchState.touchStartPos = null;
        touchState.lastTouchPos = null;
        touchState.isLongPress = false;
        touchState.isPanning = false;
        touchState.fingerCount = 0;

        canvas.removeEventListener('touchstart', handleTouchStart, { capture: true });
        canvas.removeEventListener('touchmove', handleTouchMove, { capture: true });
        canvas.removeEventListener('touchend', handleTouchEnd, { capture: true });
        canvas.removeEventListener('touchcancel', handleTouchCancel, { capture: true });
        canvas.removeEventListener('contextmenu', preventNativeSurfaceBehavior);
        canvas.removeEventListener('selectstart', preventNativeSurfaceBehavior);
        canvas.removeEventListener('dragstart', preventNativeSurfaceBehavior);

        // 移除指示器元素
        if (indicatorRef.current && indicatorRef.current.parentElement) {
          indicatorRef.current.parentElement.removeChild(indicatorRef.current);
          indicatorRef.current = null;
        }

        // 清除 Canvas 引用
        if (currentCanvasRef.current === canvas) {
          currentCanvasRef.current = null;
        }
      };
    };

    // 開始初始化（可能會重試）
    tryInitialize();

    // 定期檢查 Canvas 是否變化（每 500ms 檢查一次）作為保險
    const checkInterval = setInterval(() => {
      if (chartRef.current && chartRef.current.canvas) {
        const newCanvas = chartRef.current.canvas;
        if (currentCanvasRef.current !== newCanvas) {
          // Canvas 變化了，重新初始化（會先清理舊監聽器）
          tryInitialize();
        }
      }
    }, 500);

    // 清理函數
    return () => {
      if (retryTimerId) {
        clearTimeout(retryTimerId);
        retryTimerId = null;
      }

      clearInterval(checkInterval);

      if (cleanupCanvasRef.current) {
        cleanupCanvasRef.current();
        cleanupCanvasRef.current = null;
      }
    };
  }, [chartRef, isMobile, enabled, canvasReadyKey]);

  return null; // 不再需要返回 touchLayerRef
};
