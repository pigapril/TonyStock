import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createInstance } from 'i18next';

import zhTW from '../../locales/zh-TW/translation.json';
import en from '../../locales/en/translation.json';
import { LOCALE_CODES } from '../../locales/localeConfig';
import { SITE_ORIGIN } from '../../utils/socialMetadata';
import { SponsorUs } from './SponsorUs';

const renderSponsorUs = async (url = '/zh-TW/sponsor-us') => {
  const instance = createInstance();
  await instance.init({
    lng: 'zh-TW',
    fallbackLng: 'en',
    supportedLngs: LOCALE_CODES,
    resources: {
      'zh-TW': { translation: zhTW },
      en: { translation: en },
    },
    interpolation: { escapeValue: false },
  });

  return render(
    <I18nextProvider i18n={instance}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/:lang/sponsor-us" element={<SponsorUs />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    </I18nextProvider>
  );
};

describe('SponsorUs SEO hreflang contract', () => {
  it('emits only zh-TW self alternate and x-default pointing to /zh-TW/sponsor-us/', async () => {
    const expectedUrl = `${SITE_ORIGIN}/zh-TW/sponsor-us/`;
    const { unmount } = await renderSponsorUs('/zh-TW/sponsor-us');

    await waitFor(() => {
      expect(document.head.querySelector('link[rel="canonical"]')?.href).toBe(expectedUrl);
      expect(document.head.querySelector('meta[property="og:url"]')?.content).toBe(expectedUrl);

      const alternates = Array.from(
        document.head.querySelectorAll('link[rel="alternate"][hreflang]')
      ).map((link) => ({
        hreflang: link.getAttribute('hreflang'),
        href: link.getAttribute('href'),
      }));

      expect(alternates).toEqual([
        { hreflang: 'zh-TW', href: expectedUrl },
        { hreflang: 'x-default', href: expectedUrl },
      ]);
      expect(document.head.querySelector('link[rel="alternate"][hreflang="en"]')).toBeNull();
      expect(document.head.querySelector('link[rel="alternate"][hreflang="ja-JP"]')).toBeNull();
      expect(document.head.querySelector('link[rel="alternate"][hreflang="ko-KR"]')).toBeNull();
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-HK"]')).toBeNull();
      expect(document.head.querySelector('link[rel="alternate"][hreflang="zh-CN"]')).toBeNull();
    });

    unmount();
  });
});
