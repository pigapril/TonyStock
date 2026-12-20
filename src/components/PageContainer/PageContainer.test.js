import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import i18n from '../../i18n';
import { SITE_ORIGIN } from '../../utils/socialMetadata';
import PageContainer from './PageContainer';

const renderPage = (url, props = {}) => render(
  <I18nextProvider i18n={i18n}>
    <HelmetProvider>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/:lang/*" element={<PageContainer title="Test" {...props}>Content</PageContainer>} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>
  </I18nextProvider>
);

describe('PageContainer search metadata', () => {
  it('uses the shared title format and avoids appending the brand twice', async () => {
    const { unmount } = renderPage('/en/');

    await waitFor(() => {
      expect(document.title).toBe('Test | Sentiment Inside Out');
    });

    unmount();
  });

  it('publishes the Hong Kong locale in Open Graph and hreflang metadata', async () => {
    const { unmount } = renderPage('/zh-HK/priceanalysis');

    await waitFor(() => {
      expect(document.head.querySelector('meta[property="og:locale"]')?.content).toBe('zh_HK');
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-HK"]')?.href)
        .toBe(`${SITE_ORIGIN}/zh-HK/priceanalysis/`);
    });

    unmount();
  });

  it('publishes the Japanese locale and dedicated CNN social image', async () => {
    const { unmount } = renderPage('/ja-JP/sentiment-indicators/cnn-fear-greed/');

    await waitFor(() => {
      expect(document.head.querySelector('meta[property="og:locale"]')?.content).toBe('ja_JP');
      expect(document.head.querySelector('meta[property="og:image"]')?.content)
        .toBe(`${SITE_ORIGIN}/images/social/ja-JP/cnn-fear-greed.png`);
    });

    unmount();
  });

  it('does not append the brand when the localized title already contains it', async () => {
    const { unmount } = renderPage('/zh-CN/', {
      title: 'Sentiment Inside Out｜市场情绪分析平台'
    });

    await waitFor(() => {
      expect(document.title).toBe('Sentiment Inside Out｜市场情绪分析平台');
    });

    unmount();
  });

  it('uses sitemap-style trailing slashes for localized home alternates', async () => {
    const { unmount } = renderPage('/en/');

    await waitFor(() => {
      expect(document.head.querySelector('link[rel="alternate"][hreflang="en"]')?.href)
        .toBe(`${SITE_ORIGIN}/en/`);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-TW"]')?.href)
        .toBe(`${SITE_ORIGIN}/zh-TW/`);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="x-default"]')?.href)
        .toBe(`${SITE_ORIGIN}/`);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh"]')).toBeNull();
    });

    unmount();
  });

  it('does not invent same-slug hreflang links for translated articles', async () => {
    const canonical = `${window.location.origin}/en/articles/english-article`;
    const { unmount } = renderPage('/en/articles/english-article', {
      ogUrl: canonical,
      includeHreflang: false
    });

    await waitFor(() => {
      expect(document.head.querySelector('link[rel="canonical"]')?.href).toBe(`${SITE_ORIGIN}/en/articles/english-article/`);
      expect(document.head.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0);
    });

    unmount();
  });

  it('uses the final trailing-slash URL for indicator metadata', async () => {
    const { unmount } = renderPage('/en/sentiment-indicators/cnn-fear-greed', {
      ogUrl: `${window.location.origin}/en/sentiment-indicators/cnn-fear-greed`
    });

    await waitFor(() => {
      expect(document.head.querySelector('link[rel="canonical"]')?.href)
        .toBe(`${SITE_ORIGIN}/en/sentiment-indicators/cnn-fear-greed/`);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-TW"]')?.href)
        .toBe(`${SITE_ORIGIN}/zh-TW/sentiment-indicators/cnn-fear-greed/`);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="x-default"]')?.href)
        .toBe(`${SITE_ORIGIN}/en/sentiment-indicators/cnn-fear-greed/`);
    });

    unmount();
  });

  it('keeps structured-data action targets on the primary domain without duplicating the locale', async () => {
    const { unmount } = renderPage('/en/priceanalysis/', {
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        potentialAction: {
          '@type': 'SearchAction',
          target: 'https://deploy-preview-123--niku-stock.netlify.app/en/priceanalysis?stockCode={stockCode}'
        }
      }
    });

    await waitFor(() => {
      const jsonLd = JSON.parse(document.head.querySelector('script[type="application/ld+json"]')?.textContent);
      expect(jsonLd.potentialAction.target)
        .toBe(`${SITE_ORIGIN}/en/priceanalysis?stockCode={stockCode}`);
    });

    unmount();
  });

  it('provides a localized absolute share image and dimensions', async () => {
    const { unmount } = renderPage('/zh-TW/tw-market-sentiment/');
    await waitFor(() => {
      expect(document.head.querySelector('meta[property="og:image"]')?.content)
        .toBe(`${SITE_ORIGIN}/images/social/zh-TW/tw-market-sentiment.png`);
      expect(document.head.querySelector('meta[name="twitter:image"]')?.content)
        .toBe(document.head.querySelector('meta[property="og:image"]')?.content);
      expect(document.head.querySelector('meta[property="og:image:width"]')?.content).toBe('1200');
      expect(document.head.querySelector('meta[property="og:image:height"]')?.content).toBe('630');
      expect(document.head.querySelector('meta[property="og:image:alt"]')?.content).toBe('Test');
    });
    unmount();
  });

  it('removes tracking and fragments from canonical URLs', async () => {
    const { unmount } = renderPage('/en/momentum/?utm_source=share#rankings', {
      ogUrl: `${window.location.origin}/en/momentum?utm_source=share#rankings`
    });
    await waitFor(() => {
      expect(document.head.querySelector('link[rel="canonical"]')?.href)
        .toBe(`${SITE_ORIGIN}/en/momentum/`);
      expect(document.head.querySelector('meta[property="og:url"]')?.content)
        .toBe(`${SITE_ORIGIN}/en/momentum/`);
      expect(document.head.querySelector('meta[property="og:locale"]')?.content).toBe('en_US');
    });
    unmount();
  });

  it('keeps custom article images and noindex metadata', async () => {
    const { unmount } = renderPage('/en/articles/test/', {
      ogImage: '/images/social/en/article-1.png', ogType: 'article',
      ogImageWidth: 1200, ogImageHeight: 630, robots: 'noindex, follow', includeHreflang: false
    });
    await waitFor(() => {
      expect(document.head.querySelector('meta[property="og:image"]')?.content)
        .toBe(`${SITE_ORIGIN}/images/social/en/article-1.png`);
      expect(document.head.querySelector('meta[property="og:type"]')?.content).toBe('article');
      expect(document.head.querySelector('meta[name="robots"]')?.content).toBe('noindex, follow');
    });
    unmount();
  });

});
