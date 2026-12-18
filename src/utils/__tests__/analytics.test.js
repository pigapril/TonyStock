import { Analytics, sanitizeAnalyticsPayload } from '../analytics';

describe('analytics payload sanitizer', () => {
  beforeEach(() => {
    delete window.dataLayer;
  });

  afterEach(() => {
    delete window.dataLayer;
    jest.restoreAllMocks();
  });

  it('recursively removes sensitive identifier keys across case and underscore variants without mutating input', () => {
    const input = {
      userId: 'u-1',
      user_id: 'u-2',
      USER_ID: 'u-3',
      userEmail: 'a@example.com',
      user_email: 'b@example.com',
      USER_EMAIL: 'c@example.com',
      email: 'd@example.com',
      Email: 'e@example.com',
      plan_id: 'pro_monthly',
      transaction_id: 'TXN-001',
      merchantTradeNo: 'MTN-001',
      nested: {
        user_id: 'nested-u',
        email: 'nested@example.com',
        keep: 'ok',
        deeper: [
          { UserId: 'arr-u', user_email: 'arr@example.com', item_id: 'pro_yearly' }
        ]
      }
    };

    const sanitized = sanitizeAnalyticsPayload(input);

    expect(sanitized).toEqual({
      plan_id: 'pro_monthly',
      transaction_id: 'TXN-001',
      merchantTradeNo: 'MTN-001',
      nested: {
        keep: 'ok',
        deeper: [{ item_id: 'pro_yearly' }]
      }
    });
    expect(input.userId).toBe('u-1');
    expect(input.nested.email).toBe('nested@example.com');
  });

  it('sanitizes events pushed through pushToDataLayer while preserving ecommerce and ticker fields', () => {
    Analytics.track('purchase', {
      userId: 'secret-user',
      user_email: 'secret@example.com',
      plan_id: 'pro_monthly',
      merchantTradeNo: 'ORDER-123',
      stock_code: 'AAPL',
      ecommerce: {
        transaction_id: 'ORDER-123',
        currency: 'TWD',
        value: 179,
        user_id: 'nested-secret',
        items: [
          {
            item_id: 'pro_monthly',
            item_name: 'Pro',
            price: 179,
            quantity: 1,
            email: 'item@example.com'
          }
        ]
      }
    });

    expect(window.dataLayer).toEqual([
      {
        event: 'purchase',
        plan_id: 'pro_monthly',
        merchantTradeNo: 'ORDER-123',
        stock_code: 'AAPL',
        ecommerce: {
          transaction_id: 'ORDER-123',
          currency: 'TWD',
          value: 179,
          items: [
            {
              item_id: 'pro_monthly',
              item_name: 'Pro',
              price: 179,
              quantity: 1
            }
          ]
        }
      }
    ]);
  });

  it('preserves stock symbol and normal analytics helper payloads', () => {
    Analytics.stockAnalysis.search({
      stockCode: '2330.TW',
      years: 5,
      backTestDate: '2026-01-01'
    });

    expect(window.dataLayer).toEqual([
      {
        event: 'check_stock_symbol',
        stock_code: '2330.TW',
        years: 5,
        back_test_date: '2026-01-01'
      }
    ]);
  });

  it('sanitizes nested sensitive fields in Analytics.error and keeps it best-effort', () => {
    window.dataLayer = [];

    Analytics.error({
      status: 500,
      errorCode: 'SUB_ERR',
      message: 'Failed to load',
      userId: 'err-user',
      email: 'err@example.com',
      transaction_id: 'TXN-ERR-1',
      context: {
        user_email: 'ctx@example.com',
        user_id: 'ctx-user',
        plan_id: 'pro',
        action: 'checkout'
      }
    });

    expect(window.dataLayer).toEqual([
      {
        event: 'error',
        error: {
          status: 500,
          errorCode: 'SUB_ERR',
          message: 'Failed to load',
          transaction_id: 'TXN-ERR-1',
          context: {
            plan_id: 'pro',
            action: 'checkout'
          }
        }
      }
    ]);
  });

  it('handles circular payloads, throwing getters, and failing dataLayer sinks without throwing', () => {
    const circular = { plan_id: 'pro', userId: 'u-circular' };
    circular.self = circular;

    expect(Analytics.track('circular_event', circular)).toBe(true);
    expect(window.dataLayer[0]).toEqual({
      event: 'circular_event',
      plan_id: 'pro',
      self: undefined
    });

    const throwingPayload = {};
    Object.defineProperty(throwingPayload, 'bad', {
      enumerable: true,
      get() {
        throw new Error('getter failure');
      }
    });

    expect(Analytics.track('broken_event', throwingPayload)).toBe(false);
    expect(() => Analytics.error(throwingPayload)).not.toThrow();
    expect(() => Analytics.error(null)).not.toThrow();

    window.dataLayer = {
      push: () => {
        throw new Error('blocked');
      }
    };
    expect(() => Analytics.error({ status: 500, message: 'boom' })).not.toThrow();
  });
});
