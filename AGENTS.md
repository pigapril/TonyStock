# Frontend design context

- 主要使用者是長期投資人，主動交易者居次。
- 產品應先呈現理性、可信與清楚，再呈現現代感與創新感。
- 重要數字、狀態與操作必須能立即辨識，不依賴複雜的視覺解碼。
- 優先重用既有 button、badge、dialog、surface 與其他 shared primitives。
- 以間距、排版與表面層次建立對比，避免無語意的額外色彩。
- 升級、付款與 gated-feature 畫面應維持同一套 premium 視覺語言。
- 避免傳統券商後台、灰色企業 dashboard、密集表格、強烈分隔線與吵雜 KPI 牆。
- 資料緊急時仍維持冷靜、可讀與可信的介面。
- 新增或修改使用者可見文案時，使用既有畫面術語並執行 `frontend/src/locales/__tests__/copy-hygiene.test.js` 的相關測試。
- 產品文案面向最終使用者，說明用途、判讀與下一步操作；不要將 Tony 與開發者的討論、質疑或設計決策改寫成畫面上的 FAQ 或說明。
- 首屏突出產品價值、主要數據與操作；判讀備註與詳細解釋放在相關位置的次要說明或展開內容，避免讓備註成為主視覺文案。

## Repository Workflow

- CI：`npm run test:ci`；精選回歸子集：`npm run test:regression`。
- 修改使用者可見文案時，執行相關測試：`npm test -- --watchAll=false --watchman=false --runInBand --runTestsByPath src/locales/__tests__/copy-hygiene.test.js`；單一文案修改不需預設跑完整 CI。
- 排除搜尋：`node_modules/`、`build/`、`coverage/`、`Deprecated/`、`legacy-tests/`、`test-results/`、`*.log`、lock files。
- HTML/CSS/JavaScript、瀏覽器相容性、效能或 accessibility 工作，若目前環境已安裝 `modern-web-guidance`，優先使用該 skill；翻譯與文案任務優先使用本 Repo 的 `.agents/skills/`。
- **設計規則**：會員方案與 gated-feature 的授權狀態應以 Backend/API 回傳的有效訂閱／權益為準，不可只依賴前端顯示或單一本地狀態欄位。
