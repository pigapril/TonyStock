import fs from 'fs';
import path from 'path';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n';
import { getLohasGuideArticleUrl } from '../articleUrl';
import InfoPopover from '../InfoPopover';
import PriceAnalysisSummary from '../PriceAnalysisSummary';
import PriceAnalysisDescription from '../PriceAnalysisDescription';
import { PriceAnalysis } from '../PriceAnalysis';
import zhTW from '../../../locales/zh-TW/translation.json';
import en from '../../../locales/en/translation.json';
import jaJP from '../../../locales/ja-JP/translation.json';

jest.mock('react-responsive', () => ({
  useMediaQuery: jest.fn(() => false)
}));

jest.mock('react-chartjs-2', () => ({
  Line: require('react').forwardRef((props, ref) => <div ref={ref} data-testid="price-analysis-line-chart" {...props} />)
}));

jest.mock('../../PageContainer/PageContainer', () => ({
  __esModule: true,
  default: ({ children }) => <div data-testid="page-container">{children}</div>
}));

jest.mock('../../ULBandChart/ULBandChart', () => ({
  __esModule: true,
  default: () => <div data-testid="ul-band-chart" />
}));

jest.mock('../../../utils/enhancedApiClient', () => ({
  get: jest.fn().mockResolvedValue({ data: { data: [] } })
}));

jest.mock('../../../utils/productAnalytics', () => ({ trackProductEvent: jest.fn() }));

jest.mock('../../../components/Auth/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, checkAuthStatus: jest.fn() })
}));

jest.mock('../../../components/Common/Dialog/useDialog', () => ({
  useDialog: () => ({ dialog: { isOpen: false }, openDialog: jest.fn() })
}));

jest.mock('../../../components/Common/InterstitialAdModal/AdContext', () => ({
  useAdContext: () => ({ requestAdDisplay: jest.fn(), requestTrialPromotion: jest.fn() })
}));

jest.mock('../../../components/Watchlist/hooks/useToastManager', () => ({
  useToastManager: () => ({ showToast: jest.fn(), toast: null, hideToast: jest.fn() })
}));

jest.mock('../../../components/Watchlist/services/watchlistService', () => ({
  __esModule: true,
  default: { getCategoriesLite: jest.fn().mockResolvedValue([]) }
}));

jest.mock('../../../utils/freeStockListUtils', () => ({
  isStockAllowed: jest.fn(() => true),
  getFreeStockList: jest.fn(() => []),
  getStocksByRegion: jest.fn(() => Promise.resolve({}))
}));

describe('getLohasGuideArticleUrl', () => {
  it.each([
    ['zh-TW', `/zh-TW/articles/${encodeURIComponent('1.用樂活五線譜分析價格趨勢與情緒')}/`],
    ['zh', `/zh-TW/articles/${encodeURIComponent('1.用樂活五線譜分析價格趨勢與情緒')}/`],
    ['zh-HK', `/zh-HK/articles/${encodeURIComponent('1.用樂活五線譜分析價格趨勢與情緒')}/`],
    ['zh-CN', '/zh-CN/articles/lohas-five-line-analysis-price-trends-sentiment/'],
    ['en', '/en/articles/analyzing-price-trends-and-sentiment-with-lohas-five-line-analysis/'],
    ['ja-JP', '/ja-JP/articles/lohas-five-line-analysis-price-trends-and-sentiment/'],
    ['ko-KR', '/ko-KR/articles/lohas-five-line-analysis-price-trends-and-sentiment/'],
    ['fr-FR', '/en/articles/analyzing-price-trends-and-sentiment-with-lohas-five-line-analysis/']
  ])('resolves locale %s to %s', (locale, expectedUrl) => {
    expect(getLohasGuideArticleUrl(locale)).toBe(expectedUrl);
  });
});

describe('InfoPopover and PriceAnalysisDescription article links', () => {
  it('renders article link inside InfoPopover when opened', () => {
    render(
      <InfoPopover
        label="Sentiment"
        title="What is sentiment?"
        points={['Point A']}
        articleUrl="/en/articles/analyzing-price-trends-and-sentiment-with-lohas-five-line-analysis/"
        articleLinkText="For detailed instructions, please see the article"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sentiment' }));
    const link = screen.getByRole('link', { name: /For detailed instructions, please see the article/i });
    expect(link).toHaveAttribute('href', '/en/articles/analyzing-price-trends-and-sentiment-with-lohas-five-line-analysis/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('wires localized articleUrl into all 3 InfoPopovers in PriceAnalysisSummary', () => {
    const t = (key) => key.split('.').reduce((value, part) => value?.[part], jaJP);
    const jaUrl = getLohasGuideArticleUrl('ja-JP');

    render(<PriceAnalysisSummary t={t} displayedHorizonKey="long" articleUrl={jaUrl} />);

    const triggers = screen.getAllByRole('button', { name: /.+/ });
    expect(triggers).toHaveLength(3);
    triggers.forEach((trigger) => {
      fireEvent.click(trigger);
      const link = screen.getByRole('link', { name: new RegExp(jaJP.priceAnalysis.description.overview.readMore) });
      expect(link).toHaveAttribute('href', jaUrl);
      fireEvent.click(trigger);
    });
  });

  it('uses provided localized articleUrl in PriceAnalysisDescription', () => {
    const t = (key) => key.split('.').reduce((value, part) => value?.[part], en);
    const enUrl = getLohasGuideArticleUrl('en');

    render(<PriceAnalysisDescription t={t} articleUrl={enUrl} />);
    const link = screen.getByRole('link', { name: en.priceAnalysis.description.overview.readMore });
    expect(link).toHaveAttribute('href', enUrl);
  });
});

describe('PriceAnalysis desktop summary layout CSS', () => {
  it('removes 150px max-width bottleneck and keeps desktop labels + ? inline', () => {
    const css = fs.readFileSync(path.join(__dirname, '../PriceAnalysis.css'), 'utf8');
    expect(css).toMatch(/\.price-analysis-view \.pa-workspace \.analysis-result\s*\{[^}]*justify-content:\s*space-evenly\s*;/);
    expect(css).toMatch(/\.price-analysis-view \.pa-workspace \.analysis-item\s*\{[^}]*max-width:\s*none\s*;/);
    expect(css).toMatch(/\.price-analysis-view \.pa-workspace \.analysis-label\s*\{[^}]*display:\s*inline-flex\s*;[^}]*white-space:\s*nowrap\s*;/);
  });

  it('keeps overview trigger on its own quiet row beneath pa-intro subtitle without forcing p inline', () => {
    const css = fs.readFileSync(path.join(__dirname, '../PriceAnalysis.css'), 'utf8');
    expect(css).not.toMatch(/\.price-analysis-view \.pa-intro p\s*\{[^}]*display:\s*inline\s*;/);
    expect(css).toMatch(/\.price-analysis-view \.pa-overview-trigger\s*\{[^}]*border:\s*0\s*;[^}]*background:\s*transparent\s*;/);
  });
});

describe('PriceAnalysis overview dialog in pa-intro', () => {
  afterEach(async () => {
    await i18n.changeLanguage('zh-TW');
  });

  it('opens overview dialog from header trigger with localized copy and article link, and closes it', async () => {
    await i18n.changeLanguage('en');

    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={['/en/priceanalysis']}>
          <PriceAnalysis />
        </MemoryRouter>
      </I18nextProvider>
    );

    const trigger = screen.getByRole('button', { name: en.priceAnalysis.description.overview.title });
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: en.priceAnalysis.description.overview.title });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText(en.priceAnalysis.description.overview.content)).toBeInTheDocument();
    expect(screen.getByText(en.priceAnalysis.description.tips.usage)).toBeInTheDocument();
    expect(screen.getByText(en.priceAnalysis.description.tips.limitation)).toBeInTheDocument();

    const link = screen.getByRole('link', { name: new RegExp(en.priceAnalysis.description.overview.readMore) });
    expect(link).toHaveAttribute('href', getLohasGuideArticleUrl('en'));

    const closeBtn = screen.getByRole('button', { name: en.dialog?.closeAriaLabel || /close/i });
    fireEvent.click(closeBtn);
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(screen.queryByRole('dialog', { name: en.priceAnalysis.description.overview.title })).not.toBeInTheDocument();
  });
});
