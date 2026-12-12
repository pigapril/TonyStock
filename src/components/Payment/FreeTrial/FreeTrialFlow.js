import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../Auth/useAuth';
import { useSubscription } from '../../Subscription/SubscriptionContext';
import { startFreeTrial } from '../../../services/freeTrialService';
import { trackProductEvent } from '../../../utils/productAnalytics';
import {
  getReturnPathRoute,
  getTrialReturnPath,
  getTrialSource,
  withTrialContext
} from '../../../utils/trialNavigation';
import { FREE_TRIAL_DAYS } from '../../../utils/trialConfig';
import { getPaymentServiceLocale } from '../../../locales/localeConfig';
import '../CardTrial/CardTrial.css';

const FreeTrialFlow = () => {
  const { t, i18n } = useTranslation();
  const { lang } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { checkAuthStatus } = useAuth();
  const { refreshUserPlan, refreshSubscriptionHistory } = useSubscription();
  const [phase, setPhase] = useState('ready');
  const [error, setError] = useState(null);
  const language = lang || i18n.language;
  const returnPath = getTrialReturnPath(location.search, language);
  const returnRoute = getReturnPathRoute(returnPath);
  const querySource = getTrialSource(location.search);
  const trackingSource = querySource || 'free_trial_page';
  const trackedPageView = useRef(false);

  useEffect(() => {
    if (trackedPageView.current) return;
    trackedPageView.current = true;
    trackProductEvent('free_trial_page_viewed', { source: trackingSource, trial_days: FREE_TRIAL_DAYS });
  }, [trackingSource]);

  const handleStart = async () => {
    if (phase !== 'ready') return;
    trackProductEvent('free_trial_start_clicked', { source: trackingSource, trial_days: FREE_TRIAL_DAYS });
    setPhase('starting');
    setError(null);
    try {
      await startFreeTrial(getPaymentServiceLocale(language), language);
      trackProductEvent('free_trial_started', { source: trackingSource, trial_days: FREE_TRIAL_DAYS });
      await Promise.allSettled([checkAuthStatus(), refreshUserPlan(), refreshSubscriptionHistory()]);
      setPhase('success');
    } catch (requestError) {
      const status = requestError.response?.status;
      trackProductEvent('free_trial_start_failed', {
        source: trackingSource, trial_days: FREE_TRIAL_DAYS,
        error_type: status === 409 ? 'not_eligible' : 'request_failed'
      });
      setError(status === 409 ? 'freeTrial.errors.notEligible' : 'freeTrial.errors.generic');
      setPhase('failed');
    }
  };

  const successCtaKey = returnRoute === 'priceanalysis'
    ? 'freeTrial.resumeAnalysis'
    : (returnPath ? 'freeTrial.returnToPage' : 'freeTrial.analyzeStock');

  return (
    <div className="card-trial">
      <h1 className="card-trial__title">{t('freeTrial.title')}</h1>
      {phase === 'success' ? (
        <section className="card-trial__disclosure" role="status">
          <div className="card-trial__successCelebration" aria-hidden="true">
            <span className="card-trial__successCheck">✓</span>
            <span className="card-trial__successSpark card-trial__successSpark--one">✦</span>
            <span className="card-trial__successSpark card-trial__successSpark--two">✧</span>
            <span className="card-trial__successSpark card-trial__successSpark--three">✦</span>
            <span className="card-trial__successSpark card-trial__successSpark--four">✧</span>
            <span className="card-trial__successSpark card-trial__successSpark--five">✦</span>
            <span className="card-trial__successSpark card-trial__successSpark--six">✧</span>
          </div>
          <h2>{t('freeTrial.successTitle')}</h2>
          <p>{t('freeTrial.successBody')}</p>
          <button type="button" className="card-trial__primary" onClick={() => {
            trackProductEvent('free_trial_analysis_clicked', { source: trackingSource });
            navigate(returnPath || `/${language}/priceanalysis`, { state: { resumeAfterTrial: true } });
          }}>
            {t(successCtaKey)}
          </button>
        </section>
      ) : (
        <>
          <section className="card-trial__disclosure">
            <h2>{t('freeTrial.disclosureTitle')}</h2>
            <ul>
              <li>{t('freeTrial.disclosure.length')}</li>
              <li>{t('freeTrial.disclosure.noCard')}</li>
              <li>{t('freeTrial.disclosure.expiry')}</li>
            </ul>
          </section>
          {error && <section className="card-trial__error" role="alert"><p>{t(error)}</p></section>}
          <button
            type="button"
            className="card-trial__primary"
            disabled={phase !== 'ready'}
            onClick={handleStart}
          >
            {phase === 'starting' ? t('freeTrial.starting') : t('freeTrial.start')}
          </button>
          {phase === 'failed' && (
            <button
              type="button"
              className="card-trial__primary"
              onClick={() => navigate(withTrialContext(`/${language}/subscription-plans`, {
                returnPath,
                source: querySource
              }))}
            >
              {t('freeTrial.goToSubscription')}
            </button>
          )}
        </>
      )}
    </div>
  );
};

export default FreeTrialFlow;
