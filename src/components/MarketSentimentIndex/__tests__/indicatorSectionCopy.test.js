import { getIndicatorSectionCopy } from '../indicatorSectionCopy';
import en from '../../../locales/en/translation.json';
import zhTW from '../../../locales/zh-TW/translation.json';
import zhHK from '../../../locales/zh-HK/translation.json';
import zhCN from '../../../locales/zh-CN/translation.json';
import jaJP from '../../../locales/ja-JP/translation.json';
import koKR from '../../../locales/ko-KR/translation.json';

describe('getIndicatorSectionCopy', () => {
  it('uses current composition copy for the live view', () => {
    expect(getIndicatorSectionCopy({})).toEqual({
      titleKey: 'marketSentiment.indicators.currentTitle',
      titleOptions: {},
      descriptionKey: 'marketSentiment.indicators.currentDescription'
    });
  });

  it('includes the selected date in the formal historical snapshot title', () => {
    expect(getIndicatorSectionCopy({
      isHistoricalSnapshotActive: true,
      formattedSelectedSnapshotDate: '2020年5月4日'
    })).toEqual({
      titleKey: 'marketSentiment.indicators.snapshotTitle',
      titleOptions: { date: '2020年5月4日' },
      descriptionKey: 'marketSentiment.indicators.snapshotDescription'
    });
  });

  it('uses a complete fallback when a historical date is unavailable', () => {
    expect(getIndicatorSectionCopy({ isHistoricalSnapshotActive: true })).toEqual({
      titleKey: 'marketSentiment.indicators.snapshotTitleFallback',
      titleOptions: {},
      descriptionKey: 'marketSentiment.indicators.snapshotDescriptionFallback'
    });
  });

  it('uses cutoff-specific copy for a restricted preview with a date', () => {
    expect(getIndicatorSectionCopy({
      isRestrictedPreview: true,
      formattedRestrictionCutoffDate: '2026年1月31日'
    })).toEqual({
      titleKey: 'marketSentiment.indicators.previewTitle',
      titleOptions: { date: '2026年1月31日' },
      descriptionKey: 'marketSentiment.indicators.previewDescription'
    });
  });

  it('does not interpolate an empty cutoff date into restricted preview copy', () => {
    expect(getIndicatorSectionCopy({ isRestrictedPreview: true })).toEqual({
      titleKey: 'marketSentiment.indicators.previewTitleFallback',
      titleOptions: {},
      descriptionKey: 'marketSentiment.indicators.previewDescriptionFallback'
    });
  });

  it('prioritizes a selected historical snapshot over restricted preview copy', () => {
    expect(getIndicatorSectionCopy({
      isHistoricalSnapshotActive: true,
      isRestrictedPreview: true,
      formattedSelectedSnapshotDate: '2020年5月4日',
      formattedRestrictionCutoffDate: '2026年1月31日'
    }).titleKey).toBe('marketSentiment.indicators.snapshotTitle');
  });

  it.each([
    ['en', en],
    ['zh-TW', zhTW],
    ['zh-HK', zhHK],
    ['zh-CN', zhCN],
    ['ja-JP', jaJP],
    ['ko-KR', koKR]
  ])('has complete dated and date-free copy in %s', (locale, translation) => {
    const copy = translation.marketSentiment.indicators;

    [
      'currentTitle',
      'currentDescription',
      'snapshotTitle',
      'snapshotTitleFallback',
      'snapshotDescription',
      'snapshotDescriptionFallback',
      'previewTitle',
      'previewTitleFallback',
      'previewDescription',
      'previewDescriptionFallback'
    ].forEach((key) => {
      expect(copy[key]).toEqual(expect.any(String));
      expect(copy[key].length).toBeGreaterThan(0);
    });

    expect(copy.snapshotTitle).toContain('{{date}}');
    expect(copy.previewTitle).toContain('{{date}}');
    expect(copy.snapshotTitleFallback).not.toContain('{{date}}');
    expect(copy.previewTitleFallback).not.toContain('{{date}}');
  });
});
