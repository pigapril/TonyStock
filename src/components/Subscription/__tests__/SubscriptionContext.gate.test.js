import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';

const mockGetUserPlan = jest.fn();
const mockGetUserUsageStats = jest.fn();
const mockGetSubscriptionHistory = jest.fn();
const mockFetchFreeTrialEligibility = jest.fn();
const mockAnalyticsTrack = jest.fn();
const mockAnalyticsError = jest.fn();

const mockAuthState = {
    user: { id: 'user-123', plan: 'pro' },
    isAuthenticated: true,
    checkAuthStatus: jest.fn().mockResolvedValue(undefined)
};

jest.mock('../../Auth/useAuth', () => ({
    useAuth: () => mockAuthState
}));

jest.mock('../../../api/subscriptionService', () => ({
    subscriptionService: {
        getUserPlan: (...args) => mockGetUserPlan(...args),
        getUserUsageStats: (...args) => mockGetUserUsageStats(...args),
        getSubscriptionHistory: (...args) => mockGetSubscriptionHistory(...args),
        updateUserPlan: jest.fn(),
        cancelSubscription: jest.fn()
    }
}));

jest.mock('../../../services/freeTrialService', () => ({
    fetchFreeTrialEligibility: (...args) => mockFetchFreeTrialEligibility(...args)
}));

jest.mock('../../../utils/analytics', () => ({
    Analytics: {
        track: (...args) => mockAnalyticsTrack(...args),
        error: (...args) => mockAnalyticsError(...args)
    }
}));

import { SubscriptionProvider, useSubscription } from '../SubscriptionContext';

const wrapper = ({ children }) => (
    <SubscriptionProvider>{children}</SubscriptionProvider>
);

describe('SubscriptionContext regression gate', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAuthState.user = { id: 'user-123', plan: 'pro' };
        mockAuthState.isAuthenticated = true;
        mockAuthState.checkAuthStatus = jest.fn().mockResolvedValue(undefined);
        mockGetUserUsageStats.mockResolvedValue({
            total: 3
        });
        mockGetSubscriptionHistory.mockResolvedValue([]);
        mockFetchFreeTrialEligibility.mockResolvedValue({ eligible: false });
    });

    it('maps redemption-backed plans into promotional subscription state on load', async () => {
        const activePromotions = [{ id: 'promo-1', code: 'BOOST30' }];
        mockGetUserPlan.mockResolvedValueOnce({
            planType: 'pro',
            redemptionSource: 'mixed',
            activePromotions,
            promotionalExpirationDate: '2026-04-30T00:00:00.000Z'
        });

        const { result } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.userPlan).toEqual(
                expect.objectContaining({
                    type: 'pro',
                    redemptionSource: 'mixed'
                })
            );
        });

        expect(result.current.hasActivePromotions).toBe(true);
        expect(result.current.isPromotionalSubscription).toBe(false);
        expect(result.current.promotionalBenefits).toEqual(activePromotions);
        expect(result.current.promotionExpiresAt).toBe('2026-04-30T00:00:00.000Z');
    });

  it('builds a Free plan from the authenticated user without another auth lookup', async () => {
    mockAuthState.user = {
      id: 'user-123',
      plan: 'free',
      createdAt: '2026-03-05T08:30:00.000Z'
    };
    mockGetUserPlan.mockResolvedValueOnce(null);

    const { result } = renderHook(() => useSubscription(), { wrapper });

    await waitFor(() => {
      expect(result.current.userPlan?.type).toBe('free');
    });

    expect(result.current.userPlan).toEqual(expect.objectContaining({
      type: 'free',
      status: 'active',
      startDate: new Date('2026-03-05T08:30:00.000Z'),
      endDate: null,
      isActive: true,
      isExpired: false,
      _isFallback: true
    }));
    expect(mockGetUserPlan).toHaveBeenCalledTimes(1);
  });

  it('keeps a paid plan inactive when subscription details are unavailable', async () => {
    mockAuthState.user = {
      id: 'user-123',
      plan: 'pro',
      createdAt: '2026-03-05T08:30:00.000Z'
    };
    mockGetUserPlan.mockResolvedValueOnce(null);

    const { result } = renderHook(() => useSubscription(), { wrapper });

    await waitFor(() => {
      expect(result.current.userPlan?.type).toBe('pro');
    });

    expect(result.current.userPlan).toEqual(expect.objectContaining({
      type: 'pro',
      status: 'inactive',
      isActive: false,
      isExpired: true,
      _isFallback: true
    }));
  });

    it('refreshes plan, usage, and subscription history after redemption success', async () => {
        mockGetUserPlan
            .mockResolvedValueOnce({
                planType: 'free',
                redemptionSource: null,
                activePromotions: []
            })
            .mockResolvedValueOnce({
                planType: 'pro',
                redemptionSource: 'redemption',
                activePromotions: [{ id: 'promo-2', code: 'SAVE50' }],
                promotionalExpirationDate: '2026-05-31T00:00:00.000Z'
            });

        const { result } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.userPlan?.type).toBe('free');
        });

        mockGetUserPlan.mockClear();
        mockGetUserUsageStats.mockClear();
        mockGetSubscriptionHistory.mockClear();

        await act(async () => {
            await result.current.onRedemptionSuccess({
                codeType: 'PERCENTAGE_DISCOUNT',
                benefits: { type: 'discount', discountAmount: 50 }
            });
        });

        await waitFor(() => {
            expect(result.current.userPlan?.redemptionSource).toBe('redemption');
        });

        expect(mockGetUserPlan).toHaveBeenCalledTimes(1);
        expect(mockGetUserUsageStats).toHaveBeenCalledTimes(1);
        expect(mockGetSubscriptionHistory).toHaveBeenCalledTimes(1);
        expect(result.current.hasActivePromotions).toBe(true);
        expect(result.current.isPromotionalSubscription).toBe(true);
        expect(mockAnalyticsTrack).toHaveBeenCalledWith('subscription_updated_by_redemption', {
            userId: 'user-123',
            redemptionType: 'PERCENTAGE_DISCOUNT',
            benefitType: 'discount'
        });
    });

    it('clears promotional subscription state when the user logs out', async () => {
        mockGetUserPlan.mockResolvedValueOnce({
            planType: 'pro',
            redemptionSource: 'redemption',
            activePromotions: [{ id: 'promo-3', code: 'LOYALTY' }],
            promotionalExpirationDate: '2026-04-30T00:00:00.000Z'
        });

        const { result, rerender } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.hasActivePromotions).toBe(true);
        });

        mockAuthState.user = null;
        mockAuthState.isAuthenticated = false;
        rerender();

        await waitFor(() => {
            expect(result.current.userPlan).toBeNull();
        });

        expect(result.current.hasActivePromotions).toBe(false);
        expect(result.current.promotionalBenefits).toBeNull();
        expect(result.current.isPromotionalSubscription).toBe(false);
        expect(result.current.promotionExpiresAt).toBeNull();
        expect(result.current.freeTrialEligible).toBe(false);
    });

    it('resolves freeTrialEligible for signed-in Free users and clears it once upgraded to Pro', async () => {
        mockAuthState.user = { id: 'free-1', email: 'new@example.com', plan: 'free' };
        mockGetUserPlan.mockResolvedValueOnce(null);
        mockFetchFreeTrialEligibility.mockResolvedValueOnce({ eligible: true });

        const { result, rerender } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.freeTrialEligible).toBe(true);
        });
        expect(result.current.freeTrialEligibilityReady).toBe(true);
        expect(mockFetchFreeTrialEligibility).toHaveBeenCalledTimes(1);

        mockAuthState.user = { id: 'free-1', email: 'new@example.com', plan: 'pro' };
        mockGetUserPlan.mockResolvedValueOnce({ planType: 'pro', status: 'active' });
        rerender();

        await waitFor(() => {
            expect(result.current.freeTrialEligible).toBe(false);
        });
    });

    it('skips free-trial eligibility lookup for guests, Pro accounts, and accounts without email', async () => {
        mockAuthState.user = { id: 'pro-1', email: 'pro@example.com', plan: 'pro' };
        mockGetUserPlan.mockResolvedValueOnce({ planType: 'pro', status: 'active' });

        const { result, rerender } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.userPlan?.type).toBe('pro');
        });
        expect(result.current.freeTrialEligible).toBe(false);
        expect(mockFetchFreeTrialEligibility).not.toHaveBeenCalled();

        mockAuthState.user = { id: 'free-no-email', email: '', plan: 'free' };
        mockGetUserPlan.mockResolvedValueOnce(null);
        rerender();

        await waitFor(() => {
            expect(result.current.userPlan?.type).toBe('free');
        });
        expect(result.current.freeTrialEligible).toBe(false);
        expect(mockFetchFreeTrialEligibility).not.toHaveBeenCalled();

        mockAuthState.user = null;
        mockAuthState.isAuthenticated = false;
        rerender();

        await waitFor(() => {
            expect(result.current.userPlan).toBeNull();
        });
        expect(result.current.freeTrialEligible).toBe(false);
        expect(mockFetchFreeTrialEligibility).not.toHaveBeenCalled();
    });

    it('does not emit loaded telemetry events during initial subscription hydration', async () => {
        mockGetUserPlan.mockResolvedValueOnce({
            planType: 'pro',
            status: 'active'
        });
        mockGetUserUsageStats.mockResolvedValueOnce({
            total: 5
        });
        mockGetSubscriptionHistory.mockResolvedValueOnce([
            { id: 'hist-1', status: 'active' }
        ]);

        const { result } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.userPlan?.type).toBe('pro');
        });
        await waitFor(() => {
            expect(result.current.usageStats).toEqual({ total: 5 });
        });
        await waitFor(() => {
            expect(result.current.subscriptionHistory).toEqual([{ id: 'hist-1', status: 'active' }]);
        });

        const trackedEvents = mockAnalyticsTrack.mock.calls.map(([eventName]) => eventName);
        expect(trackedEvents).not.toContain('subscription_usage_stats_loaded');
        expect(trackedEvents).not.toContain('subscription_plan_loaded');
        expect(trackedEvents).not.toContain('subscription_history_loaded');
    });

    it('fails closed when the free-trial eligibility check fails', async () => {
        mockAuthState.user = { id: 'free-err', email: 'err@example.com', plan: 'free' };
        mockGetUserPlan.mockResolvedValueOnce(null);
        mockFetchFreeTrialEligibility.mockRejectedValueOnce(new Error('network'));

        const { result } = renderHook(() => useSubscription(), { wrapper });

        await waitFor(() => {
            expect(result.current.freeTrialEligibilityReady).toBe(true);
        });
        expect(result.current.freeTrialEligible).toBe(false);
    });
});
