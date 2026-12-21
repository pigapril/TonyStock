'use strict';

/**
 * Build-time SEO static HTML shells and Schema.org SoftwareApplication / WebApplication
 * JSON-LD for the 5 core interactive tool routes (home, priceanalysis, market-sentiment,
 * tw-market-sentiment, momentum). Kept out of runtime JS bundles so bundle size and
 * runtime locale chunks are unaffected.
 */

const LOCALE_LABELS = {
  en: {
    featuresTitle: 'Core Capabilities',
    marketsTitle: 'Supported Markets & Coverage',
    plansTitle: 'Free vs Pro Plans',
    freeLabel: 'Free Plan (NT$0, with ads)',
    proLabel: 'Pro Plan (NT$199/month or NT$1,990/year, 14-day free trial without card, ad-free)',
    plansCta: 'Compare Free & Pro Plans',
    navTitle: 'Explore Sentiment Inside Out Tools & Guides',
    navLinks: [
      { path: '/priceanalysis/', label: 'LOHAS Five-Line Stock Analysis' },
      { path: '/market-sentiment/', label: 'US Fear & Greed Index' },
      { path: '/tw-market-sentiment/', label: 'Taiwan Fear & Greed Index' },
      { path: '/momentum/', label: 'Market Momentum Dashboard' },
      { path: '/sentiment-indicators/', label: 'Sentiment Indicator Guides' },
      { path: '/articles/', label: 'Research & Methodology Articles' },
    ],
    offers: {
      freeName: 'Free Plan',
      freeDesc: 'Designated index ETFs on LOHAS Five-Line, 12 fixed ETFs on Momentum Dashboard, and historical market sentiment prior to 2 months ago (with ads).',
      proMonthlyName: 'Pro Plan (Monthly)',
      proAnnualName: 'Pro Plan (Annual)',
      proDesc: 'Ad-free access to latest US & Taiwan market sentiment and components, all US & Taiwan stocks/ETFs on LOHAS Five-Line, all 200 momentum ETFs, and personal Watchlist.',
    },
  },
  'zh-TW': {
    featuresTitle: '核心功能',
    marketsTitle: '支援市場與涵蓋範圍',
    plansTitle: '免費版與 Pro 方案差異',
    freeLabel: '免費版（NT$0，含廣告）',
    proLabel: 'Pro 方案（NT$199／月或 NT$1,990／年，提供 14 天免卡免費試用，無廣告）',
    plansCta: '查看 Free 與 Pro 方案比較',
    navTitle: '探索 Sentiment Inside Out 工具與指標指南',
    navLinks: [
      { path: '/priceanalysis/', label: '樂活五線譜股價趨勢分析' },
      { path: '/market-sentiment/', label: '美股恐懼貪婪指數' },
      { path: '/tw-market-sentiment/', label: '台股恐懼貪婪指標' },
      { path: '/momentum/', label: '市場動能儀表板' },
      { path: '/sentiment-indicators/', label: '市場情緒指標解說' },
      { path: '/articles/', label: '研究與方法論文章' },
    ],
    offers: {
      freeName: 'Free 免費版',
      freeDesc: '提供指定代表性指數 ETF 樂活五線譜、固定 12 檔 ETF 動能明細，以及 2 個月前的歷史市場情緒走勢（含廣告）。',
      proMonthlyName: 'Pro 方案（月繳）',
      proAnnualName: 'Pro 方案（年繳）',
      proDesc: '無廣告體驗，完整解鎖最新台美股即時情緒分數與組成細項、台美股全標的樂活五線譜、200 檔完整 ETF 動能排行與個人追蹤清單（Watchlist）。',
    },
  },
  'zh-HK': {
    featuresTitle: '核心功能',
    marketsTitle: '支援市場與涵蓋範圍',
    plansTitle: '免費版與 Pro 方案差異',
    freeLabel: '免費版（NT$0，含廣告）',
    proLabel: 'Pro 方案（NT$199／月或 NT$1,990／年，提供 14 天免卡免費試用，無廣告）',
    plansCta: '查看 Free 與 Pro 方案比較',
    navTitle: '探索 Sentiment Inside Out 工具與指標指南',
    navLinks: [
      { path: '/priceanalysis/', label: '樂活五線譜股價趨勢分析' },
      { path: '/market-sentiment/', label: '美股恐懼貪婪指數' },
      { path: '/tw-market-sentiment/', label: '台股恐懼貪婪指標' },
      { path: '/momentum/', label: '市場動能儀表板' },
      { path: '/sentiment-indicators/', label: '市場情緒指標解說' },
      { path: '/articles/', label: '研究與方法論文章' },
    ],
    offers: {
      freeName: 'Free 免費版',
      freeDesc: '提供指定代表性指數 ETF 樂活五線譜、固定 12 檔 ETF 動能明細，以及 2 個月前的歷史市場情緒走勢（含廣告）。',
      proMonthlyName: 'Pro 方案（月繳）',
      proAnnualName: 'Pro 方案（年繳）',
      proDesc: '無廣告體驗，完整解鎖最新台美股即時情緒分數與組成細項、台美股全標的樂活五線譜、200 檔完整 ETF 動能排行與個人追蹤清單（Watchlist）。',
    },
  },
  'zh-CN': {
    featuresTitle: '核心功能',
    marketsTitle: '支持市场与覆盖范围',
    plansTitle: '免费版与 Pro 方案差异',
    freeLabel: '免费版（NT$0，含广告）',
    proLabel: 'Pro 方案（NT$199／月或 NT$1,990／年，提供 14 天免卡免费试用，无广告）',
    plansCta: '查看 Free 与 Pro 方案比较',
    navTitle: '探索 Sentiment Inside Out 工具与指标指南',
    navLinks: [
      { path: '/priceanalysis/', label: '乐活五线谱股价趋势分析' },
      { path: '/market-sentiment/', label: '美股恐惧贪婪指数' },
      { path: '/tw-market-sentiment/', label: '台股恐惧贪婪指标' },
      { path: '/momentum/', label: '市场动能仪表板' },
      { path: '/sentiment-indicators/', label: '市场情绪指标解说' },
      { path: '/articles/', label: '研究与方法论文章' },
    ],
    offers: {
      freeName: 'Free 免费版',
      freeDesc: '提供指定代表性指数 ETF 乐活五线谱、固定 12 支 ETF 动能明细，以及 2 个月前的历史市场情绪走势（含广告）。',
      proMonthlyName: 'Pro 方案（月付）',
      proAnnualName: 'Pro 方案（年付）',
      proDesc: '无广告体验，完整解锁最新台美股实时情绪分数与组成细项、台美股全标的乐活五线谱、200 支完整 ETF 动能排行与个人关注清单（Watchlist）。',
    },
  },
  'ko-KR': {
    featuresTitle: '핵심 기능',
    marketsTitle: '지원 시장 및 범위',
    plansTitle: 'Free vs Pro 요금제 비교',
    freeLabel: 'Free 플랜 (NT$0, 광고 포함)',
    proLabel: 'Pro 플랜 (월 NT$199 / 연 NT$1,990, 카드 등록 없는 14일 무료 체험, 광고 없음)',
    plansCta: 'Free 및 Pro 요금제 비교하기',
    navTitle: 'Sentiment Inside Out 도구 및 가이드 탐색',
    navLinks: [
      { path: '/priceanalysis/', label: 'LOHAS 5선 주가 추세 분석' },
      { path: '/market-sentiment/', label: '미국 공포·탐욕 지수' },
      { path: '/tw-market-sentiment/', label: '대만 공포·탐욕 지수' },
      { path: '/momentum/', label: '시장 모멘텀 대시보드' },
      { path: '/sentiment-indicators/', label: '시장 심리 지표 가이드' },
      { path: '/articles/', label: '리서치 및 방법론 아티클' },
    ],
    offers: {
      freeName: 'Free 플랜',
      freeDesc: '지정 대표 지수 ETF의 LOHAS 5선 분석, 고정 12개 ETF 모멘텀 상세 및 2개월 이전 과거 시장 심리 추이 제공(광고 포함).',
      proMonthlyName: 'Pro 플랜 (월간)',
      proAnnualName: 'Pro 플랜 (연간)',
      proDesc: '광고 없이 최신 미국·대만 시장 심리 점수 및 세부 구성 지표, 미국·대만 전 종목 LOHAS 5선, 200개 전체 ETF 모멘텀 순위 및 관심종목(Watchlist) 제공.',
    },
  },
  'ja-JP': {
    featuresTitle: '主な機能',
    marketsTitle: '対応市場と対象範囲',
    plansTitle: 'Free プランと Pro プランの違い',
    freeLabel: 'Free プラン（NT$0、広告あり）',
    proLabel: 'Pro プラン（月額 NT$199 / 年額 NT$1,990、カード不要の 14 日間無料体験、広告なし）',
    plansCta: 'Free と Pro プランを比較する',
    navTitle: 'Sentiment Inside Out のツールとガイド',
    navLinks: [
      { path: '/priceanalysis/', label: 'LOHAS 5本線トレンド分析' },
      { path: '/market-sentiment/', label: '米国市場 恐怖・強欲指数' },
      { path: '/tw-market-sentiment/', label: '台湾市場 恐怖・強欲指数' },
      { path: '/momentum/', label: '市場モメンタム・ダッシュボード' },
      { path: '/sentiment-indicators/', label: '市場心理指標ガイド' },
      { path: '/articles/', label: 'リサーチ・分析手法の記事' },
    ],
    offers: {
      freeName: 'Free プラン',
      freeDesc: '指定された主要指数 ETF の LOHAS 5本線分析、固定 12 本の ETF モメンタム詳細、および 2 か月以前の過去市場心理推移を利用可能（広告あり）。',
      proMonthlyName: 'Pro プラン（月額）',
      proAnnualName: 'Pro プラン（年額）',
      proDesc: '広告なしで最新の米国・台湾市場心理スコアと構成指標、米国・台湾の全銘柄 LOHAS 5本線、200 本の完全な ETF モメンタムランキング、ウォッチリストを解放。',
    },
  },
};

const TOOL_CONTENT = {
  home: {
    en: {
      name: 'Sentiment Inside Out (SIO) — US & Taiwan Market Sentiment & Price Analysis Platform',
      summary: 'A quantitative market psychology and price trend platform for long-term investors, combining the US (8-indicator) and Taiwan (9-indicator) Fear & Greed Indices, LOHAS Five-Line & LOHAS Channel price analysis, a 200-ETF Momentum Dashboard, and personal Watchlist tracking.',
      features: [
        'US Fear & Greed Index (0–100) aggregating 8 indicators including VIX, AAII, CBOE Put/Call Ratio, and NAAIM Exposure Index',
        'Taiwan Fear & Greed Index (0–100) aggregating 9 TAIEX indicators including TW VIX, Put/Call Ratio, USD/TWD, margin maintenance ratio, and foreign futures positioning',
        'LOHAS Five-Line trend & standard-deviation band analysis paired with the 20-week LOHAS Channel',
        'Market Momentum Dashboard comparing ETF rankings and sector strength across 20-, 60-, and 120-session horizons',
      ],
      markets: 'Covers Taiwan equities and ETFs (TWSE / TPEx), US stocks and ETFs (NYSE / NASDAQ), and global sector and asset-class ETFs.',
      free: 'Free access to designated representative index ETFs on LOHAS Five-Line, 12 fixed ETFs on the Momentum Dashboard, and historical sentiment prior to 2 months ago (with ads).',
      pro: 'Unlocks latest US & Taiwan sentiment scores and all component breakdowns, unlimited US & Taiwan symbols on LOHAS Five-Line with backtest dates, all 200 momentum ETFs, personal Watchlist, and an ad-free experience.',
    },
    'zh-TW': {
      name: 'Sentiment Inside Out (SIO)｜台美股市場情緒與樂活五線譜分析平台',
      summary: '專為長期投資人設計的市場情緒與價格趨勢分析平台，整合美股 8 項指標與台股 9 項指標恐懼貪婪指數、台美股樂活五線譜與樂活通道、200 檔全球 ETF 市場動能儀表板，以及個人追蹤清單（Watchlist）。',
      features: [
        '美股恐懼貪婪指數（0–100 分）：整合 VIX、AAII 散戶情緒、CBOE Put/Call Ratio、NAAIM 曝險等 8 項美股指標',
        '台股恐懼貪婪指標（0–100 分）：整合台指選擇權波動率、Put/Call Ratio、美元兌台幣、融資維持率、外資期貨淨未平倉等 9 項台股指標',
        '樂活五線譜與樂活通道：以 0.5、1.5 或 3.5 年趨勢線與標準差帶標示價格偏離程度，搭配近 20 週價格區間基準判讀',
        '市場動能儀表板：比較多期間 ETF 動能排名與產業強弱版圖，掌握強勢分類中的強勢標的',
      ],
      markets: '涵蓋台灣股市（TWSE 上市／TPEx 上櫃個股與指數 ETF）、美國股市（NYSE／NASDAQ 個股與指數 ETF）及全球主要市場與產業 ETF。',
      free: '免費查詢平台指定的代表性指數 ETF 樂活五線譜、固定 12 檔 ETF 動能明細，以及 2 個月前的歷史市場情緒走勢（含廣告）。',
      pro: '解鎖最新台美股即時情緒分數與全部組成細項、台美股全市場任意標的五線譜與回測日期切換、完整 200 檔 ETF 動能排行、個人追蹤清單（Watchlist）與無廣告體驗。',
    },
    'zh-HK': {
      name: 'Sentiment Inside Out (SIO)｜台美股市場情緒與樂活五線譜分析平台',
      summary: '專為長線投資者設計的市場情緒與價格趨勢分析平台，整合美股 8 項指標與台股 9 項指標恐懼貪婪指數、台美股樂活五線譜與樂活通道、200 隻全球 ETF 市場動能儀表板，以及個人追蹤清單（Watchlist）。',
      features: [
        '美股恐懼貪婪指數（0–100 分）：整合 VIX、AAII 散戶情緒、CBOE Put/Call Ratio、NAAIM 曝險等 8 項美股指標',
        '台股恐懼貪婪指標（0–100 分）：整合台指選擇權波動率、Put/Call Ratio、美元兌台幣、融資維持率、外資期貨淨未平倉等 9 項台股指標',
        '樂活五線譜與樂活通道：以 0.5、1.5 或 3.5 年趨勢線與標準差帶標示價格偏離程度，配合近 20 週價格區間基準判讀',
        '市場動能儀表板：比較多期間 ETF 動能排名與行業強弱版圖，從強勢分類找出強勢標的',
      ],
      markets: '涵蓋台灣股市（TWSE／TPEx 個股與指數 ETF）、美國股市（NYSE／NASDAQ 個股與指數 ETF）及全球主要市場與行業 ETF。',
      free: '免費查詢指定代表性指數 ETF 樂活五線譜、固定 12 隻 ETF 動能明細，以及 2 個月前的歷史市場情緒走勢（含廣告）。',
      pro: '解鎖最新台美股即時情緒分數與全部組成細項、台美股全市場任意標的五線譜與回測日期切換、完整 200 隻 ETF 動能排行、個人追蹤清單（Watchlist）與無廣告體驗。',
    },
    'zh-CN': {
      name: 'Sentiment Inside Out (SIO)｜台美股市场情绪与乐活五线谱分析平台',
      summary: '面向长期投资者的市场情绪与价格趋势分析平台，整合美股 8 项指标与台股 9 项指标恐惧贪婪指数、台美股乐活五线谱与乐活通道、200 支全球 ETF 市场动能仪表板，以及个人关注清单（Watchlist）。',
      features: [
        '美股恐惧贪婪指数（0–100 分）：整合 VIX、AAII 散户情绪、CBOE Put/Call Ratio、NAAIM 敞口等 8 项美股指标',
        '台股恐惧贪婪指标（0–100 分）：整合台指期权波动率、Put/Call Ratio、美元兑台币、融资维持率、外资期货净未平仓等 9 项台股指标',
        '乐活五线谱与乐活通道：以 0.5、1.5 或 3.5 年趋势线与标准差带标示价格偏离程度，结合近 20 周价格区间基准判读',
        '市场动能仪表板：比较跨周期 ETF 动能排名与行业强弱版图，在强势分类中寻找强势标的',
      ],
      markets: '覆盖台湾股市（TWSE／TPEx 个股与指数 ETF）、美国股市（NYSE／NASDAQ 个股与指数 ETF）及全球主要市场与行业 ETF。',
      free: '免费查询指定代表性指数 ETF 乐活五线谱、固定 12 支 ETF 动能明细，以及 2 个月前的历史市场情绪走势（含广告）。',
      pro: '解锁最新台美股实时情绪分数与全部组成细项、台美股全市场任意标的五线谱与回测日期切换、完整 200 支 ETF 动能排行、个人关注清单（Watchlist）与无广告体验。',
    },
    'ko-KR': {
      name: 'Sentiment Inside Out (SIO) — 미국·대만 시장 심리 및 주가 추세 분석 플랫폼',
      summary: '장기 투자자를 위한 정량적 시장 심리 및 주가 추세 분석 플랫폼으로, 미국(8개 지표)·대만(9개 지표) 공포·탐욕 지수, LOHAS 5선 및 LOHAS 채널, 200개 글로벌 ETF 모멘텀 대시보드, 관심종목(Watchlist)을 제공합니다.',
      features: [
        '미국 공포·탐욕 지수(0–100): VIX, AAII, CBOE Put/Call Ratio, NAAIM 등 8개 지표 통합',
        '대만 공포·탐욕 지수(0–100): TW VIX, Put/Call Ratio, USD/TWD, 신용유지율, 외국인 선물 순미결제약정 등 9개 지표 통합',
        'LOHAS 5선 및 LOHAS 채널: 0.5년/1.5년/3.5년 추세선과 표준편차 밴드 및 20주 가격 범위 기준 분석',
        '시장 모멘텀 대시보드: 20/60/120 거래일 기준 ETF 모멘텀 순위 및 섹터 강도 비교',
      ],
      markets: '대만 주식·ETF(TWSE/TPEx), 미국 주식·ETF(NYSE/NASDAQ) 및 글로벌 섹터·자산군 ETF를 지원합니다.',
      free: '지정 대표 지수 ETF의 LOHAS 5선, 고정 12개 ETF 모멘텀 상세 및 2개월 이전 과거 시장 심리 추이 무료 제공(광고 포함).',
      pro: '최신 미국·대만 시장 심리 및 세부 구성 지표, 전 종목 LOHAS 5선(백테스트 날짜 선택 포함), 200개 전체 ETF 모멘텀 순위, 관심종목(Watchlist), 광고 제거 제공.',
    },
    'ja-JP': {
      name: 'Sentiment Inside Out (SIO)｜米国・台湾市場心理＆LOHAS 5本線分析プラットフォーム',
      summary: '長期投資家向けの市場心理・価格トレンド分析プラットフォームです。米国（8指標）および台湾（9指標）の恐怖・強欲指数、LOHAS 5本線・LOHASチャネル、200本のETFモメンタム・ダッシュボード、ウォッチリストを統合しています。',
      features: [
        '米国恐怖・強欲指数（0〜100）：VIX、AAII、CBOE Put/Call Ratio、NAAIM など 8 つの米国市場心理指標を統合',
        '台湾恐怖・強欲指数（0〜100）：TW VIX、Put/Call Ratio、USD/TWD、信用維持率、外国人先物建玉など 9 つの台湾市場指標を統合',
        'LOHAS 5本線＆LOHASチャネル：0.5年・1.5年・3.5年のトレンドラインと標準偏差バンド、直近20週の価格レンジ基準を併用',
        '市場モメンタム・ダッシュボード：20・60・120営業日の ETF モメンタム順位とセクター別強弱を比較',
      ],
      markets: '台湾株・ETF（TWSE / TPEx）、米国株・ETF（NYSE / NASDAQ）、および世界の主要市場・セクター ETF に対応しています。',
      free: '指定された代表指数 ETF の LOHAS 5本線、固定 12 本の ETF モメンタム詳細、2か月以前の過去市場心理データを無料で利用可能（広告あり）。',
      pro: '最新の米国・台湾市場心理スコアと構成指標の内訳、全銘柄の LOHAS 5本線（過去日付検証含む）、200本の完全モメンタムランキング、ウォッチリスト、広告非表示を解放。',
    },
  },

  priceAnalysis: {
    en: {
      name: 'LOHAS Five-Line & LOHAS Channel Stock Trend Analyzer',
      summary: 'Fits a linear regression trend line and standard-deviation bands (±1 SD, ±2 SD) across 0.5, 1.5, or 3.5 years of price history to mark where a stock or ETF sits from Extreme Fear to Extreme Greed, alongside the 20-week LOHAS Channel.',
      features: [
        'Customizable 0.5-year, 1.5-year, and 3.5-year trend windows with five standard-deviation reference bands',
        'Paired with the 20-week LOHAS Channel (mean and upper/lower price range bounds) to read recent range breakouts',
        'Backtest historical evaluation dates to inspect past trend positions',
        'Direct Watchlist integration for Pro subscribers',
      ],
      markets: 'Supports both US stocks & ETFs (NYSE / NASDAQ, e.g., SPY, QQQ, AAPL) and Taiwan stocks & ETFs (TWSE / TPEx, e.g., 0050.TW, 2330.TW).',
      free: 'Analyze platform-designated index ETFs across all time spans with ads.',
      pro: 'Unlock full search across all US and Taiwan stocks and ETFs, historical backtest date selection, Watchlist saving, and ad-free viewing.',
    },
    'zh-TW': {
      name: '樂活五線譜｜台美股股價趨勢與價格位階分析工具',
      summary: '以 0.5 年、1.5 年或 3.5 年歷史股價擬合回歸趨勢線與五條標準差參考線（極度貪婪、偏高、趨勢線、偏低、極度恐懼），並搭配以近 20 週價格區間為基準的樂活通道，協助判斷個股或 ETF 相對趨勢的偏離位置。',
      features: [
        '支援 0.5 年、1.5 年、3.5 年三種期長與五線譜標準差帶判讀',
        '整合近 20 週價格區間基準的樂活通道，輔助觀察價格是否走出近期區間',
        '支援指定歷史回測基準日檢視過往五線譜狀態',
        '支援一鍵將分析標的加入個人追蹤清單（Watchlist）',
      ],
      markets: '完整支援台股上市櫃個股與 ETF（如 0050.TW、2330.TW）及美股個股與 ETF（如 SPY、QQQ、AAPL）。',
      free: '免費版可查詢平台指定的代表性指數 ETF 與切換期長（含廣告）。',
      pro: 'Pro 解鎖台美股全市場任意個股與 ETF 查詢、歷史回測日期切換、加入追蹤清單與無廣告介面。',
    },
    'zh-HK': {
      name: '樂活五線譜｜台美股股價趨勢與價格位階分析工具',
      summary: '以 0.5 年、1.5 年或 3.5 年歷史股價擬合趨勢線與五條標準差參考線，標示股價從極度恐懼到極度貪婪的偏離位置，並配合以近 20 週價格區間為基準的樂活通道一同判讀。',
      features: [
        '支援 0.5 年、1.5 年、3.5 年三種期長與五線譜標準差帶判讀',
        '整合近 20 週價格區間基準的樂活通道，輔助觀察價格是否走出近期區間',
        '支援指定歷史回測基準日檢視過往五線譜狀態',
        '支援一鍵將分析標的加入個人追蹤清單（Watchlist）',
      ],
      markets: '支援台股（TWSE／TPEx 個股與 ETF）及美股（NYSE／NASDAQ 個股與 ETF）。',
      free: '免費版可查詢平台指定的代表性指數 ETF 與切換期長（含廣告）。',
      pro: 'Pro 解鎖台美股全市場任意個股與 ETF 查詢、歷史回測日期切換、加入追蹤清單與無廣告介面。',
    },
    'zh-CN': {
      name: '乐活五线谱｜台美股股价趋势与价格位阶分析工具',
      summary: '以 0.5 年、1.5 年或 3.5 年历史股价拟合趋势线与五条标准差参考线，标示价格从极度恐惧到极度贪婪的偏离程度，并结合以近 20 周价格区间为基准的乐活通道进行判读。',
      features: [
        '支持 0.5 年、1.5 年、3.5 年三种周期与五线谱标准差带判读',
        '整合近 20 周价格区间基准的乐活通道，辅助判断价格是否走出近期区间',
        '支持指定历史回测基准日查看过往五线谱状态',
        '支持一键将标的加入个人关注清单（Watchlist）',
      ],
      markets: '支持台湾股市（TWSE／TPEx 个股与 ETF）及美国股市（NYSE／NASDAQ 个股与 ETF）。',
      free: '免费版可查询平台指定的代表性指数 ETF 并切换分析周期（含广告）。',
      pro: 'Pro 解锁台美股全市场任意个股与 ETF 查询、历史回测日期切换、加入关注清单与无广告界面。',
    },
    'ko-KR': {
      name: 'LOHAS 5선｜미국·대만 주식 추세 및 가격 밴드 분석 도구',
      summary: '0.5년, 1.5년, 3.5년 주가 데이터로 추세선과 5개의 표준편차 밴드를 산출해 극단적 공포에서 극단적 탐욕까지의 위치를 표시하며, 20주 가격 범위 기준의 LOHAS 채널과 함께 분석할 수 있습니다.',
      features: [
        '0.5년 / 1.5년 / 3.5년 기간 전환 및 ±1·±2 표준편차 5선 밴드 시각화',
        '최근 20주 가격 범위 기준 LOHAS 채널 동시 표시',
        '과거 특정 기준일 백테스트 날짜 조회 지원',
        'Pro 구독자 대상 관심종목(Watchlist) 원클릭 추가',
      ],
      markets: '미국 주식·ETF(NYSE/NASDAQ) 및 대만 주식·ETF(TWSE/TPEx)를 모두 지원합니다.',
      free: '플랫폼 지정 대표 지수 ETF 조회 및 기간 전환 무료 제공(광고 포함).',
      pro: '미국·대만 전 종목 조회, 백테스트 날짜 선택, 관심종목 저장 및 광고 제거를 제공합니다.',
    },
    'ja-JP': {
      name: 'LOHAS 5本線｜米国株・台湾株の価格トレンド分析ツール',
      summary: '0.5年・1.5年・3.5年の株価から回帰トレンドラインと5本の標準偏差バンドを算出し、極度の恐怖から極度の強欲までの位置を可視化します。直近20週の価格レンジ基準に基づく LOHAS チャネルも併せて確認できます。',
      features: [
        '0.5年・1.5年・3.5年の期間切り替えと5本線標準偏差バンド分析',
        '直近20週の価格レンジを基準とした LOHAS チャネル表示',
        '過去の基準日を指定したバックテスト表示に対応',
        'Pro 会員向けのウォッチリストワンクリック追加機能',
      ],
      markets: '米国株・ETF（NYSE / NASDAQ）および台湾株・ETF（TWSE / TPEx）に対応しています。',
      free: '指定された主要指数 ETF の分析および期間切り替えを無料で利用可能（広告あり）。',
      pro: '米国・台湾の全銘柄検索、過去日付のバックテスト、ウォッチリスト登録、広告非表示を解放します。',
    },
  },

  usMarketSentiment: {
    en: {
      name: 'SIO US Fear & Greed Index — 8-Indicator Market Sentiment Tracker',
      summary: 'Aggregates 8 independent US market sentiment indicators — VIX vs 50-day MA, AAII Bull-Bear Spread, CBOE Put/Call Ratio, NAAIM Exposure Index, S&P 500 Momentum, Safe Haven Demand, Junk Bond Spread, and S&P 500 COT Index — into a composite 0–100 score.',
      features: [
        'Composite 0–100 US Fear & Greed gauge with historical S&P 500 overlay',
        'Individual sub-charts and regime thresholds for all 8 US sentiment indicators',
        'Long-term historical back-look to compare past extreme fear and greed episodes',
      ],
      markets: 'Tracks broad US equity market sentiment (S&P 500 and US options, credit, breadth, and positioning indicators).',
      free: 'View historical composite US sentiment data prior to 2 months ago and indicator methodology guides (with ads).',
      pro: 'Unlock the latest real-time composite score, sentiment gauge, all 8 component indicator breakdowns and charts, and an ad-free experience.',
    },
    'zh-TW': {
      name: 'SIO 美股恐懼貪婪指數｜整合 8 項指標的美股市場情緒分析',
      summary: '整合 VIX 波動率、AAII 散戶牛熊調查、CBOE Put/Call Ratio、NAAIM 經理人曝險、標普 500 動能、避險需求、垃圾債利差與 S&P 500 COT 大額交易人持倉共 8 項美股指標，量化為 0–100 分的綜合情緒指數。',
      features: [
        '0–100 分美股恐懼貪婪綜合指數與 S&P 500 歷史走勢對照圖',
        '完整拆解 8 項美股核心情緒指標的歷史讀值與區間門檻',
        '協助長線投資人辨識極端恐慌與極端貪婪的市場階段',
      ],
      markets: '追蹤美國股市整體市場情緒（涵蓋 S&P 500、選擇權、債市信用利差與機構／散戶部位數據）。',
      free: '免費版可檢視 2 個月前的歷史美股綜合情緒走勢與各指標定義說明（含廣告）。',
      pro: 'Pro 解鎖最新美股即時情緒分數、恐懼貪婪儀表板、完整 8 項組成指標細項圖表與無廣告體驗。',
    },
    'zh-HK': {
      name: 'SIO 美股恐懼貪婪指數｜整合 8 項指標的美股市場情緒分析',
      summary: '整合 VIX 波動率、AAII 散戶牛熊調查、CBOE Put/Call Ratio、NAAIM 經理人曝險、標普 500 動能、避險需求、高收益債利差與 S&P 500 COT 持倉共 8 項美股指標，量化為 0–100 分的綜合情緒指數。',
      features: [
        '0–100 分美股恐懼貪婪綜合指數與 S&P 500 歷史走勢對照圖',
        '完整拆解 8 項美股核心情緒指標的歷史讀值與區間門檻',
        '協助長線投資者辨識極端恐慌與極端貪婪的市場階段',
      ],
      markets: '追蹤美國股市整體市場情緒（涵蓋 S&P 500、期權、債市信用利差與機構／散戶倉位數據）。',
      free: '免費版可檢視 2 個月前的歷史美股綜合情緒走勢與各指標說明（含廣告）。',
      pro: 'Pro 解鎖最新美股即時情緒分數、恐懼貪婪儀表板、完整 8 項組成指標細項圖表與無廣告體驗。',
    },
    'zh-CN': {
      name: 'SIO 美股恐惧贪婪指数｜整合 8 项指标的美股市场情绪分析',
      summary: '整合 VIX 波动率、AAII 散户多空调查、CBOE Put/Call Ratio、NAAIM 仓位指数、标普 500 动能、避险需求、高收益债利差与 S&P 500 COT 持仓共 8 项美股指标，量化为 0–100 分的综合情绪指数。',
      features: [
        '0–100 分美股恐惧贪婪综合指数与 S&P 500 历史走势对照图',
        '完整拆解 8 项美股核心情绪指标的历史读数与区间阈值',
        '协助长期投资者识别极端恐慌与极端贪婪的市场阶段',
      ],
      markets: '追踪美国股市整体市场情绪（覆盖 S&P 500、期权、债市信用利差与机构／散户持仓数据）。',
      free: '免费版可查看 2 个月前的历史美股综合情绪走势与各指标说明（含广告）。',
      pro: 'Pro 解锁最新美股实时情绪分数、恐惧贪婪仪表板、完整 8 项组成指标细项图表与无广告体验。',
    },
    'ko-KR': {
      name: 'SIO 미국 공포·탐욕 지수 — 8대 미국 시장 심리 지표 통합 추적',
      summary: 'VIX, AAII 개인 투자자 심리, CBOE Put/Call 비율, NAAIM 노출 지수, S&P 500 모멘텀, 안전자산 수요, 정크본드 스프레드, S&P 500 COT 지수 등 8개 지표를 0–100 점수로 통합합니다.',
      features: [
        '0–100 미국 공포·탐욕 종합 지수 및 S&P 500 과거 추이 비교 차트',
        '8개 세부 심리 지표별 개별 차트 및 극단 구간 임계값 확인',
        '장기 투자자를 위한 과거 극단적 공포·탐욕 국면 비교',
      ],
      markets: '미국 주식 시장 전반(S&P 500, 옵션, 신용 스프레드, 기관·개인 포지션 지표)을 추적합니다.',
      free: '2개월 이전의 과거 미국 종합 심리 차트 및 지표 가이드를 무료로 제공합니다(광고 포함).',
      pro: '최신 실시간 종합 점수, 심리 게이지, 8개 전체 구성 지표 차트 및 광고 제거를 제공합니다.',
    },
    'ja-JP': {
      name: 'SIO 米国 恐怖・強欲指数｜8指標統合の米国市場心理トラッカー',
      summary: 'VIX、AAII 個人投資家センチメント、CBOE Put/Call Ratio、NAAIM エクスポージャー、S&P 500 モメンタム、安全資産需要、ジャンク債スプレッド、S&P 500 COT 指数の 8 指標を 0〜100 のスコアに統合します。',
      features: [
        '0〜100 の米国恐怖・強欲総合指数と S&P 500 の過去推移重ね合わせチャート',
        '8 つの構成指標それぞれの詳細チャートと極端水準の解説',
        '長期投資家向けに過去の極端な恐怖・強欲局面を比較',
      ],
      markets: '米国株式市場全体（S&P 500、オプション、信用スプレッド、機関・個人投資家ポジション）を対象としています。',
      free: '2か月以前の過去米国総合心理チャートと指標ガイドを無料で閲覧できます（広告あり）。',
      pro: '最新のリアルタイム総合スコア、心理ゲージ、8指標すべての内訳チャート、広告非表示を解放します。',
    },
  },

  twMarketSentiment: {
    en: {
      name: 'SIO Taiwan Fear & Greed Index — 9-Indicator TAIEX Sentiment Tracker',
      summary: 'Aggregates 9 Taiwan-specific market indicators — TW VIX, TAIEX Put/Call Ratio, USD/TWD exchange rate, margin maintenance ratio, foreign-institution futures net open interest, market breadth, short-to-margin ratio, index momentum, and effective trading accounts — into a 0–100 score.',
      features: [
        'Composite 0–100 Taiwan Fear & Greed gauge with TAIEX historical overlay',
        'Dedicated breakdowns for all 9 Taiwan market sentiment & positioning indicators',
        'Designed for spotting late-cycle greed and extreme bear-market fear in Taiwan equities',
      ],
      markets: 'Tracks Taiwan equity market sentiment (TAIEX, Taiwan options/futures positioning, retail margin, and breadth).',
      free: 'View historical Taiwan composite sentiment prior to 2 months ago and indicator methodology (with ads).',
      pro: 'Unlock the latest Taiwan sentiment score, gauge, all 9 component breakdowns and charts, and ad-free viewing.',
    },
    'zh-TW': {
      name: 'SIO 台股恐懼貪婪指標｜整合 9 項台股專屬指標的情緒追蹤',
      summary: '整合台指選擇權波動率（TW VIX）、台指選擇權 Put/Call Ratio、美元兌台幣、大盤融資維持率、外資期貨淨未平倉、市場廣度、券資比、市場動能與有效交易戶數共 9 項台股專屬指標，量化為 0–100 分的台股市場情緒分數。',
      features: [
        '0–100 分台股恐懼貪婪綜合指數與加權指數（TAIEX）歷史走勢對照',
        '完整呈現 9 項台股籌碼、選擇權波動率與資金面指標細項',
        '協助長期投資人評估台股整體是否進入極端恐慌或貪婪區域',
      ],
      markets: '專注追蹤台灣加權指數（TAIEX）與台股選擇權、期貨籌碼、融資融券及市場廣度指標。',
      free: '免費版可檢視 2 個月前的歷史台股綜合情緒走勢與指標說明（含廣告）。',
      pro: 'Pro 解鎖最新台股即時情緒分數、恐懼貪婪儀表板、完整 9 項組成指標細項圖表與無廣告體驗。',
    },
    'zh-HK': {
      name: 'SIO 台股恐懼貪婪指標｜整合 9 項台股專屬指標的情緒追蹤',
      summary: '整合台指選擇權波動率（TW VIX）、Put/Call Ratio、美元兌台幣、融資維持率、外資期貨淨未平倉、市場廣度、券資比、市場動能與有效交易戶數共 9 項台股指標，量化為 0–100 分的台股市場情緒分數。',
      features: [
        '0–100 分台股恐懼貪婪綜合指數與加權指數（TAIEX）歷史走勢對照',
        '完整呈現 9 項台股籌碼、期權波動率與資金面指標細項',
        '協助長線投資者評估台股整體是否進入極端恐慌或貪婪區域',
      ],
      markets: '專注追蹤台灣加權指數（TAIEX）與台股期權、期貨籌碼、融資融券及市場廣度指標。',
      free: '免費版可檢視 2 個月前的歷史台股綜合情緒走勢與指標說明（含廣告）。',
      pro: 'Pro 解鎖最新台股即時情緒分數、恐懼貪婪儀表板、完整 9 項組成指標細項圖表與無廣告體驗。',
    },
    'zh-CN': {
      name: 'SIO 台股恐惧贪婪指标｜整合 9 项台股专属指标的情绪追踪',
      summary: '整合台指期权波动率（TW VIX）、Put/Call Ratio、美元兑台币、融资维持率、外资期货净未平仓、市场广度、券资比、市场动能与有效交易户数共 9 项台股指标，量化为 0–100 分的台股市场情绪分数。',
      features: [
        '0–100 分台股恐惧贪婪综合指数与加权指数（TAIEX）历史走势对照',
        '完整呈现 9 项台股筹码、期权波动率与资金面指标细项',
        '协助长期投资者评估台股整体是否进入极端恐慌或贪婪区域',
      ],
      markets: '专注追踪台湾加权指数（TAIEX）与台股期权、期货筹码、融资融券及市场广度指标。',
      free: '免费版可查看 2 个月前的历史台股综合情绪走势与指标说明（含广告）。',
      pro: 'Pro 解锁最新台股实时情绪分数、恐惧贪婪仪表板、完整 9 项组成指标细项图表与无广告体验。',
    },
    'ko-KR': {
      name: 'SIO 대만 공포·탐욕 지수 — 9대 대만 증시 심리 지표 추적기',
      summary: 'TW VIX, 대만 옵션 Put/Call 비율, USD/TWD 환율, 신용유지율, 외국인 선물 순미결제약정, 시장 폭, 대차비율, 지수 모멘텀, 유효 거래 계좌 수 등 9개 대만 시장 지표를 0–100 점수로 통합합니다.',
      features: [
        '0–100 대만 공포·탐욕 지수 및 TAIEX 과거 추이 비교',
        '9개 대만 시장 수급·변동성·신용 지표 개별 차트 제공',
        '대만 증시의 극단적 과열 및 침체 구간 식별 지원',
      ],
      markets: '대만 가권지수(TAIEX) 및 대만 옵션·선물 수급, 신용·시장 폭 지표를 추적합니다.',
      free: '2개월 이전의 과거 대만 종합 심리 차트를 무료로 제공합니다(광고 포함).',
      pro: '최신 대만 시장 심리 점수, 심리 게이지, 9개 전체 구성 지표 차트 및 광고 제거를 제공합니다.',
    },
    'ja-JP': {
      name: 'SIO 台湾 恐怖・強欲指数｜9指標統合の台湾株市場心理トラッカー',
      summary: 'TW VIX、台湾オプション Put/Call Ratio、USD/TWD、信用維持率、外国人先物ネット建玉、市場の広がり、貸借倍率、指数モメンタム、有効取引口座数の 9 つの台湾市場指標を 0〜100 に統合します。',
      features: [
        '0〜100 の台湾恐怖・強欲総合指数と TAIEX 推移の対比チャート',
        '9 つの台湾市場需給・ボラティリティ・信用指標の内訳チャート',
        '台湾市場の極端な恐怖・強欲水準の把握をサポート',
      ],
      markets: '台湾加権指数（TAIEX）および台湾のオプション・先物需給、信用指標を対象としています。',
      free: '2か月以前の過去台湾総合心理チャートを無料で閲覧できます（広告あり）。',
      pro: '最新の台湾市場心理スコア、心理ゲージ、9指標すべての内訳チャート、広告非表示を解放します。',
    },
  },

  momentum: {
    en: {
      name: 'Market Momentum Dashboard — ETF Rankings & Sector Trends',
      summary: 'Compares ETF momentum rankings, sector strength maps, and multi-period returns (20, 60, and 120 trading sessions) across curated market universes so investors can find stronger assets within stronger groups.',
      features: [
        'Sector and asset-class strength map computed across the full 200-ETF universe',
        'Multi-horizon momentum scores and 20-, 60-, and 120-session return comparisons',
        'Daily change view and asset trend drill-down panel',
      ],
      markets: 'Tracks a 200-ETF universe spanning US broad market, sector, international equity, fixed income, and commodity ETFs.',
      free: 'Includes the full category strength map and details for 12 fixed ETFs (SPY, QQQ, VTI, IWM, EFA, EEM, TLT, GLD, XLK, XLF, XLE, XLV) using the same closing snapshot.',
      pro: 'Unlocks full rankings and multi-period performance details across all 200 tracked ETFs with an ad-free experience.',
    },
    'zh-TW': {
      name: '市場動能儀表板｜ETF 動能排名與強勢分類版圖',
      summary: '比較跨分類 ETF 的動能排名、強弱版圖與近 20、60、120 個交易日表現，協助投資人從強勢分類中找出強勢標的，掌握市場資金輪動與動能方向。',
      features: [
        '涵蓋完整 200 檔觀察清單計算出的分類強弱版圖',
        '比較動能分數、單日漲跌與近 20／60／120 個交易日報酬表現',
        '支援依觀察範圍切換與個股／ETF 趨勢明細展開',
      ],
      markets: '追蹤 200 檔美股大盤、產業板塊、國際股市、債券與商品 ETF。',
      free: '免費版提供完整分類版圖，以及固定 12 檔代表性 ETF（SPY、QQQ、VTI、IWM、EFA、EEM、TLT、GLD、XLK、XLF、XLE、XLV）的漲跌、動能分數與期間報酬。',
      pro: 'Pro 解鎖完整 200 檔 ETF 明細、全市場動能排行與無廣告體驗。',
    },
    'zh-HK': {
      name: '市場動能儀表板｜ETF 動能排名與強勢分類版圖',
      summary: '比較跨分類 ETF 的動能排名、強弱版圖與近 20、60、120 個交易日表現，協助投資者從強勢分類中找出強勢標的，掌握市場動能方向。',
      features: [
        '涵蓋完整 200 隻觀察清單計算出的分類強弱版圖',
        '比較動能分數、單日漲跌與近 20／60／120 個交易日回報表現',
        '支援依觀察範圍切換與 ETF 趨勢明細展開',
      ],
      markets: '追蹤 200 隻美股大盤、行業板塊、國際股市、債券與商品 ETF。',
      free: '免費版提供完整分類版圖，以及固定 12 隻代表性 ETF（SPY、QQQ、VTI、IWM、EFA、EEM、TLT、GLD、XLK、XLF、XLE、XLV）的明細。',
      pro: 'Pro 解鎖完整 200 隻 ETF 明細、全市場動能排行與無廣告體驗。',
    },
    'zh-CN': {
      name: '市场动能仪表板｜ETF 动能排名与强势分类版图',
      summary: '比较跨分类 ETF 的动能排名、强弱版图与近 20、60、120 个交易日表现，协助投资者从强势分类中找出强势标的，把握市场动能方向。',
      features: [
        '基于完整 200 支观察清单计算的分类强弱版图',
        '比较动能分数、单日涨跌与近 20／60／120 个交易日回报表现',
        '支持按观察范围切换与 ETF 趋势明细查看',
      ],
      markets: '追踪 200 支美股大盘、行业板块、国际股市、债券与大宗商品 ETF。',
      free: '免费版提供完整分类版图，以及固定 12 支代表性 ETF（SPY、QQQ、VTI、IWM、EFA、EEM、TLT、GLD、XLK、XLF、XLE、XLV）的明细。',
      pro: 'Pro 解锁完整 200 支 ETF 明細、全市场动能排行与无广告体验。',
    },
    'ko-KR': {
      name: '시장 모멘텀 대시보드 — ETF 순위 및 섹터 강도 비교',
      summary: 'ETF 모멘텀 순위, 섹터 강도 맵, 20·60·120 거래일 수익률을 비교해 강한 그룹 내에서 강한 자산을 찾을 수 있도록 돕습니다.',
      features: [
        '전체 200개 ETF 유니버스 기반 섹터·자산군 강도 맵',
        '모멘텀 점수, 일일 등락 및 20/60/120 거래일 수익률 비교',
        '시장 유니버스별 전환 및 자산 추세 상세 패널 지원',
      ],
      markets: '미국 시장, 섹터, 글로벌 주식, 채권 및 원자재 ETF 200개를 추적합니다.',
      free: '전체 분류 맵과 고정 12개 ETF(SPY, QQQ, VTI, IWM, EFA, EEM, TLT, GLD, XLK, XLF, XLE, XLV) 상세 정보를 무료 제공합니다.',
      pro: '200개 전체 ETF의 상세 데이터와 전체 모멘텀 순위 및 광고 제거를 제공합니다.',
    },
    'ja-JP': {
      name: '市場モメンタム・ダッシュボード｜ETF ランキング＆セクター強弱',
      summary: 'ETF のモメンタム順位、セクター別強弱マップ、直近 20・60・120 営業日のパフォーマンスを比較し、強いグループの中から強い銘柄を見つけることができます。',
      features: [
        '200本の ETF ユニバース全体から算出されたカテゴリ強弱マップ',
        'モメンタムスコア、前日比、20・60・120営業日リターンの比較',
        'ユニバース切り替えおよび個別 ETF トレンド詳細パネル',
      ],
      markets: '米国市場、セクター、国際株式、債券、コモディティなど 200 本の ETF を追跡しています。',
      free: '全カテゴリマップと固定 12 本の ETF（SPY, QQQ, VTI, IWM, EFA, EEM, TLT, GLD, XLK, XLF, XLE, XLV）の詳細を無料で利用できます。',
      pro: '200 本すべての ETF の詳細データと完全ランキング、広告非表示を解放します。',
    },
  },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLocaleLabels(lang) {
  return LOCALE_LABELS[lang] || LOCALE_LABELS.en;
}

function getToolContent(routeKey, lang) {
  const route = TOOL_CONTENT[routeKey];
  if (!route) {
    throw new Error(`Unknown toolRouteKey: ${routeKey}`);
  }
  return route[lang] || route.en;
}

function buildOffers(lang, siteOrigin) {
  const labels = getLocaleLabels(lang);
  const plansUrl = `${siteOrigin}/${lang}/subscription-plans/`;
  return [
    {
      '@type': 'Offer',
      name: labels.offers.freeName,
      description: labels.offers.freeDesc,
      price: '0',
      priceCurrency: 'TWD',
      url: plansUrl,
    },
    {
      '@type': 'Offer',
      name: labels.offers.proMonthlyName,
      description: labels.offers.proDesc,
      price: '199',
      priceCurrency: 'TWD',
      url: plansUrl,
    },
    {
      '@type': 'Offer',
      name: labels.offers.proAnnualName,
      description: labels.offers.proDesc,
      price: '1990',
      priceCurrency: 'TWD',
      url: plansUrl,
    },
  ];
}

function buildToolJsonLd({
  routeKey,
  lang,
  selfHref,
  siteOrigin,
  siteName,
  title,
  description,
  imageUrl,
}) {
  const content = getToolContent(routeKey, lang);
  const appNode = {
    '@type': ['SoftwareApplication', 'WebApplication'],
    name: content.name || title,
    description: content.summary || description,
    url: selfHref,
    inLanguage: lang,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    isAccessibleForFree: true,
    featureList: content.features,
    offers: buildOffers(lang, siteOrigin),
    image: imageUrl,
    publisher: {
      '@type': 'Organization',
      name: siteName,
      url: siteOrigin,
    },
  };

  if (routeKey === 'priceAnalysis') {
    appNode.potentialAction = {
      '@type': 'SearchAction',
      target: `${siteOrigin}/${lang}/priceanalysis/?stockCode={stockCode}&years={years}`,
      'query-input': 'required name=stockCode',
    };
  }

  if (routeKey === 'home') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: siteName,
          description: content.summary || description,
          url: selfHref,
          inLanguage: lang,
        },
        appNode,
      ],
    };
  }

  return {
    '@context': 'https://schema.org',
    ...appNode,
  };
}

function renderStaticToolMarkup({ routeKey, lang, title }) {
  const labels = getLocaleLabels(lang);
  const content = getToolContent(routeKey, lang);
  const heading = content.name || title;

  const featuresHtml = content.features
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');
  const navHtml = labels.navLinks
    .map((link) => `<li><a href="/${escapeHtml(lang)}${escapeHtml(link.path)}">${escapeHtml(link.label)}</a></li>`)
    .join('');

  return [
    `<main class="seo-tool-shell" data-seo-tool="true" data-seo-route="${escapeHtml(routeKey)}">`,
    `<header><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(content.summary)}</p></header>`,
    `<section><h2>${escapeHtml(labels.featuresTitle)}</h2><ul>${featuresHtml}</ul></section>`,
    `<section><h2>${escapeHtml(labels.marketsTitle)}</h2><p>${escapeHtml(content.markets)}</p></section>`,
    `<section><h2>${escapeHtml(labels.plansTitle)}</h2><ul><li><strong>${escapeHtml(labels.freeLabel)}</strong>: ${escapeHtml(content.free)}</li><li><strong>${escapeHtml(labels.proLabel)}</strong>: ${escapeHtml(content.pro)}</li></ul><p><a href="/${escapeHtml(lang)}/subscription-plans/">${escapeHtml(labels.plansCta)}</a></p></section>`,
    `<nav aria-label="${escapeHtml(labels.navTitle)}"><h2>${escapeHtml(labels.navTitle)}</h2><ul>${navHtml}</ul></nav>`,
    `</main>`,
  ].join('');
}

module.exports = {
  buildToolJsonLd,
  renderStaticToolMarkup,
};
