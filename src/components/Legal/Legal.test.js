import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createInstance } from 'i18next';

import en from '../../locales/en/translation.json';
import zhTW from '../../locales/zh-TW/translation.json';
import zhHK from '../../locales/zh-HK/translation.json';
import zhCN from '../../locales/zh-CN/translation.json';
import koKR from '../../locales/ko-KR/translation.json';
import jaJP from '../../locales/ja-JP/translation.json';
import { Legal } from './Legal';

jest.mock('react-markdown', () => ({
  __esModule: true,
  default: ({ children }) => <div data-testid="markdown-body">{children}</div>,
}));

const RESOURCES = {
  en: { translation: en },
  'zh-TW': { translation: zhTW },
  'zh-HK': { translation: zhHK },
  'zh-CN': { translation: zhCN },
  'ko-KR': { translation: koKR },
  'ja-JP': { translation: jaJP },
};

const renderLegal = async (lang) => {
  const instance = createInstance();
  await instance.init({
    lng: lang,
    fallbackLng: 'en',
    supportedLngs: Object.keys(RESOURCES),
    resources: RESOURCES,
    interpolation: { escapeValue: false },
  });

  return render(
    <I18nextProvider i18n={instance}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[`/${lang}/legal`]}>
          <Routes>
            <Route path="/:lang/legal" element={<Legal />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    </I18nextProvider>
  );
};

describe('Legal locale document resolution', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => '# 利用規約\n\n## 1. 定義\nテスト本文',
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('loads the dedicated Japanese legal document and sets ja-JP metadata for ja-JP', async () => {
    const { container, unmount } = await renderLegal('ja-JP');

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/docs/T&C/ja-jp_T&C_20261008.md');
      const content = container.querySelector('.legal-content');
      expect(content).toHaveAttribute('lang', 'ja-JP');
      const jsonLdScript = document.head.querySelector('script[type="application/ld+json"]');
      expect(jsonLdScript).not.toBeNull();
      const jsonLd = JSON.parse(jsonLdScript.textContent);
      expect(jsonLd.inLanguage).toBe('ja-JP');
    });

    unmount();
  });

  it.each([
    ['zh-TW', '/docs/T&C/zh-tw_T&C_20261008.md', 'zh-TW'],
    ['zh-HK', '/docs/T&C/zh-tw_T&C_20261008.md', 'zh-TW'],
    ['zh-CN', '/docs/T&C/zh-cn_T&C_20261008.md', 'zh-CN'],
    ['ko-KR', '/docs/T&C/ko-kr_T&C_20261008.md', 'ko-KR'],
    ['en', '/docs/T&C/en_T&C_20261008.md', 'en'],
  ])('keeps existing legal document mapping for %s', async (lang, expectedPath, expectedContentLocale) => {
    const { container, unmount } = await renderLegal(lang);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(expectedPath);
      expect(container.querySelector('.legal-content')).toHaveAttribute('lang', expectedContentLocale);
    });

    unmount();
  });

  it('ships a complete Japanese T&C and Privacy Policy document with preserved legal invariants', () => {
    const docPath = path.resolve(__dirname, '../../../public/docs/T&C/ja-jp_T&C_20261008.md');
    expect(fs.existsSync(docPath)).toBe(true);
    const content = fs.readFileSync(docPath, 'utf8');

    expect(content).toContain('# 利用規約');
    expect(content).toContain('# プライバシーポリシー (Privacy Policy)');
    for (let i = 1; i <= 14; i += 1) {
      expect(content).toContain(`## ${i}. `);
    }
    expect(content).toContain('## お問い合わせ');
    expect(content).toContain('Sentiment Inside Out');
    expect(content).toContain('LOHAS Five-Line');
    expect(content).toContain('ECPay');
    expect(content).toContain('市場心理');
    expect(content).not.toContain('市場センチメント');
    expect(content).toContain('NT$2');
    expect(content).toContain('NT$3,000');
    expect(content).toContain('14日間');
    expect(content).toContain('30日前');
    expect(content).toContain('中華民国（台湾）法');
    expect(content).toContain('台湾台北地方裁判所');
    expect(content).toContain('support@sentimentinsideout.com');
  });

  it.each([
    ['en_T&C_20261008.md', ['Traditional Chinese (Taiwan and Hong Kong)', 'Simplified Chinese', 'English', 'Korean', 'Japanese']],
    ['zh-tw_T&C_20261008.md', ['繁體中文（台灣、香港）', '簡體中文', '英文', '韓文', '日文']],
    ['zh-cn_T&C_20261008.md', ['繁体中文（台湾、香港）', '简体中文', '英文', '韩文', '日文']],
    ['ko-kr_T&C_20261008.md', ['번체 중국어(대만·홍콩)', '간체 중국어', '영어', '한국어', '일본어']],
    ['ja-jp_T&C_20261008.md', ['繁体字中国語（台湾・香港）', '簡体字中国語', '英語', '韓国語', '日本語']],
  ])('lists all six supported website interface locales accurately in %s', (filename, expectedLanguages) => {
    const docPath = path.resolve(__dirname, '../../../public/docs/T&C', filename);
    const content = fs.readFileSync(docPath, 'utf8');
    expectedLanguages.forEach((label) => {
      expect(content).toContain(label);
    });
  });
});
