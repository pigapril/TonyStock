import React, { memo } from 'react';
import { useNavigate } from 'react-router-dom'; // 引入 useNavigate
import { useTranslation } from 'react-i18next'; // 引入 useTranslation
import { FaLock } from 'react-icons/fa';
import { StockHeader } from './StockHeader';
import { StockAnalysis } from './StockAnalysis';
import { StockNews } from './StockNews';
import { RemoveButton } from './RemoveButton';
import { formatPrice } from '../../../../utils/priceUtils'; // Import formatPrice
import { useAdContext } from '../../../../components/Common/InterstitialAdModal/AdContext'; // <--- 1. 導入 useAdContext
import '../../styles/StockCard.css';

// New component for the analysis result - Moved outside StockCard for clarity
const StockAnalysisResult = memo(function StockAnalysisResult({ price, analysis, analysisStatus, quoteStatus }) {
    const { t } = useTranslation(); // 使用 hook

    // 沒有價格就無法判定情緒：null 會被比較運算子當成 0，落入 price <= tl_minus_2sd
    // 而顯示「極度恐懼」——寧可顯示無資料，也不要給出假訊號。
    if (!analysis || price == null) {
        if (analysisStatus === 'pending' || quoteStatus === 'pending') {
            return <span className="analysis-result-skeleton" role="status" aria-label={t('watchlist.stockCard.analysis.loading')} />;
        }

        if (analysisStatus === 'error' || quoteStatus === 'error') {
            return <span className="status-label status-unavailable">{t('watchlist.stockCard.analysis.loadError', { defaultValue: '載入失敗' })}</span>;
        }

        if (analysisStatus === 'unavailable' || quoteStatus === 'unavailable') {
            return <span className="status-label status-unavailable">{t('watchlist.stockCard.analysis.unavailable', { defaultValue: '暫無資料' })}</span>;
        }

        return <span className="status-label">{t('watchlist.stockCard.analysis.loading')}</span>;
    }

    const { tl_plus_2sd, tl_plus_sd, tl_minus_sd, tl_minus_2sd } = analysis;
    let sentimentKey = 'sentiment.neutral'; // 預設為中性

    if (price >= tl_plus_2sd) {
        sentimentKey = 'sentiment.extremeGreed'; // 極度貪婪
    } else if (price > tl_plus_sd) {
        sentimentKey = 'sentiment.greed'; // 貪婪
    } else if (price <= tl_minus_2sd) {
        sentimentKey = 'sentiment.extremeFear'; // 極度恐懼
    } else if (price < tl_minus_sd) {
        sentimentKey = 'sentiment.fear'; // 恐懼
    }

    return (
        <span className={`status-label status-${sentimentKey.split('.')[1]}`}>
            {t(sentimentKey)}
        </span>
    );
});

export const StockCard = memo(function StockCard({
    stock,
    onNewsClick,
    onLockedAction,
    onRemove,
    isFirstInCategory,
    showRemoveButton = true,
    isEditing = false
}) {
    const navigate = useNavigate(); // 獲取 navigate 函數
    const { requestAdDisplay } = useAdContext(); // <--- 2. 獲取 requestAdDisplay
    const { t, i18n } = useTranslation(); // 在 StockCard 中也使用 hook
    const isLocked = Boolean(stock?.locked);

    const handleLockedClick = (event) => {
        event.stopPropagation();
        if (onLockedAction) {
            onLockedAction();
        }
    };

    // 點擊卡片時的處理函數
    const handleCardClick = (e) => {
        if (isEditing) {
            return;
        }

        if (isLocked) {
            if (onLockedAction) {
                onLockedAction();
            }
            return;
        }

        // 正向表列：檢查點擊目標是否在允許的區塊內
        const allowedSections = '.stock-header-section, .current-price-section, .stock-analysis-section, .stock-analysis-result-section';
        if (!e.target.closest(allowedSections)) {
            // 如果點擊的目標不在任何允許的區塊內，則不執行跳轉
            return;
        }

        // --- 3. 在導航前請求廣告顯示 ---
        // 使用 'watchlistCardClick' 作為來源，閾值設為 1 (可以按需調整)
        requestAdDisplay('watchlistCardClick', 1);
        // --- 廣告請求結束 ---

        // 導航到 PriceAnalysis 頁面，並帶上參數和 state
        navigate(
            `/${i18n.language}/priceanalysis?stockCode=${stock.symbol}&years=3.5`,
            { state: { fromWatchlist: true } } // <--- 新增 state
        );
    };

    return (
        <div
            className={`stock-item${isEditing ? ' stock-item--editing' : ''}${isLocked ? ' stock-item--locked' : ''}`}
            onClick={handleCardClick}
            style={{ cursor: isEditing ? 'grab' : 'pointer' }}
        >
            <div className="stock-header-section">
                <StockHeader stock={stock} />
            </div>
            <div className="current-price-section">
                {isLocked ? (
                    <span className="stock-locked-pill" aria-label={t('watchlist.frozenPreview.lockedLabel')}>
                        <FaLock aria-hidden="true" />
                    </span>
                ) : (
                    <span className="current-price">
                        ${formatPrice(stock.price)}
                    </span>
                )}
            </div>
            <div className="stock-analysis-container-mobile">
                <div className="stock-analysis-section">
                    {isLocked ? (
                        <button
                            type="button"
                            className="stock-locked-field stock-locked-field--analysis"
                            onClick={handleLockedClick}
                            aria-label={t('watchlist.frozenPreview.unlockAnalysisAria')}
                        >
                            <span className="stock-locked-bar" aria-hidden="true" />
                            <FaLock aria-hidden="true" />
                        </button>
                    ) : (
                        <StockAnalysis
                            price={stock.price}
                            analysis={stock.analysis}
                            analysisStatus={stock.analysisStatus}
                            quoteStatus={stock.quoteStatus}
                        />
                    )}
                </div>
                <div className="stock-analysis-result-section">
                    {isLocked ? (
                        <button
                            type="button"
                            className="stock-locked-sentiment"
                            onClick={handleLockedClick}
                        >
                            <FaLock aria-hidden="true" />
                            <span>PRO</span>
                        </button>
                    ) : (
                        <StockAnalysisResult
                            price={stock.price}
                            analysis={stock.analysis}
                            analysisStatus={stock.analysisStatus}
                            quoteStatus={stock.quoteStatus}
                        />
                    )}
                </div>
            </div>
            <div className="stock-news-section">
                {isLocked ? (
                    <button
                        type="button"
                        className="stock-locked-field stock-locked-field--news"
                        onClick={handleLockedClick}
                    >
                        <FaLock aria-hidden="true" />
                        <span>{t('watchlist.frozenPreview.lockedNews')}</span>
                    </button>
                ) : (
                    <StockNews
                        news={stock.news}
                        symbol={stock.symbol}
                        onNewsClick={onNewsClick}
                    />
                )}
            </div>
            <div className="remove-button-section">
                {showRemoveButton ? (
                    <RemoveButton
                        symbol={stock.symbol}
                        onRemove={() => onRemove(stock.id)}
                    />
                ) : (
                    <div className="remove-button-placeholder" aria-hidden="true" />
                )}
            </div>
        </div>
    );
});
