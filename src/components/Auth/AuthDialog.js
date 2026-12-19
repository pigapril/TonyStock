import { useDialog } from '../../components/Common/Dialog/useDialog';
import { useAuth } from '../Auth/useAuth'; // 更新路徑
import { Dialog } from '../Common/Dialog/Dialog';
import { useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Analytics } from '../../utils/analytics';
import { useTranslation } from 'react-i18next';
import { FiActivity, FiBarChart2, FiMessageCircle } from 'react-icons/fi';
import './styles/AuthDialog.css';

export function AuthDialog() {
    const { t, i18n } = useTranslation();
    // Only the Traditional Chinese artwork exists; Simplified Chinese uses
    // the language-neutral English artwork rather than showing Traditional text.
    const resolvedLanguage = i18n.resolvedLanguage || i18n.language || 'en';
    const imageLanguage = ['zh-TW', 'zh-HK', 'zh'].includes(resolvedLanguage) ? 'zh-TW' : 'en';
    const { dialog, closeDialog } = useDialog();
    const { loading, renderGoogleButton, user, ensureGoogleIdentityLoaded } = useAuth();
    const navigate = useNavigate();
    const buttonRef = useRef(null);

    useEffect(() => {
        const handleLoginSuccess = () => {
            console.log('Login success event received');
            closeDialog();
        };

        window.addEventListener('loginSuccess', handleLoginSuccess);
        
        if (dialog.isOpen && dialog.type === 'auth') {
            if (user) {
                console.log('Auth dialog closing due to user presence');
                closeDialog();
                return;
            }

            ensureGoogleIdentityLoaded();

            if (buttonRef.current) {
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
    }, [dialog.isOpen, dialog.type, dialog.source, closeDialog, ensureGoogleIdentityLoaded, renderGoogleButton, user]);

    const handleClose = () => {
        const dismissTo = dialog.props?.dismissTo;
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

    if (dialog.type !== 'auth') return null;

    const isProTrialContext = dialog.props?.variant === 'proTrial'
        || dialog.props?.customTitle === t('home.hero.trialLoginTitle');
    const benefitKeys = isProTrialContext
        ? ['authDialog.proTrialBenefit1', 'authDialog.proTrialBenefit2', 'authDialog.proTrialBenefit3']
        : ['authDialog.benefit1', 'authDialog.benefit2', 'authDialog.benefit3'];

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
                <div
                    ref={buttonRef}
                    className={`google-button-container auth-entry-dialog__google ${loading ? 'google-button-container--hidden' : ''}`}
                />
            </div>
        </Dialog>
    );
} 
