import React from 'react';
import { Dialog } from '../Common/Dialog/Dialog';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../../locales/localeConfig';

function NewsDialog({ news, newsList, symbol, open, onClose }) {
    const { t, i18n } = useTranslation();
    const items = Array.isArray(newsList) && newsList.length > 0
        ? newsList.slice(0, 3)
        : (news ? [news] : []);

    if (items.length === 0) return null;

    const intlLocale = getIntlLocale(i18n.language);
    const dialogTitle = symbol
        ? `${symbol} · ${t('watchlist.newsDialog.title')}`
        : t('watchlist.newsDialog.title');

    const formatDate = (dateString) => {
        if (!dateString) return '';
        const date = new Date(dateString);
        if (Number.isNaN(date.getTime())) return '';
        return date.toLocaleDateString(intlLocale, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            title={dialogTitle}
            maxWidth="md"
        >
            <div className="news-dialog-content">
                <ul className="news-dialog-list" role="list">
                    {items.map((item, index) => {
                        const formattedDate = formatDate(item.publishedAt);
                        return (
                            <li key={item.url || `${item.title}-${index}`} className="news-dialog-item">
                                <article lang={item.lang || undefined}>
                                    <div className="news-dialog-header">
                                        <h3 className="news-dialog-title">{item.title}</h3>
                                        <div className="news-dialog-meta">
                                            <span className="news-dialog-source">{item.source}</span>
                                            {formattedDate ? (
                                                <span className="news-dialog-date">{formattedDate}</span>
                                            ) : null}
                                        </div>
                                    </div>
                                    {item.imageUrl ? (
                                        <img
                                            src={item.imageUrl}
                                            alt=""
                                            className="news-dialog-image"
                                            loading="lazy"
                                        />
                                    ) : null}
                                    {item.description ? (
                                        <p className="news-dialog-description">{item.description}</p>
                                    ) : null}
                                    <a
                                        href={item.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="news-dialog-link"
                                        aria-label={`${t('watchlist.newsDialog.readFullStory')} - ${item.title}`}
                                    >
                                        {t('watchlist.newsDialog.readFullStory')}
                                    </a>
                                </article>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </Dialog>
    );
}

export default NewsDialog;
