import { TW_MARKET_SENTIMENT_CONFIG, US_MARKET_SENTIMENT_CONFIG } from '../marketConfigs';
import {
  findIndicatorEntry,
  getDuplicateIndicatorKeyGroups,
  getIndicatorKeysMissingTranslations,
  getIndicatorValueByKey,
  mergeIndicatorEntriesByNormalizedKey,
  getUnconfiguredIndicatorKeys,
  normalizeIndicatorKey,
  orderIndicatorEntries
} from '../indicatorOrdering';

const entriesFor = (keys, percentileRank = 50) => keys.map((key) => [key, { percentileRank, weight: 1 }]);

describe('market sentiment indicator ordering', () => {
  it('uses the fixed US product order regardless of API insertion order or percentile values', () => {
    const reversedKeys = [...US_MARKET_SENTIMENT_CONFIG.indicatorOrder].reverse();
    const entries = entriesFor(reversedKeys);
    entries[0][1].percentileRank = 99;
    entries[1][1].percentileRank = 1;

    expect(orderIndicatorEntries(entries, US_MARKET_SENTIMENT_CONFIG.indicatorOrder).map(([key]) => key))
      .toEqual(US_MARKET_SENTIMENT_CONFIG.indicatorOrder);
  });

  it('uses the fixed Taiwan order and treats known key aliases case-insensitively', () => {
    const entries = entriesFor([
      'ETA_Deviation_189d',
      'Margin_Short_Ratio',
      'TW_Market_Momentum',
      'market_breadth',
      'tw_vix',
      'pcr_ratio',
      'usd_twd',
      'fini_futures',
      'margin_maintenance_ratio'
    ]);

    const orderedKeys = orderIndicatorEntries(entries, TW_MARKET_SENTIMENT_CONFIG.indicatorOrder)
      .map(([key]) => key);

    expect(orderedKeys).toEqual([
      'TW_Market_Momentum',
      'market_breadth',
      'tw_vix',
      'pcr_ratio',
      'usd_twd',
      'fini_futures',
      'margin_maintenance_ratio',
      'Margin_Short_Ratio',
      'ETA_Deviation_189d'
    ]);
    expect(normalizeIndicatorKey('TW_Market_Momentum')).toBe('tw_market_momentum');
  });

  it('keeps the same relative order when historical data omits indicators', () => {
    const historicalKeys = [
      'AAII Bull-Bear Spread',
      'CBOE Put/Call Ratio 5-Day Avg',
      'Market Momentum'
    ];

    expect(orderIndicatorEntries(entriesFor(historicalKeys), US_MARKET_SENTIMENT_CONFIG.indicatorOrder).map(([key]) => key))
      .toEqual([
        'Market Momentum',
        'CBOE Put/Call Ratio 5-Day Avg',
        'AAII Bull-Bear Spread'
      ]);
  });

  it('appends unconfigured indicators alphabetically after configured indicators', () => {
    const entries = entriesFor([
      'z_new_indicator',
      'VIX MA50',
      'a_new_indicator',
      'Market Momentum'
    ]);

    expect(orderIndicatorEntries(entries, US_MARKET_SENTIMENT_CONFIG.indicatorOrder).map(([key]) => key))
      .toEqual(['Market Momentum', 'VIX MA50', 'a_new_indicator', 'z_new_indicator']);
    expect(getUnconfiguredIndicatorKeys(entries, US_MARKET_SENTIMENT_CONFIG.indicatorOrder))
      .toEqual(['a_new_indicator', 'z_new_indicator']);
  });

  it('uses deterministic code-unit ordering for duplicate aliases and unknown keys', () => {
    const entries = entriesFor([
      'z_new_indicator',
      'tw_market_momentum',
      'TW_Market_Momentum',
      'a_new_indicator'
    ]);

    expect(orderIndicatorEntries(entries, TW_MARKET_SENTIMENT_CONFIG.indicatorOrder).map(([key]) => key))
      .toEqual([
        'TW_Market_Momentum',
        'tw_market_momentum',
        'a_new_indicator',
        'z_new_indicator'
      ]);
  });

  it('prefers exact raw-key selection when duplicate case aliases coexist', () => {
    const entries = entriesFor(['tw_market_momentum', 'TW_Market_Momentum']);
    const orderedEntries = orderIndicatorEntries(entries, TW_MARKET_SENTIMENT_CONFIG.indicatorOrder);

    expect(findIndicatorEntry(entries, 'TW_Market_Momentum')?.[0]).toBe('TW_Market_Momentum');
    expect(findIndicatorEntry(orderedEntries, 'Tw_Market_Momentum')?.[0]).toBe('TW_Market_Momentum');
  });

  it('finds indicator values across key aliases without changing the raw API key', () => {
    const data = { TW_Market_Momentum: { percentileRank: 72 } };

    expect(getIndicatorValueByKey(data, 'tw_market_momentum')).toEqual({ percentileRank: 72 });
    expect(getIndicatorValueByKey(data, 'TW_Market_Momentum')).toBe(data.TW_Market_Momentum);
  });

  it('applies direct trend summaries over historical entries when key casing differs', () => {
    const merged = mergeIndicatorEntriesByNormalizedKey(
      { TW_Market_Momentum: { direction: 'flat' } },
      { tw_market_momentum: { direction: 'up' } }
    );

    expect(merged).toEqual({ TW_Market_Momentum: { direction: 'up' } });
    expect(getIndicatorValueByKey(merged, 'TW_Market_Momentum')).toEqual({ direction: 'up' });
  });

  it('detects configured indicators that are missing frontend translations', () => {
    const entries = entriesFor(['Market Momentum', 'new_configured_indicator']);
    const translationKeyMap = {
      'market momentum': 'indicators.marketMomentum'
    };

    expect(getIndicatorKeysMissingTranslations(entries, translationKeyMap))
      .toEqual(['new_configured_indicator']);
  });

  it('reports duplicate aliases as one deterministic group', () => {
    const entries = entriesFor([
      'tw_market_momentum',
      'TW_Market_Momentum',
      'Market Momentum'
    ]);

    expect(getDuplicateIndicatorKeyGroups(entries)).toEqual([
      {
        normalizedKey: 'tw_market_momentum',
        keys: ['TW_Market_Momentum', 'tw_market_momentum']
      }
    ]);
  });
});
