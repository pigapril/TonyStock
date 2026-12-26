import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n';
import { WatchlistContainer } from '../WatchlistContainer';

const mockNavigate = jest.fn();
const mockAuthState = {
    user: { id: 'user-1', plan: 'free' },
    isAuthenticated: true,
    checkAuthStatus: jest.fn()
};

const mockCategoriesApi = {
    categories: [],
    loading: false,
    editingCategory: null,
    setEditingCategory: jest.fn(),
    setCategories: jest.fn(),
    loadCategories: jest.fn(),
    loadCategoriesInitial: jest.fn(),
    createCategory: jest.fn(),
    updateCategory: jest.fn(),
    deleteCategory: jest.fn(),
    reorderCategories: jest.fn(),
    handleCategoryDeleted: jest.fn()
};

jest.mock('react-router-dom', () => ({
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockNavigate
}));

jest.mock('../../Auth/useAuth', () => ({
    useAuth: () => mockAuthState
}));

jest.mock('../../../services/freeTrialService', () => ({
    fetchFreeTrialEligibility: jest.fn().mockResolvedValue({ eligible: false })
}));

jest.mock('../../Common/InterstitialAdModal/AdContext', () => ({
    useAdContext: () => ({ requestAdDisplay: jest.fn() })
}));

jest.mock('../hooks/useToastManager', () => ({
    useToastManager: () => ({
        toast: null,
        showToast: jest.fn(),
        hideToast: jest.fn()
    })
}));

jest.mock('../hooks/useCategories', () => ({
    useCategories: () => mockCategoriesApi
}));

jest.mock('../hooks/useStocks', () => ({
    useStocks: () => ({
        loading: false,
        handleAddStock: jest.fn(),
        handleRemoveStock: jest.fn(),
        handleReorderStocks: jest.fn()
    })
}));

jest.mock('../services/watchlistService', () => ({
    __esModule: true,
    default: {
        getCategories: jest.fn().mockResolvedValue([]),
        getCategoryData: jest.fn().mockResolvedValue(null),
        getPriceSentimentNotificationSettings: jest.fn().mockResolvedValue({
            enabled: false,
            selectedSentiments: ['extremeFear', 'extremeGreed'],
            canUseFeature: false,
            registeredEmail: 'member@example.com'
        }),
        getFreePreviewInitial: jest.fn(),
        getFreePreview: jest.fn()
    }
}));

const mockWatchlistService = require('../services/watchlistService').default;

jest.mock('../SearchBox', () => ({
    SearchBox: () => <div data-testid="watchlist-search-box" />
}));

jest.mock('react-helmet-async', () => ({
    Helmet: ({ children }) => <>{children}</>
}));

const renderContainer = () => render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <I18nextProvider i18n={i18n}>
            <WatchlistContainer />
        </I18nextProvider>
    </MemoryRouter>
);

describe('Frozen personal Watchlist preview (returning Free vs Pro)', () => {
    beforeEach(async () => {
        jest.clearAllMocks();
        await i18n.changeLanguage('zh-TW');
        mockAuthState.isAuthenticated = true;
        mockAuthState.user = { id: 'user-1', plan: 'free' };
        mockCategoriesApi.categories = [];
    });

    test('renders frozen personal categories, summary banner, and locked fields for returning Free user', async () => {
        mockWatchlistService.getFreePreviewInitial.mockResolvedValue({
            mode: 'frozen_personal',
            summary: {
                categoryCount: 2,
                stockCount: 3,
                extremeSignalCount: 2,
                notificationsPaused: true
            },
            categories: [
                {
                    id: 'cat-semi',
                    name: '半導體核心',
                    itemsCount: 2,
                    stocks: [
                        { id: 's-1', symbol: 'NVDA', name: '輝達', nameEn: 'NVIDIA', locked: true, price: null, analysis: null, news: [] },
                        { id: 's-2', symbol: '2330.TW', name: '台積電', nameEn: 'TSMC', locked: true, price: null, analysis: null, news: [] }
                    ]
                },
                {
                    id: 'cat-etf',
                    name: '長線 ETF',
                    itemsCount: 1,
                    stocks: [
                        { id: 's-3', symbol: 'SPY', name: 'SPY ETF', nameEn: 'SPY ETF', locked: true, price: null, analysis: null, news: [] }
                    ]
                }
            ]
        });

        renderContainer();

        await waitFor(() => {
            expect(screen.getByTestId('watchlist-frozen-banner')).toBeInTheDocument();
        });

        expect(screen.getByText(/你的 2 個分類、3 檔追蹤個股已完整保留/)).toBeInTheDocument();
        expect(screen.getByText(/目前有 2 檔追蹤個股處於極端情緒區間/)).toBeInTheDocument();
        expect(screen.getByText(/極端情緒 Email 提醒已暫停/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '半導體核心' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '長線 ETF' })).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByText('NVDA')).toBeInTheDocument();
        });
        expect(screen.getAllByText('恢復 Pro 查看個股新聞')).toHaveLength(2);
        expect(mockWatchlistService.getFreePreview).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: '恢復 Pro 立即解鎖' }));
        expect(mockNavigate).toHaveBeenCalledWith('/zh-TW/subscription-plans', {
            state: { reason: 'watchlist_upgrade_required' }
        });
    });

    test('Pro user never sees frozen banner or locked fields', async () => {
        mockAuthState.user = { id: 'user-1', plan: 'pro' };
        mockCategoriesApi.categories = [{
            id: 'cat-1',
            name: 'Core',
            stocks: [{
                id: 's-1',
                symbol: 'NVDA',
                name: 'NVIDIA',
                nameEn: 'NVIDIA',
                price: 150,
                analysis: { tl_plus_2sd: 160, tl_plus_sd: 155, tl_minus_sd: 130, tl_minus_2sd: 120 },
                news: []
            }]
        }];
        mockCategoriesApi.loadCategoriesInitial.mockResolvedValue(mockCategoriesApi.categories);
        mockWatchlistService.getCategoryData.mockResolvedValue(mockCategoriesApi.categories[0]);

        renderContainer();

        await waitFor(() => {
            expect(screen.getByText('NVDA')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('watchlist-frozen-banner')).not.toBeInTheDocument();
        expect(screen.queryByText('恢復 Pro 查看個股新聞')).not.toBeInTheDocument();
    });
});
