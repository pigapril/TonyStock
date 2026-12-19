const PUBLISHER_TRANSLATION_KEYS = {
  '臺灣期貨交易所': { key: 'sentimentBoard.publishers.taifex', defaultValue: 'TAIFEX' },
  '臺灣證券交易所': { key: 'sentimentBoard.publishers.twse', defaultValue: 'TWSE' }
};

export const translatePublisher = (publisher, t) => {
  if (!publisher) return '';
  const mapping = PUBLISHER_TRANSLATION_KEYS[publisher];
  return mapping ? t(mapping.key, { defaultValue: mapping.defaultValue }) : publisher;
};

export const isBreadthItemId = (id) => (
  id === 'market-fear-breadth-us' || id === 'market-fear-breadth-tw'
);

export const getBreadthThreshold = (item) => (
  Number(item?.derived?.threshold) || (item?.id === 'market-fear-breadth-tw' ? 16 : 25)
);

export const formatCompositeScore = (value, intlLocale) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return Math.round(Number(value)).toLocaleString(intlLocale, { maximumFractionDigits: 0 });
};
