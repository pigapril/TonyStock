import csrfClient from '../../../utils/csrfClient';
import i18n from '../../../i18n';
import watchlistService from '../services/watchlistService';

jest.mock('../../../utils/csrfClient', () => ({
    __esModule: true,
    default: {
        fetchWithCSRF: jest.fn(),
        post: jest.fn(),
        put: jest.fn(),
        delete: jest.fn()
    }
}));

describe('watchlistService locale forwarding', () => {
    const originalLanguage = i18n.language;

    beforeEach(() => {
        jest.clearAllMocks();
        watchlistService._invalidateCategoriesCache();
    });

    afterAll(async () => {
        if (originalLanguage && i18n.language !== originalLanguage) {
            await i18n.changeLanguage(originalLanguage);
        }
    });

    test('appends current i18n language to getCategoryData, getFreePreview, and addStock', async () => {
        await i18n.changeLanguage('ja-JP');
        csrfClient.fetchWithCSRF.mockResolvedValue({
            headers: { get: () => null },
            json: async () => ({ status: 'success', data: { category: { id: 'cat-1', stocks: [] }, categories: [] } })
        });
        csrfClient.post.mockResolvedValue({
            headers: { get: () => null },
            json: async () => ({ status: 'success', data: { item: { id: 'item-1' } } })
        });

        await watchlistService.getCategoryData('cat-1');
        await watchlistService.getFreePreview();
        await watchlistService.addStock('cat-1', { symbol: 'NVDA' });

        expect(csrfClient.fetchWithCSRF).toHaveBeenNthCalledWith(
            1,
            '/api/watchlist/categories/cat-1/data?locale=ja-JP',
            { method: 'GET' }
        );
        expect(csrfClient.fetchWithCSRF).toHaveBeenNthCalledWith(
            2,
            '/api/watchlist/free-preview?locale=ja-JP',
            { method: 'GET' }
        );
        expect(csrfClient.post).toHaveBeenCalledWith(
            '/api/watchlist/categories/cat-1/stocks',
            { stockSymbol: 'NVDA', locale: 'ja-JP' }
        );
    });

    test('getCategories does not reuse cached data across locale changes', async () => {
        csrfClient.fetchWithCSRF.mockResolvedValue({
            headers: { get: () => null },
            json: async () => ({ status: 'success', data: { categories: [] } })
        });

        await i18n.changeLanguage('en');
        await watchlistService.getCategories();

        await i18n.changeLanguage('zh-TW');
        await watchlistService.getCategories();

        expect(csrfClient.fetchWithCSRF).toHaveBeenNthCalledWith(
            1,
            '/api/watchlist/categories?locale=en',
            { method: 'GET' }
        );
        expect(csrfClient.fetchWithCSRF).toHaveBeenNthCalledWith(
            2,
            '/api/watchlist/categories?locale=zh-TW',
            { method: 'GET' }
        );
    });
});
