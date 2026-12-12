import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdProvider, useAdContext } from '../AdContext';

const mockAuthState = { user: { id: 'user-1', email: 'free@example.com', plan: 'free' } };
const mockSubscriptionState = { userPlan: { type: 'free' } };
const mockDialogState = { dialog: null };

jest.mock('../../../Auth/useAuth', () => ({ useAuth: () => mockAuthState }));
jest.mock('../../../Subscription/SubscriptionContext', () => ({ useSubscription: () => mockSubscriptionState }));
jest.mock('../../Dialog/useDialog', () => ({ useDialog: () => mockDialogState }));
jest.mock('../../../Payment/FreeTrial/FreeTrialPromotion', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ request, adOpen, adCooldownActive, otherDialogOpen, onAcquire, onRelease }) => {
      global.trialPromotionRequest = request;
      global.trialPromotionGate = { adOpen, adCooldownActive, otherDialogOpen };
      return React.createElement(React.Fragment, null,
      React.createElement('button', {
        onClick: () => { global.trialLockResult = onAcquire(); }
      }, 'acquire trial'),
      React.createElement('button', { onClick: onRelease }, 'release trial')
    );
    }
  };
});
jest.mock('../InterstitialAdModal', () => {
  const React = require('react');
  return {
    InterstitialAdModal: ({ onClose }) => React.createElement('div', { 'data-testid': 'adsense-modal' },
      React.createElement('button', { onClick: onClose }, 'close AdSense')
    )
  };
});

function AdRequester() {
  const { requestAdDisplay } = useAdContext();
  return <button onClick={() => requestAdDisplay('test', 1)}>trigger AdSense</button>;
}

function TrialRequester() {
  const { requestTrialPromotion } = useAdContext();
  return <button onClick={() => {
    global.trialRequestResult = requestTrialPromotion('price_analysis_completed', '/zh-TW/priceanalysis', {
      returnPath: '/zh-TW/priceanalysis?stockCode=AAPL'
    });
  }}>request trial promotion</button>;
}

function BlockerControl() {
  const { setPromotionBlocker } = useAdContext();
  return (
    <>
      <button onClick={() => setPromotionBlocker('market-sentiment', true)}>block promo</button>
      <button onClick={() => setPromotionBlocker('market-sentiment', false)}>unblock promo</button>
    </>
  );
}

describe('AdProvider modal mutex', () => {
  beforeEach(() => {
    mockAuthState.user = { id: 'user-1', email: 'free@example.com', plan: 'free' };
    mockSubscriptionState.userPlan = { type: 'free' };
    mockDialogState.dialog = null;
    global.trialLockResult = undefined;
    global.trialPromotionRequest = null;
    global.trialPromotionGate = undefined;
    global.trialRequestResult = undefined;
    jest.useFakeTimers();
  });

  afterEach(() => jest.useRealTimers());

  it('其他 Dialog 開啟時，同步阻擋 AdSense 與試用插頁', () => {
    mockDialogState.dialog = { isOpen: true };
    const { rerender } = render(<AdProvider><AdRequester /></AdProvider>);

    fireEvent.click(screen.getByText('trigger AdSense'));
    fireEvent.click(screen.getByText('acquire trial'));
    expect(screen.queryByTestId('adsense-modal')).not.toBeInTheDocument();
    expect(global.trialLockResult).toBe(false);

    mockDialogState.dialog = null;
    rerender(<AdProvider><AdRequester /></AdProvider>);
    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(true);
  });

  it('停用自訂 AdSense 插頁，不渲染空殼、不啟動冷卻，也不阻擋試用促銷', () => {
    render(<AdProvider><AdRequester /><TrialRequester /></AdProvider>);
    fireEvent.click(screen.getByText('trigger AdSense'));

    expect(screen.queryByTestId('adsense-modal')).not.toBeInTheDocument();
    expect(global.trialPromotionGate).toEqual({ adOpen: false, adCooldownActive: false, otherDialogOpen: false });

    fireEvent.click(screen.getByText('request trial promotion'));
    expect(global.trialRequestResult).toBe(true);
    expect(global.trialPromotionRequest).toEqual(expect.objectContaining({
      triggerSource: 'price_analysis_completed',
      pathname: '/zh-TW/priceanalysis',
      returnPath: '/zh-TW/priceanalysis?stockCode=AAPL'
    }));
  });

  it('頁面局部覆蓋層（如導覽或升級視窗）透過 blocker 同步阻擋試用插頁', () => {
    render(<AdProvider><BlockerControl /></AdProvider>);

    fireEvent.click(screen.getByText('block promo'));
    expect(global.trialPromotionGate.otherDialogOpen).toBe(true);
    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(false);

    fireEvent.click(screen.getByText('unblock promo'));
    expect(global.trialPromotionGate.otherDialogOpen).toBe(false);
    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(true);
  });

  it('未符合 canSeeFreeTrial（無有效 email）的帳號無法請求或取得試用插頁鎖', () => {
    mockAuthState.user = { id: 'user-no-email', email: '', plan: 'free' };
    render(<AdProvider><TrialRequester /></AdProvider>);

    fireEvent.click(screen.getByText('request trial promotion'));
    expect(global.trialRequestResult).toBe(false);
    expect(global.trialPromotionRequest).toBeNull();

    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(false);
  });

  it('試用插頁持有鎖時，同步阻擋 AdSense 插頁', () => {
    render(<AdProvider><AdRequester /></AdProvider>);

    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(true);
    fireEvent.click(screen.getByText('trigger AdSense'));

    expect(screen.queryByTestId('adsense-modal')).not.toBeInTheDocument();
  });

  it('自訂 AdSense 插頁請求不取得互斥鎖或啟動冷卻，試用插頁可正常取得鎖', () => {
    render(<AdProvider><AdRequester /></AdProvider>);

    fireEvent.click(screen.getByText('trigger AdSense'));
    expect(screen.queryByTestId('adsense-modal')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('acquire trial'));
    expect(global.trialLockResult).toBe(true);
  });
});
