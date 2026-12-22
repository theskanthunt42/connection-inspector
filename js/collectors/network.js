(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, fetchWithTimeout } = CI.Utils;

  function getConnectionObject() {
    return safe(
      () => navigator.connection || navigator.mozConnection || navigator.webkitConnection || null,
      null
    );
  }

  function collectContext() {
    const loc = safe(() => window.location, {});
    return {
      href: safe(() => loc.href, 'N/A'),
      origin: safe(() => loc.origin, 'N/A'),
      protocol: safe(() => loc.protocol, 'N/A'),
      host: safe(() => loc.host || '(local file)', 'N/A'),
      hostname: safe(() => loc.hostname || '(local file)', 'N/A'),
      port: safe(() => (loc.port ? loc.port : loc.protocol === 'https:' ? '443 (default)' : loc.protocol === 'http:' ? '80 (default)' : 'N/A'), 'N/A'),
      pathname: safe(() => loc.pathname, 'N/A'),
      referrer: safe(() => document.referrer || '(none / direct)', 'N/A'),
      isSecureContext: safe(() => Boolean(window.isSecureContext), false),
      crossOriginIsolated: safe(() => Boolean(window.crossOriginIsolated), false),
      online: safe(() => navigator.onLine, true),
      pageProtocolNote: safe(
        () => (loc.protocol === 'file:' ? 'Opened locally via file:// (some APIs restricted)' : loc.protocol === 'https:' ? 'Encrypted HTTPS context' : 'Unencrypted HTTP context (localhost is secure)'),
        'Unknown'
      )
    };
  }

  function collectNetworkInfo() {
    const conn = getConnectionObject();
    if (!conn) {
      return {
        supported: false,
        effectiveType: 'Unavailable',
        type: 'Unavailable',
        downlink: null,
        downlinkMax: null,
        rtt: null,
        saveData: null
      };
    }
    return {
      supported: true,
      effectiveType: safe(() => conn.effectiveType || 'Unknown', 'Unknown'),
      type: safe(() => conn.type || 'Unknown', 'Unknown'),
      downlink: safe(() => (typeof conn.downlink === 'number' ? conn.downlink : null), null),
      downlinkMax: safe(() => (typeof conn.downlinkMax === 'number' ? conn.downlinkMax : null), null),
      rtt: safe(() => (typeof conn.rtt === 'number' ? conn.rtt : null), null),
      saveData: safe(() => (typeof conn.saveData === 'boolean' ? conn.saveData : null), null)
    };
  }

  function collectNavigationTiming() {
    const entry = safe(() => {
      if (!window.performance || typeof performance.getEntriesByType !== 'function') return null;
      const entries = performance.getEntriesByType('navigation');
      return entries && entries.length ? entries[0] : null;
    }, null);

    if (!entry) {
      return {
        supported: false,
        nextHopProtocol: 'Unavailable',
        transferSize: null,
        encodedBodySize: null,
        decodedBodySize: null,
        type: 'Unavailable',
        redirectCount: null,
        phases: []
      };
    }

    const diff = (end, start) => {
      if (typeof end !== 'number' || typeof start !== 'number') return null;
      if (end <= 0 || start < 0 || end < start) return 0;
      return Math.round((end - start) * 100) / 100;
    };

    const dns = diff(entry.domainLookupEnd, entry.domainLookupStart);
    const tcp = entry.secureConnectionStart > 0
      ? diff(entry.secureConnectionStart, entry.connectStart)
      : diff(entry.connectEnd, entry.connectStart);
    const tls = entry.secureConnectionStart > 0
      ? diff(entry.connectEnd, entry.secureConnectionStart)
      : 0;
    const ttfb = diff(entry.responseStart, entry.requestStart);
    const download = diff(entry.responseEnd, entry.responseStart);
    const domInteractive = diff(entry.domInteractive, entry.responseEnd);
    const domComplete = diff(entry.domComplete, entry.domInteractive);
    const loadTotal = Math.max(
      entry.loadEventEnd || 0,
      entry.domComplete || 0,
      entry.responseEnd || 0
    );

    const phases = [
      { key: 'dns', label: 'DNS Lookup', start: entry.domainLookupStart || 0, duration: dns || 0, color: '#60a5fa' },
      { key: 'tcp', label: 'TCP Connect', start: entry.connectStart || 0, duration: tcp || 0, color: '#38bdf8' },
      { key: 'tls', label: 'TLS Handshake', start: entry.secureConnectionStart > 0 ? entry.secureConnectionStart : 0, duration: tls || 0, color: '#818cf8' },
      { key: 'ttfb', label: 'Request / TTFB', start: entry.requestStart || 0, duration: ttfb || 0, color: '#fbbf24' },
      { key: 'download', label: 'Response Download', start: entry.responseStart || 0, duration: download || 0, color: '#34d399' },
      { key: 'domInteractive', label: 'DOM Parse', start: entry.responseEnd || 0, duration: domInteractive || 0, color: '#a78bfa' },
      { key: 'domComplete', label: 'DOM Ready / Load', start: entry.domInteractive || 0, duration: domComplete || 0, color: '#f472b6' }
    ];

    return {
      supported: true,
      nextHopProtocol: entry.nextHopProtocol || '(local / unknown)',
      type: entry.type || 'navigate',
      redirectCount: typeof entry.redirectCount === 'number' ? entry.redirectCount : 0,
      transferSize: typeof entry.transferSize === 'number' ? entry.transferSize : null,
      encodedBodySize: typeof entry.encodedBodySize === 'number' ? entry.encodedBodySize : null,
      decodedBodySize: typeof entry.decodedBodySize === 'number' ? entry.decodedBodySize : null,
      dns,
      tcp,
      tls,
      ttfb,
      download,
      domInteractive: Math.round((entry.domInteractive || 0) * 100) / 100,
      loadComplete: Math.round(loadTotal * 100) / 100,
      totalDuration: loadTotal || 1,
      phases
    };
  }

  async function lookupPublicIp() {
    const providers = [
      {
        name: 'ipapi.co',
        url: 'https://ipapi.co/json/',
        parse: (d) => {
          if (!d || d.error || !d.ip) return null;
          return {
            ip: d.ip,
            type: d.version || (String(d.ip).includes(':') ? 'IPv6' : 'IPv4'),
            city: d.city || null,
            region: d.region || null,
            country: d.country_name || d.country || null,
            countryCode: d.country_code || null,
            postal: d.postal || null,
            latitude: typeof d.latitude === 'number' ? d.latitude : null,
            longitude: typeof d.longitude === 'number' ? d.longitude : null,
            asn: d.asn || null,
            isp: d.org || null,
            org: d.org || null,
            timezone: d.timezone || null
          };
        }
      },
      {
        name: 'ipwho.is',
        url: 'https://ipwho.is/',
        parse: (d) => {
          if (!d || d.success === false || !d.ip) return null;
          return {
            ip: d.ip,
            type: d.type || (String(d.ip).includes(':') ? 'IPv6' : 'IPv4'),
            city: d.city || null,
            region: d.region || null,
            country: d.country || null,
            countryCode: d.country_code || null,
            postal: d.postal || null,
            latitude: typeof d.latitude === 'number' ? d.latitude : null,
            longitude: typeof d.longitude === 'number' ? d.longitude : null,
            asn: d.connection && d.connection.asn ? 'AS' + d.connection.asn : null,
            isp: d.connection && d.connection.isp ? d.connection.isp : null,
            org: d.connection && d.connection.org ? d.connection.org : null,
            timezone: d.timezone && d.timezone.id ? d.timezone.id : null
          };
        }
      },
      {
        name: 'api64.ipify.org',
        url: 'https://api64.ipify.org?format=json',
        parse: (d) => {
          if (!d || !d.ip) return null;
          return {
            ip: d.ip,
            type: String(d.ip).includes(':') ? 'IPv6' : 'IPv4',
            city: null,
            region: null,
            country: null,
            countryCode: null,
            postal: null,
            latitude: null,
            longitude: null,
            asn: null,
            isp: null,
            org: null,
            timezone: null
          };
        }
      }
    ];

    const errors = [];
    for (const provider of providers) {
      const t0 = performance.now();
      try {
        const res = await fetchWithTimeout(provider.url, 4500, { cache: 'no-store' });
        if (!res.ok) {
          errors.push(provider.name + ': HTTP ' + res.status);
          continue;
        }
        const json = await res.json();
        const parsed = provider.parse(json);
        if (parsed) {
          return Object.assign(
            {
              status: 'ok',
              provider: provider.name,
              latencyMs: Math.round(performance.now() - t0)
            },
            parsed
          );
        }
        errors.push(provider.name + ': empty payload');
      } catch (err) {
        errors.push(provider.name + ': ' + (err && err.name === 'AbortError' ? 'timeout' : 'blocked/offline'));
      }
    }

    return {
      status: 'unavailable',
      provider: 'none',
      latencyMs: null,
      ip: null,
      type: null,
      errorSummary: errors.join('; ')
    };
  }

  function collectNetworkSync() {
    return {
      context: collectContext(),
      connection: collectNetworkInfo(),
      timing: collectNavigationTiming(),
      publicIp: { status: 'pending' }
    };
  }

  async function collectNetwork(options) {
    const localOnly = Boolean(options && options.localOnly);
    const base = collectNetworkSync();
    if (localOnly) {
      base.publicIp = {
        status: 'skipped',
        provider: 'Local-Only Mode',
        latencyMs: null,
        ip: null,
        type: null
      };
      return base;
    }
    base.publicIp = await lookupPublicIp();
    return base;
  }

  CI.Collectors.collectNetworkSync = collectNetworkSync;
  CI.Collectors.collectNetwork = collectNetwork;
  CI.Collectors.collectNavigationTiming = collectNavigationTiming;
  CI.Collectors.collectNetworkInfo = collectNetworkInfo;
  CI.Collectors.getConnectionObject = getConnectionObject;
})();
