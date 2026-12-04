// Direct-copy used by market widgets is resolved independently from i18next
// resources. Unsupported/unapproved app locales intentionally fall back to
// English; Traditional and Simplified Chinese keep their own exact copy.
export const getMarketCopyLocale = (locale) => {
  if (locale === 'zh-HK') return 'zh-HK';
  if (locale === 'zh-TW' || locale === 'zh') return 'zh-TW';
  if (locale === 'zh-CN') return 'zh-CN';
  if (locale === 'ko-KR') return 'ko-KR';
  return 'en';
};

export const resolveMarketLocaleText = (values, locale, fallback = 'en') => {
  if (!values || typeof values !== 'object') return '';
  const preferred = getMarketCopyLocale(locale);
  const regionalFallback = preferred === 'zh-HK' ? 'zh-TW' : fallback;
  return values[preferred] ?? values[regionalFallback] ?? values[fallback] ?? '';
};

const MARKET_SENTIMENT_UI_COPY = {
  recentReference: {
    en: 'Recent Reference',
    'zh-TW': '近期參考',
    'zh-CN': '近期参考',
    'ko-KR': '최근 비교 기준'
  },
  historicalFearLows: {
    en: 'Past extreme fear lows',
    'zh-TW': '過往極端恐懼低點',
    'zh-CN': '历史极度恐惧低点',
    'ko-KR': '과거 극단적 공포 저점'
  },
  genericIndicatorDetailSummary: {
    en: 'This indicator adds another way to read market sentiment. The point is not just the level itself, but whether it shows the crowd has become too one-sided in optimism or fear.',
    'zh-TW': '這個指標提供另一個觀察市場情緒的角度，重點不是單看高低，而是看它是否已經反映出市場過度一致的樂觀或悲觀。',
    'zh-CN': '这个指标提供了另一个观察市场情绪的角度。重点不只是数值高低，而是看它是否反映出市场已经过度一致地乐观或悲观。',
    'ko-KR': '이 지표는 시장 심리를 다른 관점에서 살펴볼 수 있도록 합니다. 핵심은 단순히 수치가 높거나 낮은지가 아니라, 시장의 낙관이나 비관이 지나치게 한쪽으로 쏠렸는지를 확인하는 것입니다.'
  },
  sentimentViewsAria: {
    en: 'Composite sentiment views',
    'zh-TW': '綜合情緒視角切換',
    'zh-CN': '综合情绪视角切换',
    'ko-KR': '종합 시장 심리 보기 전환'
  },
  latestMarketSentiment: {
    en: 'Latest market sentiment',
    'zh-TW': '最新市場情緒',
    'zh-CN': '最新市场情绪',
    'ko-KR': '최신 시장 심리'
  },
  history: {
    en: 'History',
    'zh-TW': '歷史趨勢',
    'zh-CN': '历史趋势',
    'ko-KR': '과거 추이'
  },
  closeIndicatorDetail: {
    en: 'Close indicator detail',
    'zh-TW': '關閉指標詳情',
    'zh-CN': '关闭指标详情',
    'ko-KR': '지표 상세 닫기'
  },
  usGaugeHeadline: {
    en: 'Current US market sentiment',
    'zh-TW': '當前美股市場情緒',
    'zh-CN': '当前美股市场情绪',
    'ko-KR': '현재 미국 시장 심리'
  },
  clickChartHint: {
    en: 'Click any date on the chart to inspect all indicators for that day and compare with today.',
    'zh-TW': '點擊圖表上任一日期，即可查看當天所有指標並與今日對照。',
    'zh-CN': '点击图表上任一日期，即可查看当天所有指标并与今日对照。',
    'ko-KR': '차트에서 날짜를 클릭하면 해당 날짜의 모든 지표를 확인하고 오늘과 비교할 수 있습니다.'
  },
  viewingHistoricalSnapshot: {
    en: 'Historical snapshot',
    'zh-TW': '歷史快照',
    'zh-CN': '历史快照',
    'ko-KR': '과거 스냅샷'
  },
  backToToday: {
    en: 'Back to today',
    'zh-TW': '回到今日',
    'zh-CN': '回到今日',
    'ko-KR': '오늘로 돌아가기'
  },
  loadingSnapshot: {
    en: 'Loading snapshot for selected date...',
    'zh-TW': '正在載入該日指標快照…',
    'zh-CN': '正在加载该日指标快照…',
    'ko-KR': '선택한 날짜의 스냅샷을 불러오는 중…'
  },
  snapshotLoadError: {
    en: 'Could not load snapshot for this date. Please try again.',
    'zh-TW': '無法載入該日快照，請稍後再試。',
    'zh-CN': '无法加载该日快照，请稍后再试。',
    'ko-KR': '해당 날짜의 스냅샷을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
  },
  compareTodayLabel: {
    en: 'Today',
    'zh-TW': '今日',
    'zh-CN': '今日',
    'ko-KR': '오늘'
  },
  compareSnapshotBaselineLabel: {
    en: 'Baseline',
    'zh-TW': '基準',
    'zh-CN': '基准',
    'ko-KR': '기준'
  },
  resolvedDateNote: {
    en: 'Trading day',
    'zh-TW': '對應交易日',
    'zh-CN': '对应交易日',
    'ko-KR': '기준 거래일'
  },
  tourStart: {
    en: 'Tutorial',
    'zh-TW': '使用教學',
    'zh-CN': '使用教学',
    'ko-KR': '사용 가이드'
  },
  tourAriaLabel: {
    en: 'Market sentiment tour',
    'zh-TW': '市場情緒分析使用導覽',
    'zh-CN': '市场情绪分析使用导览',
    'ko-KR': '시장 심리 분석 사용 가이드'
  },
  tourSkip: {
    en: 'Skip',
    'zh-TW': '略過',
    'zh-CN': '跳过',
    'ko-KR': '건너뛰기'
  },
  tourBack: {
    en: 'Back',
    'zh-TW': '上一步',
    'zh-CN': '上一步',
    'ko-KR': '이전'
  },
  tourNext: {
    en: 'Next',
    'zh-TW': '下一步',
    'zh-CN': '下一步',
    'ko-KR': '다음'
  },
  tourDone: {
    en: 'Get started',
    'zh-TW': '開始使用',
    'zh-CN': '开始使用',
    'ko-KR': '시작하기'
  },
  tourStepGaugeTitle: {
    en: 'Composite sentiment score',
    'zh-TW': '綜合市場情緒',
    'zh-CN': '综合市场情绪',
    'ko-KR': '종합 시장 심리'
  },
  tourStepGaugeBody: {
    en: 'View the 0–100 sentiment score and compare how market mood shifted over the past day, week, month, and quarter.',
    'zh-TW': '這裡呈現 0 到 100 的市場情緒分數，並提供前一日、前一週、30 天與 90 天前的歷史分數對照。',
    'zh-CN': '这里展示 0 到 100 的市场情绪得分，并提供前一日、前一周、30 天与 90 天前的历史得分对照。',
    'ko-KR': '0~100점의 종합 시장 심리 점수와 전일·전주·30일 전·90일 전의 비교 지표를 확인할 수 있습니다.'
  },
  tourStepHistoryTitle: {
    en: 'Switch to historical trend',
    'zh-TW': '切換歷史趨勢',
    'zh-CN': '切换历史趋势',
    'ko-KR': '과거 추이 보기'
  },
  tourStepHistoryBody: {
    en: 'Switch to History to compare the composite sentiment score against the benchmark index, adjust the time range, or zoom with the slider.',
    'zh-TW': '點選「歷史趨勢」可對照綜合情緒分數與大盤走勢，還能切換時間範圍或拖拉下方滑桿檢視特定區間。',
    'zh-CN': '点击“历史趋势”可对照综合情绪得分与大盘走势，还能切换时间范围或拖动下方滑块查看特定区间。',
    'ko-KR': '「과거 추이」 탭에서 종합 심리 점수와 주가지수 흐름을 비교하고, 기간을 바꾸거나 슬라이더로 구간을 조절할 수 있습니다.'
  },
  tourStepSnapshotTitle: {
    en: 'Click any date for a full snapshot',
    'zh-TW': '點擊圖表日期回看全景快照',
    'zh-CN': '点击图表日期查看全景快照',
    'ko-KR': '날짜 클릭으로 과거 스냅샷 보기'
  },
  tourStepSnapshotBody: {
    en: 'Click any date on the history chart to switch all indicator cards below to that exact day at once and compare them with today. Click "Back to today" anytime to reset.',
    'zh-TW': '在歷史圖表上點擊任一日期，下方所有指標卡片會一次切換成當天的數值並與今日對照；隨時可按「回到今日」復原。',
    'zh-CN': '在历史图表上点击任一日期，下方所有指标卡片会一次切换为当天的数值并与今日对照；随时可点击“回到今日”恢复。',
    'ko-KR': '과거 추이 차트에서 날짜를 클릭하면 아래 모든 지표 카드가 해당 날짜의 수치로 한 번에 전환되어 오늘과 비교할 수 있습니다. 언제든 "오늘로 돌아가기"로 복원됩니다.'
  },
  tourStepIndicatorsTitle: {
    en: 'Explore individual indicators',
    'zh-TW': '檢視個別組成指標',
    'zh-CN': '查看单个组成指标',
    'ko-KR': '개별 지표 살펴보기'
  },
  tourStepIndicatorsBody: {
    en: 'Check each indicator’s percentile rank and overall distribution, or click any card to inspect its standalone history and reading guide.',
    'zh-TW': '這裡列出所有組成指標的百分位與情緒分布；點擊任一張指標卡片，即可展開該指標的獨立歷史走勢與判讀說明。',
    'zh-CN': '这里列出所有组成指标的百分位与情绪分布；点击任一张指标卡片，即可展开该指标的独立历史走势与解读说明。',
    'ko-KR': '각 구성 지표의 백분위와 분포를 확인하고, 지표 카드를 클릭해 개별 추이와 해석 가이드를 볼 수 있습니다.'
  }
};

export const getMarketSentimentUiCopy = (key, locale) => (
  resolveMarketLocaleText(MARKET_SENTIMENT_UI_COPY[key], locale)
);
