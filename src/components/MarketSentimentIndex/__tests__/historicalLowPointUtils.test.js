import {
  extractRecentExtremes,
  selectHistoricalHighPoints,
  selectHistoricalLowPoints
} from '../historicalLowPointUtils';

function buildWaveDataset() {
  const rows = [];
  const startMs = Date.UTC(2025, 0, 1);

  for (let day = 0; day < 400; day += 1) {
    const date = new Date(startMs + (day * 24 * 60 * 60 * 1000));
    let compositeScore = 50 + (10 * Math.sin(day / 5));

    if (day >= 16 && day <= 43) {
      compositeScore = day === 30 ? 8.4 : 25;
    } else if (day >= 91 && day <= 118) {
      compositeScore = day === 105 ? 87.6 : 75;
    } else if (day >= 196 && day <= 223) {
      compositeScore = day === 210 ? 11.2 : 24;
    } else if (day >= 296 && day <= 323) {
      compositeScore = day === 310 ? 93.4 : 76;
    }

    rows.push({ date, compositeScore });
  }

  return rows;
}

describe('historicalLowPointUtils', () => {
  it('selects historical low and high wave extremes and extracts recentExtremes', () => {
    const rows = buildWaveDataset();

    const lows = selectHistoricalLowPoints(rows, (item) => item.compositeScore);
    const highs = selectHistoricalHighPoints(rows, (item) => item.compositeScore);

    expect(lows).toHaveLength(2);
    expect(highs).toHaveLength(2);
    expect(lows[1].dateOnly).toBe('2025-07-30');
    expect(highs[1].dateOnly).toBe('2025-11-07');

    expect(extractRecentExtremes(rows, (item) => item.compositeScore)).toEqual({
      recentLow: { score: 8, date: '2025-01-31' },
      recentHigh: { score: 93, date: '2025-11-07' }
    });
  });

  it('excludes data older than 730 days and prefers the more recent date on score ties', () => {
    const rows = [
      { date: new Date('2023-01-01T00:00:00Z'), compositeScore: 1 },
      { date: new Date('2023-06-01T00:00:00Z'), compositeScore: 99 },
      { date: new Date('2025-02-01T00:00:00Z'), compositeScore: 14 },
      { date: new Date('2025-05-01T00:00:00Z'), compositeScore: 14 },
      { date: new Date('2025-08-01T00:00:00Z'), compositeScore: 87 },
      { date: new Date('2025-11-01T00:00:00Z'), compositeScore: 87 },
      { date: new Date('2026-06-01T00:00:00Z'), compositeScore: 52 }
    ];

    expect(extractRecentExtremes(rows, (item) => item.compositeScore)).toEqual({
      recentLow: { score: 14, date: '2025-05-01' },
      recentHigh: { score: 87, date: '2025-11-01' }
    });
  });

  it('returns null recentExtremes for insufficient or flat data', () => {
    expect(extractRecentExtremes([], (item) => item.compositeScore)).toEqual({
      recentHigh: null,
      recentLow: null
    });

    const flat = [
      { date: '2026-01-01', compositeScore: 50 },
      { date: '2026-01-02', compositeScore: 50 },
      { date: '2026-01-03', compositeScore: 50 }
    ];
    expect(extractRecentExtremes(flat, (item) => item.compositeScore)).toEqual({
      recentHigh: null,
      recentLow: null
    });
  });
});
