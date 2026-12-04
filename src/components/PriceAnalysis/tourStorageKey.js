// 導覽的「看過了」記號。單獨一個檔案是因為讀它的人（PriceAnalysis）跟寫它的人
// （PriceAnalysisTour）分屬不同 chunk——導覽是 lazy 載入的，不該為了讀一個字串
// 把整包拉進主 bundle。以前兩邊各寫一份字面值，漏改一邊就會變成每次進站都跳導覽。
//
// 版本尾碼是給既有使用者再看一次用的：導覽的步驟或說法改了就升一版。
// v4：其他指標新增獨立步驟，並說明 MA 與進階指標的使用權限。
// v5：新增首次造訪自動開啟導覽，並調整大型結果區塊對齊，讓新舊用戶皆看到一次新版導覽。
export const TOUR_STORAGE_KEY = 'sio.priceAnalysis.tourSeen.v5';
