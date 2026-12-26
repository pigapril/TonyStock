import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../../../../locales/localeConfig';
import '../../styles/StockNews.css';

function formatRelativeTime(publishedAt, locale) {
    if (!publishedAt) return '';
    const date = new Date(publishedAt);
    const ms = date.getTime();
    if (Number.isNaN(ms)) return '';

    const diffSeconds = Math.round((ms - Date.now()) / 1000);
    const absSeconds = Math.abs(diffSeconds);

    if (typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function') {
        try {
            const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'narrow' });
            if (absSeconds < 3600) {
                return rtf.format(Math.round(diffSeconds / 60), 'minute');
            }
            if (absSeconds < 86400) {
                return rtf.format(Math.round(diffSeconds / 3600), 'hour');
            }
            if (absSeconds < 86400 * 7) {
                return rtf.format(Math.round(diffSeconds / 86400), 'day');
            }
        } catch (error) {
            // Fall back to short date below if RelativeTimeFormat rejects a locale.
        }
    }

    return date.toLocaleDateString(locale, { month: 'numeric', day: 'numeric' });
}

export const StockNews = memo(function StockNews({ news, symbol, onNewsClick }) {
    const { i18n } = useTranslation();
    const items = Array.isArray(news) ? news.slice(0, 3) : [];

    if (items.length === 0) {
        return <div className="stock-news-list" />;
    }

    const primary = items[0];
    const extraCount = items.length - 1;
    const intlLocale = getIntlLocale(i18n.language);
    const relativeTime = formatRelativeTime(primary.publishedAt, intlLocale);

    const handleClick = (event) => {
        event.stopPropagation();
        if (onNewsClick) {
            onNewsClick(primary, symbol, items);
        }
    };

    return (
        <div className="stock-news-list">
            <button
                type="button"
                className="stock-news-trigger"
                onClick={handleClick}
                title={primary.title}
            >
                <span
                    className="stock-news-headline"
                    lang={primary.lang || undefined}
                >
                    {primary.title}
                </span>
                <span className="stock-news-meta-row">
                    <span className="stock-news-meta-text">
                        {primary.source}
                        {relativeTime ? ` · ${relativeTime}` : ''}
                    </span>
                    {extraCount > 0 ? (
                        <span className="stock-news-more-badge">+{extraCount}</span>
                    ) : null}
                </span>
            </button>
        </div>
    );
});
