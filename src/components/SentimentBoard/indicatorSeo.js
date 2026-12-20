const COMPONENT_SLUGS = {
  market_momentum_sp125: 'market-momentum',
  put_call_options: 'cboe-put-call-ratio',
  market_volatility_vix_50: 'vix-ma50',
  junk_bond_demand: 'junk-bond-spread',
  safe_haven_demand: 'safe-haven-demand',
};

const CNN_TOC_ITEMS = [
  { id: 'cnn-reading', labelKey: 'tocReading' },
  { id: 'cnn-how-to-read', labelKey: 'tocHowToRead' },
  { id: 'cnn-components', labelKey: 'tocComponents' },
  { id: 'cnn-history', labelKey: 'tocHistory' },
  { id: 'cnn-sio-diff', labelKey: 'tocDiff' },
  { id: 'cnn-faq', labelKey: 'tocFaq' },
];

const CNN_RELATED_ITEMS = [
  { slug: 'bofa-bull-bear', i18nKey: 'bofaBullBear', noteKey: 'relatedBofaNote' },
  { slug: 'vix-ma50', i18nKey: 'vixMa50', noteKey: 'relatedVixNote' },
  { slug: 'taiwan-fear-greed', i18nKey: 'taiwanFearGreed', noteKey: 'relatedTwNote' },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildIndicatorJsonLd({
  lang,
  selfHref,
  title,
  description,
  imageUrl,
  boardHeading,
  boardHref,
  meta,
  siteName,
}) {
  const shortName = meta?.shortName || title;
  const headline = meta?.heading || title;
  const graph = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: boardHeading,
          item: boardHref,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: shortName,
          item: selfHref,
        },
      ],
    },
    {
      '@type': 'Article',
      headline,
      description,
      inLanguage: lang,
      url: selfHref,
      mainEntityOfPage: selfHref,
      image: imageUrl,
      author: { '@type': 'Organization', name: siteName },
      publisher: { '@type': 'Organization', name: siteName },
    },
  ];

  if (Array.isArray(meta?.faq) && meta.faq.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: meta.faq.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function renderStaticIndicatorMarkup({
  page,
  lang,
  meta,
  boardHeading,
  sourceTitle,
  disclaimer,
  relatedItems = [],
}) {
  if (!meta) return '';

  const bands = Array.isArray(meta.bands) ? meta.bands : [];
  const components = Array.isArray(meta.components) ? meta.components : [];
  const milestones = Array.isArray(meta.historyMilestones) ? meta.historyMilestones : [];
  const faq = Array.isArray(meta.faq) ? meta.faq : [];

  const parts = [
    `<article class="indicator-page" data-seo-indicator="true">`,
    `<nav class="indicator-page__breadcrumb"><a href="/${escapeHtml(lang)}/sentiment-indicators/">${escapeHtml(boardHeading)}</a> / <span>${escapeHtml(meta.shortName)}</span></nav>`,
    `<header class="indicator-page__header"><h1>${escapeHtml(meta.heading)}</h1><p>${escapeHtml(meta.lede)}</p></header>`,
    `<section class="indicator-page__section"><h2>${escapeHtml(meta.whatItIsTitle)}</h2><p>${escapeHtml(meta.whatItIs)}</p></section>`,
    `<section class="indicator-page__section"><h2>${escapeHtml(meta.howToReadTitle)}</h2><p>${escapeHtml(meta.howToRead)}</p>${bands.length ? `<ul>${bands.map((b) => `<li><b>${escapeHtml(b.range)}</b>: ${escapeHtml(b.meaning)}</li>`).join('')}</ul>` : ''}</section>`,
  ];

  if (components.length > 0) {
    const itemsHtml = components.map((c) => {
      const slug = c.key ? COMPONENT_SLUGS[c.key] : null;
      const nameHtml = slug
        ? `<a href="/${escapeHtml(lang)}/sentiment-indicators/${escapeHtml(slug)}/">${escapeHtml(c.name)}</a>`
        : `<b>${escapeHtml(c.name)}</b>`;
      return `<li>${nameHtml}<span>${escapeHtml(c.note)}</span></li>`;
    }).join('');
    parts.push(`<section class="indicator-page__section"><h2>${escapeHtml(meta.componentsTitle)}</h2><p>${escapeHtml(meta.componentsIntro)}</p><ul>${itemsHtml}</ul></section>`);
  }

  parts.push(
    `<section class="indicator-page__section"><h2>${escapeHtml(meta.historyTitle)}</h2><p>${escapeHtml(meta.history)}</p>${milestones.length ? `<ul>${milestones.map((m) => `<li><b>${escapeHtml(m.range)}</b>: ${escapeHtml(m.meaning)}</li>`).join('')}</ul>` : ''}</section>`
  );

  const ctaPath = page?.ctaPath || 'market-sentiment';
  parts.push(
    `<section class="indicator-page__section"><h2>${escapeHtml(meta.relationToSioTitle)}</h2><p>${escapeHtml(meta.relationToSio)}</p><p><a href="/${escapeHtml(lang)}/${escapeHtml(ctaPath)}/">${escapeHtml(meta.relationToSioCta)}</a></p></section>`
  );

  if (faq.length > 0) {
    const faqHtml = faq.map((item) => `<div><h3>${escapeHtml(item.question)}</h3><p>${escapeHtml(item.answer)}</p></div>`).join('');
    parts.push(`<section class="indicator-page__section"><h2>${escapeHtml(meta.faqTitle)}</h2>${faqHtml}</section>`);
  }

  if (relatedItems.length > 0) {
    const relatedHtml = relatedItems.map((item) => (
      `<a href="/${escapeHtml(lang)}/sentiment-indicators/${escapeHtml(item.slug)}/"><b>${escapeHtml(item.name)}</b><span>${escapeHtml(item.note)}</span></a>`
    )).join('');
    parts.push(
      `<section class="indicator-page__section"><h2>${escapeHtml(meta.relatedTitle)}</h2><p>${escapeHtml(meta.relatedIntro)}</p><a href="/${escapeHtml(lang)}/sentiment-indicators/">${escapeHtml(meta.relatedBoardCta)}</a><div>${relatedHtml}</div></section>`
    );
  }

  parts.push(
    `<section class="indicator-page__section"><h2>${escapeHtml(sourceTitle)}</h2><p>${escapeHtml(meta.source)}</p></section>`,
    `<p class="indicator-page__disclaimer">${escapeHtml(disclaimer)}</p>`,
    `</article>`
  );

  return parts.join('');
}

module.exports = {
  COMPONENT_SLUGS,
  CNN_TOC_ITEMS,
  CNN_RELATED_ITEMS,
  buildIndicatorJsonLd,
  renderStaticIndicatorMarkup,
};
