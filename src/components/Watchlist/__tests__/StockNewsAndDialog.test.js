import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n';
import { StockNews } from '../components/StockCard/StockNews';
import NewsDialog from '../NewsDialog';

const sampleNews = [
    {
        title: 'NVDA 發表新一代 AI 晶片架構，資料中心營收看增',
        description: '第一段摘要\n第二段摘要',
        url: 'https://example.com/news-1',
        publishedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        source: '鉅亨網',
        lang: 'zh-TW'
    },
    {
        title: '供應鏈擴產追單持續發酵',
        description: '',
        url: 'https://example.com/news-2',
        publishedAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
        source: '經濟日報',
        lang: 'zh-TW'
    },
    {
        title: '分析師上調目標價至 160 美元',
        description: '目標價調升理由',
        url: 'https://example.com/news-3',
        publishedAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
        source: 'Yahoo Finance',
        lang: 'en'
    }
];

const renderWithI18n = (ui) => render(
    <I18nextProvider i18n={i18n}>
        {ui}
    </I18nextProvider>
);

describe('StockNews & NewsDialog (Plan A)', () => {
    test('StockNews renders empty container when news is empty', () => {
        const { container } = renderWithI18n(
            <StockNews news={[]} symbol="NVDA" onNewsClick={jest.fn()} />
        );
        expect(container.querySelector('.stock-news-list')).toBeEmptyDOMElement();
    });

    test('StockNews renders static headline button with +2 badge and forwards full list on click', () => {
        const handleNewsClick = jest.fn();
        renderWithI18n(
            <StockNews news={sampleNews} symbol="NVDA" onNewsClick={handleNewsClick} />
        );

        const trigger = screen.getByRole('button', { name: /NVDA 發表新一代 AI 晶片架構/ });
        expect(trigger).toBeInTheDocument();
        expect(screen.getByText('+2')).toBeInTheDocument();
        expect(screen.queryByText('供應鏈擴產追單持續發酵')).not.toBeInTheDocument();

        fireEvent.click(trigger);
        expect(handleNewsClick).toHaveBeenCalledWith(sampleNews[0], 'NVDA', sampleNews);
    });

    test('StockNews omits +N badge when only 1 news item exists', () => {
        renderWithI18n(
            <StockNews news={[sampleNews[0]]} symbol="NVDA" onNewsClick={jest.fn()} />
        );

        expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
    });

    test('NewsDialog renders all items in newsList with separate read-full links', () => {
        renderWithI18n(
            <NewsDialog
                news={sampleNews[0]}
                newsList={sampleNews}
                symbol="NVDA"
                open
                onClose={jest.fn()}
            />
        );

        expect(screen.getByText(/NVDA ·/)).toBeInTheDocument();
        expect(screen.getByText('NVDA 發表新一代 AI 晶片架構，資料中心營收看增')).toBeInTheDocument();
        expect(screen.getByText('供應鏈擴產追單持續發酵')).toBeInTheDocument();
        expect(screen.getByText('分析師上調目標價至 160 美元')).toBeInTheDocument();
        expect(screen.getByText(/第一段摘要/)).toBeInTheDocument();

        const links = screen.getAllByRole('link');
        expect(links).toHaveLength(3);
        expect(links[0]).toHaveAttribute('href', 'https://example.com/news-1');
        expect(links[1]).toHaveAttribute('href', 'https://example.com/news-2');
        expect(links[2]).toHaveAttribute('href', 'https://example.com/news-3');
    });

    test('NewsDialog stays backward compatible when only single news prop is passed', () => {
        renderWithI18n(
            <NewsDialog
                news={sampleNews[0]}
                open
                onClose={jest.fn()}
            />
        );

        expect(screen.getByText('NVDA 發表新一代 AI 晶片架構，資料中心營收看增')).toBeInTheDocument();
        expect(screen.getAllByRole('link')).toHaveLength(1);
    });
});
