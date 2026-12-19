import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../../api/apiClient';
import PageContainer from '../PageContainer/PageContainer';
import { useNearViewport } from '../../hooks/useNearViewport';
import { useAuth } from '../Auth/useAuth';
import { useDialog } from '../Common/Dialog/useDialog';
import { fetchFreeTrialEligibility } from '../../services/freeTrialService';
import { canSeeFreeTrial } from '../../utils/freeTrialRollout';
import { buildTrialReturnPath, withTrialContext } from '../../utils/trialNavigation';
import { trackProductEvent } from '../../utils/productAnalytics';
import { getDecimalPlaces } from '../../utils/priceUtils';
import { getIntlLocale } from '../../locales/localeConfig';
import { findIndicatorPage } from './indicatorPages';
import './SentimentIndicatorPage.css';

// The historical case-study chart is unique to BofA; do not ship its SVG code,
// chart data or styles with the other 23 explainer pages.
const SentimentHistoryExamples = lazy(() => import('./SentimentHistoryExamples'));

/**
 * 單一指標的常青解說頁。
 *
 * 解說內容（什麼是、怎麼解讀、歷史區間、與 SIO 的關係）寫死在 i18n，長期不變；
 * 當前值向 API 取，所以這頁同時是解說也是即時查詢。
 * 讀值區塊從首屏就保留位置；載入失敗也不移除，避免把正在閱讀的正文推移。
 * 解說照常顯示：常青內容不該依賴 API。
 *
 * 各段標題刻意帶指標全名（含中文名），讓 h2 本身就是搜尋得到的問句。
 */
const SentimentIndicatorPage = () => {
  const { t } = useTranslation();
  const { lang, slug } = useParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { dialog, openDialog } = useDialog();
  const [historyExamplesRef, shouldLoadHistoryExamples] = useNearViewport();
  const page = findIndicatorPage(slug);
  const [readingState, setReadingState] = useState(null);
  const [trialEligibility, setTrialEligibility] = useState({ accountKey: null, eligible: false, checked: false });
  const pendingTrialSourceRef = useRef(null);
  const language = lang || 'zh-TW';
  const accountKey = user?.id || user?.userId || user?.email || null;
  const isBofa = page?.slug === 'bofa-bull-bear';

  // 路由切換後舊回應不屬於新指標，不能在新頁的載入期間顯示。
  const reading = readingState?.pageId === page?.boardItemId ? readingState?.item : null;
  const loadingReading = Boolean(page?.boardItemId && readingState?.pageId !== page.boardItemId);
  const hasReading = reading?.value !== null && reading?.value !== undefined;
  const numericValue = hasReading ? Number(reading.value) : null;
  const isPro = user?.plan === 'pro' || (readingState?.pageId === page?.boardItemId && readingState?.userPlan === 'pro');

  const buildTrialDestination = useCallback((source) => withTrialContext(`/${language}/payment/free-trial`, {
    returnPath: buildTrialReturnPath(language, `/${language}/market-sentiment`),
    source
  }), [language]);

  useEffect(() => {
    if (!page) return undefined;
    let cancelled = false;

    if (page.boardItemId) {
      apiClient.get('/api/sentiment-board')
        .then((res) => {
          if (cancelled) return;
          const boardData = res.data?.data;
          const items = (boardData?.groups || []).flatMap((group) => group.items);
          setReadingState({
            pageId: page.boardItemId,
            item: items.find((item) => item.id === page.boardItemId) || null,
            userPlan: boardData?.userPlan || 'free'
          });
        })
        .catch(() => {
          if (!cancelled) setReadingState({ pageId: page.boardItemId, item: null, userPlan: 'free' });
        });
    }

    return () => { cancelled = true; };
  }, [page]);

  useEffect(() => {
    if (!isBofa) return undefined;

    if (!user || !accountKey) {
      setTrialEligibility({ accountKey: null, eligible: false, checked: false });
      return undefined;
    }

    if (!canSeeFreeTrial(user.email)) {
      setTrialEligibility({ accountKey, eligible: false, checked: true });
      if (pendingTrialSourceRef.current) {
        pendingTrialSourceRef.current = false;
        navigate(`/${language}/subscription-plans`);
      }
      return undefined;
    }

    let abandoned = false;
    setTrialEligibility({ accountKey: null, eligible: false, checked: false });
    fetchFreeTrialEligibility()
      .then((result) => {
        if (abandoned) return;
        const eligible = result?.eligible === true;
        setTrialEligibility({ accountKey, eligible, checked: true });
        if (pendingTrialSourceRef.current) {
          const pendingSource = pendingTrialSourceRef.current;
          pendingTrialSourceRef.current = null;
          navigate(eligible ? buildTrialDestination(pendingSource) : `/${language}/subscription-plans`);
        }
      })
      .catch(() => {
        if (abandoned) return;
        setTrialEligibility({ accountKey, eligible: false, checked: true });
        if (pendingTrialSourceRef.current) {
          pendingTrialSourceRef.current = null;
          navigate(`/${language}/subscription-plans`);
        }
      });

    return () => { abandoned = true; };
  }, [accountKey, buildTrialDestination, isBofa, language, navigate, user]);

  useEffect(() => {
    if (!user && pendingTrialSourceRef.current && (!dialog?.isOpen || dialog.type !== 'auth')) {
      pendingTrialSourceRef.current = null;
    }
  }, [dialog?.isOpen, dialog?.type, user]);

  const handleTrialCta = useCallback((source = 'bofa_explainer_hero') => {
    trackProductEvent('bofa_cta_clicked', {
      action: 'start_free_trial',
      placement: source,
      source
    });

    if (!user) {
      pendingTrialSourceRef.current = source;
      openDialog('auth', {
        customTitle: t('home.hero.trialLoginTitle'),
        customDescription: t('home.hero.trialLoginPrompt'),
        source
      });
      return;
    }

    if (!canSeeFreeTrial(user.email)) {
      navigate(`/${language}/subscription-plans`);
      return;
    }

    if (trialEligibility.accountKey === accountKey && trialEligibility.eligible) {
      navigate(buildTrialDestination(source));
    } else {
      navigate(`/${language}/subscription-plans`);
    }
  }, [accountKey, buildTrialDestination, language, navigate, openDialog, t, trialEligibility.accountKey, trialEligibility.eligible, user]);

  if (!page) {
    return <Navigate to={`/${language}/sentiment-indicators`} replace />;
  }

  const key = `sentimentIndicatorPages.${page.i18nKey}`;
  const bands = t(`${key}.bands`, { returnObjects: true });
  const components = t(`${key}.components`, { returnObjects: true });
  const showTrialCta = !isPro && (!user || !trialEligibility.checked || (trialEligibility.accountKey === accountKey && trialEligibility.eligible));
  const bofaZone = isBofa && Number.isFinite(numericValue) ? getBofaZone(numericValue) : null;
  const bofaRegimeKey = isBofa && Number.isFinite(numericValue) ? getBofaRegimeKey(numericValue) : null;
  const readingScale = hasReading && reading?.scale && Number.isFinite(Number(reading.scale.min)) && Number.isFinite(Number(reading.scale.max))
    ? { min: Number(reading.scale.min), max: Number(reading.scale.max) }
    : null;
  const meterPct = readingScale && Number.isFinite(numericValue) && readingScale.max > readingScale.min
    ? Math.min(100, Math.max(0, ((numericValue - readingScale.min) / (readingScale.max - readingScale.min)) * 100))
    : null;

  return (
    <PageContainer
      title={t(`${key}.pageTitle`)}
      description={t(`${key}.pageDescription`)}
      keywords={t(`${key}.keywords`)}
    >
      <article className="indicator-page">
        <nav className="indicator-page__breadcrumb">
          <Link to={`/${lang}/sentiment-indicators`}>{t('sentimentBoard.heading')}</Link>
          <span aria-hidden="true"> / </span>
          <span>{t(`${key}.shortName`)}</span>
        </nav>

        <header className="indicator-page__header">
          <h1 className="indicator-page__title">{t(`${key}.heading`)}</h1>
          <p className="indicator-page__lede">{t(`${key}.lede`)}</p>
          {isBofa && (
            <nav className="indicator-page__toc" aria-label={t(`${key}.tocAria`)}>
              {[
                { id: 'bofa-reading', labelKey: 'tocReading' },
                { id: 'bofa-how-to-read', labelKey: 'tocHowToRead' },
                { id: 'sio-history-examples', labelKey: 'tocHistoryCases' },
                { id: 'bofa-components', labelKey: 'tocComponents' },
                { id: 'bofa-sio-diff', labelKey: 'tocDiff' }
              ].map((item) => (
                <a
                  key={item.id}
                  className="indicator-page__tocLink"
                  href={`${pathname}${search}#${item.id}`}
                  onClick={() => trackProductEvent('bofa_cta_clicked', {
                    action: 'toc_jump',
                    placement: 'toc',
                    source: item.id
                  })}
                >
                  {t(`${key}.${item.labelKey}`)}
                </a>
              ))}
            </nav>
          )}
        </header>

        {page.boardItemId && (
          <section id={isBofa ? 'bofa-reading' : undefined} className="indicator-page__current" aria-busy={loadingReading}>
            <div className="indicator-page__currentHead">
              <p className="indicator-page__currentLabel">{t('sentimentIndicatorPages.currentReading')}</p>
              {bofaZone && (
                <span className={`indicator-page__zoneBadge indicator-page__zoneBadge--${bofaZone.tone}`}>
                  {t(`${key}.${bofaZone.key}`)}
                </span>
              )}
            </div>
            <p className="indicator-page__currentValue">
              {hasReading ? formatReading(
                Number(reading.value) * (Number.isFinite(page.displayMultiplier) ? page.displayMultiplier : 1),
                lang
              ) : '—'}
              {/* 多數指標是無單位的分數（AAII 價差、CNN 0-100），但廣度是百分比，
                  少了 % 會看不懂 31.2 是什麼。單位由註冊表宣告，不猜。 */}
              {hasReading && page.unit ? <span className="indicator-page__currentUnit">{page.unit}</span> : null}
            </p>
            {meterPct !== null && (
              <div className="indicator-page__meter" aria-hidden="true">
                <div className="indicator-page__meterTrack">
                  <span className="indicator-page__meterMarker" style={{ left: `${meterPct}%` }} />
                </div>
                <div className="indicator-page__meterScale">
                  <span>{readingScale.min}</span>
                  <span>{readingScale.max}</span>
                </div>
              </div>
            )}
            <p className="indicator-page__currentMeta" title={hasReading ? [reading.date, reading.publisher].filter(Boolean).join(' · ') : undefined}>
              {loadingReading ? t('common.loading') : hasReading ? (
                <>
                  {reading.delayed && <>{t('sentimentBoard.delayedTag')} · </>}
                  {reading.date}{reading.publisher ? ` · ${reading.publisher}` : ''}
                </>
              ) : t('sentimentBoard.noData')}
            </p>
          </section>
        )}

        {isBofa && (
          <section className="indicator-page__bridge" aria-labelledby="bofa-sio-bridge-title">
            <p className="indicator-page__bridgeEyebrow">{t(`${key}.bridgeEyebrow`)}</p>
            <h2 id="bofa-sio-bridge-title" className="indicator-page__bridgeTitle">{t(`${key}.bridgeTitle`)}</h2>
            <p className="indicator-page__bridgeBody">{t(`${key}.bridgeBody`)}</p>
            {bofaRegimeKey && (
              <p className="indicator-page__bridgeRegime">{t(`${key}.${bofaRegimeKey}`)}</p>
            )}
            <div className="indicator-page__bridgeActions">
              {isPro ? (
                <Link
                  className="indicator-page__bridgePrimary"
                  to={`/${language}/market-sentiment`}
                  onClick={() => trackProductEvent('bofa_cta_clicked', {
                    action: 'open_market_sentiment',
                    placement: 'hero_bridge',
                    source: 'bofa_explainer_hero'
                  })}
                >
                  {t(`${key}.bridgeProCta`)} <span aria-hidden="true">→</span>
                </Link>
              ) : (
                <>
                  <Link
                    className="indicator-page__bridgePrimary"
                    to={`/${language}/market-sentiment?view=history`}
                    onClick={() => trackProductEvent('bofa_cta_clicked', {
                      action: 'open_history_chart',
                      placement: 'hero_bridge',
                      source: 'bofa_explainer_hero'
                    })}
                  >
                    {t(`${key}.bridgeHistoryCta`)} <span aria-hidden="true">→</span>
                  </Link>
                  <button
                    type="button"
                    className="indicator-page__bridgeSecondary"
                    onClick={() => handleTrialCta('bofa_explainer_hero')}
                  >
                    {showTrialCta ? t(`${key}.bridgeTrialCta`) : t('sentimentBoard.delayNoticeCta')}
                  </button>
                </>
              )}
            </div>
            {!isPro && showTrialCta && (
              <p className="indicator-page__bridgeNote">{t(`${key}.bridgeTrialNote`)}</p>
            )}
          </section>
        )}

        <Section title={t(`${key}.whatItIsTitle`)}>
          <p>{t(`${key}.whatItIs`)}</p>
        </Section>

        <Section id={isBofa ? 'bofa-how-to-read' : undefined} title={t(`${key}.howToReadTitle`)}>
          <p>{t(`${key}.howToRead`)}</p>
          {Array.isArray(bands) && bands.length > 0 && (
            <ul className="indicator-page__bands">
              {bands.map((band) => (
                <li key={band.range} className="indicator-page__band">
                  <span className="indicator-page__bandRange">{band.range}</span>
                  <span className="indicator-page__bandMeaning">{band.meaning}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {isBofa && (
          <div
            id="sio-history-examples"
            ref={historyExamplesRef}
            className="indicator-page__historyExamplesSlot"
            aria-busy={!shouldLoadHistoryExamples}
          >
            {shouldLoadHistoryExamples && (
              <Suspense fallback={<div className="indicator-page__historyExamplesFallback" aria-hidden="true" />}>
                <SentimentHistoryExamples
                  lang={language}
                  isPro={isPro}
                  showTrialCta={showTrialCta}
                  onTrialCta={() => handleTrialCta('bofa_explainer_examples')}
                />
              </Suspense>
            )}
          </div>
        )}

        {Array.isArray(components) && components.length > 0 && (
          <Section id={isBofa ? 'bofa-components' : undefined} title={t(`${key}.componentsTitle`)}>
            <p>{t(`${key}.componentsIntro`)}</p>
            <ul className="indicator-page__components">
              {components.map((component) => {
                // 有即時值就一起顯示。CNN 給的是標準化分數加級距，
                // BofA 那份試算表給的是 0~1 的百分位，所以兩種都要能呈現。
                const rawComponent = component.key ? reading?.components?.[component.key] : null;
                const live = component.key ? formatComponent(rawComponent, lang) : null;
                const componentPct = component.key ? getComponentPercent(rawComponent) : null;
                const barTone = componentPct !== null && componentPct >= 80
                  ? 'high'
                  : (componentPct !== null && componentPct <= 20 ? 'low' : 'neutral');
                return (
                  <li key={component.key || component.name}>
                    <b>{component.name}</b>
                    <span>{component.note}</span>
                    {component.key && (
                      <div className="indicator-page__componentMeta">
                        <span className="indicator-page__componentLive" title={live || undefined}>{live ?? '—'}</span>
                        {componentPct !== null && (
                          <div className="indicator-page__componentBar" aria-hidden="true">
                            <div
                              className={`indicator-page__componentBarFill indicator-page__componentBarFill--${barTone}`}
                              style={{ width: `${componentPct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section title={t(`${key}.historyTitle`)}>
          <p>{t(`${key}.history`)}</p>
          {isBofa && (
            <>
              <p className="indicator-page__historyBridge">{t(`${key}.historySioNote`)}</p>
              <p className="indicator-page__links">
                <Link
                  to={`/${language}/market-sentiment?view=history`}
                  onClick={() => trackProductEvent('bofa_cta_clicked', {
                    action: 'open_history_chart',
                    placement: 'history_section',
                    source: 'bofa_explainer_history'
                  })}
                >
                  {t(`${key}.historySioCta`)} <span aria-hidden="true">→</span>
                </Link>
              </p>
            </>
          )}
        </Section>

        <Section id={isBofa ? 'bofa-sio-diff' : undefined} title={t(`${key}.relationToSioTitle`)}>
          <p>{t(`${key}.relationToSio`)}</p>
          <p className="indicator-page__links">
            <Link
              to={isBofa ? `/${language}/market-sentiment?view=history` : `/${lang}/${page.ctaPath || 'market-sentiment'}`}
              onClick={isBofa ? () => trackProductEvent('bofa_cta_clicked', {
                action: 'open_history_chart',
                placement: 'relation_section',
                source: 'bofa_explainer_bottom'
              }) : undefined}
            >
              {t(`${key}.relationToSioCta`)}
            </Link>
          </p>
        </Section>

        {isBofa && (
          <Section title={t(`${key}.relatedTitle`)}>
            <p>{t(`${key}.relatedIntro`)}</p>
            <div className="indicator-page__related">
              <Link
                className="indicator-page__relatedFeatured"
                to={`/${language}/sentiment-indicators`}
                onClick={() => trackProductEvent('bofa_cta_clicked', {
                  action: 'open_related_indicator',
                  placement: 'related_section',
                  source: 'sentiment-indicators'
                })}
              >
                {t(`${key}.relatedBoardCta`)} <span aria-hidden="true">→</span>
              </Link>
              <div className="indicator-page__relatedGrid">
                {[
                  { slug: 'cnn-fear-greed', id: 'cnn-fear-greed', noteKey: 'relatedCnnNote' },
                  { slug: 'aaii-sentiment-survey', id: 'aaii-bull-bear-spread', noteKey: 'relatedAaiiNote' },
                  { slug: 'naaim-exposure-index', id: 'naaim-exposure-index', noteKey: 'relatedNaaimNote' }
                ].map((item) => (
                  <Link
                    key={item.slug}
                    className="indicator-page__relatedCard"
                    to={`/${language}/sentiment-indicators/${item.slug}`}
                    onClick={() => trackProductEvent('bofa_cta_clicked', {
                      action: 'open_related_indicator',
                      placement: 'related_section',
                      source: item.id
                    })}
                  >
                    <b>{t(`sentimentBoard.indicatorNames.${item.id}`)}</b>
                    <span>{t(`${key}.${item.noteKey}`)}</span>
                  </Link>
                ))}
              </div>
            </div>
          </Section>
        )}

        <Section title={t('sentimentIndicatorPages.sourceTitle')}>
          <p className="indicator-page__source">{t(`${key}.source`)}</p>
        </Section>

        <p className="indicator-page__disclaimer">
          {t(page.ownIndicator ? 'sentimentIndicatorPages.disclaimerOwn' : 'sentimentIndicatorPages.disclaimer')}
        </p>
      </article>
    </PageContainer>
  );
};

// 分項的即時值。CNN 給 score（0~100）加 rating，BofA 試算表給 0~1 的百分位。
function formatComponent(live, lang) {
  if (live === null || live === undefined) return null;
  if (Number.isFinite(Number(live?.score))) {
    const score = formatReading(live.score, lang);
    return live.rating ? `${score} · ${live.rating}` : score;
  }
  // 0~1 的百分位照站內慣例四捨五入到整數再加 %。
  if (Number.isFinite(Number(live))) {
    return `${Math.round(Number(live) * 100)}%`;
  }
  if (Number.isFinite(Number(live?.value))) {
    const value = formatReading(live.value, lang);
    return live.rating ? `${value} · ${live.rating}` : value;
  }
  return null;
}

function getComponentPercent(live) {
  if (live === null || live === undefined) return null;
  if (Number.isFinite(Number(live?.score))) {
    return Math.min(100, Math.max(0, Math.round(Number(live.score))));
  }
  if (Number.isFinite(Number(live))) {
    return Math.min(100, Math.max(0, Math.round(Number(live) * 100)));
  }
  return null;
}

function getBofaZone(value) {
  if (value >= 8) return { key: 'zoneExtremeBullish', tone: 'bullish' };
  if (value <= 2) return { key: 'zoneExtremeBearish', tone: 'bearish' };
  return { key: 'zoneNeutral', tone: 'neutral' };
}

function getBofaRegimeKey(value) {
  if (value >= 7) return 'bridgeRegimeHigh';
  if (value <= 3) return 'bridgeRegimeLow';
  return 'bridgeRegimeNeutral';
}

// DB 存的是 float，直接印會露出 -7.299999999999997 這種浮點誤差。
// 位數判準與 board、圖表軸標籤共用（見 utils/priceUtils 的 getDecimalPlaces），
// 同一個指標在總覽頁和解說頁不該顯示成不同長度。
function formatReading(value, lang) {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? parsed.toLocaleString(getIntlLocale(lang), { maximumFractionDigits: getDecimalPlaces(parsed) })
    : '—';
}

const Section = ({ id, title, children }) => (
  <section id={id} className="indicator-page__section">
    <h2 className="indicator-page__sectionTitle">{title}</h2>
    {children}
  </section>
);

export default SentimentIndicatorPage;
