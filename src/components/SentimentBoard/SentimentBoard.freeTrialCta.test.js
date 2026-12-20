import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SentimentBoard from './SentimentBoard';

const mockNavigate = jest.fn();
const mockOpenDialog = jest.fn();
const mockAuth = { user: null };
const mockDialog = { isOpen: false, type: null };
const mockGet = jest.fn();
const mockFetchEligibility = jest.fn();
let mockActiveLanguage = 'zh-TW';

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, options = {}) => {
      const dict = mockActiveLanguage === 'en'
        ? require('../../locales/en/translation.json')
        : require('../../locales/zh-TW/translation.json');
      const value = key.split('.').reduce((acc, part) => acc?.[part], dict);
      if (typeof value === 'string') {
        return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token) => (
          options[token] !== undefined ? String(options[token]) : `{{${token}}}`
        ));
      }
      return options.defaultValue || key;
    }
  })
}));
jest.mock('../../api/apiClient', () => ({ get: (...args) => mockGet(...args) }));
jest.mock('../../services/freeTrialService', () => ({ fetchFreeTrialEligibility: (...args) => mockFetchEligibility(...args) }));
jest.mock('../../utils/freeTrialRollout', () => ({ canSeeFreeTrial: (email) => Boolean(email) }));
jest.mock('../PageContainer/PageContainer', () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>
}));
jest.mock('../Auth/useAuth', () => ({ useAuth: () => mockAuth }));
jest.mock('../Common/Dialog/useDialog', () => ({
  useDialog: () => ({ dialog: mockDialog, openDialog: mockOpenDialog })
}));

const board = {
  userPlan: 'free',
  delayed: { active: true, until: '2026-10-19' },
  composite: {
    us: { value: 63.6, scale: { min: 0, max: 100 }, date: '2026-10-19', delayed: true },
    tw: { value: 38.4, scale: { min: 0, max: 100 }, date: '2026-10-19', delayed: true }
  },
  divergences: [{
    key: 'retail_vs_institutional',
    gap: 22.2,
    left: { key: 'retail', value: 45.5 },
    right: { key: 'institutional', value: 67.7 },
    asOf: '2026-10-13'
  }],
  groups: [
    {
      key: 'external',
      items: [
        {
          id: 'cnn-fear-greed',
          label: 'CNN Fear & Greed',
          publisher: 'CNN',
          publisherUrl: 'https://edition.cnn.com/markets/fear-and-greed',
          value: 40.4,
          date: '2026-12-18',
          rating: 'fear',
          scale: { min: 0, max: 100 },
          delayed: false
        },
        {
          id: 'bofa-bull-bear',
          label: 'BofA Bull & Bear',
          publisher: 'BofA',
          publisherUrl: null,
          value: 5.1,
          date: '2026-12-16',
          rating: null,
          scale: { min: 0, max: 10 },
          delayed: false
        }
      ]
    },
    {
      key: 'us',
      items: [
        {
          id: 'aaii-bull-bear-spread',
          label: 'AAII 散戶多空差',
          publisher: 'AAII',
          publisherUrl: 'https://www.aaii.com/sentimentsurvey',
          value: 4.5,
          date: '2026-12-16',
          delayed: false,
          derived: { percentileRank: 55 }
        },
        {
          id: 's-p-500-cot-index',
          label: 'S&P 500 COT 指數',
          publisher: 'CFTC',
          publisherUrl: 'https://www.cftc.gov/',
          value: 52.1,
          date: '2026-10-13',
          delayed: true,
          derived: { percentileRank: 64 }
        },
        {
          id: 'market-fear-breadth-us',
          label: 'Market Fear Breadth',
          publisher: 'Sentiment Inside Out',
          publisherUrl: null,
          value: 32.1,
          date: '2026-12-18',
          delayed: false,
          derived: { threshold: 25, extremeFear: true }
        }
      ]
    },
    {
      key: 'tw',
      items: [
        {
          id: 'tw-vix',
          label: '台指選擇權波動率',
          publisher: '臺灣期貨交易所',
          publisherUrl: 'https://www.taifex.com.tw/',
          value: 19.2,
          date: '2026-12-18',
          delayed: false
        },
        {
          id: 'margin-maintenance-ratio',
          label: '融資維持率',
          publisher: '臺灣證券交易所',
          publisherUrl: 'https://www.twse.com.tw/',
          value: 162.4,
          date: '2026-10-19',
          delayed: true
        },
        {
          id: 'market-fear-breadth-tw',
          label: 'Market Fear Breadth',
          publisher: 'Sentiment Inside Out',
          publisherUrl: null,
          value: 2.6,
          date: '2026-12-18',
          delayed: false,
          derived: { threshold: 16, extremeFear: false }
        }
      ]
    }
  ],
  generatedAt: '2026-12-19T00:08:06.000Z'
};

const renderBoard = (path = '/zh-TW/sentiment-indicators') => {
  mockActiveLanguage = path.startsWith('/en') ? 'en' : 'zh-TW';
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/:lang/sentiment-indicators" element={<SentimentBoard />} /></Routes>
    </MemoryRouter>
  );
};

describe('情緒指標總覽的試用 CTA 與免費版分層', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveLanguage = 'zh-TW';
    mockAuth.user = null;
    mockDialog.isOpen = false;
    mockDialog.type = null;
    mockGet.mockResolvedValue({ data: { data: board } });
    mockFetchEligibility.mockResolvedValue({ eligible: true });
  });

  it('資料載入期間以路線 2 順序保留骨架，並移除延遲橫幅與分歧區塊骨架', () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    const { container } = renderBoard();

    const boardRoot = container.querySelector('.sentiment-board--loading');
    expect(boardRoot).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelectorAll('.sentiment-board__loadingBanner')).toHaveLength(0);
    expect(container.querySelectorAll('.sentiment-board__loadingComposite')).toHaveLength(2);
    expect(container.querySelectorAll('.sentiment-board__loadingDivergence')).toHaveLength(0);
    expect(container.querySelectorAll('.sentiment-board__loadingGroup')).toHaveLength(3);
    // 4 live pulse (2 external + US/TW breadth) + 8 US + 12 Taiwan.
    expect(container.querySelectorAll('.sentiment-board__loadingCard')).toHaveLength(24);
  });

  it('免費版採路線 2：即時市場溫度置頂、SIO 綜合卡以今日鎖定為主位並保留歷史對照', async () => {
    const { container } = renderBoard();

    const links = await screen.findAllByRole('link', { name: /查看歷史深度分析/ });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/zh-TW/market-sentiment');
    expect(links[1]).toHaveAttribute('href', '/zh-TW/tw-market-sentiment');
    expect(container.querySelector('.board-delay-banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '指標之間的落差' })).not.toBeInTheDocument();
    expect(container.querySelector('.sentiment-board__divergences')).not.toBeInTheDocument();

    const livePulseSection = container.querySelector('#board-live-pulse');
    const compositeSection = container.querySelector('#board-sio-composite');
    const usSection = container.querySelector('#board-us');
    const twSection = container.querySelector('#board-tw');
    expect(livePulseSection).toBeInTheDocument();
    expect(compositeSection).toBeInTheDocument();
    expect(livePulseSection.compareDocumentPosition(compositeSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(compositeSection.compareDocumentPosition(usSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(usSection.compareDocumentPosition(twSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const jumpLinks = within(screen.getByRole('navigation', { name: '情緒指標區塊導覽' })).getAllByRole('link');
    expect(jumpLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/zh-TW/sentiment-indicators#board-live-pulse',
      '/zh-TW/sentiment-indicators#board-sio-composite',
      '/zh-TW/sentiment-indicators#board-us',
      '/zh-TW/sentiment-indicators#board-tw'
    ]);

    // 即時市場溫度：外部基準 + 美台市場恐懼廣度（不在底層指標重複出現）
    expect(within(livePulseSection).getByRole('heading', { name: '即時市場溫度' })).toBeInTheDocument();
    expect(within(livePulseSection).getByText('CNN 恐懼貪婪指數')).toBeInTheDocument();
    expect(within(livePulseSection).getByText('恐懼', { selector: '.indicator-card__rating' })).toBeInTheDocument();
    const bofaCard = within(livePulseSection).getByText('BofA 牛熊指標').closest('article');
    expect(within(bofaCard).getByText('中性區間', { selector: '.indicator-card__rating' })).toBeInTheDocument();

    const usBreadthCard = within(livePulseSection).getByText('美股市場恐懼廣度').closest('article');
    expect(usBreadthCard).toHaveTextContent('32.1%');
    expect(within(usBreadthCard).getByText('已達歷史前 10% 恐慌')).toBeInTheDocument();

    const twBreadthLink = within(livePulseSection).getByRole('link', { name: '台股市場恐懼廣度' });
    expect(twBreadthLink).toHaveAttribute('href', '/zh-TW/sentiment-indicators/market-fear-breadth/?market=tw');
    const twBreadthCard = twBreadthLink.closest('article');
    expect(twBreadthCard).toHaveTextContent('2.6%');
    expect(within(twBreadthCard).getByText('正常區間')).toBeInTheDocument();

    expect(within(usSection).queryByText('美股市場恐懼廣度')).not.toBeInTheDocument();
    expect(within(twSection).queryByText('台股市場恐懼廣度')).not.toBeInTheDocument();

    // SIO 綜合區塊說明包含日頻與週頻截止日期
    expect(within(compositeSection).getByRole('heading', { name: 'SIO 市場情緒綜合指標' })).toBeInTheDocument();
    expect(compositeSection.textContent).toContain('週頻指標為');
    expect(container.textContent).not.toContain('快照');
    expect(container.textContent).not.toContain('免費版可看');

    const compositeCards = compositeSection.querySelectorAll('.composite-card');
    expect(compositeCards).toHaveLength(2);
    const usTodayHero = compositeCards[0].querySelector('.composite-card__todayHero');
    expect(within(usTodayHero).getByText('今日最新分數')).toBeInTheDocument();
    expect(within(usTodayHero).getByRole('button', { name: /免綁卡解鎖今日分數/ })).toBeInTheDocument();
    expect(within(compositeCards[0]).getAllByRole('button')).toHaveLength(1);

    const usHistory = compositeCards[0].querySelector('.composite-card__history');
    expect(within(usHistory).getByText('2026-10-19 歷史分數')).toBeInTheDocument();
    expect(within(usHistory).getByText('64')).toBeInTheDocument();
    expect(within(usHistory).getByText('貪婪')).toBeInTheDocument();
    expect(within(usHistory).getByRole('link', { name: /查看歷史深度分析/ })).toBeInTheDocument();

    const twHistory = compositeCards[1].querySelector('.composite-card__history');
    expect(within(twHistory).getByText('38')).toBeInTheDocument();
    expect(within(twHistory).getByText('恐懼')).toBeInTheDocument();

    fireEvent.click(within(usTodayHero).getByRole('button', { name: /免綁卡解鎖今日分數/ }));
    expect(mockOpenDialog).toHaveBeenCalledWith('auth', expect.objectContaining({
      source: 'sentiment_board_trial_cta',
      variant: 'proTrial'
    }));
  });

  it('Pro 使用者將 SIO 綜合指標置頂，並顯示即時分數與一般深度分析按鈕', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: {
          ...board,
          userPlan: 'pro',
          delayed: { active: false },
          composite: {
            us: { value: 64.2, scale: { min: 0, max: 100 }, date: '2026-12-18', delayed: false },
            tw: { value: 52.1, scale: { min: 0, max: 100 }, date: '2026-12-18', delayed: false }
          }
        }
      }
    });

    const { container } = renderBoard();
    const links = await screen.findAllByRole('link', { name: /查看深度分析/ });
    expect(links).toHaveLength(2);
    expect(screen.queryByText('今日最新分數')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /免綁卡解鎖今日分數/ })).not.toBeInTheDocument();

    const compositeSection = container.querySelector('#board-sio-composite');
    const livePulseSection = container.querySelector('#board-live-pulse');
    expect(compositeSection.compareDocumentPosition(livePulseSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const jumpLinks = within(screen.getByRole('navigation', { name: '情緒指標區塊導覽' })).getAllByRole('link');
    expect(jumpLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/zh-TW/sentiment-indicators#board-sio-composite',
      '/zh-TW/sentiment-indicators#board-live-pulse',
      '/zh-TW/sentiment-indicators#board-us',
      '/zh-TW/sentiment-indicators#board-tw'
    ]);

    const usCard = compositeSection.querySelectorAll('.composite-card')[0];
    expect(within(usCard).getByText('64')).toBeInTheDocument();
    expect(within(usCard).getByText('貪婪')).toBeInTheDocument();
    expect(within(usCard).getByText('2026-12-18')).toBeInTheDocument();
  });

  it('美股與台股底層指標分層排列即時與延遲指標，延遲卡具可點擊徽章與統一 footer', async () => {
    const { container } = renderBoard();
    await screen.findByText('CNN 恐懼貪婪指數');

    const footerTs = container.querySelector('.sentiment-board__generatedAt');
    expect(footerTs.textContent).toContain('公開指標最後同步於');
    expect(footerTs.textContent).toContain('免費版延遲指標資料截至');

    // 美股底層指標上半部即時、下半部延遲
    const usSection = screen.getByRole('heading', { name: '美股底層指標' }).closest('section');
    const usGrids = usSection.querySelectorAll('.sentiment-board__grid');
    expect(usGrids).toHaveLength(2);
    expect(within(usGrids[0]).getByText('AAII 散戶多空差')).toBeInTheDocument();
    expect(usGrids[1]).toHaveClass('sentiment-board__grid--delayed');
    expect(within(usGrids[1]).getByText('S&P 500 COT 指數')).toBeInTheDocument();

    const delayedCard = within(usGrids[1]).getByText('S&P 500 COT 指數').closest('article');
    expect(delayedCard).toHaveClass('indicator-card--delayed');
    const badge = within(delayedCard).getByRole('button', { name: '延遲 60 天' });
    const tooltipId = badge.getAttribute('aria-describedby');
    expect(tooltipId).toBeTruthy();
    expect(document.getElementById(tooltipId)).toHaveAttribute('role', 'tooltip');
    expect(document.getElementById(tooltipId)).toHaveTextContent('2026-10-13');

    // footer 只留左下日期與右下出處，不塞延遲膠囊
    const cardFoot = delayedCard.querySelector('.indicator-card__foot');
    expect(cardFoot).toHaveTextContent('2026-10-13');
    expect(within(cardFoot).getByRole('link', { name: '出處' })).toBeInTheDocument();
    expect(cardFoot.querySelector('b')).toBeNull();

    // 點擊延遲徽章觸發 Pro 試用彈窗
    fireEvent.click(badge);
    expect(mockOpenDialog).toHaveBeenCalledWith('auth', expect.objectContaining({
      source: 'sentiment_board_trial_cta',
      variant: 'proTrial'
    }));

    expect(screen.getByRole('heading', { name: '台股底層指標' })).toBeInTheDocument();
  });

  it('英文版將台股來源名稱翻譯為 TAIFEX 與 TWSE', async () => {
    renderBoard('/en/sentiment-indicators');

    expect(await screen.findByText('TAIFEX')).toBeInTheDocument();
    expect(screen.getByText('TWSE')).toBeInTheDocument();
    expect(screen.queryByText('臺灣期貨交易所')).not.toBeInTheDocument();
    expect(screen.queryByText('臺灣證券交易所')).not.toBeInTheDocument();
  });

  it('訪客看到試用入口，點擊後先登入', async () => {
    renderBoard();

    const unlockButtons = await screen.findAllByRole('button', { name: /免綁卡解鎖今日分數/ });
    expect(screen.getByRole('button', { name: '免綁卡試用 Pro' })).toBeInTheDocument();
    fireEvent.click(unlockButtons[0]);

    expect(mockOpenDialog).toHaveBeenCalledWith('auth', expect.objectContaining({
      source: 'sentiment_board_trial_cta',
      variant: 'proTrial'
    }));
  });

  it('合資格登入者進入試用，不合資格者前往正確的方案頁', async () => {
    mockAuth.user = { id: 'eligible', email: 'eligible@example.com' };
    const { rerender } = renderBoard('/en/sentiment-indicators');
    const trialButtons = await screen.findAllByRole('button', { name: /Unlock today’s score free/ });
    expect(screen.getByRole('button', { name: 'Try Pro free' })).toBeInTheDocument();
    fireEvent.click(trialButtons[0]);
    expect(mockNavigate).toHaveBeenCalledWith(
      '/en/payment/free-trial?returnTo=%2Fen%2Fsentiment-indicators&source=sentiment_board_cta'
    );

    mockNavigate.mockClear();
    mockAuth.user = { id: 'existing', email: 'existing@example.com' };
    mockFetchEligibility.mockResolvedValueOnce({ eligible: false });
    rerender(
      <MemoryRouter initialEntries={['/en/sentiment-indicators']}>
        <Routes><Route path="/:lang/sentiment-indicators" element={<SentimentBoard />} /></Routes>
      </MemoryRouter>
    );

    const plansButtons = await screen.findAllByRole('button', { name: /Upgrade to unlock today’s score/ });
    expect(screen.getByRole('button', { name: 'See plans' })).toBeInTheDocument();
    fireEvent.click(plansButtons[0]);
    expect(mockNavigate).toHaveBeenCalledWith('/en/subscription-plans');
  });

  it('訪客登入後會依首次訂閱資格導向試用或方案頁', async () => {
    const view = renderBoard('/en/sentiment-indicators');
    const unlockButtons = await screen.findAllByRole('button', { name: /Unlock today’s score free/ });
    fireEvent.click(unlockButtons[0]);

    mockAuth.user = { id: 'new-user', email: 'new@example.com' };
    view.rerender(
      <MemoryRouter initialEntries={['/en/sentiment-indicators']}>
        <Routes><Route path="/:lang/sentiment-indicators" element={<SentimentBoard />} /></Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(
      '/en/payment/free-trial?returnTo=%2Fen%2Fsentiment-indicators&source=sentiment_board_cta'
    ));
  });
});
