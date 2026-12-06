const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '../PriceAnalysis.css'), 'utf8');
const mobileLayoutStart = css.indexOf('@media (max-width: 1199px)');
const mobileLayoutEnd = css.indexOf('@media (max-width: 768px)', mobileLayoutStart);
const mobileLayoutCss = css.slice(mobileLayoutStart, mobileLayoutEnd);
const phoneLayoutCss = css.slice(mobileLayoutEnd);

describe('PriceAnalysis 手機版排序', () => {
  it('技術指標延遲載入的 placeholder 排在搜尋列與圖表之後', () => {
    expect(mobileLayoutStart).toBeGreaterThanOrEqual(0);
    expect(mobileLayoutEnd).toBeGreaterThan(mobileLayoutStart);
    expect(mobileLayoutCss).toMatch(
      /\.price-analysis-view \.pa-indicator-placeholder\s*\{[^}]*order:\s*4\s*;/
    );
  });

  it('使用教學與 H1 同列，標題說明留在下一列', () => {
    expect(mobileLayoutCss).toMatch(
      /\.price-analysis-view \.pa-intro\s*\{[^}]*display:\s*grid\s*;/
    );
    expect(mobileLayoutCss).toMatch(
      /\.price-analysis-view \.pa-tour-launch\s*\{[^}]*grid-row:\s*1\s*;/
    );
    expect(mobileLayoutCss).toMatch(
      /\.price-analysis-view \.pa-intro p\s*\{[^}]*grid-row:\s*2\s*;/
    );
  });

  it('加入追蹤清單與其他週期資訊共用同一列', () => {
    expect(phoneLayoutCss).toMatch(
      /\.price-analysis-view \.analysis-item--horizons\s*\{[^}]*grid-row:\s*3\s*;/
    );
    expect(phoneLayoutCss).toMatch(
      /\.price-analysis-view \.analysis-item--watchlist-action\s*\{[^}]*grid-row:\s*3\s*;/
    );
    expect(phoneLayoutCss).toMatch(
      /\.price-analysis-view \.analysis-item--watchlist-action \.pa-add-to-watchlist-placeholder\s*\{[^}]*width:\s*116px\s*;/
    );
  });

  it('僅在圖表繪圖表面防止選字、拖曳與 iOS callout，並保留 pinch-zoom 與文字區可選取', () => {
    expect(css).toMatch(
      /\.price-analysis-view \.chart-content canvas\s*\{[^}]*touch-action:\s*pinch-zoom\s*;/
    );

    const chartSurfaceRuleMatch = css.match(
      /\.price-analysis-view \.chart-stack__plot,\s*\.price-analysis-view \.chart-stack__plot canvas,\s*\.price-analysis-view \.pa-indicator__plot,\s*\.price-analysis-view \.pa-indicator__plot canvas\s*\{([^}]*)\}/
    );
    expect(chartSurfaceRuleMatch).not.toBeNull();
    const ruleBody = chartSurfaceRuleMatch[1];
    expect(ruleBody).toMatch(/user-select:\s*none\s*;/);
    expect(ruleBody).toMatch(/-webkit-user-select:\s*none\s*;/);
    expect(ruleBody).toMatch(/-webkit-touch-callout:\s*none\s*;/);
    expect(ruleBody).toMatch(/-webkit-user-drag:\s*none\s*;/);

    // 確認未套用到整個頁面、卡片、摘要或文字說明區
    expect(css).not.toMatch(/\.price-analysis-view\s*\{[^}]*user-select:\s*none\s*;/);
    expect(css).not.toMatch(/\.price-analysis-view \.chart-card\s*\{[^}]*user-select:\s*none\s*;/);
    expect(css).not.toMatch(/\.price-analysis-view \.combined-state-note\s*\{[^}]*user-select:\s*none\s*;/);
    expect(css).not.toMatch(/\.price-analysis-view \.bottom-description-section\s*\{[^}]*user-select:\s*none\s*;/);
  });
});
