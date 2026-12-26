import { useDialog } from '../../components/Common/Dialog/useDialog';
import { useAuth } from '../Auth/useAuth'; // 更新路徑
import { Dialog } from '../Common/Dialog/Dialog';
import { useRef, useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Analytics } from '../../utils/analytics';
import { useTranslation } from 'react-i18next';
import { FiActivity, FiBarChart2, FiMessageCircle } from 'react-icons/fi';
import './styles/AuthDialog.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const OTP_ERROR_KEY_MAP = {
    OTP_DISPOSABLE_EMAIL: 'authDialog.emailOtp.errors.disposableEmail',
    OTP_COOLDOWN: 'authDialog.emailOtp.errors.cooldown',
    OTP_RATE_LIMITED: 'authDialog.emailOtp.errors.rateLimited',
    OTP_INVALID: 'authDialog.emailOtp.errors.codeInvalid',
    OTP_INVALID_OR_EXPIRED: 'authDialog.emailOtp.errors.codeExpired',
    OTP_MAX_ATTEMPTS: 'authDialog.emailOtp.errors.maxAttempts',
    OTP_SERVICE_UNAVAILABLE: 'authDialog.emailOtp.errors.serviceUnavailable'
};

export function AuthDialog() {
    const { t, i18n } = useTranslation();
    // Only the Traditional Chinese artwork exists; Simplified Chinese uses
    // the language-neutral English artwork rather than showing Traditional text.
    const resolvedLanguage = i18n.resolvedLanguage || i18n.language || 'en';
    const imageLanguage = ['zh-TW', 'zh-HK', 'zh'].includes(resolvedLanguage) ? 'zh-TW' : 'en';
    const { dialog, closeDialog } = useDialog();
    const {
        loading,
        renderGoogleButton,
        user,
        ensureGoogleIdentityLoaded,
        googleScriptStatus,
        requestEmailOtp,
        verifyEmailOtp
    } = useAuth();
    const navigate = useNavigate();
    const buttonRef = useRef(null);

    const [step, setStep] = useState('email');
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [cooldownSeconds, setCooldownSeconds] = useState(0);

    const resetEmailFlow = useCallback(() => {
        setStep('email');
        setEmail('');
        setCode('');
        setSubmitting(false);
        setFormError('');
        setCooldownSeconds(0);
    }, []);

    useEffect(() => {
        if (cooldownSeconds <= 0) {
            return undefined;
        }
        const timer = setInterval(() => {
            setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldownSeconds]);

    useEffect(() => {
        const handleLoginSuccess = () => {
            console.log('Login success event received');
            resetEmailFlow();
            closeDialog();
        };

        window.addEventListener('loginSuccess', handleLoginSuccess);
        
        if (dialog.isOpen && dialog.type === 'auth') {
            if (user) {
                console.log('Auth dialog closing due to user presence');
                resetEmailFlow();
                closeDialog();
                return () => {
                    window.removeEventListener('loginSuccess', handleLoginSuccess);
                };
            }

            ensureGoogleIdentityLoaded();

            if (buttonRef.current && googleScriptStatus !== 'unavailable') {
                if (window.google?.accounts?.id) {
                    window.google.accounts.id.cancel();
                }

                renderGoogleButton(buttonRef.current, {
                    type: 'standard',
                    theme: 'outline',
                    size: 'large',
                    text: 'signin_with',
                    shape: 'rectangular',
                    logo_alignment: 'center',
                    context: dialog.source || 'dialog'
                });
                
                Analytics.ui.dialog.open({
                    type: 'auth',
                    source: dialog.source || 'user_action'
                });
            }
        }

        return () => {
            if (window.google?.accounts?.id) {
                window.google.accounts.id.cancel();
            }
            window.removeEventListener('loginSuccess', handleLoginSuccess);
        };
    }, [
        dialog.isOpen,
        dialog.type,
        dialog.source,
        closeDialog,
        ensureGoogleIdentityLoaded,
        googleScriptStatus,
        renderGoogleButton,
        resetEmailFlow,
        user
    ]);

    const handleClose = () => {
        const dismissTo = dialog.props?.dismissTo;
        resetEmailFlow();
        closeDialog();
        if (dismissTo) {
            navigate(dismissTo, { replace: true });
        }
        Analytics.auth.login({ 
            method: 'google', 
            status: 'cancelled',
            reason: 'user_close'
        });
    };

    const resolveOtpErrorMessage = (error) => {
        const errorKey = OTP_ERROR_KEY_MAP[error?.errorCode] || 'authDialog.emailOtp.errors.generic';
        return t(errorKey);
    };

    const handleSendOtp = async (event) => {
        event.preventDefault();
        const normalizedEmail = email.trim().toLowerCase();
        if (!EMAIL_PATTERN.test(normalizedEmail)) {
            setFormError(t('authDialog.emailOtp.errors.invalidEmail'));
            return;
        }

        setSubmitting(true);
        setFormError('');
        try {
            const result = await requestEmailOtp(normalizedEmail, resolvedLanguage);
            setEmail(normalizedEmail);
            setCode('');
            setStep('code');
            setCooldownSeconds(result?.cooldownSeconds || 60);
        } catch (error) {
            setFormError(resolveOtpErrorMessage(error));
        } finally {
            setSubmitting(false);
        }
    };

    const handleResendOtp = async () => {
        if (submitting || cooldownSeconds > 0) return;
        setSubmitting(true);
        setFormError('');
        try {
            const result = await requestEmailOtp(email, resolvedLanguage);
            setCooldownSeconds(result?.cooldownSeconds || 60);
        } catch (error) {
            setFormError(resolveOtpErrorMessage(error));
        } finally {
            setSubmitting(false);
        }
    };

    const handleVerifyOtp = async (event) => {
        event.preventDefault();
        const trimmedCode = code.trim();
        if (!/^\d{6}$/.test(trimmedCode)) {
            setFormError(t('authDialog.emailOtp.errors.invalidCode'));
            return;
        }

        setSubmitting(true);
        setFormError('');
        try {
            await verifyEmailOtp(email, trimmedCode);
        } catch (error) {
            setFormError(resolveOtpErrorMessage(error));
        } finally {
            setSubmitting(false);
        }
    };

    const handleChangeEmail = () => {
        setStep('email');
        setCode('');
        setFormError('');
    };

    if (dialog.type !== 'auth') return null;

    const isProTrialContext = dialog.props?.variant === 'proTrial'
        || dialog.props?.customTitle === t('home.hero.trialLoginTitle');
    const benefitKeys = isProTrialContext
        ? ['authDialog.proTrialBenefit1', 'authDialog.proTrialBenefit2', 'authDialog.proTrialBenefit3']
        : ['authDialog.benefit1', 'authDialog.benefit2', 'authDialog.benefit3'];

    const showGoogleSection = googleScriptStatus !== 'unavailable';

    return (
        <Dialog
            open={dialog.isOpen}
            onClose={handleClose}
            title={dialog.props?.customTitle || t('authDialog.title')}
            titleClassName="auth-dialog-title"
            className={`auth-entry-dialog auth-entry-dialog--${imageLanguage}`}
            maxWidth="lg"
        >
            <div className="auth-entry-dialog__content">
                {dialog.props?.customDescription && (
                    <p className="auth-entry-dialog__intro">{dialog.props.customDescription}</p>
                )}
                <ul className="auth-entry-dialog__benefits">
                    <li><span className="auth-entry-dialog__icon" aria-hidden="true"><FiActivity /></span><span>{t(benefitKeys[0])}</span></li>
                    <li><span className="auth-entry-dialog__icon" aria-hidden="true"><FiMessageCircle /></span><span>{t(benefitKeys[1])}</span></li>
                    <li><span className="auth-entry-dialog__icon" aria-hidden="true"><FiBarChart2 /></span><span>{t(benefitKeys[2])}</span></li>
                </ul>
                {loading && (
                    <div className="signin-dialog__loading">
                        <div className="signin-dialog__loading__spinner"></div>
                        <span>{t('signInButton.loading')}</span>
                    </div>
                )}
                {showGoogleSection && (
                    <>
                        <div
                            ref={buttonRef}
                            className={`google-button-container auth-entry-dialog__google ${loading ? 'google-button-container--hidden' : ''}`}
                        />
                        <div className="auth-entry-dialog__divider" role="separator">
                            <span>{t('authDialog.emailOtp.divider')}</span>
                        </div>
                    </>
                )}

                {step === 'email' ? (
                    <form className="auth-entry-dialog__email-form" onSubmit={handleSendOtp} noValidate>
                        <label htmlFor="auth-otp-email" className="auth-entry-dialog__field-label">
                            {t('authDialog.emailOtp.emailLabel')}
                        </label>
                        <input
                            id="auth-otp-email"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            className="auth-entry-dialog__input"
                            placeholder={t('authDialog.emailOtp.emailPlaceholder')}
                            value={email}
                            onChange={(e) => {
                                setEmail(e.target.value);
                                if (formError) setFormError('');
                            }}
                            disabled={submitting}
                            required
                        />
                        {formError && (
                            <p className="auth-entry-dialog__error" role="alert">{formError}</p>
                        )}
                        <button
                            type="submit"
                            className="auth-entry-dialog__submit"
                            disabled={submitting}
                        >
                            {submitting
                                ? t('authDialog.emailOtp.sendingCode')
                                : t('authDialog.emailOtp.sendCode')}
                        </button>
                        <p className="auth-entry-dialog__helper">
                            {t('authDialog.emailOtp.helper')}
                        </p>
                    </form>
                ) : (
                    <form className="auth-entry-dialog__email-form" onSubmit={handleVerifyOtp} noValidate>
                        <p className="auth-entry-dialog__sent-notice">
                            {t('authDialog.emailOtp.sentNotice', { email })}
                        </p>
                        <label htmlFor="auth-otp-code" className="auth-entry-dialog__field-label">
                            {t('authDialog.emailOtp.codeLabel')}
                        </label>
                        <input
                            id="auth-otp-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            className="auth-entry-dialog__input auth-entry-dialog__input--code"
                            placeholder={t('authDialog.emailOtp.codePlaceholder')}
                            value={code}
                            onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                                setCode(digits);
                                if (formError) setFormError('');
                            }}
                            disabled={submitting}
                            required
                        />
                        {formError && (
                            <p className="auth-entry-dialog__error" role="alert">{formError}</p>
                        )}
                        <button
                            type="submit"
                            className="auth-entry-dialog__submit"
                            disabled={submitting}
                        >
                            {submitting
                                ? t('authDialog.emailOtp.verifying')
                                : t('authDialog.emailOtp.verifyAndSignIn')}
                        </button>
                        <div className="auth-entry-dialog__otp-actions">
                            <button
                                type="button"
                                className="auth-entry-dialog__text-btn"
                                onClick={handleResendOtp}
                                disabled={submitting || cooldownSeconds > 0}
                            >
                                {cooldownSeconds > 0
                                    ? t('authDialog.emailOtp.resendCountdown', { seconds: cooldownSeconds })
                                    : t('authDialog.emailOtp.resendCode')}
                            </button>
                            <button
                                type="button"
                                className="auth-entry-dialog__text-btn"
                                onClick={handleChangeEmail}
                                disabled={submitting}
                            >
                                {t('authDialog.emailOtp.changeEmail')}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </Dialog>
    );
}
