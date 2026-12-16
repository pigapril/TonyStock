import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale } from '../../../../locales/localeConfig';
import { useNavigate, useParams } from 'react-router-dom';
import { PlanBadge } from '../../shared/PlanBadge';
import { AppleButton } from '../../shared/AppleButton';
import { useSubscription } from '../../SubscriptionContext';
import { useAuth } from '../../../Auth/useAuth';
import { Dialog } from '../../../Common/Dialog/Dialog';
import subscriptionService from '../../../../services/subscriptionService';
import { Analytics } from '../../../../utils/analytics';
import './PlanInfo.css';

// 綁卡試用的扣款日是台北的日子，使用者瀏覽器不在台北時也不能差一天。
const trialRenewalDateText = (date, lang) => new Intl.DateTimeFormat(getIntlLocale(lang), {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: 'long',
  day: 'numeric'
}).format(date);

const formatTwdPrice = (amount) => `NT$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount)}`;

export const PlanInfo = ({ plan, loading }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { lang } = useParams();
  const { refreshUserPlan, refreshSubscriptionHistory } = useSubscription();
  const { checkAuthStatus } = useAuth();
  const [cancelLoading, setCancelLoading] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const handleUpgrade = () => {
    navigate(`/${lang}/subscription-plans`);
  };

  const handleCancelSubscription = async () => {
    if (cancelLoading) return;

    try {
      setCancelLoading(true);
      
      Analytics.track('subscription_cancel_initiated', {
        planType: plan.type,
        location: 'user_account'
      });

      const cancelResult = await subscriptionService.cancelSubscription({
        cancelAtPeriodEnd: true,
        reason: 'user_requested'
      });
      
      if (cancelResult.success) {
        console.log('✅ Cancel subscription success:', cancelResult);
        console.log('✅ Returned subscription data:', cancelResult.data?.subscription);
        
        Analytics.track('subscription_cancelled_success', {
          reason: 'user_requested',
          cancelAtPeriodEnd: true,
          oldPlan: plan.type
        });
        
        // 刷新用戶狀態和訂閱歷史
        if (checkAuthStatus) {
          await checkAuthStatus();
        }
        console.log('🔄 Refreshing user plan...');
        await refreshUserPlan();
        console.log('🔄 Refreshing subscription history...');
        await refreshSubscriptionHistory();
        
        setShowCancelConfirm(false);
        
        // 顯示成功提示
        alert(t('subscription.userAccount.cancelSuccess'));
      } else {
        throw new Error(cancelResult.error || '取消訂閱失敗');
      }
    } catch (error) {
      console.error('Failed to cancel subscription:', error);
      Analytics.error({
        type: 'SUBSCRIPTION_ERROR',
        code: 'CANCEL_FAILED',
        message: error.message,
        context: 'user_account'
      });
      // 這裡可以添加錯誤提示
      alert(t('subscription.cancelError'));
    } finally {
      setCancelLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="plan-info plan-info--loading">
        <div className="plan-info__skeleton">
          <div className="plan-info__skeleton-badge" />
          <div className="plan-info__skeleton-text" />
          <div className="plan-info__skeleton-text plan-info__skeleton-text--short" />
        </div>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="plan-info plan-info--error">
        <p>{t('subscription.userAccount.planLoadError')}</p>
      </div>
    );
  }

  const formatDate = (date) => {
    if (!date) return null;
    return new Intl.DateTimeFormat(getIntlLocale(lang), {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(date);
  };

  // Debug log to check plan data
  console.log('🔍 PlanInfo received plan:', plan);
  console.log('🔍 cancelAtPeriodEnd:', plan?.cancelAtPeriodEnd);
  console.log('🔍 status:', plan?.status);
  console.log('🔍 isActive:', plan?.isActive);
  console.log('🔍 isExpired:', plan?.isExpired);
  console.log('🔍 endDate:', plan?.endDate);
  console.log('🔍 autoRenew:', plan?.autoRenew);

  // ✅ 使用 isActive 而非 status 進行判斷（考慮時間因素）
  const isSubscriptionActive = plan?.isActive !== false && !plan?.isExpired;

  const trialEnd = plan.trialEnd ? new Date(plan.trialEnd) : null;
  const showsTrialRenewal = trialEnd !== null
    && plan.billingRail === 'bound_card'
    && !plan.cancelAtPeriodEnd
    && trialEnd.getTime() > Date.now();
  const showsNoCardTrial = trialEnd !== null
    && plan.billingRail === 'ecpay_period'
    && plan.autoRenew === false
    && trialEnd.getTime() > Date.now();

  const hasValidRenewalAmount = typeof plan.renewalAmount === 'number' && plan.renewalAmount > 0;
  const showsRenewalAmount = plan.type !== 'free'
    && isSubscriptionActive
    && !plan.cancelAtPeriodEnd
    && Boolean(plan.autoRenew)
    && !showsTrialRenewal
    && hasValidRenewalAmount;
  const periodSuffix = plan.billingPeriod === 'yearly'
    ? t('subscription.billingPeriod.perYear')
    : plan.billingPeriod === 'monthly'
      ? t('subscription.billingPeriod.perMonth')
      : '';
  const renewalPriceText = hasValidRenewalAmount ? `${formatTwdPrice(plan.renewalAmount)}${periodSuffix}` : null;
  const hasLockedDiscount = Boolean(
    plan.hasLockedDiscount
    && hasValidRenewalAmount
    && typeof plan.currentListPrice === 'number'
    && plan.currentListPrice > plan.renewalAmount
  );
  const listPriceText = hasLockedDiscount ? `${formatTwdPrice(plan.currentListPrice)}${periodSuffix}` : null;

  return (
    <div className="plan-info">
      <div className="plan-info__main">
        <PlanBadge plan={plan.type} size="large" />
        
        <div className="plan-info__details">
          {plan.startDate && (
            <div className="plan-info__date">
              <span className="plan-info__date-label">
                {t('subscription.history.startDate')}:
              </span>
              <span className="plan-info__date-value">
                {formatDate(plan.startDate)}
              </span>
            </div>
          )}
          
          {plan.endDate && (
            <div className="plan-info__date">
              <span className="plan-info__date-label">
                {(isSubscriptionActive && !plan.cancelAtPeriodEnd && plan.autoRenew)
                  ? t('subscription.history.renewalDate')
                  : t('subscription.history.endDate')
                }:
              </span>
              <span className="plan-info__date-value">
                {formatDate(plan.endDate)}
              </span>
            </div>
          )}

          {showsRenewalAmount && (
            <div className="plan-info__date plan-info__renewal-amount">
              <span className="plan-info__date-label">
                {t('subscription.userAccount.renewalAmount')}:
              </span>
              <span className="plan-info__date-value">
                {renewalPriceText}
              </span>
              {hasLockedDiscount && listPriceText && (
                <span className="plan-info__discount-note">
                  {t('subscription.userAccount.discountedRenewalNote', { listPrice: listPriceText })}
                </span>
              )}
            </div>
          )}
          
          {plan.autoRenew && plan.type !== 'free' && !plan.cancelAtPeriodEnd && (
            <div className="plan-info__auto-renew">
              <span className="plan-info__auto-renew-icon">🔄</span>
              <span className="plan-info__auto-renew-text">
                {t('subscription.autoRenewEnabled')}
              </span>
            </div>
          )}

          {showsTrialRenewal && (
            <div className="plan-info__date">
              {t(
                plan.billingPeriod === 'yearly' ? 'cardTrial.disclosure.renewalYearly' : 'cardTrial.disclosure.renewal',
                { date: trialRenewalDateText(trialEnd, lang) }
              )}
            </div>
          )}
          {showsNoCardTrial && (
            <div className="plan-info__date">{t('freeTrial.accountExpiry')}</div>
          )}
        </div>
        
        <div className="plan-info__actions">
          {plan.type === 'free' && (
            <AppleButton 
              variant="primary" 
              onClick={handleUpgrade}
              className="plan-info__upgrade-button"
            >
              {t('subscription.subscriptionPlans.upgrade')}
            </AppleButton>
          )}
          
          {/* ✅ 修正：加入 plan.autoRenew 判斷，只有自動續訂的用戶才顯示取消按鈕 */}
          {plan.type !== 'free' && isSubscriptionActive && !plan.cancelAtPeriodEnd && plan.autoRenew && (
            <AppleButton 
              variant="secondary" 
              onClick={() => setShowCancelConfirm(true)}
              className="plan-info__cancel-button"
            >
              {t('subscription.userAccount.cancelSubscription')}
            </AppleButton>
          )}
          
          {plan.cancelAtPeriodEnd && (
            <div className="plan-info__cancel-notice">
              <span className="plan-info__cancel-icon">⚠️</span>
              <span className="plan-info__cancel-text">
                {t('subscription.userAccount.cancelledNotice', { 
                  endDate: formatDate(plan.endDate) 
                })}
              </span>
            </div>
          )}
        </div>
        
        <Dialog
          open={showCancelConfirm}
          onClose={() => setShowCancelConfirm(false)}
          title={t('subscription.userAccount.cancelConfirmTitle')}
          description={t('subscription.userAccount.cancelConfirmMessage', {
            endDate: formatDate(plan.endDate)
          })}
          className="plan-info__cancel-dialog-shell"
          contentClassName="plan-info__cancel-dialog-body"
          maxWidth="sm"
        >
          {hasLockedDiscount && renewalPriceText && listPriceText && (
            <div className="plan-info__cancel-discount-warning" role="alert">
              <p className="plan-info__cancel-discount-title">
                {t('subscription.userAccount.cancelDiscountWarningTitle')}
              </p>
              <p className="plan-info__cancel-discount-body">
                {t('subscription.userAccount.cancelDiscountWarningBody', {
                  renewalPrice: renewalPriceText,
                  listPrice: listPriceText
                })}
              </p>
            </div>
          )}

          <div className="plan-info__cancel-dialog-actions">
            <AppleButton
              variant="outline"
              onClick={() => setShowCancelConfirm(false)}
              disabled={cancelLoading}
            >
              {t('subscription.userAccount.keepSubscription')}
            </AppleButton>
            <AppleButton
              variant="destructive"
              onClick={handleCancelSubscription}
              loading={cancelLoading}
              disabled={cancelLoading}
            >
              {t('subscription.userAccount.confirmCancel')}
            </AppleButton>
          </div>
        </Dialog>
      </div>
    </div>
  );
};
