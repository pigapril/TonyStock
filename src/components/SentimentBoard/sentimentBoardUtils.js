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

// BofA 牛熊指標的 API 沒有 rating 字串；分區門檻與解說頁 getBofaZone 一致
// （>= 8 賣出訊號、<= 2 買進訊號、其餘中性），讓總覽卡和 CNN 一樣有狀態文字。
export const getBofaRatingLabel = (value, t) => {
  if (value === null || value === undefined || value === '') return '';
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  if (num >= 8) return t('sentimentBoard.bofaRatings.extremeBullish');
  if (num <= 2) return t('sentimentBoard.bofaRatings.extremeBearish');
  return t('sentimentBoard.bofaRatings.neutral');
};

export const formatCompositeScore = (value, intlLocale) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return Math.round(Number(value)).toLocaleString(intlLocale, { maximumFractionDigits: 0 });
};
