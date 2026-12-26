import React from 'react';
import { getLohasGuideArticleUrl } from './articleUrl';

/**
 * 頁尾說明。
 *
 * 原本是四個分頁的說明區（318px、永遠在第一屏外）。五條線與樂活通道的細節
 * 已經移到欄位旁的問號說明裡，這裡只留「這是什麼」與使用前提，深入內容連到文章，
 * 避免同一份概念同時住在頁面和文章兩個地方而各自走樣。
 */
function PriceAnalysisDescription({ t, articleUrl = getLohasGuideArticleUrl() }) {
  return (
    <div className="bottom-description-section">
      <div className="description-card">
        <h3 className="description-card__title">
          {t('priceAnalysis.description.overview.title')}
        </h3>
        <p className="description-card__body">
          {t('priceAnalysis.description.overview.content')}
        </p>
        <ul className="description-card__notes">
          <li>{t('priceAnalysis.description.tips.usage')}</li>
          <li>{t('priceAnalysis.description.tips.limitation')}</li>
        </ul>
        <a
          className="description-card__link"
          href={articleUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('priceAnalysis.description.overview.readMore')}
        </a>
      </div>
    </div>
  );
}

export default React.memo(PriceAnalysisDescription);
