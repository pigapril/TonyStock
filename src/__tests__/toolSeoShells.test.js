import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { LOCALE_CODES } from '../locales/localeConfig';

const frontendRoot = path.resolve(__dirname, '../..');
const scriptPath = path.join(frontendRoot, 'scripts', 'generate-seo-shells.js');
const origin = 'https://sentimentinsideout.com';

const TOOL_ROUTES = [
  { basePath: '', routeKey: 'home' },
  { basePath: '/priceanalysis', routeKey: 'priceAnalysis' },
  { basePath: '/market-sentiment', routeKey: 'usMarketSentiment' },
  { basePath: '/tw-market-sentiment', routeKey: 'twMarketSentiment' },
  { basePath: '/momentum', routeKey: 'momentum' },
];

function extractJsonLdScripts(html) {
  const matches = [
    ...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ];
  return matches.map((m) => JSON.parse(m[1]));
}

describe('Tool SEO static shells, SoftwareApplication JSON-LD, and llms.txt', () => {
  let tempBuildDir;

  beforeAll(() => {
    tempBuildDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sio-tool-seo-'));
    const minimalTemplate = [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head><meta charset="utf-8" /><title>Placeholder</title></head>',
      '<body><div id="root"></div></body>',
      '</html>',
    ].join('');
    fs.writeFileSync(path.join(tempBuildDir, 'index.html'), minimalTemplate, 'utf8');

    const env = { ...process.env, SEO_BUILD_DIR: tempBuildDir };
    const firstRun = spawnSync(process.execPath, [scriptPath], { cwd: frontendRoot, env, encoding: 'utf8' });
    if (firstRun.status !== 0) {
      throw new Error(`First generate-seo-shells run failed:\n${firstRun.stderr || firstRun.stdout}`);
    }
    // Run a second time to verify idempotency (no duplicate tags or nested shells).
    const secondRun = spawnSync(process.execPath, [scriptPath], { cwd: frontendRoot, env, encoding: 'utf8' });
    if (secondRun.status !== 0) {
      throw new Error(`Second generate-seo-shells run failed:\n${secondRun.stderr || secondRun.stdout}`);
    }
  });

  afterAll(() => {
    if (tempBuildDir && fs.existsSync(tempBuildDir)) {
      fs.rmSync(tempBuildDir, { recursive: true, force: true });
    }
  });

  it('injects static tool markup and SoftwareApplication/WebApplication JSON-LD for bare root /', () => {
    const html = fs.readFileSync(path.join(tempBuildDir, 'index.html'), 'utf8');
    expect(html.match(/data-seo-tool="true"/g)).toHaveLength(1);
    expect(html).toContain('data-seo-route="home"');
    expect(html).toContain('<h1>');
    expect(html).toContain('/en/subscription-plans/');

    const jsonLds = extractJsonLdScripts(html);
    expect(jsonLds).toHaveLength(1);
    const graph = jsonLds[0]['@graph'];
    expect(Array.isArray(graph)).toBe(true);
    const appNode = graph.find((node) => Array.isArray(node['@type']) && node['@type'].includes('SoftwareApplication'));
    expect(appNode).toBeDefined();
    expect(appNode['@type']).toContain('WebApplication');
    expect(appNode.url).toBe(`${origin}/`);
    expect(appNode.inLanguage).toBe('en');
    expect(appNode.offers.map((o) => o.price)).toEqual(['0', '199', '1990']);
  });

  it.each(
    TOOL_ROUTES.flatMap((route) => LOCALE_CODES.map((lang) => ({ ...route, lang })))
  )('generates valid tool shell and JSON-LD for $lang$basePath ($routeKey)', ({ basePath, routeKey, lang }) => {
    const filePath = basePath === ''
      ? path.join(tempBuildDir, lang, 'index.html')
      : path.join(tempBuildDir, lang, basePath.slice(1), 'index.html');
    const html = fs.readFileSync(filePath, 'utf8');

    expect(html.match(/data-seo-tool="true"/g)).toHaveLength(1);
    expect(html).toContain(`data-seo-route="${routeKey}"`);
    expect(html).toContain(`href="/${lang}/subscription-plans/"`);
    expect(html).toContain('<h1>');

    const jsonLds = extractJsonLdScripts(html);
    expect(jsonLds).toHaveLength(1);
    const parsed = jsonLds[0];
    const appNode = routeKey === 'home'
      ? parsed['@graph'].find((node) => Array.isArray(node['@type']) && node['@type'].includes('SoftwareApplication'))
      : parsed;

    expect(appNode).toBeDefined();
    expect(appNode['@type']).toEqual(['SoftwareApplication', 'WebApplication']);
    expect(appNode.inLanguage).toBe(lang);
    expect(appNode.url).toBe(basePath === '' ? `${origin}/${lang}/` : `${origin}/${lang}${basePath}/`);
    expect(appNode.featureList.length).toBeGreaterThanOrEqual(3);
    expect(appNode.offers.map((o) => [o.price, o.priceCurrency])).toEqual([
      ['0', 'TWD'],
      ['199', 'TWD'],
      ['1990', 'TWD'],
    ]);

    if (routeKey === 'priceAnalysis') {
      expect(appNode.potentialAction?.['@type']).toBe('SearchAction');
    }
  });

  it('publishes a valid public/llms.txt referencing canonical public URLs', () => {
    const llmsPath = path.join(frontendRoot, 'public', 'llms.txt');
    const sitemapPath = path.join(frontendRoot, 'public', 'sitemap.xml');
    const llms = fs.readFileSync(llmsPath, 'utf8');
    const sitemap = fs.readFileSync(sitemapPath, 'utf8').replace(/<!--[\s\S]*?-->/g, '');

    expect(llms).toContain('# Sentiment Inside Out (SIO)');
    expect(llms).toContain('Free Plan');
    expect(llms).toContain('Pro Plan');
    expect(llms).not.toMatch(/https:\/\/sentimentinsideout\.com\/zh\//);
    expect(llms.toLowerCase()).not.toContain('netflix');

    const urls = [...llms.matchAll(/https:\/\/sentimentinsideout\.com[^\s)]+/g)].map((m) => m[0]);
    expect(urls.length).toBeGreaterThanOrEqual(12);
    for (const url of urls) {
      if (url.endsWith('/subscription-plans/')) continue;
      expect(sitemap).toContain(`<loc>${url}</loc>`);
    }
  });
});
