import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import MarketSentimentTour, { MARKET_SENTIMENT_TOUR_STORAGE_KEY } from '../MarketSentimentTour';

describe('MarketSentimentTour', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    Element.prototype.scrollIntoView = jest.fn();
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    window.localStorage.removeItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY);
  });

  it('walks through all 4 steps, switches hero view to history for chart steps, supports Back, and stores completion', () => {
    const targets = [
      'gauge-panel-slot',
      'hero-workspace__tabs',
      'hero-history-workspace__chart',
      'indicator-card-list'
    ].map((className, index) => {
      const node = document.createElement('div');
      node.className = className;
      node.getBoundingClientRect = () => ({ top: 120 + index * 10, left: 40, width: 420, height: 180 });
      document.body.appendChild(node);
      return node;
    });

    const onEnsureHeroView = jest.fn();
    const onFinish = jest.fn();

    try {
      const { container } = render(
        <MarketSentimentTour
          currentLang="zh-TW"
          onEnsureHeroView={onEnsureHeroView}
          onFinish={onFinish}
        />
      );

      expect(onEnsureHeroView).toHaveBeenCalledWith('current');
      expect(screen.getByText('1 / 4')).toBeInTheDocument();
      expect(screen.getByText('綜合市場情緒')).toBeInTheDocument();
      expect(container.querySelector('.ms-tour__demo')).not.toBeInTheDocument();
      expect(container.querySelector('.ms-tour__spotlight')).toHaveStyle({ top: '114px' });

      // Step 2: 歷史趨勢切換
      fireEvent.click(screen.getByText('下一步'));
      expect(onEnsureHeroView).toHaveBeenCalledWith('history');
      expect(screen.getByText('2 / 4')).toBeInTheDocument();
      expect(screen.getByText('切換歷史趨勢')).toBeInTheDocument();
      expect(container.querySelector('.ms-tour__demo')).not.toBeInTheDocument();

      // Step 3: 點擊日期回看全景快照（含動態點擊示意圖）
      fireEvent.click(screen.getByText('下一步'));
      expect(onEnsureHeroView).toHaveBeenLastCalledWith('history');
      expect(screen.getByText('3 / 4')).toBeInTheDocument();
      expect(screen.getByText('點擊圖表日期回看全景快照')).toBeInTheDocument();
      expect(container.querySelector('.ms-tour__demo')).toBeInTheDocument();

      // 支援上一步
      fireEvent.click(screen.getByText('上一步'));
      expect(screen.getByText('2 / 4')).toBeInTheDocument();

      // 前進到最後一步並完成
      fireEvent.click(screen.getByText('下一步'));
      fireEvent.click(screen.getByText('下一步'));
      expect(screen.getByText('4 / 4')).toBeInTheDocument();
      expect(screen.getByText('檢視個別組成指標')).toBeInTheDocument();

      fireEvent.click(screen.getByText('開始使用'));
      expect(onFinish).toHaveBeenCalledTimes(1);
      expect(window.localStorage.getItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY)).toBe('1');
    } finally {
      targets.forEach((node) => node.remove());
    }
  });

  it('closes cleanly when Escape is pressed', () => {
    const target = document.createElement('div');
    target.className = 'gauge-panel-slot';
    target.getBoundingClientRect = () => ({ top: 100, left: 40, width: 400, height: 150 });
    document.body.appendChild(target);
    const onFinish = jest.fn();

    try {
      render(
        <MarketSentimentTour
          currentLang="en"
          onEnsureHeroView={jest.fn()}
          onFinish={onFinish}
        />
      );
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onFinish).toHaveBeenCalledTimes(1);
      expect(window.localStorage.getItem(MARKET_SENTIMENT_TOUR_STORAGE_KEY)).toBe('1');
    } finally {
      target.remove();
    }
  });

  it('falls back to centered card on the final step when targets never render', () => {
    render(
      <MarketSentimentTour
        currentLang="zh-TW"
        onEnsureHeroView={jest.fn()}
        onFinish={jest.fn()}
      />
    );

    act(() => { jest.advanceTimersByTime(1200); });
    act(() => { jest.advanceTimersByTime(1200); });
    act(() => { jest.advanceTimersByTime(1200); });
    act(() => { jest.advanceTimersByTime(1200); });

    expect(screen.getByText('4 / 4')).toBeInTheDocument();
    expect(screen.getByText('略過')).toBeInTheDocument();
    expect(screen.getByText('開始使用')).toBeInTheDocument();
  });

  it('aligns tall targets below the navbar instead of centering them', () => {
    const originalScrollTo = window.scrollTo;
    const scrollToMock = jest.fn();
    window.scrollTo = scrollToMock;

    const target = document.createElement('div');
    target.className = 'gauge-panel-slot';
    target.getBoundingClientRect = () => ({ top: 300, left: 20, width: 340, height: 700 });
    document.body.appendChild(target);

    try {
      render(
        <MarketSentimentTour
          currentLang="zh-TW"
          onEnsureHeroView={jest.fn()}
          onFinish={jest.fn()}
        />
      );
      expect(scrollToMock).toHaveBeenCalledWith(expect.objectContaining({
        top: expect.any(Number),
        behavior: 'auto'
      }));
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    } finally {
      window.scrollTo = originalScrollTo;
      target.remove();
    }
  });

  it('centers the tour card horizontally when a wide tall target leaves no room on any side', () => {
    const originalInnerWidth = window.innerWidth;
    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });

    const targets = ['gauge-panel-slot', 'hero-workspace__tabs', 'hero-history-workspace__chart'].map((className) => {
      const node = document.createElement('div');
      node.className = className;
      node.getBoundingClientRect = className === 'hero-history-workspace__chart'
        ? () => ({ top: 140, left: 50, width: 1100, height: 520 })
        : () => ({ top: 120, left: 50, width: 400, height: 100 });
      document.body.appendChild(node);
      return node;
    });

    try {
      const { container } = render(
        <MarketSentimentTour
          currentLang="zh-TW"
          onEnsureHeroView={jest.fn()}
          onFinish={jest.fn()}
        />
      );

      fireEvent.click(screen.getByText('下一步'));
      fireEvent.click(screen.getByText('下一步'));
      expect(screen.getByText('點擊圖表日期回看全景快照')).toBeInTheDocument();

      const card = container.querySelector('.ms-tour__card');
      // 目標中心 x = 50 + 1100/2 = 600，卡片寬 300 → 置中 left 為 450px，不會貼齊右側 (886px)
      expect(card).toHaveStyle({ left: '450px' });
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
      targets.forEach((node) => node.remove());
    }
  });
});
