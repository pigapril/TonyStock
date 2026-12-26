import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { AuthDialog } from './AuthDialog';
import en from '../../locales/en/translation.json';
import zhTW from '../../locales/zh-TW/translation.json';

const mockDialog = { isOpen: true, type: 'auth', props: {} };
const mockCloseDialog = jest.fn();
const mockRenderGoogleButton = jest.fn();
const mockEnsureGoogleIdentityLoaded = jest.fn();
const mockRequestEmailOtp = jest.fn();
const mockVerifyEmailOtp = jest.fn();
const mockNavigate = jest.fn();
let mockGoogleScriptStatus = 'ready';
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('../Common/Dialog/useDialog', () => ({
  useDialog: () => ({ dialog: mockDialog, closeDialog: mockCloseDialog })
}));
jest.mock('./useAuth', () => ({
  useAuth: () => ({
    loading: false,
    user: null,
    googleScriptStatus: mockGoogleScriptStatus,
    renderGoogleButton: mockRenderGoogleButton,
    ensureGoogleIdentityLoaded: mockEnsureGoogleIdentityLoaded,
    requestEmailOtp: mockRequestEmailOtp,
    verifyEmailOtp: mockVerifyEmailOtp
  })
}));
jest.mock('../../utils/analytics', () => ({
  Analytics: { ui: { dialog: { open: jest.fn() } }, auth: { login: jest.fn() } }
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockDialog.props = {};
  mockGoogleScriptStatus = 'ready';
  mockRequestEmailOtp.mockResolvedValue({ cooldownSeconds: 60, expiresInSeconds: 600 });
  mockVerifyEmailOtp.mockResolvedValue({ id: 'user-1', email: 'test@example.com' });
});

test('an open login dialog selects the artwork for the current language, including the Chinese alias', async () => {
  const i18n = createInstance();
  await i18n.init({
    lng: 'en', fallbackLng: { zh: ['zh-TW'], default: ['en'] },
    resources: { en: { translation: en }, 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });
  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveClass('auth-entry-dialog--en');

  await act(async () => { await i18n.changeLanguage('zh-TW'); });
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(dialog).toHaveClass('auth-entry-dialog--zh-TW');
  expect(dialog).not.toHaveClass('auth-entry-dialog--en');

  await act(async () => { await i18n.changeLanguage('zh'); });
  expect(dialog).toHaveClass('auth-entry-dialog--zh-TW');
  await act(async () => { await i18n.changeLanguage('en'); });
  expect(dialog).toHaveClass('auth-entry-dialog--en');
});

test('closing a protected-route login dialog navigates to its public fallback', async () => {
  mockDialog.props = { dismissTo: '/zh-TW/sentiment-indicators' };
  const i18n = createInstance();
  await i18n.init({
    lng: 'zh-TW',
    resources: { 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });

  jest.useFakeTimers();
  try {
    render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);
    fireEvent.click(screen.getByRole('button', { name: '關閉對話框' }));
    act(() => { jest.advanceTimersByTime(300); });

    expect(mockCloseDialog).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/zh-TW/sentiment-indicators', { replace: true });
  } finally {
    jest.useRealTimers();
  }
});

test('shows Pro trial benefits instead of basic free-account copy for trial login dialogs', async () => {
  mockDialog.props = {
    customTitle: zhTW.home.hero.trialLoginTitle,
    customDescription: zhTW.home.hero.trialLoginPrompt,
    variant: 'proTrial'
  };
  const i18n = createInstance();
  await i18n.init({
    lng: 'zh-TW',
    resources: { 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });

  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);
  expect(screen.getByText(zhTW.authDialog.proTrialBenefit1)).toBeInTheDocument();
  expect(screen.getByText(zhTW.authDialog.proTrialBenefit2)).toBeInTheDocument();
  expect(screen.getByText(zhTW.authDialog.proTrialBenefit3)).toBeInTheDocument();
  expect(screen.queryByText(zhTW.authDialog.benefit3)).not.toBeInTheDocument();
});

test('supports requesting and verifying an Email OTP code', async () => {
  const i18n = createInstance();
  await i18n.init({
    lng: 'zh-TW',
    resources: { 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });

  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);

  expect(screen.getByText(zhTW.authDialog.emailOtp.helper)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(zhTW.authDialog.emailOtp.emailLabel), {
    target: { value: 'User@Example.com' }
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: zhTW.authDialog.emailOtp.sendCode }));
  });

  expect(mockRequestEmailOtp).toHaveBeenCalledWith('user@example.com', 'zh-TW');
  expect(screen.getByLabelText(zhTW.authDialog.emailOtp.codeLabel)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(zhTW.authDialog.emailOtp.codeLabel), {
    target: { value: '123456' }
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: zhTW.authDialog.emailOtp.verifyAndSignIn }));
  });

  expect(mockVerifyEmailOtp).toHaveBeenCalledWith('user@example.com', '123456');
});

test('hides Google sign-in section when Google script is unavailable while keeping Email OTP usable', async () => {
  mockGoogleScriptStatus = 'unavailable';
  const i18n = createInstance();
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false }
  });

  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);

  expect(screen.queryByRole('separator')).not.toBeInTheDocument();
  expect(mockRenderGoogleButton).not.toHaveBeenCalled();
  expect(screen.getByLabelText(en.authDialog.emailOtp.emailLabel)).toBeInTheDocument();
});

test('displays translated alert when OTP verification fails with OTP_INVALID', async () => {
  const err = new Error('Invalid code');
  err.errorCode = 'OTP_INVALID';
  mockVerifyEmailOtp.mockRejectedValueOnce(err);

  const i18n = createInstance();
  await i18n.init({
    lng: 'zh-TW',
    resources: { 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });

  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);

  expect(screen.getByText(zhTW.authDialog.emailOtp.helper)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(zhTW.authDialog.emailOtp.emailLabel), {
    target: { value: 'user@example.com' }
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: zhTW.authDialog.emailOtp.sendCode }));
  });

  fireEvent.change(screen.getByLabelText(zhTW.authDialog.emailOtp.codeLabel), {
    target: { value: '999999' }
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: zhTW.authDialog.emailOtp.verifyAndSignIn }));
  });

  expect(screen.getByRole('alert')).toHaveTextContent(zhTW.authDialog.emailOtp.errors.codeInvalid);
});

test('displays translated alert when OTP request is rejected for disposable email', async () => {
  const err = new Error('Disposable email');
  err.errorCode = 'OTP_DISPOSABLE_EMAIL';
  mockRequestEmailOtp.mockRejectedValueOnce(err);

  const i18n = createInstance();
  await i18n.init({
    lng: 'zh-TW',
    resources: { 'zh-TW': { translation: zhTW } },
    interpolation: { escapeValue: false }
  });

  render(<I18nextProvider i18n={i18n}><AuthDialog /></I18nextProvider>);

  expect(screen.getByText(zhTW.authDialog.emailOtp.helper)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText(zhTW.authDialog.emailOtp.emailLabel), {
    target: { value: 'temp@mailinator.com' }
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: zhTW.authDialog.emailOtp.sendCode }));
  });

  expect(screen.getByRole('alert')).toHaveTextContent(zhTW.authDialog.emailOtp.errors.disposableEmail);
});
