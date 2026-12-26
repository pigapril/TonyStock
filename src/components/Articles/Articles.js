import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import PageContainer from '../PageContainer/PageContainer';
import { getAllArticles } from '../../utils/articleUtils';
import imageDimensions from '../../config/articleImageDimensions.json';
import './Articles.css';
import { useTranslation } from 'react-i18next';

export function Articles() {
    const { t, i18n } = useTranslation();
    const currentLang = i18n.language;
    const [articles, setArticles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const loadArticles = async () => {
            setLoading(true);
            setError(null);
            try {
                const articleList = await getAllArticles(currentLang);
                setArticles(articleList);

                // 當使用者進入文章列表頁面時，標記為已查看最新文章
                if (articleList && articleList.length > 0) {
                    const latestArticle = articleList[articleList.length - 1];
                    const latestArticleSlug = latestArticle.originalSlug || latestArticle.slug;
                    localStorage.setItem('lastViewedArticleSlug', latestArticleSlug);
                }
            } catch (err) {
                console.error("Failed to load articles:", err);
                setError(err);
            } finally {
                setLoading(false);
            }
        };
        loadArticles();
    }, [currentLang]);

    const articlesJsonLd = useMemo(() => ({
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        "name": t('articles.jsonLdName'),
        "description": t('articles.jsonLdDescription'),
        "url": `${window.location.origin}/${currentLang}/articles`,
        "inLanguage": currentLang
    }), [t, currentLang]);

    if (loading) {
        return (
            <div className="articles-page">
                <PageContainer title={t('articles.pageTitle')} description={t('articles.pageDescription')}>
                    <div className="articles-shell">{t('common.loading')}</div>
                </PageContainer>
            </div>
        );
    }

    if (error) {
        return (
            <div className="articles-page">
                <PageContainer title={t('articles.pageTitle')} description={t('articles.pageDescription')}>
                    <div className="articles-shell">{t('common.errorLoading')}</div>
                </PageContainer>
            </div>
        );
    }

    return (
        <div className="articles-page">
            <PageContainer
                title={t('articles.pageTitle')}
                description={t('articles.pageDescription')}
                keywords={t('articles.keywords')}
                ogUrl={`${window.location.origin}/${currentLang}/articles`}
                jsonLd={articlesJsonLd}
            >
                <div className="articles-shell">
                    <header className="articles-header">
                        <h1 className="articles-title">{t('articles.heading')}</h1>
                        <p className="articles-intro">{t('articles.intro')}</p>

                        {/* 導向指標總覽：文章是工具教學與觀念說明，想直接看數字的人從這裡走。 */}
                        <Link className="articles-boardLink" to={`/${currentLang}/sentiment-indicators`}>
                            {t('articles.boardLink')}
                        </Link>
                    </header>

                    <ul className="articles-list">
                        {articles.filter(article => article.content).reverse().map(article => {
                            const coverPath = `/articles/${article.originalSlug}/image-cover.${article.originalSlug.startsWith('5.') ? 'svg' : 'png'}`;
                            return (
                                <li key={article.id} className="article-item">
                                    <Link
                                        className="article-card-link"
                                        to={`/${article.lang || currentLang}/articles/${article.slug}/`}
                                    >
                                        <article className="article-card">
                                            <div className="article-cover">
                                                <img
                                                    src={coverPath}
                                                    {...imageDimensions[coverPath]}
                                                    alt={article.title}
                                                    loading="lazy"
                                                />
                                            </div>
                                            <div className="article-content">
                                                <div className="article-meta">
                                                    <span className="article-tag">{article.category || t('articles.noCategory')}</span>
                                                    <span className="article-date">{article.date || t('articles.noDate')}</span>
                                                </div>
                                                <h2 className="article-title">{article.title}</h2>
                                                {article.description ? (
                                                    <p className="article-description">{article.description}</p>
                                                ) : null}
                                            </div>
                                        </article>
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </PageContainer>
        </div>
    );
}
