import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import PaymentFlow from '../PaymentFlow';
import paymentService from '../../../services/paymentService';
import i18n from '../../../i18n';

const mockNavigate = jest.fn();
let mockSearchParams = new URLSearchParams();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useParams: () => ({ lang: 'zh-TW' }),
  useSearchParams: () => [mockSearchParams]
}));

jest.mock('../../../services/paymentService', () => ({
  __esModule: true,
  default: {
    createOrder: jest.fn(),
    submitPaymentForm: jest.fn(),
    getPlanPricingFromAPI: jest.fn(),
    getPlanPricing: jest.fn()
  }
}));

jest.mock('../../../utils/logger', () => ({
  systemLogger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn()
  }
}));

jest.mock('../../Redemption/RedemptionCodeInput', () => ({
  RedemptionCodeInput: () => <div data-testid="redemption-code-input" />
}));

const mockPaymentService = paymentService;

const pricing = {
  pro: {
    monthly: {
      price: 299,
      currency: 'TWD',
      period: '月'
    },
    yearly: {
      price: 2990,
      currency: 'TWD',
      period: '年',
      discount: '省 598'
    }
  }
};

const renderFlow = async (props = {}, search = '') => {
  mockSearchParams = new URLSearchParams(search);

  render(
    <I18nextProvider i18n={i18n}>
      <PaymentFlow {...props} />
    </I18nextProvider>
  );

  await screen.findByRole('button', { name: '確認方案' });
};

describe('PaymentFlow integration', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('zh-TW');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    mockPaymentService.getPlanPricingFromAPI.mockResolvedValue(pricing);
    mockPaymentService.getPlanPricing.mockReturnValue(pricing);
  });

  it('propagates redemption code data from the URL into the order payload', async () => {
    mockPaymentService.createOrder.mockResolvedValue({
      orderId: 'order-redemption',
      merchantTradeNo: 'TN-RED-001',
      amount: 249,
      paymentUrl: 'https://payment.ecpay.com.tw/test'
    });

    await renderFlow({}, 'redemptionCode=SAVE50&discountType=fixed&discountValue=50');

    expect(screen.getAllByText('兌換代碼已套用').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: '確認方案' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '創建訂單' }));

    await waitFor(() => {
      expect(mockPaymentService.createOrder).toHaveBeenCalledWith({
        planType: 'pro',
        billingPeriod: 'monthly',
        paymentMethod: 'Credit',
        language: 'zh-TW',
        returnLocale: 'zh-TW',
        redemptionCode: 'SAVE50',
        originalAmount: 299,
        finalAmount: 249
      });
    });
  });

  it('fails closed with localized error and retry UI without exposing raw backend error message', async () => {
    const rawError = new Error('ECONNREFUSED upstream pricing backend 503');
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockPaymentService.getPlanPricingFromAPI.mockRejectedValue(rawError);

    try {
      render(
        <I18nextProvider i18n={i18n}>
          <PaymentFlow billingPeriod="yearly" />
        </I18nextProvider>
      );

      expect(await screen.findByText('價格資訊載入失敗')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '重試' })).toBeInTheDocument();
      expect(screen.queryByText(/ECONNREFUSED|upstream pricing backend|503/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '確認方案' })).not.toBeInTheDocument();
      expect(screen.queryByText('NT$ 2,990')).not.toBeInTheDocument();
      expect(screen.queryByText('NT$ 3,990')).not.toBeInTheDocument();
      expect(consoleErrorSpy).toHaveBeenCalledWith('❌ PaymentFlow: 定價資料載入失敗', rawError);
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
