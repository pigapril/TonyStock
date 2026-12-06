import { useEffect, useRef } from 'react';

/**
 * 自定義 Hook：處理手機版圖表的長壓顯示 tooltip 和平移功能
 * 
 * 新方案：直接在 Canvas 上監聽事件，不使用透明層
 * 
 * @param {Object} chartRef - Chart.js 圖表的 ref
 * @param {boolean} isMobile - 是否為手機版
 * @param {boolean} enabled - 是否啟用此功能
 * @param {Object} [options] - 選填回呼設定
 * @param {Function} [options.onPanComplete] - 單指平移結束時觸發
 * @param {Function} [options.onClearLinkedCharts] - 需清除整組聯動圖表標線／tooltip 時觸發
 * @param {Function} [options.onSyncLinkedCharts] - 長壓定位時同步整組聯動圖表標線／tooltip
 */
export const useMobileTouchHandler = (chartRef, isMobile, enabled = true, options = {}) => {
  const touchStateRef = useRef({
    longPressTimer: null,
    touchStartPos: null,
    lastTouchPos: null,
    isLongPress: false,
    isPanning: false,
    fingerCount: 0
  });
  
  // 追蹤當前綁定的 Canvas 實例與其清理函式
  const currentCanvasRef = useRef(null);
  const cleanupCanvasRef = useRef(null);
  
  // 追蹤長壓指示器元素
  const indicatorRef = useRef(null);

  // 保存外部回呼，避免參考變動造成重綁事件
  const onPanCompleteRef = useRef(options?.onPanComplete);
  const onClearLinkedChartsRef = useRef(options?.onClearLinkedCharts);
  const onSyncLinkedChartsRef = useRef(options?.onSyncLinkedCharts);
  onPanCompleteRef.current = options?.onPanComplete;
  onClearLinkedChartsRef.current = options?.onClearLinkedCharts;
  onSyncLinkedChartsRef.current = options?.onSyncLinkedCharts;

  useEffect(() => {
    // 如果不啟用或不是手機版，直接返回
    if (!enabled || !isMobile) {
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
      chartContainer.style.position = 'relative'; // 確保容器是相對定位
      chartContainer.appendChild(indicator);
      
      // 輔助函數：顯示指示器
      const showIndicator = (clientX, clientY) => {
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

      // 輔助函數：找到觸控點附近的數據點
      const findNearestDataIndex = (chart, point) => {
        let nearestIndex = -1;
        let minDistance = Infinity;

        const priceDatasetIndex = chart.data.datasets.findIndex(
          ds => ds.label && (ds.label.includes('價格') || ds.label.includes('Price') || ds.label.includes('price'))
        );
        
        if (priceDatasetIndex === -1) return -1;

        const meta = chart.getDatasetMeta(priceDatasetIndex);
        if (!meta || !meta.data) return -1;

        meta.data.forEach((element, index) => {
          const distance = Math.abs(element.x - point.x);
          if (distance < minDistance) {
            minDistance = distance;
            nearestIndex = index;
          }
        });

        return minDistance < 50 ? nearestIndex : -1;
      };

      // 輔助函數：顯示指定索引的 tooltip
      const showTooltipAtIndex = (chart, dataIndex) => {
        if (dataIndex === -1) return;

        const activeElements = chart.data.datasets.map((dataset, datasetIndex) => ({
          datasetIndex,
          index: dataIndex
        }));

        chart.setActiveElements(activeElements);

        const priceDatasetIndex = chart.data.datasets.findIndex(
          ds => ds.label && (ds.label.includes('價格') || ds.label.includes('Price') || ds.label.includes('price'))
        );

        if (priceDatasetIndex !== -1) {
          const priceDatasetMeta = chart.getDatasetMeta(priceDatasetIndex);
          if (priceDatasetMeta && priceDatasetMeta.data[dataIndex]) {
            const priceElement = priceDatasetMeta.data[dataIndex];
            chart.tooltip.setActiveElements(activeElements, {
              x: priceElement.x,
              y: priceElement.y
            });
          }
        }

        chart.update('none');
      };

      // 輔助函數：隱藏 tooltip
      const hideTooltip = (chart) => {
        chart.$preserveTooltipOnTouchEnd = false;
        chart.setActiveElements([]);
        chart.tooltip?.setActiveElements([]);
        chart.update('none');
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

      // 輔助函數：手動執行平移
      const panChart = (deltaX) => {
        try {
          if (chart.pan) {
            chart.pan({ x: deltaX, y: 0 }, undefined, 'none');
          }
        } catch (error) {
          console.warn('Failed to pan chart:', error);
        }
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
          // 單指觸控 - 攔截事件，不讓 Hammer 處理
          e.preventDefault();
          e.stopPropagation();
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

          // 設置長壓計時器
          touchState.longPressTimer = setTimeout(() => {
            touchState.isLongPress = true;

            const rect = canvas.getBoundingClientRect();
            const point = {
              x: touches[0].clientX - rect.left,
              y: touches[0].clientY - rect.top
            };

            const dataIndex = findNearestDataIndex(chart, point);
            if (dataIndex !== -1) {
              // 激活指示器（顯示脈衝效果）
              activateIndicator();
              
              showTooltipAtIndex(chart, dataIndex);
              onSyncLinkedChartsRef.current?.(chart, touches[0].clientX);

              if (navigator.vibrate) {
                navigator.vibrate(50);
              }
            }
          }, 500);

        } else if (touches.length >= 2) {
          // 雙指或多指 - 不攔截，讓 Hammer.js 處理
          // 不調用 preventDefault()
          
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
          
          // 禁用 Chart.js 的 tooltip（縮放時不顯示）
          if (chart.options?.plugins?.tooltip) {
            chart.options.plugins.tooltip.enabled = false;
          }
        }
      };

      // 處理 touchmove 事件
      const handleTouchMove = (e) => {
        const touches = e.touches;

        if (touches.length === 1 && touchState.fingerCount === 1 && touchState.touchStartPos) {
          // 只有在一直是單指且有有效起點的情況下才處理
          e.preventDefault();
          e.stopPropagation();
          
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

              // 阻止同 canvas 的 linkedCrosshair touchmove 在平移途中重畫標線與附圖 tooltip
              e.stopImmediatePropagation();

              const deltaX = touches[0].clientX - touchState.lastTouchPos.x;
              panChart(deltaX);

              touchState.lastTouchPos = {
                x: touches[0].clientX,
                y: touches[0].clientY
              };
            } else {
              // 長壓狀態下移動 - 更新指示器位置
              updateIndicatorPosition(touches[0].clientX, touches[0].clientY);

              const rect = canvas.getBoundingClientRect();
              const point = {
                x: touches[0].clientX - rect.left,
                y: touches[0].clientY - rect.top
              };

              const dataIndex = findNearestDataIndex(chart, point);
              if (dataIndex !== -1) {
                showTooltipAtIndex(chart, dataIndex);
                onSyncLinkedChartsRef.current?.(chart, touches[0].clientX);
              }
            }
          }
        } else if (touches.length >= 2) {
          // 雙指移動 - 不攔截
          // 不調用 preventDefault()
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
          
          // 隱藏指示器
          hideIndicator();
          
          // 長壓結束時保留主圖與聯動圖表的同日期 tooltip／標線，阻止 touchend 觸發 linkedCrosshair 清除
          if (wasLongPress) {
            chart.$preserveTooltipOnTouchEnd = true;
            e.preventDefault();
            e.stopImmediatePropagation();
          } else {
            chart.$preserveTooltipOnTouchEnd = false;
          }
          
          // 重新啟用 tooltip
          if (chart.options?.plugins?.tooltip && chart.options.plugins.tooltip.enabled === false) {
            chart.options.plugins.tooltip.enabled = true;
          }

          // 重置狀態
          touchState.touchStartPos = null;
          touchState.lastTouchPos = null;
          touchState.isLongPress = false;
          touchState.isPanning = false;

          // 程式化 chart.pan() 不會觸發 plugin-zoom 的 onPanComplete，在此主動通知同步
          if (wasPanning) {
            onPanCompleteRef.current?.(chart);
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
        
        // 重新啟用 tooltip
        if (chart.options?.plugins?.tooltip && chart.options.plugins.tooltip.enabled === false) {
          chart.options.plugins.tooltip.enabled = true;
        }

        touchState.touchStartPos = null;
        touchState.lastTouchPos = null;
        touchState.isLongPress = false;
        touchState.isPanning = false;
        touchState.fingerCount = 0;

        if (wasPanning) {
          onPanCompleteRef.current?.(chart);
        }
      };

      // 直接在 Canvas 上添加事件監聽器
      // 使用 capture 階段，在 Hammer.js 之前攔截單指事件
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
    
    // 定期檢查 Canvas 是否變化（每 500ms 檢查一次）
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
  }, [chartRef, isMobile, enabled]);

  return null; // 不再需要返回 touchLayerRef
};
