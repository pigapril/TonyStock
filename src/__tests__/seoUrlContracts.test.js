import fs from 'fs';
import path from 'path';
import { LOCALE_CODES } from '../locales/localeConfig';

const publicDir = path.resolve(__dirname, '../../public');
const origin = 'https://sentimentinsideout.com';

describe('SEO URL contracts', () => {
  const sitemap = fs.readFileSync(path.join(publicDir, 'sitemap.xml'), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '');
  const redirects = fs.readFileSync(path.join(publicDir, '_redirects'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

  it('advertises only final, canonical URLs for all six distinct UI locales', () => {
    expect(locs).toHaveLength(223);
    expect(locs.every((url) => LOCALE_CODES.some(locale => url.startsWith(`${origin}/${locale}/`))))
      .toBe(true);
    expect(locs.every((url) => url.endsWith('/'))).toBe(true);
    expect(sitemap).not.toMatch(/hreflang="zh"|https:\/\/sentimentinsideout\.com\/zh\//);
    expect(locs).not.toContain(`${origin}/en/sponsor-us/`);
    expect(locs).toContain(`${origin}/zh-TW/sponsor-us/`);
    expect(locs.some(url => LOCALE_CODES.some(locale => new URL(url).pathname === `/${locale}/watchlist/`))).toBe(false);
    const homeBlocks = [...sitemap.matchAll(/<url>[\s\S]*?<\/url>/g)]
      .map(([block]) => block)
      .filter(block => LOCALE_CODES.some(locale => block.includes(`<loc>${origin}/${locale}/</loc>`)));
    expect(homeBlocks).toHaveLength(LOCALE_CODES.length);
    homeBlocks.forEach(block => {
      expect(block).toContain(`hreflang="x-default" href="${origin}/"`);
    });
    const sponsor = [...sitemap.matchAll(/<url>[\s\S]*?<\/url>/g)]
      .map(([block]) => block)
      .find(block => block.includes(`<loc>${origin}/zh-TW/sponsor-us/</loc>`));
    expect(sponsor).toContain(`hreflang="zh-TW" href="${origin}/zh-TW/sponsor-us/"`);
    expect(sponsor).toContain(`hreflang="x-default" href="${origin}/zh-TW/sponsor-us/"`);
    expect(sponsor).not.toContain('hreflang="en"');
    expect(redirects).toContain('/zh/* /zh-TW/:splat 301!');
    expect(redirects).toContain('/:locale/watchlist /__spa__.html 200');
    expect(redirects).toContain('/:locale/watchlist/ /__spa__.html 200');
  });

  it('links indicator language alternates to URLs in the sitemap', () => {
    const indicatorBlocks = [...sitemap.matchAll(/<url>[\s\S]*?<\/url>/g)]
      .map(([block]) => block)
      .filter((block) => /<loc>[^<]*\/sentiment-indicators\/[^<]+<\/loc>/.test(block));
    expect(indicatorBlocks).toHaveLength(24 * LOCALE_CODES.length);
    const canonical = new Set(locs);

    for (const block of indicatorBlocks) {
      for (const lang of LOCALE_CODES) {
        const alternate = block.match(new RegExp(`hreflang="${lang}"\\s+href="([^"]+)"`));
        expect(alternate).not.toBeNull();
        expect(canonical.has(alternate[1])).toBe(true);
      }
    }
  });

  it('redirects wrong-language article slugs directly to published pages', () => {
    const canonical = new Set(locs);
    const articleRules = redirects.split('\n')
      .filter((line) => /^\/(?:en|zh-TW|zh)\/articles\//.test(line) && line.endsWith('301!'));
    expect(articleRules).toHaveLength(26);

    for (const rule of articleRules) {
      const [from, to, status] = rule.split(/\s+/);
      expect(status).toBe('301!');
      expect(from).not.toBe(to);
      expect(canonical.has(`${origin}${to}`)).toBe(true);
    }
  });

  it('publishes each active article in all six locales with reciprocal hreflang alternates', () => {
    const articleBlocks = [...sitemap.matchAll(/<url>[\s\S]*?<\/url>/g)]
      .map(([block]) => block)
      .filter((block) => /<loc>[^<]*\/articles\/[^/<]+\/?<\/loc>/.test(block));
    expect(articleBlocks).toHaveLength(24);

    const canonical = new Set(locs);
    for (const block of articleBlocks) {
      const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
      expect(loc).toBeTruthy();
      for (const lang of LOCALE_CODES) {
        const alternate = block.match(new RegExp(`hreflang="${lang}"\\s+href="([^"]+)"`));
        expect(alternate).not.toBeNull();
        expect(canonical.has(alternate[1])).toBe(true);
      }
      expect(block).toContain('hreflang="x-default"');
    }
  });

  it('uses the 11.56-million sample size in the Traditional Chinese public article slug', () => {
    const expected = `${origin}/zh-TW/articles/${encodeURIComponent('4.樂活五線譜1156萬筆台美股資料實測結果分析')}/`;
    expect(locs).toContain(expected);
    expect(locs).not.toContain(`${origin}/zh-TW/articles/${encodeURIComponent('4.樂活五線譜1155萬筆台美股資料實測結果分析')}/`);
    expect(redirects).toContain(`/zh-TW/articles/${encodeURIComponent('4.樂活五線譜1155萬筆台美股資料實測結果分析')} ${new URL(expected).pathname} 301!`);
  });

  it('redirects locale-less sentiment-indicators URLs by browser language with English fallback', () => {
    expect(redirects).toContain('/sentiment-indicators         /zh-TW/sentiment-indicators/        302  Language=zh-TW,zh-Hant,zh');
    expect(redirects).toContain('/sentiment-indicators         /en/sentiment-indicators/           302');
    expect(redirects).toContain('/sentiment-indicators/:slug   /en/sentiment-indicators/:slug/     302');
  });
});
