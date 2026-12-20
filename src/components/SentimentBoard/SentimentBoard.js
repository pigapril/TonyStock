import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FiLock } from 'react-icons/fi';
import apiClient from '../../api/apiClient';
import { fetchFreeTrialEligibility } from '../../services/freeTrialService';
import { canSeeFreeTrial } from '../../utils/freeTrialRollout';
import { buildTrialReturnPath, withTrialContext } from '../../utils/trialNavigation';
import PageContainer from '../PageContainer/PageContainer';
import { useAuth } from '../Auth/useAuth';
import { useDialog } from '../Common/Dialog/useDialog';
import { getDecimalPlaces } from '../../utils/priceUtils';
import { getSentiment, translateSentimentRating } from '../../utils/sentimentUtils';
import { getIntlLocale } from '../../locales/localeConfig';
import { PUBLISHED_INDICATOR_PAGES } from './indicatorPages';
import {
  formatCompositeScore,
  getBofaRatingLabel,
  getBreadthThreshold,
  isBreadthItemId,
  translatePublisher
} from './sentimentBoardUtils';
import './SentimentBoard.css';

const EXPLAINER_PATH_BY_ITEM_ID = {
  ...Object.fromEntries(
    PUBLISHED_INDICATOR_PAGES
      .filter((page) => page.boardItemId)
      .map((page) => [page.boardItemId, `sentiment-indicators/${page.slug}/`])
  ),
  'market-fear-breadth-tw': 'sentiment-indicators/market-fear-breadth/?market=tw'
};

// Keep the first-paint skeleton aligned with Route 2 (free/guest default):
// live pulse (external + US/TW breadth), SIO composite, then US/TW underlying items.
const BOARD_LOADING_GROUPS = [
  { key: 'livePulse', count: PUBLISHED_INDICATOR_PAGES.filter((page) => page.group === 'external').length + 2 },
  { key: 'us', count: PUBLISHED_INDICATOR_PAGES.filter((page) => page.group === 'us').length },
  { key: 'tw', count: PUBLISHED_INDICATOR_PAGES.filter((page) => page.group === 'tw').length }
];

/**
 * 情緒指標總覽。
 *
 * 與 /market-sentiment、/tw-market-sentiment 的分工：那兩頁是 SIO 自家指標的
 * 深度（儀表、分項、歷史圖），這頁是全市場情緒指標的廣度（CNN、BofA、AAII…
 * 各家當前值並排）。廣度與深度混在一起會兩邊都做不好。
 *
 * 免費／付費界線由後端 sentimentBoard.service 決定，前端只負責把延遲與即時分層呈現清楚。
 */
const SentimentBoard = () => {
  const { t } = useTranslation();
  const { lang } = useParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { dialog, openDialog } = useDialog();
  const [board, setBoard] = useState(null);
  const [status, setStatus] = useState('loading');
  const [trialEligibility, setTrialEligibility] = useState({ accountKey: null, eligible: false, checked: false });
  const pendingTrialAfterLogin = useRef(false);
  const language = lang || 'zh-TW';
  const intlLocale = getIntlLocale(language);
  const accountKey = user?.id || user?.userId || user?.email || null;

  const goToPlans = useCallback(() => navigate(`/${language}/subscription-plans`), [language, navigate]);
  const trialDestination = withTrialContext(`/${language}/payment/free-trial`, {
    returnPath: buildTrialReturnPath(language, `/${language}/sentiment-indicators`),
    source: 'sentiment_board_cta'
  });

  useEffect(() => {
    if (!user || !accountKey) {
      setTrialEligibility({ accountKey: null, eligible: false, checked: false });
      return undefined;
    }

    if (!canSeeFreeTrial(user.email)) {
      setTrialEligibility({ accountKey, eligible: false, checked: true });
      if (pendingTrialAfterLogin.current) {
        pendingTrialAfterLogin.current = false;
        goToPlans();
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
        if (pendingTrialAfterLogin.current) {
          pendingTrialAfterLogin.current = false;
          navigate(eligible ? trialDestination : `/${language}/subscription-plans`);
        }
      })
      .catch(() => {
        if (abandoned) return;
        setTrialEligibility({ accountKey, eligible: false, checked: true });
        if (pendingTrialAfterLogin.current) {
          pendingTrialAfterLogin.current = false;
          goToPlans();
        }
      });

    return () => { abandoned = true; };
  }, [accountKey, goToPlans, language, navigate, trialDestination, user?.email]);

  useEffect(() => {
    if (!user && pendingTrialAfterLogin.current && (!dialog?.isOpen || dialog.type !== 'auth')) {
      pendingTrialAfterLogin.current = false;
    }
  }, [dialog?.isOpen, dialog?.type, user]);

  const handleTrialCta = () => {
    if (!user) {
      pendingTrialAfterLogin.current = true;
      openDialog('auth', {
        customTitle: t('home.hero.trialLoginTitle'),
        customDescription: t('home.hero.trialLoginPrompt'),
        source: 'sentiment_board_trial_cta',
        variant: 'proTrial'
      });
      return;
    }

    if (!canSeeFreeTrial(user.email)) {
      goToPlans();
      return;
    }

    if (trialEligibility.accountKey === accountKey && trialEligibility.eligible) {
      navigate(trialDestination);
    } else {
      goToPlans();
    }
  };

  useEffect(() => {
    let cancelled = false;

    apiClient.get('/api/sentiment-board')
      .then((res) => {
        if (cancelled) return;
        setBoard(res.data?.data || null);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });

    return () => { cancelled = true; };
  }, []);

  const seo = {
    title: t('sentimentBoard.pageTitle'),
    description: t('sentimentBoard.pageDescription'),
    keywords: t('sentimentBoard.keywords')
  };

  if (status === 'loading') {
    const [livePulseSkeleton, ...marketSkeletons] = BOARD_LOADING_GROUPS;

    return (
      <PageContainer {...seo}>
        <div className="sentiment-board sentiment-board--loading" aria-busy="true">
          <header className="sentiment-board__header">
            <h1 className="sentiment-board__title">{t('sentimentBoard.heading')}</h1>
            <p className="sentiment-board__subtitle">{t('sentimentBoard.subheading')}</p>
          </header>

          {livePulseSkeleton && (
            <section className="sentiment-board__group sentiment-board__loadingGroup" aria-hidden="true">
              <span className="sentiment-board__loadingLine sentiment-board__loadingLine--sectionTitle" />
              <span className="sentiment-board__loadingLine sentiment-board__loadingLine--note" />
              <div className="sentiment-board__grid sentiment-board__grid--pulse">
                {Array.from({ length: livePulseSkeleton.count }, (_, index) => (
                  <article className="indicator-card sentiment-board__loadingCard" key={`livePulse-${index}`}>
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--cardTitle" />
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--value" />
                    <span className="sentiment-board__loadingMeter" />
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--date" />
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="sentiment-board__group sentiment-board__compositeSection" aria-hidden="true">
            <span className="sentiment-board__loadingLine sentiment-board__loadingLine--sectionTitle" />
            <span className="sentiment-board__loadingLine sentiment-board__loadingLine--note" />
            <div className="sentiment-board__composite">
              {[0, 1].map((index) => (
                <article className="composite-card sentiment-board__loadingComposite" key={index}>
                  <span className="sentiment-board__loadingLine sentiment-board__loadingLine--label" />
                  <span className="sentiment-board__loadingLine sentiment-board__loadingLine--value" />
                  <span className="sentiment-board__loadingMeter" />
                  <span className="sentiment-board__loadingButton" />
                </article>
              ))}
            </div>
          </section>

          {marketSkeletons.map((group) => (
            <section className="sentiment-board__group sentiment-board__loadingGroup" key={group.key} aria-hidden="true">
              <span className="sentiment-board__loadingLine sentiment-board__loadingLine--sectionTitle" />
              <span className="sentiment-board__loadingLine sentiment-board__loadingLine--note" />
              <div className="sentiment-board__grid">
                {Array.from({ length: group.count }, (_, index) => (
                  <article className="indicator-card sentiment-board__loadingCard" key={`${group.key}-${index}`}>
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--cardTitle" />
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--value" />
                    <span className="sentiment-board__loadingMeter" />
                    <span className="sentiment-board__loadingLine sentiment-board__loadingLine--date" />
                  </article>
                ))}
              </div>
            </section>
          ))}

          <div className="sentiment-board__loadingUpsell" aria-hidden="true">
            <span className="sentiment-board__loadingLine sentiment-board__loadingLine--wide" />
            <span className="sentiment-board__loadingButton" />
          </div>
          <p className="sentiment-board__status">{t('sentimentBoard.loading')}</p>
        </div>
      </PageContainer>
    );
  }

  if (status === 'error' || !board) {
    return (
      <PageContainer {...seo}>
        <div className="sentiment-board">
          <p className="sentiment-board__status sentiment-board__status--error">
            {t('sentimentBoard.error')}
          </p>
        </div>
      </PageContainer>
    );
  }

  const isPro = board.userPlan === 'pro';
  const showTrialCta = !user || !trialEligibility.checked || (trialEligibility.accountKey === accountKey && trialEligibility.eligible);
  const groups = Array.isArray(board.groups) ? board.groups : [];
  const externalItems = groups.find((group) => group.key === 'external')?.items || [];
  const usGroup = groups.find((group) => group.key === 'us');
  const twGroup = groups.find((group) => group.key === 'tw');
  const breadthItems = [...(usGroup?.items || []), ...(twGroup?.items || [])]
    .filter((item) => isBreadthItemId(item.id));
  const livePulseItems = [...externalItems, ...breadthItems];
  const underlyingGroups = [
    usGroup,
    twGroup,
    ...groups.filter((group) => !['external', 'us', 'tw'].includes(group.key))
  ]
    .filter(Boolean)
    .map((group) => ({
      ...group,
      items: (group.items || []).filter((item) => !isBreadthItemId(item.id))
    }));

  const dailyCutoffFormatted = board.delayed?.until ? formatDate(board.delayed.until, intlLocale) : '';
  const weeklyDelayedDate = board.delayed?.active ? getWeeklyDelayedDate(groups, board.delayed.until) : null;
  const compositeNote = !board.delayed?.active
    ? t('sentimentBoard.compositeNotePro')
    : (weeklyDelayedDate
      ? t('sentimentBoard.compositeNoteFreeWithWeekly', {
        date: dailyCutoffFormatted,
        weeklyDate: formatMonthDay(weeklyDelayedDate, intlLocale)
      })
      : t('sentimentBoard.compositeNoteFree', { date: dailyCutoffFormatted }));

  const jumpLinks = [
    ...(isPro
      ? [
        board.composite && { id: 'board-sio-composite', label: t('sentimentBoard.compositeHeading') },
        livePulseItems.length > 0 && { id: 'board-live-pulse', label: t('sentimentBoard.groups.external.title') }
      ]
      : [
        livePulseItems.length > 0 && { id: 'board-live-pulse', label: t('sentimentBoard.groups.external.title') },
        board.composite && { id: 'board-sio-composite', label: t('sentimentBoard.compositeHeading') }
      ]),
    ...underlyingGroups.map((group) => ({
      id: `board-${group.key}`,
      label: t(`sentimentBoard.groups.${group.key}.title`)
    }))
  ].filter(Boolean);

  const livePulseSection = livePulseItems.length > 0 ? (
    <section id="board-live-pulse" className="sentiment-board__group sentiment-board__livePulse">
      <div className="sentiment-board__sectionHeader">
        <p className="sentiment-board__eyebrow sentiment-board__eyebrow--live">
          <span className="sentiment-board__liveDot" aria-hidden="true" />
          {t('sentimentBoard.livePulseEyebrow')}
        </p>
        <h2 className="sentiment-board__sectionTitle">{t('sentimentBoard.groups.external.title')}</h2>
        {/* 說明用小字副標而非 i 圖示：副標是可被爬蟲讀到的正文，
            而且不需要 hover 或點擊，手機上尤其如此。 */}
        <p className="sentiment-board__sectionNote">{t('sentimentBoard.groups.external.note')}</p>
      </div>
      <div className="sentiment-board__grid sentiment-board__grid--pulse">
        {livePulseItems.map((item) => (
          <IndicatorCard
            key={item.id}
            item={item}
            lang={language}
            t={t}
            intlLocale={intlLocale}
            delayedUntil={board.delayed?.until}
            onUpgradeClick={handleTrialCta}
          />
        ))}
      </div>
    </section>
  ) : null;

  const compositeSection = board.composite ? (
    <section
      id="board-sio-composite"
      className="sentiment-board__group sentiment-board__compositeSection"
      aria-labelledby="board-sio-composite-title"
    >
      <div className="sentiment-board__sectionHeader">
        <p className="sentiment-board__eyebrow sentiment-board__eyebrow--sio">
          {t('sentimentBoard.compositeEyebrow')}
        </p>
        <h2 id="board-sio-composite-title" className="sentiment-board__sectionTitle">
          {t('sentimentBoard.compositeHeading')}
        </h2>
        <p className="sentiment-board__sectionNote">{compositeNote}</p>
      </div>
      <div className="sentiment-board__composite">
        <CompositeCard
          label={t('sentimentBoard.compositeUs')}
          data={board.composite.us}
          href={`/${language}/market-sentiment`}
          t={t}
          intlLocale={intlLocale}
          showTrialCta={showTrialCta}
          onUpgradeClick={handleTrialCta}
        />
        <CompositeCard
          label={t('sentimentBoard.compositeTw')}
          data={board.composite.tw}
          href={`/${language}/tw-market-sentiment`}
          t={t}
          intlLocale={intlLocale}
          showTrialCta={showTrialCta}
          onUpgradeClick={handleTrialCta}
        />
      </div>
    </section>
  ) : null;

  return (
    <PageContainer {...seo}>
      <div className="sentiment-board">
        <header className="sentiment-board__header">
          <h1 className="sentiment-board__title">{t('sentimentBoard.heading')}</h1>
          <p className="sentiment-board__subtitle">{t('sentimentBoard.subheading')}</p>
          {jumpLinks.length > 0 && (
            <nav className="sentiment-board__jumpNav" aria-label={t('sentimentBoard.jumpNavAria')}>
              {jumpLinks.map((link) => (
                <a
                  key={link.id}
                  className="sentiment-board__jumpLink"
                  href={`${pathname}${search}#${link.id}`}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          )}
        </header>

        {isPro ? (
          <>
            {compositeSection}
            {livePulseSection}
          </>
        ) : (
          <>
            {livePulseSection}
            {compositeSection}
          </>
        )}

        {underlyingGroups.map((group) => {
          const liveItems = group.items.filter((item) => !item.delayed);
          const delayedItems = group.items.filter((item) => item.delayed);
          const delayedCutoffLabel = board.delayed?.until || delayedItems[0]?.date || '';
          const eyebrow = group.key === 'us'
            ? t('sentimentBoard.usMarketEyebrow', { count: group.items.length })
            : (group.key === 'tw'
              ? t('sentimentBoard.twMarketEyebrow', { count: group.items.length })
              : null);

          return (
            <section
              key={group.key}
              id={`board-${group.key}`}
              className="sentiment-board__group sentiment-board__marketGroup"
            >
              <div className="sentiment-board__sectionHeader">
                {eyebrow && <p className="sentiment-board__eyebrow">{eyebrow}</p>}
                <h2 className="sentiment-board__sectionTitle">{t(`sentimentBoard.groups.${group.key}.title`)}</h2>
                <p className="sentiment-board__sectionNote">{t(`sentimentBoard.groups.${group.key}.note`)}</p>
              </div>

              {liveItems.length > 0 && (
                <div className="sentiment-board__grid">
                  {liveItems.map((item) => (
                    <IndicatorCard
                      key={item.id}
                      item={item}
                      lang={language}
                      t={t}
                      intlLocale={intlLocale}
                      delayedUntil={board.delayed?.until}
                      onUpgradeClick={handleTrialCta}
                    />
                  ))}
                </div>
              )}

              {delayedItems.length > 0 && (
                <>
                  <div className="sentiment-board__tierDivider">
                    <span className="sentiment-board__tierLabel">
                      {t('sentimentBoard.delayedSectionHeading', { date: delayedCutoffLabel })}
                    </span>
                    <button type="button" className="sentiment-board__tierAction" onClick={handleTrialCta}>
                      {t('sentimentBoard.delayedSectionCta')} <span aria-hidden="true">→</span>
                    </button>
                  </div>
                  <div className="sentiment-board__grid sentiment-board__grid--delayed">
                    {delayedItems.map((item) => (
                      <IndicatorCard
                        key={item.id}
                        item={item}
                        lang={language}
                        t={t}
                        intlLocale={intlLocale}
                        delayedUntil={board.delayed?.until}
                        onUpgradeClick={handleTrialCta}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
          );
        })}

        {!isPro && (
          <aside className="sentiment-board__upsell">
            <p>{t('sentimentBoard.upsellCopy')}</p>
            <button type="button" className="sentiment-board__upsellLink" onClick={handleTrialCta}>
              {showTrialCta ? t('freeTrial.ctaShort') : t('sentimentBoard.upsellCta')}
            </button>
          </aside>
        )}

        <p className="sentiment-board__generatedAt">
          {t('sentimentBoard.generatedAt')} {formatDateTime(board.generatedAt, intlLocale)}
          {board.delayed?.active && dailyCutoffFormatted
            ? ` ${t('sentimentBoard.generatedAtDelayedNote', { date: dailyCutoffFormatted })}`
            : null}
        </p>
      </div>
    </PageContainer>
  );
};

/**
 * 全站唯一的量尺。
 *
 * 這是這頁能不能被「看懂」的關鍵：各指標的單位天差地遠（0~10、0~100、
 * 負二十萬到正二十萬、六百多萬戶），光看數字無法判斷高低，也無法互相比較。
 * 把有原生刻度的指標都映射到同一條軌道上，位置本身就是資訊。
 *
 * 沒有天然上下界的指標（例如垃圾債利差）不給 scale，寧可只顯示數字 ——
 * 硬湊一個刻度會讓使用者以為那是有意義的滿格。
 *
 * tone='sentiment' 用於恐懼到貪婪這種本身帶方向的刻度，軌道以漸層表達兩端；
 * 其餘一律中性填色，避免把「高」暗示成「好」。
 */
const Meter = ({ value, scale, tone = 'neutral', locked = false, muted = false, caption }) => {
  if (!scale) return null;

  const span = scale.max - scale.min;
  const pct = locked || value === null || value === undefined || !span
    ? null
    : Math.min(100, Math.max(0, ((value - scale.min) / span) * 100));

  return (
    <div className={`meter meter--${tone}${locked ? ' meter--locked' : ''}${muted ? ' meter--muted' : ''}`}>
      <div className="meter__track">
        {pct !== null && <span className="meter__marker" style={{ left: `${pct}%` }} />}
      </div>
      {caption
        // 百分位軌道一定要標示，否則卡片上寫 -7.3、點卻落在 32 的位置，反而誤導。
        // 標籤與數值放同一行，一句話同時解釋點位並給出數字。
        ? (
          <p className="meter__note">
            {caption}
            <b>{pct === null ? '—' : `${Math.round(value)}%`}</b>
          </p>
        )
        // 原生刻度自己就說明了一切，只標兩端，不再加字。
        : (
          <div className="meter__scale">
            <span>{scale.min}</span>
            <span>{scale.max}</span>
          </div>
        )}
    </div>
  );
};

const BreadthMeter = ({ value, threshold, isAlert, t }) => {
  const numericValue = value === null || value === undefined || Number.isNaN(Number(value))
    ? null
    : Math.min(100, Math.max(0, Number(value)));
  const thresholdPct = Math.min(100, Math.max(0, Number(threshold) || 25));

  return (
    <div className="breadth-meter">
      <span className={`breadth-meter__status${isAlert ? ' breadth-meter__status--alert' : ' breadth-meter__status--normal'}`}>
        {t(isAlert ? 'sentimentBoard.breadthAboveThreshold' : 'sentimentBoard.breadthNormal')}
      </span>
      <div className="breadth-meter__barWrap">
        <div className="breadth-meter__track" aria-hidden="true">
          {numericValue !== null && (
            <span
              className={`breadth-meter__fill${isAlert ? ' breadth-meter__fill--alert' : ''}`}
              style={{ width: `${numericValue}%` }}
            />
          )}
          <span className="breadth-meter__threshold" style={{ left: `${thresholdPct}%` }} />
        </div>
        <div className="breadth-meter__scale" aria-hidden="true">
          <span>0%</span>
          <span>100%</span>
        </div>
      </div>
    </div>
  );
};

const DelayBadge = ({ date, t, onUpgradeClick }) => {
  const tooltipId = useId();
  const [dismissed, setDismissed] = useState(false);

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      setDismissed(true);
    }
  };

  const resetDismissed = () => {
    if (dismissed) setDismissed(false);
  };

  return (
    <span
      className={`indicator-card__delayWrap${dismissed ? ' is-dismissed' : ''}`}
      onMouseEnter={resetDismissed}
      onMouseLeave={resetDismissed}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setDismissed(false);
        }
      }}
    >
      <button
        type="button"
        className="indicator-card__delayBadge"
        aria-describedby={tooltipId}
        onClick={onUpgradeClick}
        onFocus={resetDismissed}
        onKeyDown={handleKeyDown}
      >
        <FiLock aria-hidden="true" />
        <span>{t('sentimentBoard.delayedBadgeShort')}</span>
      </button>
      <span id={tooltipId} role="tooltip" className="indicator-card__delayTooltip">
        {t('sentimentBoard.delayedBadgeTooltip', { date })}
      </span>
    </span>
  );
};

const CompositeCard = ({ label, data, href, t, intlLocale, showTrialCta, onUpgradeClick }) => {
  const hasValue = data?.value !== null && data?.value !== undefined && !Number.isNaN(Number(data?.value));
  const roundedScore = hasValue ? Math.round(Number(data.value)) : null;
  const sentimentKey = roundedScore !== null ? getSentiment(roundedScore) : null;
  const sentimentTone = sentimentKey ? sentimentKey.split('.').pop() : null;
  const isLockedToday = Boolean(data?.delayed || data?.locked);
  const scaleMin = data?.scale?.min ?? 0;
  const scaleSpan = (data?.scale?.max ?? 100) - scaleMin;
  const miniPct = hasValue && scaleSpan > 0
    ? Math.min(100, Math.max(0, ((Number(data.value) - scaleMin) / scaleSpan) * 100))
    : null;

  if (isLockedToday) {
    return (
      <article className="composite-card composite-card--delayed">
        <div className="composite-card__head">
          <p className="composite-card__label">{label}</p>
          <span className="composite-card__statusTag composite-card__statusTag--pro">
            <FiLock aria-hidden="true" />
            <span>{t('sentimentBoard.proLiveBadge')}</span>
          </span>
        </div>

        {/* 主位置留給「今日最新分數」的明確鎖定空位（不放假數字或模糊效果） */}
        <div className="composite-card__todayHero">
          <p className="composite-card__todayEyebrow">{t('sentimentBoard.todayScoreLabel')}</p>
          <div className="composite-card__todayMain">
            <div className="composite-card__lockedScore" aria-label={t('sentimentBoard.todayScoreLocked')}>
              <FiLock aria-hidden="true" />
              <span className="composite-card__lockedDots" aria-hidden="true">••</span>
            </div>
            <button type="button" className="composite-card__unlockBtn" onClick={onUpgradeClick}>
              {showTrialCta ? t('sentimentBoard.unlockTodayTrialCta') : t('sentimentBoard.unlockTodayUpgradeCta')}
              {' '}
              <span aria-hidden="true">→</span>
            </button>
          </div>
          <Meter value={null} scale={data?.scale} tone="sentiment" locked />
        </div>

        {/* 次要底列保留延遲歷史分數，與主位的今日分數形成清楚時間對照 */}
        <div className="composite-card__history">
          <div className="composite-card__historyInfo">
            {data?.date && (
              <span className="composite-card__historyDate">
                {t('sentimentBoard.historicalScoreLabel', { date: data.date })}
              </span>
            )}
            {!data?.locked && hasValue && (
              <>
                <span className="composite-card__historyScore">
                  {formatCompositeScore(data.value, intlLocale)}
                </span>
                {sentimentKey && (
                  <span className={`composite-card__sentiment composite-card__sentiment--sm composite-card__sentiment--${sentimentTone}`}>
                    {t(sentimentKey)}
                  </span>
                )}
                {miniPct !== null && (
                  <span className="composite-card__miniMeter" aria-hidden="true">
                    <span className="composite-card__miniMeterMarker" style={{ left: `${miniPct}%` }} />
                  </span>
                )}
              </>
            )}
          </div>
          <Link className="composite-card__historyLink" to={href}>
            {t('sentimentBoard.viewHistoricalDetail')}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </article>
    );
  }

  return (
    <article className="composite-card">
      <div className="composite-card__head">
        <p className="composite-card__label">{label}</p>
        {data?.date && <span className="composite-card__date">{data.date}</span>}
      </div>

      <div className="composite-card__valueRow">
        <p className="composite-card__value">
          {formatCompositeScore(data?.value, intlLocale)}
        </p>
        {sentimentKey && (
          <span className={`composite-card__sentiment composite-card__sentiment--${sentimentTone}`}>
            {t(sentimentKey)}
          </span>
        )}
      </div>

      <Meter value={data?.value} scale={data?.scale} tone="sentiment" />

      <div className="composite-card__foot">
        <Link className="composite-card__link" to={href}>
          {t('sentimentBoard.viewDetail')}
          <span aria-hidden="true" className="composite-card__linkArrow">→</span>
        </Link>
      </div>
    </article>
  );
};

const IndicatorCard = ({ item, lang, t, intlLocale, delayedUntil, onUpgradeClick }) => {
  const explainerPath = EXPLAINER_PATH_BY_ITEM_ID[item.id];
  // 後端的 label 只當保底：新增指標時翻譯還沒補上，也不會變成空白卡片。
  const name = t(`sentimentBoard.indicatorNames.${item.id}`, { defaultValue: item.label });
  const publisherLabel = translatePublisher(item.publisher, t);
  const ratingLabel = item.rating
    ? translateSentimentRating(item.rating, t)
    : (item.id === 'bofa-bull-bear' ? getBofaRatingLabel(item.value, t) : '');
  const isBreadth = isBreadthItemId(item.id);
  const breadthThreshold = isBreadth ? getBreadthThreshold(item) : null;
  const isBreadthAlert = isBreadth
    && (item.derived?.extremeFear === true
      || (item.derived?.extremeFear !== false && item.value !== null && Number(item.value) > breadthThreshold));
  const percentile = item.derived?.percentileRank;
  const meter = isBreadth
    ? null
    : (item.scale
      ? { value: item.value, scale: item.scale, tone: 'sentiment' }
      : (percentile !== null && percentile !== undefined
        ? {
          value: percentile,
          scale: { min: 0, max: 100 },
          tone: 'neutral',
          caption: t('sentimentBoard.percentileCaption')
        }
        : null));

  return (
    <article className={`indicator-card${item.delayed ? ' indicator-card--delayed' : ''}`}>
      <div className="indicator-card__top">
        <div className="indicator-card__head">
          <h3 className="indicator-card__label">
            {explainerPath
              ? <Link to={`/${lang}/${explainerPath}`}>{name}</Link>
              : name}
          </h3>
          {publisherLabel && <span className="indicator-card__publisher">{publisherLabel}</span>}
        </div>
        {item.delayed && (
          <DelayBadge
            date={item.date || delayedUntil || ''}
            t={t}
            onUpgradeClick={onUpgradeClick}
          />
        )}
      </div>

      <p className="indicator-card__value">
        {item.locked
          ? <span className="indicator-card__lock">{t('sentimentBoard.proOnly')}</span>
          : (item.value === null
            ? <span className="indicator-card__empty">—</span>
            : (
              <>
                {formatNumber(item.value, intlLocale)}
                {isBreadth && <span className="indicator-card__unit">%</span>}
              </>
            ))}
      </p>

      {ratingLabel && !item.locked && <p className="indicator-card__rating">{ratingLabel}</p>}

      {isBreadth && !item.locked && item.value !== null && (
        <BreadthMeter
          value={item.value}
          threshold={breadthThreshold}
          isAlert={isBreadthAlert}
          t={t}
        />
      )}

      {/* 有原生刻度的（CNN 0~100、BofA 0~10）直接畫值；其餘指標沒有共同單位，
          改用歷史百分位當共同尺度。 */}
      {meter && <Meter {...meter} locked={item.locked} muted={Boolean(item.delayed)} />}

      <footer className="indicator-card__foot">
        <span className="indicator-card__date">{item.date || t('sentimentBoard.noData')}</span>
        {item.publisherUrl && (
          <a className="indicator-card__source" href={item.publisherUrl} target="_blank" rel="noopener noreferrer">
            {t('sentimentBoard.source')}
          </a>
        )}
      </footer>
    </article>
  );
};

function getWeeklyDelayedDate(groups, dailyCutoff) {
  if (!Array.isArray(groups) || !dailyCutoff) return null;
  const delayedItems = groups
    .flatMap((group) => group.items || [])
    .filter((item) => item.delayed && item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date < dailyCutoff);

  if (delayedItems.length === 0) return null;
  const cotItem = delayedItems.find((item) => item.id === 's-p-500-cot-index');
  if (cotItem) return cotItem.date;
  return delayedItems.map((item) => item.date).sort()[0];
}

/**
 * 小數位數沿用全站的 getDecimalPlaces（見 utils/priceUtils），與圖表軸標籤、
 * 個股價格、/market-sentiment 的數值用同一套判準 —— 同一個指標在站內不同頁面
 * 不該有兩種長相。
 *
 * 與 formatPrice 唯一的差別是保留千分位：這頁有六百多萬的有交易戶數和
 * ±二十萬的期貨淨未平倉，沒有分位符號會讀不出量級。
 */
function formatNumber(value, intlLocale) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';

  const num = Number(value);
  return num.toLocaleString(intlLocale, { maximumFractionDigits: getDecimalPlaces(num) });
}

function formatDateTime(value, intlLocale) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString(intlLocale);
}

function formatDate(value, intlLocale) {
  if (!value) return '';
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat(intlLocale, { year: 'numeric', month: 'short', day: 'numeric' }).format(parsed);
}

function formatMonthDay(value, intlLocale) {
  if (!value) return '';
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat(intlLocale, { month: 'short', day: 'numeric' }).format(parsed);
}

export default SentimentBoard;
