describe('ensureGoogleTagManager', () => {
  beforeEach(() => {
    jest.resetModules();
    delete window.dataLayer;
    delete window.__gtmContainerId;
    document.head.querySelectorAll('script[id^="gtm-script-"]').forEach((node) => node.remove());
  });

  it('prepends gtm.js at index 0 before already-queued events and preserves their order', () => {
    window.dataLayer = [
      { event: 'page_view', page_path: '/zh-TW/market-sentiment' },
      { event: 'auth_status_check', status: 'success' }
    ];

    const { ensureGoogleTagManager } = require('../deferredScripts');
    ensureGoogleTagManager('GTM-NR4P4S7W');

    expect(window.dataLayer[0]).toEqual({
      'gtm.start': expect.any(Number),
      event: 'gtm.js'
    });
    expect(window.dataLayer.slice(1)).toEqual([
      { event: 'page_view', page_path: '/zh-TW/market-sentiment' },
      { event: 'auth_status_check', status: 'success' }
    ]);

    const script = document.getElementById('gtm-script-GTM-NR4P4S7W');
    expect(script).not.toBeNull();
    expect(script.getAttribute('src')).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-NR4P4S7W');
  });

  it('is idempotent when called twice for the same container', () => {
    const { ensureGoogleTagManager } = require('../deferredScripts');
    ensureGoogleTagManager('GTM-NR4P4S7W');
    ensureGoogleTagManager('GTM-NR4P4S7W');

    const gtmStartEntries = window.dataLayer.filter((entry) => entry && entry.event === 'gtm.js');
    expect(gtmStartEntries).toHaveLength(1);
    expect(document.head.querySelectorAll('#gtm-script-GTM-NR4P4S7W')).toHaveLength(1);
  });

  it('does not duplicate gtm.js if dataLayer already contains gtm.js', () => {
    window.dataLayer = [
      { 'gtm.start': 123456, event: 'gtm.js' },
      { event: 'page_view', page_path: '/zh-TW/momentum' }
    ];

    const { ensureGoogleTagManager } = require('../deferredScripts');
    ensureGoogleTagManager('GTM-NR4P4S7W');

    expect(window.dataLayer).toEqual([
      { 'gtm.start': 123456, event: 'gtm.js' },
      { event: 'page_view', page_path: '/zh-TW/momentum' }
    ]);
  });

  it('falls back to push when dataLayer does not implement unshift', () => {
    const pushed = [];
    window.dataLayer = {
      push: (...items) => pushed.push(...items)
    };

    const { ensureGoogleTagManager } = require('../deferredScripts');
    ensureGoogleTagManager('GTM-NR4P4S7W');

    expect(pushed).toEqual([
      {
        'gtm.start': expect.any(Number),
        event: 'gtm.js'
      }
    ]);
  });
});
