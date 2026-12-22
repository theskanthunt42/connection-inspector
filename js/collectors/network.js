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

  function detectIpType(ip) {
    if (!ip) return null;
    return String(ip).includes(':') ? 'IPv6' : 'IPv4';
  }

  function toNum(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function formatAsn(val) {
    if (val === null || val === undefined || val === '') return null;
    const s = String(val).trim();
    if (!s) return null;
    return /^AS/i.test(s) ? s.toUpperCase() : 'AS' + s;
  }

  function makeLocationLabel(p) {
    const parts = [p.city, p.region, p.countryCode || p.country].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }

  function parseCloudflareTrace(text) {
    const map = {};
    String(text || '').split(/\r?\n/).forEach((line) => {
      const idx = line.indexOf('=');
      if (idx > 0) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (k) map[k] = v;
      }
    });
    if (!map.ip) return null;
    return {
      ip: map.ip,
      type: detectIpType(map.ip),
      city: null,
      region: null,
      country: null,
      countryCode: map.loc || null,
      postal: null,
      latitude: null,
      longitude: null,
      asn: null,
      isp: null,
      org: null,
      timezone: null,
      risk: null,
      edge: {
        colo: map.colo || null,
        http: map.http || null,
        tls: map.tls || null,
        warp: map.warp || null,
        gateway: map.gateway || null,
        sni: map.sni || null
      }
    };
  }

  const PRIMARY_PROVIDERS = [
    {
      name: 'ip.sb',
      url: 'https://api.ip.sb/geoip',
      responseType: 'json',
      parse: (d) => {
        if (!d || !d.ip) return null;
        return {
          ip: d.ip,
          type: detectIpType(d.ip),
          city: d.city || null,
          region: d.region || null,
          country: d.country || null,
          countryCode: d.country_code || null,
          postal: d.postal_code || null,
          latitude: toNum(d.latitude),
          longitude: toNum(d.longitude),
          asn: formatAsn(d.asn),
          isp: d.isp || d.asn_organization || null,
          org: d.asn_organization || d.isp || null,
          timezone: d.timezone || null,
          risk: null,
          edge: null
        };
      }
    },
    {
      name: 'ipquery.io',
      url: 'https://api.ipquery.io/?format=json',
      responseType: 'json',
      parse: (d) => {
        if (!d || !d.ip) return null;
        const loc = d.location || {};
        const isp = d.isp || {};
        const risk = d.risk || null;
        return {
          ip: d.ip,
          type: detectIpType(d.ip),
          city: loc.city || null,
          region: loc.state || null,
          country: loc.country || null,
          countryCode: loc.country_code || null,
          postal: loc.zipcode || null,
          latitude: toNum(loc.latitude),
          longitude: toNum(loc.longitude),
          asn: formatAsn(isp.asn),
          isp: isp.isp || isp.org || null,
          org: isp.org || isp.isp || null,
          timezone: loc.timezone || null,
          risk: risk
            ? {
                isProxy: typeof risk.is_proxy === 'boolean' ? risk.is_proxy : null,
                isVpn: typeof risk.is_vpn === 'boolean' ? risk.is_vpn : null,
                isTor: typeof risk.is_tor === 'boolean' ? risk.is_tor : null,
                isDatacenter: typeof risk.is_datacenter === 'boolean' ? risk.is_datacenter : null,
                isMobile: typeof risk.is_mobile === 'boolean' ? risk.is_mobile : null,
                riskScore: typeof risk.risk_score === 'number' ? risk.risk_score : null
              }
            : null,
          edge: null
        };
      }
    },
    {
      name: 'freeipapi.com',
      url: 'https://free.freeipapi.com/api/v1/json/',
      responseType: 'json',
      parse: (d) => {
        if (!d || !d.ipAddress) return null;
        return {
          ip: d.ipAddress,
          type: d.ipVersion ? 'IPv' + d.ipVersion : detectIpType(d.ipAddress),
          city: d.cityName || null,
          region: d.regionName || null,
          country: d.countryName || null,
          countryCode: d.countryCode || null,
          postal: d.zipCode && d.zipCode !== '-' ? d.zipCode : null,
          latitude: toNum(d.latitude),
          longitude: toNum(d.longitude),
          asn: formatAsn(d.asn),
          isp: d.asnOrganization || null,
          org: d.asnOrganization || null,
          timezone: Array.isArray(d.timeZones) && d.timeZones.length ? d.timeZones[0] : (d.timeZone || null),
          risk:
            typeof d.isProxy === 'boolean'
              ? {
                  isProxy: d.isProxy,
                  isVpn: null,
                  isTor: null,
                  isDatacenter: null,
                  isMobile: null,
                  riskScore: null
                }
              : null,
          edge: null
        };
      }
    },
    {
      name: 'geojs.io',
      url: 'https://get.geojs.io/v1/ip/geo.json',
      responseType: 'json',
      parse: (d) => {
        if (!d || !d.ip) return null;
        return {
          ip: d.ip,
          type: detectIpType(d.ip),
          city: d.city || null,
          region: d.region || null,
          country: d.country || null,
          countryCode: d.country_code || null,
          postal: null,
          latitude: toNum(d.latitude),
          longitude: toNum(d.longitude),
          asn: formatAsn(d.asn),
          isp: d.organization_name || d.organization || null,
          org: d.organization_name || d.organization || null,
          timezone: d.timezone || null,
          risk: null,
          edge: null
        };
      }
    },
    {
      name: 'cloudflare',
      url: 'https://www.cloudflare.com/cdn-cgi/trace',
      responseType: 'text',
      parse: parseCloudflareTrace
    }
  ];

  const EXTENDED_PROVIDERS = [
    {
      name: 'ipapi.co',
      url: 'https://ipapi.co/json/',
      responseType: 'json',
      parse: (d) => {
        if (!d || d.error || !d.ip) return null;
        return {
          ip: d.ip,
          type: d.version || detectIpType(d.ip),
          city: d.city || null,
          region: d.region || null,
          country: d.country_name || d.country || null,
          countryCode: d.country_code || null,
          postal: d.postal || null,
          latitude: toNum(d.latitude),
          longitude: toNum(d.longitude),
          asn: formatAsn(d.asn),
          isp: d.org || null,
          org: d.org || null,
          timezone: d.timezone || null,
          risk: null,
          edge: null
        };
      }
    },
    {
      name: 'ipwho.is',
      url: 'https://ipwho.is/',
      responseType: 'json',
      parse: (d) => {
        if (!d || d.success === false || !d.ip) return null;
        return {
          ip: d.ip,
          type: d.type || detectIpType(d.ip),
          city: d.city || null,
          region: d.region || null,
          country: d.country || null,
          countryCode: d.country_code || null,
          postal: d.postal || null,
          latitude: toNum(d.latitude),
          longitude: toNum(d.longitude),
          asn: d.connection && d.connection.asn ? formatAsn(d.connection.asn) : null,
          isp: d.connection && d.connection.isp ? d.connection.isp : null,
          org: d.connection && d.connection.org ? d.connection.org : null,
          timezone: d.timezone && d.timezone.id ? d.timezone.id : null,
          risk: null,
          edge: null
        };
      }
    },
    {
      name: 'ipify',
      url: 'https://api64.ipify.org?format=json',
      responseType: 'json',
      parse: (d) => {
        if (!d || !d.ip) return null;
        return {
          ip: d.ip,
          type: detectIpType(d.ip),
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
          timezone: null,
          risk: null,
          edge: null
        };
      }
    }
  ];

  const PRIORITY_ORDER = [
    'ip.sb',
    'ipquery.io',
    'freeipapi.com',
    'geojs.io',
    'ipapi.co',
    'ipwho.is',
    'cloudflare',
    'ipify'
  ];

  async function querySingleProvider(provider, timeoutMs) {
    const t0 = performance.now();
    try {
      const res = await fetchWithTimeout(provider.url, timeoutMs || 5000, { cache: 'no-store' });
      if (!res.ok) {
        return {
          name: provider.name,
          status: 'error',
          ip: null,
          type: null,
          locationLabel: null,
          asn: null,
          isp: null,
          org: null,
          timezone: null,
          risk: null,
          edge: null,
          latencyMs: Math.round(performance.now() - t0),
          error: 'HTTP ' + res.status
        };
      }
      const raw = provider.responseType === 'text' ? await res.text() : await res.json();
      const parsed = provider.parse(raw);
      if (!parsed) {
        return {
          name: provider.name,
          status: 'error',
          ip: null,
          type: null,
          locationLabel: null,
          asn: null,
          isp: null,
          org: null,
          timezone: null,
          risk: null,
          edge: null,
          latencyMs: Math.round(performance.now() - t0),
          error: 'empty payload'
        };
      }
      return Object.assign(
        {
          name: provider.name,
          status: 'ok',
          locationLabel: makeLocationLabel(parsed),
          latencyMs: Math.round(performance.now() - t0),
          error: null
        },
        parsed
      );
    } catch (err) {
      return {
        name: provider.name,
        status: 'error',
        ip: null,
        type: null,
        locationLabel: null,
        asn: null,
        isp: null,
        org: null,
        timezone: null,
        risk: null,
        edge: null,
        latencyMs: Math.round(performance.now() - t0),
        error: err && err.name === 'AbortError' ? 'timeout' : 'blocked/CORS/offline'
      };
    }
  }

  function mergeProviderResults(providers) {
    const okList = (providers || []).filter((p) => p && p.status === 'ok' && p.ip);
    if (!okList.length) {
      const errSummary = (providers || [])
        .filter((p) => p && p.status !== 'ok')
        .map((p) => p.name + ': ' + (p.error || 'failed'))
        .join('; ');
      return {
        status: 'unavailable',
        provider: 'none',
        latencyMs: null,
        ip: null,
        type: null,
        edge: null,
        risk: null,
        errorSummary: errSummary
      };
    }

    const sorted = okList.slice().sort((a, b) => {
      const ia = PRIORITY_ORDER.indexOf(a.name);
      const ib = PRIORITY_ORDER.indexOf(b.name);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const pick = (key) => {
      for (const item of sorted) {
        const v = item[key];
        if (v !== null && v !== undefined && v !== '') return v;
      }
      return null;
    };

    const primary = sorted[0];
    const cfEdge = sorted.find((p) => p.edge)?.edge || null;

    // Combine risk flags conservatively (any true wins over false/null)
    const riskItems = sorted.filter((p) => p.risk);
    const mergeBool = (key) => {
      let sawFalse = false;
      for (const item of riskItems) {
        if (item.risk[key] === true) return true;
        if (item.risk[key] === false) sawFalse = true;
      }
      return sawFalse ? false : null;
    };
    const scores = riskItems
      .map((p) => p.risk.riskScore)
      .filter((n) => typeof n === 'number' && Number.isFinite(n));

    const mergedRisk = riskItems.length
      ? {
          isProxy: mergeBool('isProxy'),
          isVpn: mergeBool('isVpn'),
          isTor: mergeBool('isTor'),
          isDatacenter: mergeBool('isDatacenter'),
          isMobile: mergeBool('isMobile'),
          riskScore: scores.length ? Math.max.apply(null, scores) : null
        }
      : null;

    return {
      status: 'ok',
      provider: primary.name,
      sources: sorted.map((p) => p.name),
      latencyMs: primary.latencyMs,
      ip: pick('ip'),
      type: pick('type'),
      city: pick('city'),
      region: pick('region'),
      country: pick('country'),
      countryCode: pick('countryCode'),
      postal: pick('postal'),
      latitude: pick('latitude'),
      longitude: pick('longitude'),
      asn: pick('asn'),
      isp: pick('isp'),
      org: pick('org'),
      timezone: pick('timezone'),
      risk: mergedRisk,
      edge: cfEdge
    };
  }

  async function collectExtendedIpProviders() {
    return Promise.all(EXTENDED_PROVIDERS.map((p) => querySingleProvider(p, 5000)));
  }

  async function fetchPlainIp(url, label) {
    const t0 = performance.now();
    try {
      const res = await fetchWithTimeout(url, 4500, { cache: 'no-store' });
      if (!res.ok) {
        return { label, url, status: 'error', ip: null, latencyMs: Math.round(performance.now() - t0), error: 'HTTP ' + res.status };
      }
      const txt = (await res.text()).trim();
      if (!txt || txt.length > 64) {
        return { label, url, status: 'error', ip: null, latencyMs: Math.round(performance.now() - t0), error: 'unexpected response' };
      }
      return { label, url, status: 'ok', ip: txt, latencyMs: Math.round(performance.now() - t0), error: null };
    } catch (err) {
      return {
        label,
        url,
        status: 'unavailable',
        ip: null,
        latencyMs: Math.round(performance.now() - t0),
        error: err && err.name === 'AbortError' ? 'timeout' : 'unreachable / unsupported stack'
      };
    }
  }

  async function collectDualStack() {
    const [ipv4, ipv6] = await Promise.all([
      fetchPlainIp('https://api-ipv4.ip.sb/ip', 'IPv4 (api-ipv4.ip.sb)'),
      fetchPlainIp('https://api-ipv6.ip.sb/ip', 'IPv6 (api-ipv6.ip.sb)')
    ]);
    return { checked: true, ipv4, ipv6 };
  }

  async function lookupPublicIp() {
    const providers = await Promise.all(PRIMARY_PROVIDERS.map((p) => querySingleProvider(p, 5000)));
    const hasGeoSuccess = providers.some((p) => p.status === 'ok' && p.city);
    let extendedQueried = false;
    let allProviders = providers;

    // Fallback to extended providers only if no primary GeoIP provider succeeded
    if (!hasGeoSuccess) {
      extendedQueried = true;
      const extResults = await collectExtendedIpProviders();
      allProviders = providers.concat(extResults);
    }

    return {
      publicIp: mergeProviderResults(allProviders),
      providers: allProviders,
      extendedQueried
    };
  }

  function collectNetworkSync() {
    return {
      context: collectContext(),
      connection: collectNetworkInfo(),
      timing: collectNavigationTiming(),
      publicIp: { status: 'pending' },
      providers: [],
      extendedQueried: false,
      dualStack: { checked: false, ipv4: null, ipv6: null }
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
    const res = await lookupPublicIp();
    base.publicIp = res.publicIp;
    base.providers = res.providers;
    base.extendedQueried = res.extendedQueried;
    return base;
  }

  CI.Collectors.collectNetworkSync = collectNetworkSync;
  CI.Collectors.collectNetwork = collectNetwork;
  CI.Collectors.collectNavigationTiming = collectNavigationTiming;
  CI.Collectors.collectNetworkInfo = collectNetworkInfo;
  CI.Collectors.getConnectionObject = getConnectionObject;
  CI.Collectors.collectExtendedIpProviders = collectExtendedIpProviders;
  CI.Collectors.collectDualStack = collectDualStack;
  CI.Collectors.mergeProviderResults = mergeProviderResults;
})();
