(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, safeAsync } = CI.Utils;

  function parseUserAgent(ua) {
    const s = ua || '';
    let browser = 'Unknown';
    let browserVersion = '';
    let engine = 'Unknown';
    let os = 'Unknown';
    let osVersion = '';
    let deviceClass = 'Desktop';

    // Engine
    if (/Gecko\/\d+/i.test(s) && /Firefox/i.test(s)) engine = 'Gecko';
    else if (/AppleWebKit/i.test(s) && /Chrome|CriOS|Edg|OPR|Brave|Vivaldi/i.test(s)) engine = 'Blink';
    else if (/AppleWebKit/i.test(s)) engine = 'WebKit';
    else if (/Trident|MSIE/i.test(s)) engine = 'Trident';

    // Browser (order matters)
    const matchers = [
      ['Edge', /EdgA?\/([\d.]+)/i],
      ['Opera', /OPR\/([\d.]+)/i],
      ['Vivaldi', /Vivaldi\/([\d.]+)/i],
      ['Samsung Internet', /SamsungBrowser\/([\d.]+)/i],
      ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/i],
      ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/i],
      ['Safari', /Version\/([\d.]+).*Safari/i]
    ];
    for (const [name, re] of matchers) {
      const m = s.match(re);
      if (m) {
        browser = name;
        browserVersion = m[1] || '';
        break;
      }
    }

    // OS
    if (/iPhone|iPod/i.test(s)) {
      os = 'iOS';
      const m = s.match(/OS ([\d_]+)/i);
      osVersion = m ? m[1].replace(/_/g, '.') : '';
      deviceClass = 'Mobile';
    } else if (/iPad/i.test(s)) {
      os = 'iPadOS';
      const m = s.match(/OS ([\d_]+)/i);
      osVersion = m ? m[1].replace(/_/g, '.') : '';
      deviceClass = 'Tablet';
    } else if (/Android/i.test(s)) {
      os = 'Android';
      const m = s.match(/Android ([\d.]+)/i);
      osVersion = m ? m[1] : '';
      deviceClass = /Mobile/i.test(s) ? 'Mobile' : 'Tablet';
    } else if (/Windows NT/i.test(s)) {
      os = 'Windows';
      const m = s.match(/Windows NT ([\d.]+)/i);
      const map = { '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' };
      osVersion = m ? map[m[1]] || m[1] : '';
    } else if (/Mac OS X/i.test(s)) {
      os = 'macOS';
      const m = s.match(/Mac OS X ([\d_]+)/i);
      osVersion = m ? m[1].replace(/_/g, '.') : '';
      if (safe(() => navigator.maxTouchPoints > 1, false) && /Macintosh/i.test(s)) {
        os = 'iPadOS / macOS (touch)';
        deviceClass = 'Tablet';
      }
    } else if (/CrOS/i.test(s)) {
      os = 'ChromeOS';
    } else if (/Linux/i.test(s)) {
      os = 'Linux';
    }

    return {
      browser,
      browserVersion,
      browserLabel: browserVersion ? browser + ' ' + browserVersion : browser,
      engine,
      os,
      osVersion,
      osLabel: osVersion ? os + ' ' + osVersion : os,
      deviceClass
    };
  }

  function formatUtcOffset(offsetMinutes) {
    // JS getTimezoneOffset returns minutes behind UTC (e.g. UTC+8 -> -480)
    const sign = offsetMinutes <= 0 ? '+' : '-';
    const abs = Math.abs(offsetMinutes);
    const h = String(Math.floor(abs / 60)).padStart(2, '0');
    const m = String(abs % 60).padStart(2, '0');
    return 'UTC' + sign + h + ':' + m;
  }

  function collectLocale() {
    const opts = safe(() => Intl.DateTimeFormat().resolvedOptions(), {});
    const now = new Date();
    const offsetMin = safe(() => now.getTimezoneOffset(), 0);
    const janOffset = safe(() => new Date(now.getFullYear(), 0, 1).getTimezoneOffset(), offsetMin);
    const julOffset = safe(() => new Date(now.getFullYear(), 6, 1).getTimezoneOffset(), offsetMin);
    const observesDst = janOffset !== julOffset;
    const dstActive = observesDst && offsetMin < Math.max(janOffset, julOffset);

    return {
      timezone: opts.timeZone || 'Unknown',
      locale: opts.locale || safe(() => navigator.language, 'Unknown'),
      calendar: opts.calendar || 'gregory',
      numberingSystem: opts.numberingSystem || 'latn',
      hourCycle: opts.hourCycle || 'Auto',
      utcOffsetMinutes: offsetMin,
      utcOffsetFormatted: formatUtcOffset(offsetMin),
      observesDst,
      dstActive,
      localTimeIso: now.toISOString(),
      localTimeFormatted: safe(() => now.toLocaleString(), now.toString())
    };
  }

  function collectBrowserSync() {
    const userAgent = safe(() => navigator.userAgent, 'Unknown');
    const parsed = parseUserAgent(userAgent);
    const uaData = safe(() => navigator.userAgentData || null, null);

    return {
      userAgent,
      parsed,
      clientHints: {
        supported: Boolean(uaData),
        brands: uaData ? safe(() => uaData.brands.map((b) => b.brand + ' ' + b.version), []) : [],
        mobile: uaData ? safe(() => uaData.mobile, null) : null,
        platform: uaData ? safe(() => uaData.platform, null) : null,
        highEntropy: null
      },
      identity: {
        vendor: safe(() => navigator.vendor || '(empty)', 'Unavailable'),
        platform: safe(() => navigator.platform || '(empty)', 'Unavailable'),
        language: safe(() => navigator.language || 'Unknown', 'Unknown'),
        languages: safe(() => Array.from(navigator.languages || []), []),
        cookieEnabled: safe(() => Boolean(navigator.cookieEnabled), false),
        doNotTrack: safe(() => {
          const v = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
          if (v === '1' || v === 'yes') return 'Enabled (1)';
          if (v === '0' || v === 'no') return 'Disabled (0)';
          return 'Unspecified';
        }, 'Unavailable'),
        globalPrivacyControl: safe(() => (typeof navigator.globalPrivacyControl === 'boolean' ? (navigator.globalPrivacyControl ? 'Enabled (true)' : 'Disabled (false)') : 'Unsupported'), 'Unsupported'),
        pdfViewerEnabled: safe(() => (typeof navigator.pdfViewerEnabled === 'boolean' ? navigator.pdfViewerEnabled : null), null),
        webdriver: safe(() => Boolean(navigator.webdriver), false),
        maxTouchPoints: safe(() => navigator.maxTouchPoints || 0, 0),
        historyLength: safe(() => window.history.length, 0),
        visibilityState: safe(() => document.visibilityState, 'unknown')
      },
      locale: collectLocale()
    };
  }

  async function collectBrowser() {
    const data = collectBrowserSync();
    const uaData = safe(() => navigator.userAgentData || null, null);
    if (uaData && typeof uaData.getHighEntropyValues === 'function') {
      const high = await safeAsync(
        () =>
          uaData.getHighEntropyValues([
            'architecture',
            'bitness',
            'model',
            'platformVersion',
            'uaFullVersion',
            'fullVersionList',
            'wow64',
            'formFactors'
          ]),
        null
      );
      if (high) {
        data.clientHints.highEntropy = {
          architecture: high.architecture || 'N/A',
          bitness: high.bitness || 'N/A',
          model: high.model || '(none)',
          platformVersion: high.platformVersion || 'N/A',
          uaFullVersion: high.uaFullVersion || 'N/A',
          wow64: typeof high.wow64 === 'boolean' ? high.wow64 : null,
          formFactors: Array.isArray(high.formFactors) ? high.formFactors : [],
          fullVersionList: Array.isArray(high.fullVersionList)
            ? high.fullVersionList.map((b) => b.brand + ' ' + b.version)
            : []
        };
        if (high.uaFullVersion) {
          data.parsed.browserLabel = data.parsed.browser + ' ' + high.uaFullVersion;
        }
      }
    }
    return data;
  }

  CI.Collectors.collectBrowserSync = collectBrowserSync;
  CI.Collectors.collectBrowser = collectBrowser;
  CI.Collectors.collectLocale = collectLocale;
})();
