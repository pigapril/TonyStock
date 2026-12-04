// 市場情緒頁面導覽的「看過了」記號，獨立檔案讓主 bundle 不必提前載入 MarketSentimentTour。
// 版本尾碼供重大更新時讓新舊用戶皆能看到一次新版導覽。
// v1：新增 4 步驟導覽（含歷史單日全景快照教學），讓所有既有與新進用戶首次造訪時看到一次。
export const MARKET_SENTIMENT_TOUR_STORAGE_KEY = 'sio.marketSentiment.tourSeen.v1';
