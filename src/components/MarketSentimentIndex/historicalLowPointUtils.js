const LOW_POINT_LOCAL_WINDOW_DAYS = 45;
const LOW_POINT_PERCENTILE = 12;
const LOW_POINT_MIN_SPACING_DAYS = 60;
const RECENT_EXTREMES_LOOKBACK_DAYS = 730;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_EXTREMES_LOOKBACK_MS = RECENT_EXTREMES_LOOKBACK_DAYS * ONE_DAY_MS;

function normalizeDateOnly(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }

  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function normalizeItems(items, scoreAccessor) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  return items
    .map((item) => {
      const dateOnly = normalizeDateOnly(item?.date);
      const date = item?.date instanceof Date ? item.date : new Date(item?.date);
      const score = Number(scoreAccessor(item));
      return {
        date,
        dateOnly,
        score
      };
    })
    .filter((item) => item.dateOnly && !Number.isNaN(item.date.getTime()) && Number.isFinite(item.score))
    .sort((left, right) => left.date - right.date);
}

function selectExtremePoints(normalized, direction) {
  if (normalized.length === 0) {
    return [];
  }

  const isHigh = direction === 'high';
  const scores = normalized.map((item) => item.score).sort((left, right) => left - right);
  const thresholdIndex = isHigh
    ? Math.min(scores.length - 1, Math.ceil((scores.length - 1) * ((100 - LOW_POINT_PERCENTILE) / 100)))
    : Math.max(0, Math.floor((scores.length - 1) * (LOW_POINT_PERCENTILE / 100)));
  const thresholdScore = scores[thresholdIndex];

  const windowMs = LOW_POINT_LOCAL_WINDOW_DAYS * ONE_DAY_MS;
  const candidates = normalized.filter((item) => {
    if (isHigh ? item.score < thresholdScore : item.score > thresholdScore) {
      return false;
    }

    const windowStart = item.date.getTime() - windowMs;
    const windowEnd = item.date.getTime() + windowMs;

    for (let cursor = 0; cursor < normalized.length; cursor += 1) {
      const candidateDate = normalized[cursor].date.getTime();
      if (candidateDate < windowStart || candidateDate > windowEnd) {
        continue;
      }

      if (isHigh ? normalized[cursor].score > item.score : normalized[cursor].score < item.score) {
        return false;
      }
    }

    return true;
  });

  const selected = [];
  for (const candidate of candidates) {
    const previous = selected[selected.length - 1];
    if (!previous) {
      selected.push(candidate);
      continue;
    }

    const diffDays = (candidate.date.getTime() - previous.date.getTime()) / ONE_DAY_MS;
    if (diffDays < LOW_POINT_MIN_SPACING_DAYS) {
      if (isHigh ? candidate.score > previous.score : candidate.score < previous.score) {
        selected[selected.length - 1] = candidate;
      }
      continue;
    }

    selected.push(candidate);
  }

  return selected;
}

export function selectHistoricalLowPoints(items, scoreAccessor) {
  return selectExtremePoints(normalizeItems(items, scoreAccessor), 'low');
}

export function selectHistoricalHighPoints(items, scoreAccessor) {
  return selectExtremePoints(normalizeItems(items, scoreAccessor), 'high');
}

export function extractRecentExtremes(items, scoreAccessor) {
  const normalized = normalizeItems(items, scoreAccessor);
  if (normalized.length < 2) {
    return { recentHigh: null, recentLow: null };
  }

  const anchorMs = normalized[normalized.length - 1].date.getTime();
  const windowStartMs = anchorMs - RECENT_EXTREMES_LOOKBACK_MS;
  const windowPoints = normalized.filter((item) => {
    const itemMs = item.date.getTime();
    return itemMs >= windowStartMs && itemMs <= anchorMs;
  });
  if (windowPoints.length < 2) {
    return { recentHigh: null, recentLow: null };
  }

  let minPoint = windowPoints[0];
  let maxPoint = windowPoints[0];
  for (let index = 1; index < windowPoints.length; index += 1) {
    const item = windowPoints[index];
    // Prefer the more recent date on exact score ties.
    if (item.score <= minPoint.score) {
      minPoint = item;
    }
    if (item.score >= maxPoint.score) {
      maxPoint = item;
    }
  }

  if (minPoint.score === maxPoint.score || minPoint.dateOnly === maxPoint.dateOnly) {
    return { recentHigh: null, recentLow: null };
  }

  return {
    recentHigh: { score: Math.round(maxPoint.score), date: maxPoint.dateOnly },
    recentLow: { score: Math.round(minPoint.score), date: minPoint.dateOnly }
  };
}

export const HISTORICAL_LOW_POINT_RULE = {
  localWindowDays: LOW_POINT_LOCAL_WINDOW_DAYS,
  percentileThreshold: LOW_POINT_PERCENTILE,
  minSpacingDays: LOW_POINT_MIN_SPACING_DAYS
};
