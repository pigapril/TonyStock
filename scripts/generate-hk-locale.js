const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'src/locales/zh-TW/translation.json');
const targetPath = path.join(root, 'src/locales/zh-HK/translation.json');
const check = process.argv.includes('--check');

// zh-HK is written Traditional Chinese, so the Taiwan resource is the
// semantic source. Apply a curated Hong Kong financial/product glossary;
// article copy is separately edited for native Hong Kong phrasing.
const replacements = [
  // Terms that need phrase-level handling must come before shorter terms.
  ['CBOE 買賣權比例', 'CBOE 認沽／認購期權比率'],
  ['CBOE 買賣權比率', 'CBOE 認沽／認購期權比率'],
  ['CBOE 買賣權比', 'CBOE 認沽／認購期權比率'],
  ['買賣權比例', '認沽／認購期權比率'],
  ['買賣權比率', '認沽／認購期權比率'],
  ['買賣權比', '認沽／認購期權比率'],
  ['CBOE 買/賣權比例', 'CBOE 認沽／認購期權比率'],
  ['NAAIM 投資經理人曝險指數', 'NAAIM 投資經理股票持倉指數'],
  ['持有空頭倉位', '持有淡倉'],
  ['空頭倉位', '淡倉'],
  ['買/賣權比例', '認沽／認購期權比率'],
  ['買/賣權', '認沽／認購期權'],
  ['NAAIM 經理人曝險指數', 'NAAIM 投資經理股票持倉指數'],
  ['NAAIM 曝險指數', 'NAAIM 投資經理股票持倉指數'],
  ['投資經理人曝險指數', '投資經理股票持倉指數'],
  ['股票市場曝險水平', '股票市場持倉比重'],
  ['股票曝險', '股票持倉比重'],
  ['下檔保護需求與上檔曝險活動', '下行保護需求與上行方向持倉活動'],
  ['數值大小表示淨曝險規模', '數值大小反映淨持倉規模'],
  ['淨曝險', '淨持倉'],
  ['曝險水平', '持倉比重'],
  ['垃圾債殖利率差', '高孳息債券信貸息差'],
  ['垃圾債利差', '高孳息債券信貸息差'],
  ['垃圾債券', '高孳息債券'],
  ['垃圾債', '高孳息債券'],
  ['高收益公司債', '高孳息企業債券'],
  ['高收益債券', '高孳息債券'],
  ['高收益債', '高孳息債'],
  ['投資級公司債', '投資級別企業債券'],
  ['選擇權調整利差', '期權調整息差'],
  ['選擇權調整信用利差', '期權調整信貸息差'],
  ['台指選擇權賣權與買權', '台指期權認沽與認購'],
  ['選擇權買權', '認購期權'],
  ['選擇權賣權', '認沽期權'],
  ['信用利差', '信貸息差'],
  ['信用評級', '信貸評級'],
  ['信用評等', '信貸評級'],
  ['信用風險', '信貸風險'],
  ['信用市場', '信貸市場'],
  ['執行價格', '行使價'],
  ['買權', '認購期權'],
  ['賣權', '認沽期權'],
  ['選擇權', '期權'],
  ['美國主動投資經理人協會', '美國主動投資經理協會'],
  ['投資經理人', '投資經理'],
  ['基金經理人', '基金經理'],
  ['經理人', '經理'],
  ['投資人', '投資者'],
  ['我的追蹤清單', '我的自選清單'],
  ['追蹤清單', '自選清單'],
  ['股票代碼', '股份代號'],
  ['股票代號', '股份代號'],
  ['台股代碼', '台股代號'],
  ['美股代碼', '美股代號'],
  ['訂閱方案', '訂閱計劃'],
  ['免費方案', '免費計劃'],
  ['Free 方案', 'Free 計劃'],
  ['Pro 方案', 'Pro 計劃'],
  ['專業方案', '專業計劃'],
  ['高級方案', '高級計劃'],
  ['月付方案', '月付計劃'],
  ['年付方案', '年付計劃'],
  ['方案升級', '計劃升級'],
  ['升級方案', '升級計劃'],
  ['升級為付費方案', '升級為付費計劃'],
  ['升級至完整方案', '升級至完整計劃'],
  ['方案權限', '計劃權限'],
  ['方案類型', '計劃類型'],
  ['返回方案選擇', '返回計劃選擇'],
  ['重新選擇方案', '重新選擇計劃'],
  ['適合您的方案', '適合您的計劃'],
  ['方案比較', '計劃比較'],
  ['確認方案', '確認計劃'],
  ['方案資料', '計劃資料'],
  ['方案失敗', '計劃失敗'],
  ['所有方案', '所有計劃'],
  ['目前方案', '目前計劃'],
  ['指定方案', '指定計劃'],
  ['以下方案', '以下計劃'],
  ['此方案', '此計劃'],
  ['{{plan}} 方案', '{{plan}} 計劃'],
  ['{{planName}} 方案', '{{planName}} 計劃'],
  ['檔股票', '隻股票'],
  ['檔 ETF', '隻 ETF'],
  ['檔ETF', '隻 ETF'],
  ['電子郵件', '電郵'],
  [' Email 通知', '電郵通知'],
  ['Email 通知', '電郵通知'],
  ['聯絡信箱', '聯絡電郵'],
  ['股價淨值比', '市賬率'],
  ['本益比', '市盈率'],
  ['看漲', '看好'],
  ['看跌', '看淡'],
  ['看空', '看淡'],
  ['淨多單', '淨好倉'],
  ['淨空單', '淨淡倉'],
  ['外資期貨多單', '外資期貨好倉'],
  ['多單', '好倉'],
  ['空單', '淡倉'],
  ['滿倉做多', '滿倉造好'],
  ['槓桿做多', '槓桿造好'],
  ['放空', '沽空'],
  ['部位', '持倉'],
  ['倉位', '持倉'],
  ['波動率', '波幅'],
  ['波動度', '波幅'],
  ['獲利了結', '止賺'],
  ['獲利', '盈利'],
  ['營收', '收入'],
  ['財報', '業績報告'],
  ['配息', '派息'],
  ['下單', '落盤'],
  ['公債', '國債'],
  ['產業與主題', '行業與主題'],
  ['強勢分類', '強勢板塊'],
  ['分類色塊', '板塊色塊'],
  ['曝險程度', '股票持倉比重'],
  ['成分股', '成份股'],
  ['盤後公告', '收市後公布'],
  ['盤中即時報價', '即市報價'],
  ['收盤價', '收市價'],
  ['開盤價', '開市價'],
  ['收盤', '收市'],
  ['開盤', '開市'],
  ['由跌至漲', '由跌至升'],
  ['漲勢', '升勢'],
  ['狂漲', '急升'],
  ['再漲一段', '再升一段'],
  ['會漲', '會升'],
  ['漲跌幅', '升跌幅'],
  ['漲幅', '升幅'],
  ['漲跌', '升跌'],
  ['上漲', '上升'],
  ['報酬率', '回報率'],
  ['報酬', '回報'],
  ['進場', '入市'],
  ['買進', '買入'],
  ['回檔', '回調'],
  ['網路', '網絡'],
  ['佈局', '部署'],
  ['大盤指數', '大市指數'],
  ['大盤', '大市'],
  ['高檔', '高位'],
  ['低檔', '低位'],
  ['曝險', '持倉比重'],
  ['殖利率', '孳息率'],
  ['新臺幣', '新台幣'],
];

const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const transform = value => {
  if (Array.isArray(value)) return value.map(transform);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, transform(child)]));
  }
  if (typeof value !== 'string') return value;
  let result = value.replace(/(?:選擇權|期權)的?買(?:賣|\/賣)權(?:比例|比率|比)/g, '認沽／認購期權比率');
  result = replacements.reduce((text, [from, to]) => text.split(from).join(to), result);
  // Avoid cross-word corruption such as 查看多個 -> 查看好個.
  result = result.replace(/(?<!查)看多/g, '看好');
  // Expand only a bare 均線. The characters inside 平均線 are already correct.
  result = result.replace(/(^|[^平])均線/g, '$1移動平均線');
  // Prefix 台幣 only when it is not already 新台幣.
  result = result.replace(/(^|[^新])台幣/g, '$1新台幣');
  result = result.replace(/\.{3}/g, '……');
  return result;
};

const target = transform(source);
if (target.common && typeof target.common === 'object') {
  target.common.locale = 'zh-HK';
}
// Preserve locked Visa/legal disclosures verbatim from zh-TW.
if (source.cardTrial?.disclosure) {
  target.cardTrial.disclosure = JSON.parse(JSON.stringify(source.cardTrial.disclosure));
}
if (source.cardUpdate) {
  target.cardUpdate = JSON.parse(JSON.stringify(source.cardUpdate));
}
if (source.payment?.security) {
  target.payment.security = JSON.parse(JSON.stringify(source.payment.security));
}
if (source.payment?.terms) {
  target.payment.terms = JSON.parse(JSON.stringify(source.payment.terms));
}
const collectStrings = (value, prefix = '', output = []) => {
  if (typeof value === 'string') output.push([prefix, value]);
  else if (Array.isArray(value)) value.forEach((child, index) => collectStrings(child, `${prefix}[${index}]`, output));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      collectStrings(child, prefix ? `${prefix}.${key}` : key, output);
    }
  }
  return output;
};
const forbiddenArtifacts = [
  ['duplicate moving-average phrase', /移動平移動平均線/],
  ['duplicate Taiwan-dollar prefix', /新新台幣/],
  ['misrendered Put/Call ratio', /買認沽期權比率?/],
  ['duplicated options noun in Put/Call ratio', /期權(?:的)?認沽／認購期權比率/],
  ['duplicated options noun in call option', /期權認購期權/],
  ['cross-word corruption 查看好個', /查看好個/],
  ['ASCII Chinese ellipsis', /\.\.\./],
];
for (const [key, value] of collectStrings(target)) {
  for (const [label, pattern] of forbiddenArtifacts) {
    if (pattern.test(value)) throw new Error(`Hong Kong locale contains ${label} at ${key}: ${value}`);
  }
}
const leaves = value => Object.entries(value).flatMap(([key, child]) => {
  if (typeof child === 'string') return [key];
  if (child && typeof child === 'object') return leaves(child).map(path => `${key}.${path}`);
  return [];
});
const sourceKeys = leaves(source).sort();
const targetKeys = leaves(target).sort();
if (JSON.stringify(sourceKeys) !== JSON.stringify(targetKeys)) {
  throw new Error('Hong Kong resource key coverage differs from zh-TW.');
}
const placeholders = value => [...String(value).matchAll(/{{\s*([^{}]+?)\s*}}/g)].map(match => match[1]).sort();
const checkValues = (left, right, prefix = '') => {
  for (const [key, value] of Object.entries(left)) {
    const pathName = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      if (JSON.stringify(placeholders(value)) !== JSON.stringify(placeholders(right[key]))) {
        throw new Error(`Placeholder mismatch for ${pathName}`);
      }
    } else if (value && typeof value === 'object') checkValues(value, right[key], pathName);
  }
};
checkValues(source, target);

const expected = `${JSON.stringify(target)}\n`;
if (check) {
  if (!fs.existsSync(targetPath) || fs.readFileSync(targetPath, 'utf8') !== expected) {
    throw new Error('Stale Hong Kong translation resource. Run scripts/generate-locale-resources.js.');
  }
} else {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, expected);
}
console.log(`Hong Kong Traditional Chinese ${check ? 'verified' : 'generated'}: ${targetKeys.length} source leaves, placeholders matched.`);
