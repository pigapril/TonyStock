import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AuthProvider } from './AuthContext';
import { useAuth } from './useAuth';
import apiClient from '../../api/apiClient';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn() }));
jest.mock('../../api/apiClient', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../../utils/enhancedApiClient', () => ({}));
jest.mock('../../utils/errorHandler', () => ({ handleApiError: error => error }));
jest.mock('../../utils/authDiagnostics', () => ({ authDiagnostics: { diagnoseAuthIssue: jest.fn() } }));
jest.mock('../../utils/authStateManager', () => ({
  getAuthState: jest.fn().mockResolvedValue({ isAuthenticated: false, user: null }),
  setAuthState: jest.fn(),
  invalidateCache: jest.fn()
}));
jest.mock('../../utils/authStateCache', () => ({
  loadAuthState: () => ({ user: null, confidence: 'high', cacheAge: 0 }),
  saveAuthState: jest.fn(),
  clearAuthState: jest.fn()
}));
jest.mock('../../utils/csrfClient', () => ({
  setCSRFToken: jest.fn(),
  clearCSRFToken: jest.fn(),
  initializeCSRFToken: jest.fn(),
  isTokenInitialized: () => false
}));
jest.mock('../../utils/logger', () => ({
  systemLogger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

function Probe() {
  const { googleScriptStatus, requestEmailOtp, verifyEmailOtp } = useAuth();
  return (
    <div>
      <span data-testid="google-status">{googleScriptStatus}</span>
      <button onClick={() => requestEmailOtp('user@example.com', 'zh-TW')}>Request</button>
      <button onClick={() => verifyEmailOtp('user@example.com', '123456')}>Verify</button>
    </div>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('useAuth exposes googleScriptStatus, requestEmailOtp, and verifyEmailOtp from AuthProvider', async () => {
  apiClient.post
    .mockResolvedValueOnce({ data: { data: { cooldownSeconds: 60, expiresInSeconds: 600 } } })
    .mockResolvedValueOnce({ data: { data: { user: { id: 'u1', email: 'user@example.com' }, csrfToken: 'c1' } } });

  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
  await act(async () => {});

  expect(screen.getByTestId('google-status')).toHaveTextContent('idle');

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));
  });
  expect(apiClient.post).toHaveBeenCalledWith(
    '/api/auth/email/request-otp',
    { email: 'user@example.com', locale: 'zh-TW' },
    { skipAuthHandling: true }
  );

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
  });
  expect(apiClient.post).toHaveBeenCalledWith(
    '/api/auth/email/verify-otp',
    { email: 'user@example.com', code: '123456' },
    { skipAuthHandling: true }
  );
});
