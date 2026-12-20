import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FiLock } from 'react-icons/fi';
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
import { translateSentimentRating } from '../../utils/sentimentUtils';
import { getIntlLocale } from '../../locales/localeConfig';
import {
  SITE_ORIGIN,
  SITE_NAME,
  socialImagePath,
  canonicalUrl,
} from '../../utils/socialMetadata';
import { findIndicatorPage } from './indicatorPages';
import {
  COMPONENT_SLUGS,
  CNN_TOC_ITEMS,
  CNN_RELATED_ITEMS,
  buildIndicatorJsonLd,
} from './indicatorSeo';
import { translatePublisher } from './sentimentBoardUtils';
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
  const isCnn = page?.slug === 'cnn-fear-greed';
  const isBreadthPage = page?.slug === 'market-fear-breadth';
  const marketParam = new URLSearchParams(search).get('market');
  const breadthMarket = marketParam === 'tw' ? 'tw' : 'us';
  const effectiveBoardItemId = isBreadthPage ? `market-fear-breadth-${breadthMarket}` : page?.boardItemId;

  // 路由切換後舊回應不屬於新指標，不能在新頁的載入期間顯示。
  const isReadingForPage = readingState?.pageId === page?.boardItemId;
  const reading = isReadingForPage ? (readingState?.itemsById?.[effectiveBoardItemId] || null) : null;
  const loadingReading = Boolean(page?.boardItemId && !isReadingForPage);
  const hasReading = reading?.value !== null && reading?.value !== undefined;
  const numericValue = hasReading ? Number(reading.value) : null;
  const isPro = user?.plan === 'pro' || (isReadingForPage && readingState?.userPlan === 'pro');
  const isDelayedReading = Boolean(reading?.delayed && !isPro);

  const buildTrialDestination = useCallback((source) => withTrialContext(`/${language}/payment/free-trial`, {
    returnPath: buildTrialReturnPath(
      language,
      isBofa ? `/${language}/market-sentiment` : `/${language}/sentiment-indicators/${page?.slug || ''}`
    ),
    source
  }), [isBofa, language, page?.slug]);

  useEffect(() => {
    if (!page) return undefined;
    let cancelled = false;

    if (page.boardItemId) {
      apiClient.get('/api/sentiment-board')
        .then((res) => {
          if (cancelled) return;
          const boardData = res.data?.data;
          const items = (boardData?.groups || []).flatMap((group) => group.items);
          const itemsById = Object.fromEntries(items.map((item) => [item.id, item]));
          setReadingState({
            pageId: page.boardItemId,
            itemsById,
            userPlan: boardData?.userPlan || 'free',
            delayedUntil: boardData?.delayed?.until || null
          });
        })
        .catch(() => {
          if (!cancelled) {
            setReadingState({
              pageId: page.boardItemId,
              itemsById: {},
              userPlan: 'free',
              delayedUntil: null
            });
          }
        });
    }

    return () => { cancelled = true; };
  }, [page]);

  useEffect(() => {
    if (!isBofa && !isDelayedReading) return undefined;

    if (!user || !accountKey) {
      setTrialEligibility({ accountKey: null, eligible: false, checked: false });
      return undefined;
    }

    if (!canSeeFreeTrial(user.email)) {
      setTrialEligibility({ accountKey, eligible: false, checked: true });
      if (pendingTrialSourceRef.current) {
        pendingTrialSourceRef.current = null;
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
  }, [accountKey, buildTrialDestination, isBofa, isDelayedReading, language, navigate, user]);

  useEffect(() => {
    if (!user && pendingTrialSourceRef.current && (!dialog?.isOpen || dialog.type !== 'auth')) {
      pendingTrialSourceRef.current = null;
    }
  }, [dialog?.isOpen, dialog?.type, user]);

  const handleTrialCta = useCallback((source = 'bofa_explainer_hero') => {
    trackProductEvent(isBofa ? 'bofa_cta_clicked' : 'indicator_page_cta_clicked', {
      action: 'start_free_trial',
      placement: source,
      source
    });

    if (!user) {
      pendingTrialSourceRef.current = source;
      openDialog('auth', {
        customTitle: t('home.hero.trialLoginTitle'),
        customDescription: t('home.hero.trialLoginPrompt'),
        source,
        variant: 'proTrial'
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
  }, [accountKey, buildTrialDestination, isBofa, language, navigate, openDialog, t, trialEligibility.accountKey, trialEligibility.eligible, user]);

  const handleBreadthMarketChange = useCallback((nextMarket) => {
    const nextParams = new URLSearchParams(search);
    nextParams.set('market', nextMarket);
    navigate({ pathname, search: `?${nextParams.toString()}` }, { replace: true });
  }, [navigate, pathname, search]);

  if (!page) {
    return <Navigate to={`/${language}/sentiment-indicators`} replace />;
  }

  const key = `sentimentIndicatorPages.${page.i18nKey}`;
  const meta = t(key, { returnObjects: true });
  const metaObj = meta && typeof meta === 'object' ? meta : {};
  const bands = t(`${key}.bands`, { returnObjects: true });
  const components = t(`${key}.components`, { returnObjects: true });
  const historyMilestones = t(`${key}.historyMilestones`, { returnObjects: true });
  const faq = t(`${key}.faq`, { returnObjects: true });
  const showTrialCta = !isPro && (!user || !trialEligibility.checked || (trialEligibility.accountKey === accountKey && trialEligibility.eligible));
  const bofaZone = isBofa && Number.isFinite(numericValue) ? getBofaZone(numericValue) : null;
  const cnnZone = isCnn && Number.isFinite(numericValue) ? getCnnZone(numericValue, reading?.rating, t) : null;
  const activeZone = bofaZone
    ? { label: t(`${key}.${bofaZone.key}`), tone: bofaZone.tone }
    : cnnZone;
  const bofaRegimeKey = isBofa && Number.isFinite(numericValue) ? getBofaRegimeKey(numericValue) : null;
  const readingScale = hasReading && reading?.scale && Number.isFinite(Number(reading.scale.min)) && Number.isFinite(Number(reading.scale.max))
    ? { min: Number(reading.scale.min), max: Number(reading.scale.max) }
    : null;
  const meterPct = readingScale && Number.isFinite(numericValue) && readingScale.max > readingScale.min
    ? Math.min(100, Math.max(0, ((numericValue - readingScale.min) / (readingScale.max - readingScale.min)) * 100))
    : null;

  const pageTitle = t(`${key}.pageTitle`);
  const pageDescription = t(`${key}.pageDescription`);
  const selfHref = canonicalUrl(`/${language}/sentiment-indicators/${page.slug}/`, SITE_ORIGIN);
  const boardHref = canonicalUrl(`/${language}/sentiment-indicators/`, SITE_ORIGIN);
  const imageUrl = new URL(socialImagePath(`/${language}/sentiment-indicators/${page.slug}`, language), SITE_ORIGIN).href;
  const jsonLd = buildIndicatorJsonLd({
    lang: language,
    selfHref,
    title: pageTitle,
    description: pageDescription,
    imageUrl,
    boardHeading: t('sentimentBoard.heading'),
    boardHref,
    meta: metaObj,
    siteName: SITE_NAME,
  });

  return (
    <PageContainer
      title={pageTitle}
      description={pageDescription}
      keywords={t(`${key}.keywords`)}
      jsonLd={jsonLd}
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
          {(isBofa || isCnn) && (
            <nav className="indicator-page__toc" aria-label={t(`${key}.tocAria`)}>
              {(isBofa ? [
                { id: 'bofa-reading', labelKey: 'tocReading' },
                { id: 'bofa-how-to-read', labelKey: 'tocHowToRead' },
                { id: 'sio-history-examples', labelKey: 'tocHistoryCases' },
                { id: 'bofa-components', labelKey: 'tocComponents' },
                { id: 'bofa-sio-diff', labelKey: 'tocDiff' }
              ] : CNN_TOC_ITEMS).map((item) => (
                <a
                  key={item.id}
                  className="indicator-page__tocLink"
                  href={`${pathname}${search}#${item.id}`}
                  onClick={() => trackProductEvent(isBofa ? 'bofa_cta_clicked' : 'indicator_page_cta_clicked', {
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
          <section
            id={isBofa ? 'bofa-reading' : (isCnn ? 'cnn-reading' : undefined)}
            className={`indicator-page__current${isDelayedReading ? ' indicator-page__current--delayed' : ''}`}
            aria-busy={loadingReading}
          >
            <div className="indicator-page__currentBody">
              <div className="indicator-page__currentMain">
                <div className="indicator-page__currentHead">
                  <p className="indicator-page__currentLabel">
                    {isDelayedReading
                      ? t('sentimentIndicatorPages.historicalSnapshotReading', {
                        date: reading.date || readingState?.delayedUntil || ''
                      })
                      : t('sentimentIndicatorPages.currentReading')}
                  </p>
                  {isDelayedReading && (
                    <span className="indicator-page__delayBadge">
                      <FiLock aria-hidden="true" />
                      <span>{t('sentimentBoard.delayedBadgeShort')}</span>
                    </span>
                  )}
                  {activeZone && (
                    <span className={`indicator-page__zoneBadge indicator-page__zoneBadge--${activeZone.tone}`}>
                      {activeZone.label}
                    </span>
                  )}
                  {isBreadthPage && (
                    <div
                      className="indicator-page__marketSwitch"
                      role="group"
                      aria-label={t('sentimentIndicatorPages.breadthMarketSwitchAria')}
                    >
                      <button
                        type="button"
                        className={`indicator-page__marketBtn${breadthMarket === 'us' ? ' is-active' : ''}`}
                        aria-pressed={breadthMarket === 'us'}
                        onClick={() => handleBreadthMarketChange('us')}
                      >
                        {t('sentimentIndicatorPages.breadthMarketUs')}
                      </button>
                      <button
                        type="button"
                        className={`indicator-page__marketBtn${breadthMarket === 'tw' ? ' is-active' : ''}`}
                        aria-pressed={breadthMarket === 'tw'}
                        onClick={() => handleBreadthMarketChange('tw')}
                      >
                        {t('sentimentIndicatorPages.breadthMarketTw')}
                      </button>
                    </div>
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
                {(() => {
                  const localizedPublisher = hasReading ? translatePublisher(reading.publisher, t) : '';
                  const metaText = hasReading ? [reading.date, localizedPublisher].filter(Boolean).join(' · ') : '';
                  return (
                    <p className="indicator-page__currentMeta" title={metaText || undefined}>
                      {loadingReading ? t('common.loading') : hasReading ? metaText : t('sentimentBoard.noData')}
                    </p>
                  );
                })()}
              </div>
              {isDelayedReading && (
                <div className="indicator-page__currentAction">
                  <button
                    type="button"
                    className="indicator-page__unlockCta"
                    onClick={() => handleTrialCta(`indicator_explainer_${page.slug}`)}
                  >
                    {showTrialCta
                      ? t('sentimentIndicatorPages.unlockLatestTrialCta')
                      : t('sentimentIndicatorPages.unlockLatestUpgradeCta')}
                    {' '}
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              )}
            </div>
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

        <Section id={isBofa ? 'bofa-how-to-read' : (isCnn ? 'cnn-how-to-read' : undefined)} title={t(`${key}.howToReadTitle`)}>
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
          <Section id={isBofa ? 'bofa-components' : (isCnn ? 'cnn-components' : undefined)} title={t(`${key}.componentsTitle`)}>
            <p>{t(`${key}.componentsIntro`)}</p>
            <ul className="indicator-page__components">
              {components.map((component) => {
                // 有即時值就一起顯示。CNN 給的是標準化分數加級距，
                // BofA 那份試算表給的是 0~1 的百分位，所以兩種都要能呈現。
                const rawComponent = component.key ? reading?.components?.[component.key] : null;
                const live = component.key ? formatComponent(rawComponent, lang, t) : null;
                const componentPct = component.key ? getComponentPercent(rawComponent) : null;
                const componentSlug = component.key ? COMPONENT_SLUGS[component.key] : null;
                const barTone = componentPct !== null && componentPct >= 80
                  ? 'high'
                  : (componentPct !== null && componentPct <= 20 ? 'low' : 'neutral');
                return (
                  <li key={component.key || component.name}>
                    {componentSlug ? (
                      <b>
                        <Link
                          className="indicator-page__componentLink"
                          to={`/${language}/sentiment-indicators/${componentSlug}/`}
                          onClick={() => trackProductEvent('indicator_page_cta_clicked', {
                            action: 'open_component_indicator',
                            placement: 'components_section',
                            source: componentSlug
                          })}
                        >
                          {component.name} <span aria-hidden="true">→</span>
                        </Link>
                      </b>
                    ) : (
                      <b>{component.name}</b>
                    )}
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

        <Section id={isCnn ? 'cnn-history' : undefined} title={t(`${key}.historyTitle`)}>
          <p>{t(`${key}.history`)}</p>
          {Array.isArray(historyMilestones) && historyMilestones.length > 0 && (
            <ul className="indicator-page__bands indicator-page__milestones">
              {historyMilestones.map((milestone) => (
                <li key={milestone.range} className="indicator-page__band">
                  <span className="indicator-page__bandRange indicator-page__milestoneRange">{milestone.range}</span>
                  <span className="indicator-page__bandMeaning">{milestone.meaning}</span>
                </li>
              ))}
            </ul>
          )}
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

        <Section id={isBofa ? 'bofa-sio-diff' : (isCnn ? 'cnn-sio-diff' : undefined)} title={t(`${key}.relationToSioTitle`)}>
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

        {Array.isArray(faq) && faq.length > 0 && (
          <Section id={isCnn ? 'cnn-faq' : undefined} title={t(`${key}.faqTitle`)}>
            <div className="indicator-page__faqList">
              {faq.map((item) => (
                <div key={item.question} className="indicator-page__faqItem">
                  <h3 className="indicator-page__faqQuestion">{item.question}</h3>
                  <p className="indicator-page__faqAnswer">{item.answer}</p>
                </div>
              ))}
            </div>
          </Section>
        )}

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

        {isCnn && (
          <Section title={t(`${key}.relatedTitle`)}>
            <p>{t(`${key}.relatedIntro`)}</p>
            <div className="indicator-page__related">
              <Link
                className="indicator-page__relatedFeatured"
                to={`/${language}/sentiment-indicators/`}
                onClick={() => trackProductEvent('indicator_page_cta_clicked', {
                  action: 'open_related_indicator',
                  placement: 'related_section',
                  source: 'sentiment-indicators'
                })}
              >
                {t(`${key}.relatedBoardCta`)} <span aria-hidden="true">→</span>
              </Link>
              <div className="indicator-page__relatedGrid">
                {CNN_RELATED_ITEMS.map((item) => (
                  <Link
                    key={item.slug}
                    className="indicator-page__relatedCard"
                    to={`/${language}/sentiment-indicators/${item.slug}/`}
                    onClick={() => trackProductEvent('indicator_page_cta_clicked', {
                      action: 'open_related_indicator',
                      placement: 'related_section',
                      source: item.slug
                    })}
                  >
                    <b>{t(`sentimentIndicatorPages.${item.i18nKey}.shortName`)}</b>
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
function formatComponent(live, lang, t) {
  if (live === null || live === undefined) return null;
  if (Number.isFinite(Number(live?.score))) {
    const score = formatReading(live.score, lang);
    const rating = live.rating ? translateSentimentRating(live.rating, t) : '';
    return rating ? `${score} · ${rating}` : score;
  }
  // 0~1 的百分位照站內慣例四捨五入到整數再加 %。
  if (Number.isFinite(Number(live))) {
    return `${Math.round(Number(live) * 100)}%`;
  }
  if (Number.isFinite(Number(live?.value))) {
    const value = formatReading(live.value, lang);
    const rating = live.rating ? translateSentimentRating(live.rating, t) : '';
    return rating ? `${value} · ${rating}` : value;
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

function getCnnZone(value, rating, t) {
  if (!Number.isFinite(value)) return null;
  const tone = value < 45 ? 'bearish' : (value <= 55 ? 'neutral' : 'bullish');
  const translated = rating ? translateSentimentRating(rating, t) : '';
  if (translated) return { label: translated, tone };
  if (value < 25) return { label: t('sentiment.extremeFear'), tone };
  if (value < 45) return { label: t('sentiment.fear'), tone };
  if (value <= 55) return { label: t('sentiment.neutral'), tone };
  if (value <= 75) return { label: t('sentiment.greed'), tone };
  return { label: t('sentiment.extremeGreed'), tone };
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
