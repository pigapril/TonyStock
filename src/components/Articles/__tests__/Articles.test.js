import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Articles } from '../Articles';
import { getAllArticles } from '../../../utils/articleUtils';

jest.mock('../../../utils/articleUtils', () => ({
  getAllArticles: jest.fn(),
}));

jest.mock('../../PageContainer/PageContainer', () => ({ children }) => (
  <div className="page-container">{children}</div>
));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => ({
      'articles.pageTitle': 'Guides and Market Sentiment Concepts',
      'articles.pageDescription': 'How to use tools.',
      'articles.keywords': 'sentiment, guide',
      'articles.jsonLdName': 'Guides and Market Sentiment Concepts',
      'articles.jsonLdDescription': 'How to use tools.',
      'articles.heading': 'Guides and Market Sentiment Concepts',
      'articles.intro': 'Guides to the site tools and explanations of how market sentiment works.',
      'articles.boardLink': 'Open the market sentiment overview',
      'articles.noCategory': 'Uncategorized',
      'articles.noDate': 'No Date',
      'common.loading': 'Loading...',
      'common.errorLoading': 'Error loading',
    }[key] || key),
    i18n: { language: 'en' },
  }),
}));

describe('Articles', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  it('renders header and article list inside a shared .articles-shell with compact article cards', async () => {
    getAllArticles.mockResolvedValue([
      {
        id: 1,
        slug: 'lohas-five-line-analysis',
        originalSlug: '1.用樂活五線譜分析價格趨勢與情緒',
        title: 'Analyzing Price Trends and Sentiment',
        description: 'Learn how to read the LOHAS five-line bands.',
        content: '# Body 1',
        date: '2025-01-10',
        category: 'Guide',
        lang: 'en',
      },
      {
        id: 2,
        slug: 'market-momentum-dashboard-guide',
        originalSlug: '5.市場動能儀表板使用指南',
        title: 'Market Momentum Dashboard Guide',
        description: '',
        content: '# Body 2',
        date: '',
        category: '',
        lang: 'en',
      },
    ]);

    const { container } = render(
      <MemoryRouter>
        <Articles />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Guides and Market Sentiment Concepts' })).toBeInTheDocument();
    });

    const shell = container.querySelector('.articles-shell');
    expect(shell).not.toBeNull();

    const header = shell.querySelector('.articles-header');
    const list = shell.querySelector('.articles-list');
    expect(header).not.toBeNull();
    expect(list).not.toBeNull();
    expect(header.querySelector('.articles-intro')).toHaveTextContent('Guides to the site tools');
    expect(header.querySelector('.articles-boardLink')).toHaveAttribute('href', '/en/sentiment-indicators');

    const cards = list.querySelectorAll('article.article-card');
    expect(cards).toHaveLength(2);

    // Reversed order: latest article (id: 2) first
    const firstLink = list.querySelectorAll('a.article-card-link')[0];
    expect(firstLink).toHaveAttribute('href', '/en/articles/market-momentum-dashboard-guide/');
    expect(cards[0].querySelector('img')).toHaveAttribute('src', '/articles/5.市場動能儀表板使用指南/image-cover.svg');
    expect(cards[0].querySelector('.article-tag')).toHaveTextContent('Uncategorized');
    expect(cards[0].querySelector('.article-date')).toHaveTextContent('No Date');
    expect(cards[0].querySelector('h2.article-title')).toHaveTextContent('Market Momentum Dashboard Guide');
    expect(cards[0].querySelector('.article-description')).toBeNull();

    const secondLink = list.querySelectorAll('a.article-card-link')[1];
    expect(secondLink).toHaveAttribute('href', '/en/articles/lohas-five-line-analysis/');
    expect(cards[1].querySelector('img')).toHaveAttribute('src', '/articles/1.用樂活五線譜分析價格趨勢與情緒/image-cover.png');
    expect(cards[1].querySelector('.article-tag')).toHaveTextContent('Guide');
    expect(cards[1].querySelector('.article-date')).toHaveTextContent('2025-01-10');
    expect(cards[1].querySelector('h2.article-title')).toHaveTextContent('Analyzing Price Trends and Sentiment');
    expect(cards[1].querySelector('.article-description')).toHaveTextContent('Learn how to read the LOHAS five-line bands.');
  });
});
