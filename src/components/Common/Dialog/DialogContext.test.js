import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { DialogProvider } from './DialogContext';
import { useDialog } from './useDialog';

const wrapper = ({ children }) => <DialogProvider>{children}</DialogProvider>;

describe('DialogContext', () => {
  beforeEach(() => {
    delete window.dataLayer;
  });

  afterEach(() => {
    delete window.dataLayer;
  });

  it('retains full original props in dialog state while sending only whitelisted fields to analytics', () => {
    const onSuccess = jest.fn();
    const { result } = renderHook(() => useDialog(), { wrapper });

    const originalProps = {
      source: 'price_analysis',
      feature: 'stockAccess',
      returnPath: '/zh-TW/priceanalysis?stockCode=AAPL',
      dismissTo: '/zh-TW',
      message: 'Login required',
      email: 'user@example.com',
      userId: 'user-123',
      onSuccess
    };

    act(() => {
      result.current.openDialog('featureUpgrade', originalProps);
    });

    expect(result.current.dialog).toEqual({
      type: 'featureUpgrade',
      isOpen: true,
      props: originalProps
    });
    expect(result.current.dialog.props.onSuccess).toBe(onSuccess);

    expect(window.dataLayer).toEqual([
      {
        event: 'dialog_open',
        dialog_type: 'featureUpgrade',
        trigger_source: 'price_analysis',
        feature: 'stockAccess'
      }
    ]);
  });

  it('omits non-whitelisted props when source and feature are not provided', () => {
    const { result } = renderHook(() => useDialog(), { wrapper });

    act(() => {
      result.current.openDialog('auth', {
        returnPath: '/zh-TW/watchlist',
        message: 'Please sign in'
      });
    });

    expect(result.current.dialog).toEqual({
      type: 'auth',
      isOpen: true,
      props: {
        returnPath: '/zh-TW/watchlist',
        message: 'Please sign in'
      }
    });
    expect(window.dataLayer).toEqual([
      {
        event: 'dialog_open',
        dialog_type: 'auth'
      }
    ]);

    act(() => {
      result.current.closeDialog();
    });

    expect(result.current.dialog.isOpen).toBe(false);
    expect(window.dataLayer[1]).toEqual({
      event: 'dialog_close',
      dialog_type: 'auth'
    });
  });
});
