export const getIndicatorSectionCopy = ({
  isHistoricalSnapshotActive,
  isRestrictedPreview,
  formattedSelectedSnapshotDate,
  formattedRestrictionCutoffDate
}) => {
  if (isHistoricalSnapshotActive) {
    if (formattedSelectedSnapshotDate) {
      return {
        titleKey: 'marketSentiment.indicators.snapshotTitle',
        titleOptions: { date: formattedSelectedSnapshotDate },
        descriptionKey: 'marketSentiment.indicators.snapshotDescription'
      };
    }

    return {
      titleKey: 'marketSentiment.indicators.snapshotTitleFallback',
      titleOptions: {},
      descriptionKey: 'marketSentiment.indicators.snapshotDescriptionFallback'
    };
  }

  if (isRestrictedPreview) {
    if (formattedRestrictionCutoffDate) {
      return {
        titleKey: 'marketSentiment.indicators.previewTitle',
        titleOptions: { date: formattedRestrictionCutoffDate },
        descriptionKey: 'marketSentiment.indicators.previewDescription'
      };
    }

    return {
      titleKey: 'marketSentiment.indicators.previewTitleFallback',
      titleOptions: {},
      descriptionKey: 'marketSentiment.indicators.previewDescriptionFallback'
    };
  }

  return {
    titleKey: 'marketSentiment.indicators.currentTitle',
    titleOptions: {},
    descriptionKey: 'marketSentiment.indicators.currentDescription'
  };
};
