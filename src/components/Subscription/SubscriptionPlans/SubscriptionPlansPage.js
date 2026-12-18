import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../Auth/useAuth';
import { useSubscription } from '../SubscriptionContext';
import { useDialog } from '../../Common/Dialog/useDialog';
import { PlanCard } from './components/PlanCard';
import { BillingPeriodToggle } from '../shared/BillingPeriodToggle';
import { RedemptionCodeInput } from '../../Redemption/RedemptionCodeInput';
import { Analytics } from '../../../utils/analytics';
import { canAccessPaymentFeatures, getWhitelistDebugInfo } from '../../../utils/premiumWhitelist';
import { canSeeFreeTrial } from '../../../utils/freeTrialRollout';
import subscriptionService from '../../../api/subscriptionService';
import { fetchFreeTrialEligibility } from '../../../services/freeTrialService';
import { getAnalysisReturnPath, withAnalysisReturnPath } from '../../../utils/trialNavigation';
import { Dialog } from '../../Common/Dialog/Dialog';
import { buildSeoTitle, normalizeMetaDescription } from '../../../utils/socialMetadata';
import { useAnalyticsPageTitle } from '../../Common/PageViewTracker';
import './SubscriptionPlansPage.css';

export const SubscriptionPlansPage = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { userPlan } = useSubscription();
  const location = useLocation();
  const navigate = useNavigate();
  const { dialog, openDialog } = useDialog();
  const pendingTrialAfterLogin = useRef(false);
  const [upgradeNotification, setUpgradeNotification] = useState(null);
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [appliedRedemption, setAppliedRedemption] = useState(null);
  
  // 臨時免費模式和白名單狀態
  const [showFreeTrialDialog, setShowFreeTrialDialog] = useState(false);
  const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
  const canUserAccessPayment = canAccessPaymentFeatures(user?.email);
  const [planAdjustments, setPlanAdjustments] = useState({});
  
  // 新增：方案資料狀態
  const [availablePlans, setAvailablePlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState(null);

  // 資格查詢失敗時維持既有付款入口。
  const [freeTrialEligible, setFreeTrialEligible] = useState(false);
  const [freeTrialEligibilityReady, setFreeTrialEligibilityReady] = useState(false);
  const [freeTrialEligibilityAccountKey, setFreeTrialEligibilityAccountKey] = useState(null);

  const canEnterFreeTrial = canSeeFreeTrial(user?.email);
  // This value is used for client-side navigation, not an API locale.
  const language = i18n.language;
  const trialAccountKey = user?.id || user?.userId || user?.email || null;
  const pageTitle = buildSeoTitle(t('subscription.pageTitle'), t('pageContainer.defaultTitle'));
  useAnalyticsPageTitle(pageTitle);

  useEffect(() => {
    if (!user || !canEnterFreeTrial) {
      setFreeTrialEligible(false);
      setFreeTrialEligibilityReady(true);
      setFreeTrialEligibilityAccountKey(null);
      return undefined;
    }

    let abandoned = false;
    setFreeTrialEligible(false);
    setFreeTrialEligibilityReady(false);
    setFreeTrialEligibilityAccountKey(null);
    fetchFreeTrialEligibility()
      .then((result) => {
        if (!abandoned) {
          setFreeTrialEligible(result?.eligible === true);
          setFreeTrialEligibilityAccountKey(trialAccountKey);
          setFreeTrialEligibilityReady(true);
        }
      })
      .catch(() => {
        if (!abandoned) {
          setFreeTrialEligible(false);
          setFreeTrialEligibilityAccountKey(trialAccountKey);
          setFreeTrialEligibilityReady(true);
        }
      });

    return () => { abandoned = true; };
  }, [user, canEnterFreeTrial, trialAccountKey]);

  useEffect(() => {
    if (!pendingTrialAfterLogin.current) return;
    if (!user) {
      if (!dialog?.isOpen || dialog.type !== 'auth') pendingTrialAfterLogin.current = false;
      return;
    }
    if (!freeTrialEligibilityReady || freeTrialEligibilityAccountKey !== trialAccountKey) return;

    pendingTrialAfterLogin.current = false;
    if (freeTrialEligible) {
      const trialUrl = withAnalysisReturnPath(
        `/${language}/payment/free-trial`,
        getAnalysisReturnPath(location.search, language)
      );
      navigate(trialUrl);
    }
  }, [dialog, freeTrialEligibilityAccountKey, freeTrialEligibilityReady, freeTrialEligible, language, location.search, navigate, trialAccountKey, user]);

  // 載入方案資料
  const loadPlans = useCallback(async () => {
    try {
      setPlansLoading(true);
      setPlansError(null);

      console.log('🔄 SubscriptionPlansPage: 開始載入方案資料');

      // 使用新的 API 方法載入方案
      const plans = await subscriptionService.getAvailablePlansFromAPI();

      setAvailablePlans(plans);
      console.log('✅ SubscriptionPlansPage: 方案資料載入成功', plans);

    } catch (error) {
      console.error('❌ SubscriptionPlansPage: 方案資料載入失敗', error);
      setPlansError(error.message || 'pricing_load_failed');

      // 使用不含未驗證金額的結構 fallback（pricingUnavailable: true）
      const fallbackPlans = subscriptionService.getAvailablePlans();
      setAvailablePlans(fallbackPlans);

    } finally {
      setPlansLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    Analytics.track('subscription_plans_page_viewed', {
      userId: user?.id,
      currentPlan: userPlan?.type || 'unknown'
    });

    // 檢查是否從 ProtectedRoute 重定向過來
    if (location.state?.reason === 'watchlist_upgrade_required') {
      setUpgradeNotification({
        message: location.state.message || t('protectedRoute.watchlistUpgradeRequired'),
        from: location.state.from
      });
      
      Analytics.track('upgrade_notification_shown', {
        reason: 'watchlist_access_denied',
        from: location.state.from,
        userId: user?.id
      });
    }

    if (location.state?.reason === 'market_sentiment_latest_data') {
      setUpgradeNotification({
        message: location.state.message || t('subscription.marketSentimentContext.notification'),
        from: location.state.from
      });

      Analytics.track('upgrade_notification_shown', {
        reason: 'market_sentiment_latest_data',
        from: location.state.from,
        feature: location.state?.feature || 'currentData',
        userId: user?.id
      });
    }
  }, [user, userPlan, location.state, t]);

  // 處理免費試用對話框
  const handleShowFreeTrialDialog = () => {
    setShowFreeTrialDialog(true);
    
    // 記錄白名單狀態用於分析
    const whitelistInfo = getWhitelistDebugInfo();
    Analytics.track('free_trial_dialog_opened', {
      userId: user?.id,
      userEmail: user?.email ? `${user.email.substring(0, 3)}***` : 'unknown',
      isWhitelisted: canUserAccessPayment,
      isTemporaryFreeMode,
      whitelistCount: whitelistInfo.whitelistCount
    });
  };

  const handleTrialLoginRequired = () => {
    pendingTrialAfterLogin.current = true;
    openDialog('auth', {
      source: 'subscription_plan_trial',
      customTitle: t('home.hero.trialLoginTitle'),
      customDescription: t('home.hero.trialLoginPrompt')
    });
  };

  const handleBillingPeriodChange = (period) => {
    setBillingPeriod(period);
    
    // 🔧 修復：當計費週期改變時，重新計算 planAdjustments
    if (appliedRedemption?.benefits) {
      console.log('🔧 計費週期改變，重新計算 planAdjustments，新週期:', period);
      recalculatePlanAdjustments(appliedRedemption, period);
    }
    
    Analytics.track('billing_period_changed', {
      userId: user?.id,
      newPeriod: period,
      currentPlan: userPlan?.type || 'unknown'
    });
  };

  /**
   * 🔧 修復：重新計算 planAdjustments 的通用函數
   * @param {Object} redemptionData - 兌換碼數據
   * @param {string} currentBillingPeriod - 當前計費週期
   */
  const recalculatePlanAdjustments = (redemptionData, currentBillingPeriod = billingPeriod) => {
    if (!redemptionData?.benefits) {
      console.log('🔧 沒有 redemptionData.benefits，清空 planAdjustments');
      setPlanAdjustments({});
      return;
    }

    const adjustments = {};
    
    // 檢查是否有目標方案限制
    const targetPlan = redemptionData.targetPlan;
    const hasTargetPlanRestriction = targetPlan && targetPlan !== 'all';
    
    console.log('🔧 重新計算 planAdjustments，計費週期:', currentBillingPeriod, '目標方案:', targetPlan);
    
    // Calculate plan adjustments based on redemption benefits
    availablePlans.forEach(plan => {
      // 免費方案永遠不應該有折扣
      if (plan.id === 'free') {
        adjustments[plan.id] = {
          originalPrice: 0,
          adjustedPrice: 0,
          discount: null,
          benefits: null
        };
        return;
      }
      
      // 如果有目標方案限制，只對目標方案應用折扣
      if (hasTargetPlanRestriction && plan.id !== targetPlan) {
        // 對於非目標方案，不應用折扣
        adjustments[plan.id] = {
          originalPrice: plan.price?.[currentBillingPeriod] || 0,
          adjustedPrice: plan.price?.[currentBillingPeriod] || 0,
          discount: null,
          benefits: null
        };
        return;
      }
      
      // 🔧 修復：使用傳入的 currentBillingPeriod 而不是狀態中的 billingPeriod
      const originalPrice = plan.price?.[currentBillingPeriod] || 0;
      let adjustedPrice = originalPrice;
      let discount = null;
      
      if (redemptionData.benefits.type === 'discount') {
        // 修復：支持新的 discountType 格式
        if (redemptionData.benefits.discountType === 'PERCENTAGE_DISCOUNT' || redemptionData.benefits.discountType === 'percentage') {
          // 修復：使用正確的字段名
          const discountPercentage = redemptionData.benefits.savingsPercentage || redemptionData.benefits.discountPercentage || 0;
          const discountAmount = (originalPrice * discountPercentage) / 100;
          adjustedPrice = Math.max(0, Math.round(originalPrice - discountAmount)); // 🔧 四捨五入，與後端保持一致
          discount = {
            type: 'percentage',
            value: discountPercentage,
            amount: Math.round(discountAmount) // 🔧 四捨五入折扣金額
          };
        } else if (redemptionData.benefits.discountType === 'FIXED_AMOUNT_DISCOUNT' || redemptionData.benefits.discountType === 'fixed') {
          // 支援多種金額字段名稱：estimatedValue, discountAmount, amount
          const discountAmount = redemptionData.benefits.estimatedValue || redemptionData.benefits.discountAmount || redemptionData.benefits.amount || 0;
          adjustedPrice = Math.max(0, Math.round(originalPrice - discountAmount)); // 🔧 四捨五入，與後端保持一致
          discount = {
            type: 'fixed',
            value: discountAmount,
            amount: Math.round(discountAmount) // 🔧 四捨五入折扣金額
          };
        }
      }
      
      adjustments[plan.id] = {
        originalPrice,
        adjustedPrice,
        discount,
        benefits: redemptionData.benefits
      };
      
      console.log(`🔧 方案 ${plan.id} (${currentBillingPeriod}):`, {
        originalPrice,
        adjustedPrice,
        discount
      });
    });
    
    console.log('🔧 設置新的 planAdjustments:', adjustments);
    setPlanAdjustments(adjustments);
  };

  /**
   * Handle successful redemption code preview
   */
  const handleRedemptionPreview = (previewData) => {
    if (previewData?.benefits) {
      console.log('🔍 SubscriptionPlansPage.handleRedemptionPreview，當前計費週期:', billingPeriod);
      
      // 🔧 修復：使用新的通用函數來計算 planAdjustments
      recalculatePlanAdjustments(previewData, billingPeriod);
      
      // 🔧 修復：在預覽時也設置 appliedRedemption，確保有 code 字段
      if (previewData.code) {
        setAppliedRedemption(previewData);
      }
      
      Analytics.track('redemption_preview_applied_to_pricing', {
        userId: user?.id,
        benefitType: previewData.benefits.type,
        discountAmount: previewData.benefits.discountAmount,
        billingPeriod,
        targetPlan: previewData.targetPlan,
        hasTargetPlanRestriction: !!(previewData.targetPlan && previewData.targetPlan !== 'all')
      });
    }
  };

  /**
   * Handle successful redemption
   */
  const handleRedemptionSuccess = (redemptionData) => {
    console.log('🎉 SubscriptionPlansPage.handleRedemptionSuccess called with:', redemptionData);
    console.log('🔍 redemptionData.code:', redemptionData.code);
    
    setAppliedRedemption(redemptionData);
    
    // 🔧 修復：使用新的通用函數來計算 planAdjustments
    recalculatePlanAdjustments(redemptionData, billingPeriod);
    
    Analytics.track('redemption_success_on_pricing_page', {
      userId: user?.id,
      benefitType: redemptionData.benefits?.type,
      discountAmount: redemptionData.benefits?.discountAmount
    });
  };

  /**
   * Handle redemption error
   */
  const handleRedemptionError = (error) => {
    // Clear any preview adjustments on error
    setPlanAdjustments({});
    
    Analytics.track('redemption_error_on_pricing_page', {
      userId: user?.id,
      errorCode: error.errorCode
    });
  };

  return (
    <div className="subscription-plans-page">
      {/* 不套用 PageContainer:它會多包一層 .page-container/.page-content
          (max-width: 95%、padding: 20px),會改變這頁既有的版面，因此只用
          Helmet 注入 title/description，不含 canonical/hreflang（此頁不在
          sitemap 內，刻意不產生 SEO 殼）。 */}
      <Helmet>
        <title>{pageTitle}</title>
        <meta name="description" content={normalizeMetaDescription(t('subscription.pageDescription'))} />
      </Helmet>
      <div className="subscription-plans-container">
        {/* Upgrade Notification - 顯示在頁面頂部 */}
        {upgradeNotification && (
          <div className="upgrade-notification">
            <div className="upgrade-notification__content">
              <h3 className="upgrade-notification__title">
                {t('subscription.upgradeRequired.title')}
              </h3>
              <p className="upgrade-notification__message">
                {upgradeNotification.message}
              </p>
              <button 
                className="upgrade-notification__close"
                onClick={() => setUpgradeNotification(null)}
                aria-label={t('common.close')}
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Hero Section */}
        <header className="subscription-plans-header">
          <h1 className="subscription-plans-header__title">
            {t('subscription.subscriptionPlans.title')}
          </h1>
          <p className="subscription-plans-header__subtitle">
            {t('subscription.subscriptionPlans.subtitle')}
          </p>
        </header>

        {/* Billing Period Toggle */}
        <BillingPeriodToggle
          value={billingPeriod}
          onChange={handleBillingPeriodChange}
        />

        {/* Plan Cards */}
        <section className="subscription-plans-cards">
          {plansLoading ? (
            <div className="subscription-plans-page__api-loading">
              <div className="subscription-plans-page__api-loading-spinner"></div>
              <p className="subscription-plans-page__api-loading-text">
                {t('subscription.subscriptionPlans.loadingPlans', '載入方案資料中...')}
              </p>
            </div>
          ) : plansError ? (
            <div className="subscription-plans-page__api-error" role="alert">
              <p className="subscription-plans-page__api-error-message">
                {t('payment.error.pricingLoadFailed')}
              </p>
              <button
                type="button"
                className="ui-button ui-button--secondary"
                onClick={loadPlans}
              >
                {t('payment.error.retry')}
              </button>
            </div>
          ) : null}
          
          {availablePlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              currentPlan={userPlan?.type}
              isCurrentUser={!!user}
              billingPeriod={billingPeriod}
              planAdjustment={planAdjustments[plan.id]}
              appliedRedemption={appliedRedemption}
              freeTrialEligible={freeTrialEligible}
              onShowFreeTrialDialog={handleShowFreeTrialDialog}
              onTrialLoginRequired={handleTrialLoginRequired}
            />
          ))}
        </section>

        {/* Apple-style Redemption Section - Moved after plans */}
        <section className="apple-redemption-section">
          <div className="apple-redemption-card">
            <div className="apple-redemption-header">
              <div className="apple-redemption-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="apple-redemption-title-group">
                <h3 className="apple-redemption-title">
                  {t('redemption.pricing.title')}
                </h3>
                <p className="apple-redemption-subtitle">
                  {t('redemption.pricing.subtitle')}
                </p>
              </div>
            </div>
            
            <div className="apple-redemption-content">
              <RedemptionCodeInput
                location="pricing"
                onPreviewSuccess={handleRedemptionPreview}
                onRedemptionSuccess={handleRedemptionSuccess}
                onRedemptionError={handleRedemptionError}
                placeholder={t('redemption.pricing.placeholder')}
                showPreview={true}
                autoFocus={false}
              />
            </div>

            {/* Applied Redemption Display */}
            {appliedRedemption && (
              <div className="apple-redemption-success">
                <div className="apple-redemption-success-icon">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="apple-redemption-success-content">
                  <h4>{t('redemption.pricing.appliedTitle')}</h4>
                  <p>{t('redemption.pricing.appliedMessage')}</p>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 臨時免費模式對話框 */}
      <Dialog
        open={showFreeTrialDialog}
        onClose={() => setShowFreeTrialDialog(false)}
        title={t('subscription.freeTrialDialog.title', '免費試用通知')}
        maxWidth="sm"
      >
        <div className="free-trial-dialog">
          <div className="free-trial-dialog__content">
            <div className="free-trial-dialog__icon">🎉</div>
            <h3 className="free-trial-dialog__heading">
              {t('subscription.freeTrialDialog.heading', '目前所有功能免費開放！')}
            </h3>
            <p className="free-trial-dialog__message">
              {t('subscription.freeTrialDialog.message', 
                '我們正在進行功能測試，目前所有 Pro 功能都免費開放給所有用戶使用。未來我們將會開始收費，敬請期待！'
              )}
            </p>
            <div className="free-trial-dialog__features">
              <h4>{t('subscription.freeTrialDialog.featuresTitle', '目前免費開放的功能：')}</h4>
              <ul>
                <li>✅ {t('subscription.freeTrialDialog.feature1', '無限制股票查詢')}</li>
                <li>✅ {t('subscription.freeTrialDialog.feature2', '完整市場情緒分析')}</li>
                <li>✅ {t('subscription.freeTrialDialog.feature3', '個人化投資組合管理')}</li>
              </ul>
            </div>
          </div>
          <div className="free-trial-dialog__actions">
            <button
              className="free-trial-dialog__button"
              onClick={() => setShowFreeTrialDialog(false)}
            >
              {t('subscription.freeTrialDialog.understood', '我知道了')}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
