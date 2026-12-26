import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../../i18n';
import zhTWAdmin from '../../../../locales/resources/zh-TW/admin.json';
import UserUpgradePanel from '../UserUpgradePanel';
import apiClient from '../../../../api/apiClient';

jest.mock('../../../../api/apiClient', () => ({
    __esModule: true,
    default: {
        get: jest.fn(),
        post: jest.fn()
    }
}));

const renderPanel = () => render(
    <I18nextProvider i18n={i18n}>
        <UserUpgradePanel />
    </I18nextProvider>
);

describe('UserUpgradePanel downgrade flow', () => {
    beforeEach(async () => {
        jest.clearAllMocks();
        i18n.addResourceBundle('zh-TW', 'translation', zhTWAdmin, true, true);
        await i18n.changeLanguage('zh-TW');
    });

    test('allows searching a Pro user and downgrading to Free after two-step confirmation', async () => {
        apiClient.get
            .mockResolvedValueOnce({
                data: {
                    status: 'success',
                    data: {
                        user: {
                            id: 'user-1',
                            email: 'pro@example.com',
                            username: 'ProUser',
                            plan: 'pro',
                            effectivePlan: 'pro',
                            createdAt: '2026-01-01T00:00:00Z',
                            lastLoginAt: '2026-12-26T00:00:00Z'
                        },
                        subscription: {
                            status: 'active',
                            autoRenew: true,
                            currentPeriodEnd: '2027-01-15T00:00:00Z'
                        }
                    }
                }
            })
            .mockResolvedValueOnce({
                data: {
                    status: 'success',
                    data: {
                        user: {
                            id: 'user-1',
                            email: 'pro@example.com',
                            username: 'ProUser',
                            plan: 'free',
                            effectivePlan: 'free',
                            createdAt: '2026-01-01T00:00:00Z',
                            lastLoginAt: '2026-12-26T00:00:00Z'
                        },
                        subscription: null
                    }
                }
            });

        apiClient.post.mockResolvedValue({
            data: {
                status: 'success',
                data: {
                    downgrade: {
                        hadActiveAutoRenew: true
                    }
                }
            }
        });

        renderPanel();

        fireEvent.change(screen.getByPlaceholderText('輸入用戶 Email 地址'), {
            target: { value: 'pro@example.com' }
        });
        fireEvent.click(screen.getByRole('button', { name: '搜尋' }));

        await waitFor(() => {
            expect(screen.getByText('pro@example.com')).toBeInTheDocument();
        });

        expect(screen.getByText(/此帳號目前設有自動續費/)).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('選填：降級原因說明'), {
            target: { value: '手動測試降級' }
        });

        fireEvent.click(screen.getByRole('button', { name: '降級為免費會員' }));
        expect(apiClient.post).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: '確認降級為 Free' }));

        await waitFor(() => {
            expect(apiClient.post).toHaveBeenCalledWith('/api/admin/users/downgrade', {
                userId: 'user-1',
                email: 'pro@example.com',
                reason: '手動測試降級'
            });
        });

        await waitFor(() => {
            expect(screen.getByText(/已將 pro@example.com 降級為免費會員/)).toBeInTheDocument();
        });
    });

    test('disables downgrade button when searched user is already Free', async () => {
        apiClient.get.mockResolvedValueOnce({
            data: {
                status: 'success',
                data: {
                    user: {
                        id: 'user-2',
                        email: 'free@example.com',
                        username: 'FreeUser',
                        plan: 'free',
                        effectivePlan: 'free',
                        createdAt: '2026-01-01T00:00:00Z'
                    },
                    subscription: null
                }
            }
        });

        renderPanel();

        fireEvent.change(screen.getByPlaceholderText('輸入用戶 Email 地址'), {
            target: { value: 'free@example.com' }
        });
        fireEvent.click(screen.getByRole('button', { name: '搜尋' }));

        await waitFor(() => {
            expect(screen.getByText('free@example.com')).toBeInTheDocument();
        });

        expect(screen.getByRole('button', { name: '已是免費會員' })).toBeDisabled();
    });
});
