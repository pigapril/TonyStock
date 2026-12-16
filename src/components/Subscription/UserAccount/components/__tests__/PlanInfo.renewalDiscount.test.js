import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../../../i18n';
import { PlanInfo } from '../PlanInfo';

jest.mock('react-router-dom', () => ({
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => () => {},
    useParams: () => ({ lang: 'zh-TW' })
}));

jest.mock('../../../SubscriptionContext', () => ({
    useSubscription: () => ({ refreshUserPlan: () => {}, refreshSubscriptionHistory: () => {} })
}));

jest.mock('../../../../Auth/useAuth', () => ({
    useAuth: () => ({ checkAuthStatus: () => {} })
}));

jest.mock('../../../../../services/subscriptionService', () => ({
    __esModule: true,
    default: { cancelSubscription: () => Promise.resolve({ success: true }) }
}));

jest.mock('../../../../../utils/analytics', () => ({
    Analytics: { track: () => {}, error: () => {} }
}));

const NOW = Date.parse('2026-09-13T04:00:00Z');
const FUTURE_END = new Date('2026-10-13T16:00:00.000Z');

const basePlan = (overrides = {}) => ({
    type: 'pro',
    status: 'active',
    startDate: new Date('2025-10-13T16:00:00.000Z'),
    endDate: FUTURE_END,
    autoRenew: true,
    cancelAtPeriodEnd: false,
    isActive: true,
    isExpired: false,
    billingRail: 'ecpay_period',
    billingPeriod: 'yearly',
    trialEnd: null,
    renewalAmount: 1990,
    currentListPrice: 1990,
    hasLockedDiscount: false,
    ...overrides
});

const renderPlanInfo = (plan) => render(
    <I18nextProvider i18n={i18n}>
        <PlanInfo plan={plan} loading={false} />
    </I18nextProvider>
);

describe('PlanInfo 續約金額與取消優惠提醒', () => {
    beforeAll(async () => {
        await i18n.changeLanguage('zh-TW');
    });

    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(NOW);
        jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('早鳥優惠年繳訂戶顯示續約金額與原價，並在取消彈窗警示無法恢復優惠價', () => {
        renderPlanInfo(basePlan({
            renewalAmount: 990,
            currentListPrice: 1990,
            hasLockedDiscount: true
        }));

        expect(screen.getByText('續約金額:')).toBeInTheDocument();
        expect(screen.getByText('NT$990/年')).toBeInTheDocument();
        expect(screen.getByText('（原價 NT$1,990/年）')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '取消訂閱' }));

        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('取消後將無法恢復優惠價')).toBeInTheDocument();
        expect(screen.getByText(/您目前享有 NT\$990\/年 的優惠續約價/)).toBeInTheDocument();
        expect(screen.getByText(/將以目前原價 NT\$1,990\/年 計費/)).toBeInTheDocument();
    });

    it('原價訂戶顯示續約金額但不顯示原價備註與取消優惠警示', () => {
        renderPlanInfo(basePlan());

        expect(screen.getByText('續約金額:')).toBeInTheDocument();
        expect(screen.getByText('NT$1,990/年')).toBeInTheDocument();
        expect(screen.queryByText(/（原價/)).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: '取消訂閱' }));

        expect(screen.getByText('確認取消訂閱')).toBeInTheDocument();
        expect(screen.queryByText('取消後將無法恢復優惠價')).toBeNull();
    });

    it('已取消或非自動續訂訂閱不顯示續約金額', () => {
        const { unmount } = renderPlanInfo(basePlan({ cancelAtPeriodEnd: true }));
        expect(screen.queryByText('續約金額:')).toBeNull();
        unmount();

        renderPlanInfo(basePlan({ autoRenew: false }));
        expect(screen.queryByText('續約金額:')).toBeNull();
    });

    it('綁卡試用中只顯示試用扣款說明，不重複顯示續約金額列', () => {
        renderPlanInfo(basePlan({
            billingRail: 'bound_card',
            billingPeriod: 'monthly',
            trialEnd: FUTURE_END,
            renewalAmount: 199,
            currentListPrice: 199,
            hasLockedDiscount: false
        }));

        expect(screen.getByText(/^試用期滿若未取消/)).toBeInTheDocument();
        expect(screen.queryByText('續約金額:')).toBeNull();
    });
});
