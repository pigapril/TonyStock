import { preloadInitialRouteResources } from '../preloadInitialRouteResources';
import { commonLocaleLoaders, routeLocaleLoaders } from '../localeResources.generated';
import { SentimentIndicatorPage } from '../../components/SentimentBoard/loadSentimentIndicatorPage';
import { HomePage } from '../../components/Home/loadHomePage';

jest.mock('../localeResources.generated', () => ({
  commonLocaleLoaders: {
    en: jest.fn(() => Promise.resolve({ default: { common: true } })),
    'zh-TW': jest.fn(() => Promise.resolve({ default: { common: true } })),
    'zh-HK': jest.fn(() => Promise.resolve({ default: { common: true } })),
  },
  routeLocaleLoaders: {
    en: {
      indicatorsExternal: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsBofa: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsUs: jest.fn(() => Promise.resolve({ default: {} })),
    },
    'zh-TW': {
      indicatorsExternal: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsBofa: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsUs: jest.fn(() => Promise.resolve({ default: {} })),
    },
    'zh-HK': {
      indicatorsExternal: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsBofa: jest.fn(() => Promise.resolve({ default: {} })),
      indicatorsUs: jest.fn(() => Promise.resolve({ default: {} })),
    },
  },
}));

jest.mock('../../components/SentimentBoard/loadSentimentIndicatorPage', () => ({
  SentimentIndicatorPage: Object.assign(() => null, {
    preload: jest.fn(() => Promise.resolve({ default: () => null })),
  }),
}));

jest.mock('../../components/Home/loadHomePage', () => ({
  HomePage: Object.assign(() => null, {
    preload: jest.fn(() => Promise.resolve({ default: () => null })),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

test('preloads only the BofA page groups, common copy, and matching page chunk', async () => {
  await preloadInitialRouteResources({
    pathname: '/en/sentiment-indicators/bofa-bull-bear/',
    browserLanguage: 'zh-TW',
  });

  expect(commonLocaleLoaders.en).toHaveBeenCalledTimes(1);
  expect(commonLocaleLoaders['zh-TW']).not.toHaveBeenCalled();
  expect(routeLocaleLoaders.en.indicatorsExternal).toHaveBeenCalledTimes(1);
  expect(routeLocaleLoaders.en.indicatorsBofa).toHaveBeenCalledTimes(1);
  expect(routeLocaleLoaders.en.indicatorsUs).not.toHaveBeenCalled();
  expect(SentimentIndicatorPage.preload).toHaveBeenCalledTimes(1);
  expect(HomePage.preload).not.toHaveBeenCalled();
});

test.each([
  { pathname: '/', browserLanguage: 'zh-TW', locales: ['zh-TW', 'en'] },
  { pathname: '/en/', browserLanguage: 'zh-TW', locales: ['en'] },
  { pathname: '/zh-TW/', browserLanguage: 'en-US', locales: ['zh-TW', 'en'] },
  { pathname: '/en', browserLanguage: 'zh-TW', locales: ['en'] },
  { pathname: '/EN', browserLanguage: 'zh-TW', locales: ['en'] },
  { pathname: '/zh-TW', browserLanguage: 'en-US', locales: ['zh-TW', 'en'] },
  { pathname: '/zh-tw', browserLanguage: 'en-US', locales: ['zh-TW', 'en'] },
  { pathname: '/zh', browserLanguage: 'en-US', locales: ['zh-TW', 'en'] },
])('preloads the homepage module and locale chain for $pathname', async ({ pathname, browserLanguage, locales }) => {
  await preloadInitialRouteResources({ pathname, browserLanguage });

  expect(HomePage.preload).toHaveBeenCalledTimes(1);
  locales.forEach(locale => expect(commonLocaleLoaders[locale]).toHaveBeenCalledTimes(1));
  expect(SentimentIndicatorPage.preload).not.toHaveBeenCalled();
  expect(Object.values(routeLocaleLoaders).flatMap(groups => Object.values(groups)).every(loader => !loader.mock.calls.length)).toBe(true);
});

test.each([
  '/about',
  '/priceanalysis',
  '/unknown',
])('does not preload the homepage chunk for an unprefixed non-root path (%s)', async pathname => {
  await preloadInitialRouteResources({ pathname, browserLanguage: 'en-US' });

  expect(HomePage.preload).not.toHaveBeenCalled();
  expect(SentimentIndicatorPage.preload).not.toHaveBeenCalled();
});

test('preloads the configured locale fallback chain for a localized BofA page', async () => {
  await preloadInitialRouteResources({
    pathname: '/zh-TW/sentiment-indicators/bofa-bull-bear',
    browserLanguage: 'en-US',
  });

  for (const locale of ['zh-TW', 'en']) {
    expect(commonLocaleLoaders[locale]).toHaveBeenCalledTimes(1);
    expect(routeLocaleLoaders[locale].indicatorsExternal).toHaveBeenCalledTimes(1);
    expect(routeLocaleLoaders[locale].indicatorsBofa).toHaveBeenCalledTimes(1);
  }
  expect(SentimentIndicatorPage.preload).toHaveBeenCalledTimes(1);
});

test('accepts the legacy zh URL alias and canonicalizes its resource chain', async () => {
  await preloadInitialRouteResources({
    pathname: '/zh/sentiment-indicators/cnn-fear-greed',
    browserLanguage: 'en-US',
  });

  for (const locale of ['zh-TW', 'en']) {
    expect(commonLocaleLoaders[locale]).toHaveBeenCalledTimes(1);
    expect(routeLocaleLoaders[locale].indicatorsExternal).toHaveBeenCalledTimes(1);
    expect(routeLocaleLoaders[locale].indicatorsBofa).not.toHaveBeenCalled();
  }
  expect(SentimentIndicatorPage.preload).toHaveBeenCalledTimes(1);
});

test.each([
  '/sentiment-indicators/bofa-bull-bear',
  '/unsupported/sentiment-indicators/bofa-bull-bear',
  '/en/sentiment-indicators/not-published',
  '/en/sentiment-indicators/BOFA-BULL-BEAR',
  '/en/market-sentiment',
  '/en/NK-Admin',
])('does not preload route resources or the indicator page chunk for %s', async pathname => {
  await preloadInitialRouteResources({ pathname, browserLanguage: 'en-US' });

  expect(Object.values(routeLocaleLoaders).flatMap(groups => Object.values(groups)).every(loader => !loader.mock.calls.length)).toBe(true);
  expect(SentimentIndicatorPage.preload).not.toHaveBeenCalled();
  expect(HomePage.preload).not.toHaveBeenCalled();
});

test('a failed background preload is swallowed and does not prevent other modules from starting', async () => {
  commonLocaleLoaders.en.mockRejectedValueOnce(new Error('offline'));

  await expect(preloadInitialRouteResources({
    pathname: '/en/sentiment-indicators/bofa-bull-bear',
    browserLanguage: 'en-US',
  })).resolves.toBeDefined();

  expect(routeLocaleLoaders.en.indicatorsExternal).toHaveBeenCalledTimes(1);
  expect(routeLocaleLoaders.en.indicatorsBofa).toHaveBeenCalledTimes(1);
  expect(SentimentIndicatorPage.preload).toHaveBeenCalledTimes(1);
});

test('a failed homepage preload is swallowed so normal app rendering can retry it', async () => {
  HomePage.preload.mockRejectedValueOnce(new Error('offline'));

  await expect(preloadInitialRouteResources({ pathname: '/en/', browserLanguage: 'en-US' })).resolves.toBeDefined();

  expect(HomePage.preload).toHaveBeenCalledTimes(1);
  expect(commonLocaleLoaders.en).toHaveBeenCalledTimes(1);
});
