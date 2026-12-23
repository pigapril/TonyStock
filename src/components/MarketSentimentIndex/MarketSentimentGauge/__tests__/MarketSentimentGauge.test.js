import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../../i18n';
import MarketSentimentGauge from '../MarketSentimentGauge';

const mockSentimentData = {
  totalScore: 75,
  compositeScoreLastUpdate: '2024-01-15T10:30:00Z'
};

const renderWithI18n = (component) => render(
  <I18nextProvider i18n={i18n}>
    {component}
  </I18nextProvider>
);

describe('MarketSentimentGauge', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? false : false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn()
    }));
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('renders score, svg gauge, and localized update metadata', () => {
    renderWithI18n(
      <MarketSentimentGauge
        sentimentData={mockSentimentData}
        isDataLoaded={true}
      />
    );

    expect(screen.getByTestId('msi-arc-gauge-svg')).toBeInTheDocument();
    expect(screen.getByText('75')).toBeInTheDocument();
    expect(screen.getByText(/當前美股市場情緒|Current US market sentiment/i)).toBeInTheDocument();
  });

  it('renders loading and invalid-data states', () => {
    const { rerender } = renderWithI18n(
      <MarketSentimentGauge
        sentimentData={null}
        isDataLoaded={false}
      />
    );

    expect(screen.getByText(/載入中|Loading/i)).toBeInTheDocument();

    rerender(
      <I18nextProvider i18n={i18n}>
        <MarketSentimentGauge
          sentimentData={{ totalScore: null }}
          isDataLoaded={true}
        />
      </I18nextProvider>
    );

    expect(screen.getByText(/數據載入失敗|Invalid Data/i)).toBeInTheDocument();
  });

  it('respects display flags and supports segment interaction', async () => {
    renderWithI18n(
      <MarketSentimentGauge
        sentimentData={mockSentimentData}
        isDataLoaded={true}
        showAnalysisResult={false}
        showLastUpdate={false}
      />
    );

    expect(screen.queryByText(/最後更新|Last Update/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/當前美股市場情緒|Current US market sentiment/i)).toBeInTheDocument();

    jest.advanceTimersByTime(1200);

    const firstSegment = screen.getAllByRole('button')[0];
    fireEvent.mouseEnter(firstSegment, { clientX: 100, clientY: 100 });
    jest.runOnlyPendingTimers();

    await waitFor(() => {
      expect(document.querySelector('.msiArcGauge__tooltip')).toBeInTheDocument();
    });
  });

  it('omits extreme cards and arc pins when recentExtremes is not provided', () => {
    renderWithI18n(
      <MarketSentimentGauge
        sentimentData={mockSentimentData}
        isDataLoaded={true}
      />
    );

    expect(screen.queryByTestId('msi-arc-gauge-extremes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-pin-low')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-pin-high')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-scale-ticks')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-locator-pointer')).not.toBeInTheDocument();
  });

  it('renders recent low and high cards, SVG pins, UTC-safe dates, and pin hover sync', () => {
    renderWithI18n(
      <MarketSentimentGauge
        sentimentData={mockSentimentData}
        isDataLoaded={true}
        recentExtremes={{
          recentLow: { score: 14, date: '2026-04-23' },
          recentHigh: { score: 84, date: '2026-10-15' }
        }}
      />
    );

    expect(screen.getByTestId('msi-arc-gauge-extremes')).toBeInTheDocument();
    const lowCard = screen.getByTestId('msi-arc-gauge-extreme-low');
    const highCard = screen.getByTestId('msi-arc-gauge-extreme-high');
    const lowPin = screen.getByTestId('msi-arc-gauge-pin-low');
    const highPin = screen.getByTestId('msi-arc-gauge-pin-high');

    expect(lowCard).toHaveTextContent('14');
    expect(lowCard).toHaveTextContent(/2026\/04\/23|Apr 23, 2026/);
    expect(highCard).toHaveTextContent('84');
    expect(highCard).toHaveTextContent(/2026\/10\/15|Oct 15, 2026/);
    expect(screen.getByTestId('msi-arc-gauge-leader-low')).toBeInTheDocument();
    expect(screen.getByTestId('msi-arc-gauge-leader-high')).toBeInTheDocument();
    expect(Number.isFinite(parseFloat(lowCard.style.top))).toBe(true);
    expect(Number.isFinite(parseFloat(highCard.style.top))).toBe(true);

    expect(lowPin).not.toHaveClass('is-active');
    fireEvent.mouseEnter(lowCard);
    expect(lowPin).toHaveClass('is-active');
    fireEvent.mouseLeave(lowCard);
    expect(lowPin).not.toHaveClass('is-active');

    fireEvent.focus(highCard);
    expect(highPin).toHaveClass('is-active');
    fireEvent.blur(highCard);
    expect(highPin).not.toHaveClass('is-active');
    expect(screen.queryByTestId('msi-arc-gauge-current-tag')).not.toBeInTheDocument();
  });

  it('renders formatted score date on the current orb tag and scale ticks when enabled', () => {
    renderWithI18n(
      <MarketSentimentGauge
        sentimentData={mockSentimentData}
        isDataLoaded={true}
        currentPointDate="2026-12-21T00:00:00Z"
        showScaleTicks={true}
      />
    );

    const dateTag = screen.getByTestId('msi-arc-gauge-current-tag');
    expect(dateTag).toHaveTextContent(/2026\/12\/21|Dec 21, 2026/);
    expect(dateTag).toHaveClass('msiArcGauge__currentTag--accent');

    const scaleTicks = screen.getByTestId('msi-arc-gauge-scale-ticks');
    ['0', '20', '40', '60', '80', '100'].forEach((tickValue) => {
      expect(scaleTicks).toHaveTextContent(tickValue);
    });
    expect(screen.getByTestId('msi-arc-gauge-locator-pointer')).toBeInTheDocument();
  });

  it('switches to wide stage with 2-segment leaders, tracks arc score vertically, and avoids colliding with current tag', () => {
    const rectSpy = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 680,
      height: 320,
      top: 0,
      left: 0,
      right: 680,
      bottom: 320,
      x: 0,
      y: 0,
      toJSON: () => {}
    });

    try {
      const { rerender } = renderWithI18n(
        <MarketSentimentGauge
          sentimentData={{ totalScore: 45, compositeScoreLastUpdate: '2026-12-21T00:00:00Z' }}
          isDataLoaded={true}
          currentPointDate="2026-12-21T00:00:00Z"
          recentExtremes={{
            recentLow: { score: 8, date: '2026-04-23' },
            recentHigh: { score: 78, date: '2026-10-15' }
          }}
        />
      );

      const svg = screen.getByTestId('msi-arc-gauge-svg');
      expect(svg).toHaveAttribute('viewBox', '0 0 500 244');
      expect(screen.getByTestId('msi-arc-gauge-leader-low')).toBeInTheDocument();
      expect(screen.getByTestId('msi-arc-gauge-leader-high')).toBeInTheDocument();

      const lowCard = screen.getByTestId('msi-arc-gauge-extreme-low');
      const highCard = screen.getByTestId('msi-arc-gauge-extreme-high');
      const initialLowTop = parseFloat(lowCard.style.top);
      const initialHighTop = parseFloat(highCard.style.top);
      expect(Number.isFinite(initialLowTop)).toBe(true);
      expect(Number.isFinite(initialHighTop)).toBe(true);

      rerender(
        <MarketSentimentGauge
          sentimentData={{ totalScore: 45, compositeScoreLastUpdate: '2026-12-21T00:00:00Z' }}
          isDataLoaded={true}
          currentPointDate="2026-12-21T00:00:00Z"
          recentExtremes={{
            recentLow: { score: 38, date: '2026-04-23' },
            recentHigh: { score: 78, date: '2026-10-15' }
          }}
        />
      );

      const higherArcLowTop = parseFloat(screen.getByTestId('msi-arc-gauge-extreme-low').style.top);
      expect(higherArcLowTop).toBeLessThan(initialLowTop);

      rerender(
        <MarketSentimentGauge
          sentimentData={{ totalScore: 76, compositeScoreLastUpdate: '2026-12-21T00:00:00Z' }}
          isDataLoaded={true}
          currentPointDate="2026-12-21T00:00:00Z"
          recentExtremes={{
            recentLow: { score: 8, date: '2026-04-23' },
            recentHigh: { score: 78, date: '2026-10-15' }
          }}
        />
      );

      act(() => {
        jest.advanceTimersByTime(1200);
      });

      const shiftedHighTop = parseFloat(screen.getByTestId('msi-arc-gauge-extreme-high').style.top);
      expect(shiftedHighTop).not.toBeCloseTo(initialHighTop, 1);
    } finally {
      rectSpy.mockRestore();
    }
  });

  it('hides the nearby extreme card and pin when sentiment is in extremeFear or extremeGreed', () => {
    const extremes = {
      recentLow: { score: 8, date: '2026-04-23' },
      recentHigh: { score: 88, date: '2026-10-15' }
    };

    const { rerender } = renderWithI18n(
      <MarketSentimentGauge
        sentimentData={{ totalScore: 18, compositeScoreLastUpdate: '2026-12-21T00:00:00Z' }}
        isDataLoaded={true}
        recentExtremes={extremes}
      />
    );

    expect(screen.queryByTestId('msi-arc-gauge-extreme-low')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-pin-low')).not.toBeInTheDocument();
    expect(screen.getByTestId('msi-arc-gauge-extreme-high')).toBeInTheDocument();
    expect(screen.getByTestId('msi-arc-gauge-pin-high')).toBeInTheDocument();

    rerender(
      <MarketSentimentGauge
        sentimentData={{ totalScore: 86, compositeScoreLastUpdate: '2026-12-21T00:00:00Z' }}
        isDataLoaded={true}
        recentExtremes={extremes}
      />
    );

    act(() => {
      jest.advanceTimersByTime(1200);
    });

    expect(screen.queryByTestId('msi-arc-gauge-extreme-high')).not.toBeInTheDocument();
    expect(screen.queryByTestId('msi-arc-gauge-pin-high')).not.toBeInTheDocument();
    expect(screen.getByTestId('msi-arc-gauge-extreme-low')).toBeInTheDocument();
    expect(screen.getByTestId('msi-arc-gauge-pin-low')).toBeInTheDocument();
  });
});
