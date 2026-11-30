import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, render, waitFor } from '@testing-library/react';

import DeferredTagManager, { getTagManagerDeferConfig } from './DeferredTagManager';

jest.mock('../../../utils/deferredScripts', () => ({
  __esModule: true,
  ensureGoogleTagManager: jest.fn(() => Promise.resolve(null))
}));

const { ensureGoogleTagManager } = require('../../../utils/deferredScripts');

describe('DeferredTagManager', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    delete window.requestIdleCallback;
    delete window.cancelIdleCallback;
  });

  it('keeps analysis routes idle until interaction happens', async () => {
    render(
      <MemoryRouter initialEntries={['/zh-TW/priceanalysis']}>
        <DeferredTagManager environment="production" />
      </MemoryRouter>
    );

    jest.advanceTimersByTime(2600);
    expect(ensureGoogleTagManager).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('pointerdown'));

    await waitFor(() => {
      expect(ensureGoogleTagManager).toHaveBeenCalledWith('GTM-NR4P4S7W');
    });
  });

  it('still auto-loads GTM on non-analysis routes after the shorter defer window', async () => {
    window.requestIdleCallback = jest.fn(callback => window.setTimeout(callback, 0));
    window.cancelIdleCallback = jest.fn(id => window.clearTimeout(id));

    render(
      <MemoryRouter initialEntries={['/zh-TW/about']}>
        <DeferredTagManager environment="production" />
      </MemoryRouter>
    );

    act(() => jest.advanceTimersByTime(2500));
    expect(ensureGoogleTagManager).not.toHaveBeenCalled();
    expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);

    act(() => jest.advanceTimersByTime(1));

    await waitFor(() => {
      expect(ensureGoogleTagManager).toHaveBeenCalledWith('GTM-NR4P4S7W');
    });
  });

  it('uses the short fallback window when requestIdleCallback is unavailable', async () => {
    delete window.requestIdleCallback;
    delete window.cancelIdleCallback;

    render(
      <MemoryRouter initialEntries={['/zh-TW/articles']}>
        <DeferredTagManager environment="production" />
      </MemoryRouter>
    );

    act(() => jest.advanceTimersByTime(3499));
    expect(ensureGoogleTagManager).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));

    await waitFor(() => {
      expect(ensureGoogleTagManager).toHaveBeenCalledWith('GTM-NR4P4S7W');
    });
  });

  it.each([
    '/zh-TW/tw-market-sentiment',
    '/zh-TW/momentum',
  ])('loads GTM immediately on scroll for short-strategy analysis routes (%s)', async pathname => {
    render(
      <MemoryRouter initialEntries={[pathname]}>
        <DeferredTagManager environment="production" />
      </MemoryRouter>
    );

    act(() => window.dispatchEvent(new Event('scroll')));

    await waitFor(() => {
      expect(ensureGoogleTagManager).toHaveBeenCalledWith('GTM-NR4P4S7W');
    });
  });

  it('returns the long interaction-first strategy for analysis routes', () => {
    expect(getTagManagerDeferConfig('/zh-TW/market-sentiment')).toEqual({
      timeoutMs: 45000,
      useIdleCallback: false,
      triggerOnInteraction: true,
      interactionEvents: ['pointerdown', 'keydown', 'touchstart']
    });
  });

  it.each([
    '/zh-TW/sentiment-indicators',
    '/zh-TW/sentiment-indicators/bofa-bull-bear',
    '/zh-TW/market-sentiment',
    '/zh-TW/priceanalysis',
  ])('uses interaction-first tag loading for sentiment indicator routes (%s)', pathname => {
    expect(getTagManagerDeferConfig(pathname)).toEqual({
      timeoutMs: 45000,
      useIdleCallback: false,
      triggerOnInteraction: true,
      interactionEvents: ['pointerdown', 'keydown', 'touchstart']
    });
  });

  it.each([
    '/zh-TW/tw-market-sentiment',
    '/zh-TW/momentum',
    '/en/articles/momentum',
    '/en/articles/market-sentiment',
    '/priceanalysis',
  ])('keeps the short auto-load strategy for non-interaction-first routes (%s)', pathname => {
    expect(getTagManagerDeferConfig(pathname)).toEqual({
      timeoutMs: 1000,
      minDelayMs: 2500,
      useIdleCallback: true,
      triggerOnInteraction: true,
      interactionEvents: ['pointerdown', 'keydown', 'touchstart', 'scroll']
    });
  });

  it.each([
    '/en/',
    '/en',
    '/EN',
    '/zh',
    '/zh-TW',
    '/zh-tw/',
  ])('retains the homepage defer strategy for localized root aliases (%s)', pathname => {
    expect(getTagManagerDeferConfig(pathname)).toEqual({
      timeoutMs: 10000,
      minDelayMs: 3500,
      useIdleCallback: true,
      triggerOnInteraction: false,
      interactionEvents: ['pointerdown', 'keydown', 'touchstart', 'scroll']
    });
  });

  it.each(['/about', '/momentum', '/tw-market-sentiment'])('does not treat an unprefixed path as a localized homepage (%s)', pathname => {
    expect(getTagManagerDeferConfig(pathname)).not.toEqual(expect.objectContaining({
      timeoutMs: 10000,
      minDelayMs: 3500,
      triggerOnInteraction: false
    }));
  });

  it.each(['/en/articles', '/en/subscription-plans', '/en/user-account'])('uses the short delayed strategy for other localized routes (%s)', pathname => {
    expect(getTagManagerDeferConfig(pathname)).toEqual({
      timeoutMs: 1000,
      minDelayMs: 2500,
      useIdleCallback: true,
      triggerOnInteraction: true,
      interactionEvents: ['pointerdown', 'keydown', 'touchstart', 'scroll']
    });
  });
});


test('首頁 GTM 在首屏等待期間不被提早的 idle callback 觸發', () => {
  jest.useFakeTimers();
  ensureGoogleTagManager.mockClear();
  window.requestIdleCallback = jest.fn(callback => window.setTimeout(callback, 0));
  window.cancelIdleCallback = jest.fn(id => window.clearTimeout(id));
  const { unmount } = render(<MemoryRouter initialEntries={['/zh-TW/']}><DeferredTagManager environment="production" /></MemoryRouter>);
  act(() => jest.advanceTimersByTime(3499));
  expect(ensureGoogleTagManager).not.toHaveBeenCalled();
  expect(window.requestIdleCallback).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(2));
  expect(ensureGoogleTagManager).toHaveBeenCalledWith('GTM-NR4P4S7W');
  unmount();
  jest.clearAllTimers();
  jest.useRealTimers();
  delete window.requestIdleCallback;
  delete window.cancelIdleCallback;
});
