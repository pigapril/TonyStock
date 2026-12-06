export const normalizeIndicatorKey = (key) => String(key ?? '').trim().toLowerCase();

const compareStableStrings = (left, right) => (left < right ? -1 : left > right ? 1 : 0);

export const findIndicatorEntry = (entries, key) => {
  if (!key) {
    return null;
  }

  return entries.find(([candidateKey]) => candidateKey === key)
    || entries.find(([candidateKey]) => normalizeIndicatorKey(candidateKey) === normalizeIndicatorKey(key))
    || null;
};

export const getIndicatorValueByKey = (data, key) => {
  if (!data || !key) {
    return undefined;
  }
  if (Object.prototype.hasOwnProperty.call(data, key)) {
    return data[key];
  }

  const normalizedKey = normalizeIndicatorKey(key);
  const matchingEntry = Object.entries(data).find(
    ([candidateKey]) => normalizeIndicatorKey(candidateKey) === normalizedKey
  );
  return matchingEntry?.[1];
};

export const mergeIndicatorEntriesByNormalizedKey = (base = {}, overrides = {}) => {
  const result = { ...base };

  Object.entries(overrides || {}).forEach(([key, value]) => {
    const existingKey = Object.prototype.hasOwnProperty.call(result, key)
      ? key
      : Object.keys(result).find(
        (candidateKey) => normalizeIndicatorKey(candidateKey) === normalizeIndicatorKey(key)
      );
    result[existingKey || key] = value;
  });

  return result;
};

export const orderIndicatorEntries = (entries, indicatorOrder = []) => {
  const orderByKey = new Map();

  indicatorOrder.forEach((key, index) => {
    const normalizedKey = normalizeIndicatorKey(key);
    if (normalizedKey && !orderByKey.has(normalizedKey)) {
      orderByKey.set(normalizedKey, index);
    }
  });

  return [...entries].sort(([leftKey], [rightKey]) => {
    const normalizedLeftKey = normalizeIndicatorKey(leftKey);
    const normalizedRightKey = normalizeIndicatorKey(rightKey);
    const leftOrder = orderByKey.get(normalizedLeftKey);
    const rightOrder = orderByKey.get(normalizedRightKey);
    const leftIsConfigured = leftOrder != null;
    const rightIsConfigured = rightOrder != null;

    if (leftIsConfigured && rightIsConfigured && leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    if (leftIsConfigured !== rightIsConfigured) {
      return leftIsConfigured ? -1 : 1;
    }

    // Keep duplicate aliases deterministic and append unknown keys alphabetically.
    return compareStableStrings(normalizedLeftKey, normalizedRightKey)
      || compareStableStrings(String(leftKey), String(rightKey));
  });
};

export const getUnconfiguredIndicatorKeys = (entries, indicatorOrder = []) => {
  const configuredKeys = new Set(indicatorOrder.map(normalizeIndicatorKey));

  return [...new Set(entries
    .map(([key]) => String(key))
    .filter((key) => !configuredKeys.has(normalizeIndicatorKey(key))))]
    .sort((left, right) => compareStableStrings(normalizeIndicatorKey(left), normalizeIndicatorKey(right))
      || compareStableStrings(left, right));
};

export const getIndicatorKeysMissingTranslations = (entries, translationKeyMap = {}) => (
  [...new Set(entries
    .map(([key]) => String(key))
    .filter((key) => !translationKeyMap[normalizeIndicatorKey(key)]))]
    .sort((left, right) => compareStableStrings(normalizeIndicatorKey(left), normalizeIndicatorKey(right))
      || compareStableStrings(left, right))
);

export const getDuplicateIndicatorKeyGroups = (entries) => {
  const groups = new Map();

  entries.forEach(([key]) => {
    const normalizedKey = normalizeIndicatorKey(key);
    const keys = groups.get(normalizedKey) || [];
    keys.push(String(key));
    groups.set(normalizedKey, keys);
  });

  return [...groups.entries()]
    .filter(([, keys]) => keys.length > 1)
    .sort(([left], [right]) => compareStableStrings(left, right))
    .map(([normalizedKey, keys]) => ({
      normalizedKey,
      keys: keys.sort(compareStableStrings)
    }));
};
