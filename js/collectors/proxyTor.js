(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, fetchWithTimeout } = CI.Utils;

  const TOR_EXIT_SOURCES = [
    {
      name: 'SecOps-Institute/Tor-IP-Addresses',
      url: 'https://raw.githubusercontent.com/SecOps-Institute/Tor-IP-Addresses/master/tor-exit-nodes.lst'
    },
    {
      name: 'maycon/tor-nodes-list',
      url: 'https://raw.githubusercontent.com/maycon/tor-nodes-list/main/exit-nodes.txt'
    }
  ];

  const HOSTING_VPN_KEYWORDS = [
    'amazon', 'aws', 'ec2', 'google cloud', 'gcp', 'microsoft', 'azure',
    'digitalocean', 'hetzner', 'ovh', 'linode', 'akamai connected cloud',
    'vultr', 'choopa', 'm247', 'datacamp', 'leaseweb', 'contabo', 'kamatera',
    'oracle cloud', 'alibaba cloud', 'tencent cloud', 'upcloud', 'scaleway',
    'ionos', 'mullvad', 'nordvpn', 'proton', 'expressvpn', 'surfshark',
    'private internet access', 'cyberghost', 'windscribe', 'hide.me',
    'ipvanish', 'torguard', 'packethub', 'tzulo', 'cdn77', 'datapacket',
    'psychz', 'colocrossing', 'frantech', 'buyvm', 'cloudflare', 'fastly',
    'tor exit', 'tor-exit', 'tor relay', 'torproject', 'quixologic', 'quintex'
  ];

  let torCache = null;

  async function fetchTorExitList() {
    if (torCache && torCache.status === 'ok') return torCache;

    const errors = [];
    for (const src of TOR_EXIT_SOURCES) {
      const t0 = performance.now();
      try {
        const res = await fetchWithTimeout(src.url, 5500, { cache: 'no-store' });
        if (!res.ok) {
          errors.push(src.name + ': HTTP ' + res.status);
          continue;
        }
        const text = await res.text();
        const set = new Set();
        text.split(/\r?\n/).forEach((line) => {
          const ip = line.trim().toLowerCase();
          if (ip && !ip.startsWith('#')) set.add(ip);
        });
        if (set.size > 0) {
          torCache = {
            status: 'ok',
            source: src.name,
            listSize: set.size,
            latencyMs: Math.round(performance.now() - t0),
            ips: set
          };
          return torCache;
        }
        errors.push(src.name + ': empty list');
      } catch (err) {
        errors.push(src.name + ': ' + (err && err.name === 'AbortError' ? 'timeout' : 'blocked/CORS/offline'));
      }
    }

    return {
      status: 'unavailable',
      source: 'none',
      listSize: 0,
      latencyMs: null,
      error: errors.join('; '),
      ips: null
    };
  }

  function getUtcOffsetMinutesForZone(timeZone) {
    if (!timeZone) return null;
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'shortOffset'
      });
      const parts = fmt.formatToParts(new Date());
      const tzPart = parts.find((p) => p.type === 'timeZoneName');
      if (!tzPart) return null;
      const val = tzPart.value.trim();
      if (val === 'GMT' || val === 'UTC') return 0;
      const m = val.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
      if (!m) return null;
      const sign = m[1] === '+' ? -1 : 1; // match Date.getTimezoneOffset() convention
      const hours = Number(m[2]);
      const mins = Number(m[3] || 0);
      return sign * (hours * 60 + mins);
    } catch (_err) {
      return null;
    }
  }

  function collectObservedIps(networkData) {
    const map = new Map();
    const providers = (networkData && networkData.providers) || [];
    for (const p of providers) {
      if (p && p.status === 'ok' && p.ip) {
        const key = p.ip.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, { ip: p.ip.trim(), type: p.type || (key.includes(':') ? 'IPv6' : 'IPv4'), sources: [] });
        }
        map.get(key).sources.push(p.name);
      }
    }
    if (networkData && networkData.dualStack && networkData.dualStack.checked) {
      const ds = networkData.dualStack;
      if (ds.ipv4 && ds.ipv4.status === 'ok' && ds.ipv4.ip) {
        const key = ds.ipv4.ip.trim().toLowerCase();
        if (!map.has(key)) map.set(key, { ip: ds.ipv4.ip.trim(), type: 'IPv4', sources: [] });
        map.get(key).sources.push('api-ipv4.ip.sb');
      }
      if (ds.ipv6 && ds.ipv6.status === 'ok' && ds.ipv6.ip) {
        const key = ds.ipv6.ip.trim().toLowerCase();
        if (!map.has(key)) map.set(key, { ip: ds.ipv6.ip.trim(), type: 'IPv6', sources: [] });
        map.get(key).sources.push('api-ipv6.ip.sb');
      }
    }
    return Array.from(map.values());
  }

  function evaluateTorBrowserHeuristics(browserData, hardwareData) {
    const signals = [];
    const ua = (browserData && browserData.userAgent) || '';
    const tz = browserData && browserData.locale ? browserData.locale.timezone : '';
    const utcOffset = browserData && browserData.locale ? browserData.locale.utcOffsetMinutes : null;
    const cores = hardwareData && hardwareData.compute ? hardwareData.compute.hardwareConcurrency : null;
    const scr = (hardwareData && hardwareData.screen) || {};
    const webgl = (hardwareData && hardwareData.webgl) || {};

    const isFirefox = /Firefox\//i.test(ua);
    const isUtc = tz === 'UTC' || tz === 'Etc/UTC' || tz === 'Etc/GMT' || utcOffset === 0;
    const isWinUa = /Windows NT 10\.0/i.test(ua);
    const isLetterboxed =
      scr.innerWidth > 0 && scr.innerHeight > 0 &&
      scr.innerWidth % 200 === 0 && scr.innerHeight % 100 === 0;
    const noWebRtc = !safe(() => Boolean(window.RTCPeerConnection || window.webkitRTCPeerConnection), false);
    const genericWebgl = !webgl.supported || /Mozilla|llvmpipe|SwiftShader/i.test(webgl.unmaskedRenderer || '');

    if (isFirefox && isUtc) signals.push('Firefox UA with UTC timezone (RFP)');
    if (isFirefox && isWinUa && !/Win64/i.test(ua)) signals.push('Masked Firefox/Windows UA string');
    if (isUtc && cores !== null && cores <= 2) signals.push('Spoofed/low CPU cores (≤2) with UTC timezone');
    if (isFirefox && isLetterboxed) signals.push('Window letterboxing dimensions (' + scr.innerWidth + '×' + scr.innerHeight + ')');
    if (noWebRtc) signals.push('WebRTC RTCPeerConnection disabled');
    if (isFirefox && genericWebgl) signals.push('WebGL disabled or generic renderer');

    return signals;
  }

  function evaluateProxyAndTorSync(networkData, browserData, hardwareData, options) {
    const localOnly = Boolean(options && options.localOnly);
    const torList = (options && options.torList) || null;
    const webrtcCandidates = (options && options.webrtcCandidates) || null;

    const observedIps = collectObservedIps(networkData);
    const publicIp = (networkData && networkData.publicIp) || {};
    const providers = (networkData && networkData.providers) || [];
    const checks = [];

    let riskPoints = 0;
    let torDetected = false;
    let torLikely = false;
    let proxyVpnDetected = false;
    let proxyVpnLikely = false;
    let proxyVpnPossible = false;
    let datacenterStatus = 'unknown';
    let warpStatus = 'unknown';

    // 1. Tor Exit Node List
    if (localOnly) {
      checks.push({
        id: 'tor-exit-list',
        category: 'Tor',
        name: 'Tor Exit Node Feed',
        status: 'info',
        badgeText: 'Skipped',
        detail: 'Skipped in Local-Only Mode.'
      });
    } else if (!observedIps.length) {
      checks.push({
        id: 'tor-exit-list',
        category: 'Tor',
        name: 'Tor Exit Node Feed',
        status: 'unavailable',
        badgeText: 'No IP',
        detail: 'Could not check exit nodes because no public IP was resolved.'
      });
    } else if (torList && torList.status === 'ok' && torList.ips) {
      const matched = observedIps.filter((item) => torList.ips.has(item.ip.toLowerCase()));
      if (matched.length > 0) {
        torDetected = true;
        riskPoints += 85;
        checks.push({
          id: 'tor-exit-list',
          category: 'Tor',
          name: 'Tor Exit Node Feed',
          status: 'alert',
          badgeText: 'Tor Exit Match',
          detail: 'Matched ' + matched.map((m) => m.ip).join(', ') + ' in ' + torList.listSize + ' live exit nodes (' + torList.source + ', ' + torList.latencyMs + ' ms).'
        });
      } else {
        checks.push({
          id: 'tor-exit-list',
          category: 'Tor',
          name: 'Tor Exit Node Feed',
          status: 'ok',
          badgeText: 'Not Listed',
          detail: 'Checked ' + observedIps.length + ' IP(s) against ' + torList.listSize + ' exit nodes (' + torList.source + ', ' + torList.latencyMs + ' ms).'
        });
      }
    } else if (torList && torList.status === 'unavailable') {
      checks.push({
        id: 'tor-exit-list',
        category: 'Tor',
        name: 'Tor Exit Node Feed',
        status: 'unavailable',
        badgeText: 'Unavailable',
        detail: 'Could not download exit node feed (' + (torList.error || 'blocked/offline') + ').'
      });
    } else {
      checks.push({
        id: 'tor-exit-list',
        category: 'Tor',
        name: 'Tor Exit Node Feed',
        status: 'info',
        badgeText: 'Pending',
        detail: 'Checking hourly Tor exit node list…'
      });
    }

    // 2. Provider Tor Flags (ipquery.io)
    const torFlagProviders = providers.filter((p) => p.status === 'ok' && p.risk && typeof p.risk.isTor === 'boolean');
    if (localOnly) {
      checks.push({
        id: 'provider-tor',
        category: 'Tor',
        name: 'Provider Tor Risk Flag',
        status: 'info',
        badgeText: 'Skipped',
        detail: 'Skipped in Local-Only Mode.'
      });
    } else if (!torFlagProviders.length) {
      checks.push({
        id: 'provider-tor',
        category: 'Tor',
        name: 'Provider Tor Risk Flag',
        status: 'unavailable',
        badgeText: 'Unavailable',
        detail: 'No risk-capable provider returned is_tor.'
      });
    } else {
      const flagged = torFlagProviders.filter((p) => p.risk.isTor === true);
      if (flagged.length) {
        torDetected = true;
        riskPoints += 80;
        checks.push({
          id: 'provider-tor',
          category: 'Tor',
          name: 'Provider Tor Risk Flag',
          status: 'alert',
          badgeText: 'Tor Flagged',
          detail: 'Flagged as Tor by: ' + flagged.map((p) => p.name).join(', ') + '.'
        });
      } else {
        checks.push({
          id: 'provider-tor',
          category: 'Tor',
          name: 'Provider Tor Risk Flag',
          status: 'ok',
          badgeText: 'Clean',
          detail: 'Reported false by: ' + torFlagProviders.map((p) => p.name).join(', ') + '.'
        });
      }
    }

    // 3. Provider Proxy / VPN Flags
    const proxyProviders = providers.filter((p) => p.status === 'ok' && p.risk && (typeof p.risk.isProxy === 'boolean' || typeof p.risk.isVpn === 'boolean'));
    if (localOnly) {
      checks.push({
        id: 'provider-proxy-vpn',
        category: 'Proxy / VPN',
        name: 'Provider Proxy & VPN Flags',
        status: 'info',
        badgeText: 'Skipped',
        detail: 'Skipped in Local-Only Mode.'
      });
    } else if (!proxyProviders.length) {
      checks.push({
        id: 'provider-proxy-vpn',
        category: 'Proxy / VPN',
        name: 'Provider Proxy & VPN Flags',
        status: 'unavailable',
        badgeText: 'Unavailable',
        detail: 'No risk-capable provider (ipquery.io / freeipapi.com) returned proxy or VPN flags.'
      });
    } else {
      const proxyHits = proxyProviders.filter((p) => p.risk.isProxy === true).map((p) => p.name);
      const vpnHits = proxyProviders.filter((p) => p.risk.isVpn === true).map((p) => p.name);
      const maxScore = proxyProviders
        .map((p) => p.risk.riskScore)
        .filter((n) => typeof n === 'number')
        .reduce((a, b) => Math.max(a, b), -1);

      if (proxyHits.length || vpnHits.length) {
        proxyVpnDetected = true;
        riskPoints += proxyHits.length && vpnHits.length ? 65 : 55;
        const notes = [];
        if (proxyHits.length) notes.push('Proxy flagged by ' + proxyHits.join(', '));
        if (vpnHits.length) notes.push('VPN flagged by ' + vpnHits.join(', '));
        if (maxScore >= 0) notes.push('provider risk_score ' + maxScore + '/100');
        checks.push({
          id: 'provider-proxy-vpn',
          category: 'Proxy / VPN',
          name: 'Provider Proxy & VPN Flags',
          status: 'alert',
          badgeText: vpnHits.length && proxyHits.length ? 'Proxy + VPN' : vpnHits.length ? 'VPN Detected' : 'Proxy Detected',
          detail: notes.join(' · ')
        });
      } else {
        if (maxScore >= 50) {
          proxyVpnPossible = true;
          riskPoints += 25;
        }
        checks.push({
          id: 'provider-proxy-vpn',
          category: 'Proxy / VPN',
          name: 'Provider Proxy & VPN Flags',
          status: maxScore >= 50 ? 'warn' : 'ok',
          badgeText: maxScore >= 50 ? 'Elevated Score (' + maxScore + ')' : 'Clean',
          detail: 'Checked ' + proxyProviders.map((p) => p.name).join(', ') + (maxScore >= 0 ? ' (max provider risk_score: ' + maxScore + '/100).' : '.')
        });
      }
    }

    // 4. Cloudflare WARP Status
    const cfEdge = publicIp.edge || (providers.find((p) => p.edge) || {}).edge || null;
    if (localOnly) {
      checks.push({
        id: 'cf-warp',
        category: 'Proxy / VPN',
        name: 'Cloudflare WARP Tunnel',
        status: 'info',
        badgeText: 'Skipped',
        detail: 'Skipped in Local-Only Mode.'
      });
    } else if (cfEdge && cfEdge.warp) {
      const warpVal = String(cfEdge.warp).toLowerCase();
      if (warpVal === 'on' || warpVal === 'plus') {
        warpStatus = 'active';
        proxyVpnDetected = true;
        riskPoints += 40;
        checks.push({
          id: 'cf-warp',
          category: 'Proxy / VPN',
          name: 'Cloudflare WARP Tunnel',
          status: 'warn',
          badgeText: 'WARP ' + warpVal.toUpperCase(),
          detail: 'Cloudflare trace reports active WARP routing (colo: ' + (cfEdge.colo || 'N/A') + ').'
        });
      } else {
        warpStatus = 'off';
        checks.push({
          id: 'cf-warp',
          category: 'Proxy / VPN',
          name: 'Cloudflare WARP Tunnel',
          status: 'ok',
          badgeText: 'Off',
          detail: 'Cloudflare trace reports warp=' + cfEdge.warp + (cfEdge.colo ? ' (colo: ' + cfEdge.colo + ')' : '') + '.'
        });
      }
    } else {
      checks.push({
        id: 'cf-warp',
        category: 'Proxy / VPN',
        name: 'Cloudflare WARP Tunnel',
        status: 'unavailable',
        badgeText: 'Unavailable',
        detail: 'Cloudflare trace did not return a WARP status field.'
      });
    }

    // 5. Datacenter / Hosting / VPN ASN Heuristic
    const dcFlagProviders = providers.filter((p) => p.status === 'ok' && p.risk && typeof p.risk.isDatacenter === 'boolean');
    const dcFlagged = dcFlagProviders.some((p) => p.risk.isDatacenter === true);
    const orgBlob = providers
      .filter((p) => p.status === 'ok')
      .map((p) => [p.isp, p.org, p.asn].filter(Boolean).join(' '))
      .join(' | ')
      .toLowerCase();
    const matchedKeywords = HOSTING_VPN_KEYWORDS.filter((kw) => orgBlob.includes(kw));

    if (localOnly || !observedIps.length) {
      checks.push({
        id: 'datacenter-asn',
        category: 'Network',
        name: 'Datacenter / Hosting ASN',
        status: 'info',
        badgeText: localOnly ? 'Skipped' : 'No Data',
        detail: localOnly ? 'Skipped in Local-Only Mode.' : 'No ASN/ISP data available.'
      });
    } else if (dcFlagged || matchedKeywords.length > 0) {
      datacenterStatus = 'yes';
      proxyVpnPossible = true;
      riskPoints += dcFlagged ? 30 : 20;
      const parts = [];
      if (dcFlagged) parts.push('Provider flagged is_datacenter=true');
      if (matchedKeywords.length) parts.push('Keyword match: ' + matchedKeywords.slice(0, 4).join(', '));
      checks.push({
        id: 'datacenter-asn',
        category: 'Network',
        name: 'Datacenter / Hosting ASN',
        status: 'warn',
        badgeText: 'Hosting / DC',
        detail: parts.join(' · ') + (publicIp.isp || publicIp.org ? ' (' + (publicIp.isp || publicIp.org) + ')' : '')
      });
    } else {
      datacenterStatus = 'no';
      checks.push({
        id: 'datacenter-asn',
        category: 'Network',
        name: 'Datacenter / Hosting ASN',
        status: 'ok',
        badgeText: 'Residential / ISP',
        detail: 'No hosting/VPN keywords or datacenter flag matched' + (publicIp.isp || publicIp.org ? ' for ' + (publicIp.isp || publicIp.org) : '') + '.'
      });
    }

    // 6. Multi-Provider Exit IP Consistency (handles dual-stack cleanly)
    const v4Ips = Array.from(new Set(observedIps.filter((x) => x.type === 'IPv4').map((x) => x.ip)));
    const v6Ips = Array.from(new Set(observedIps.filter((x) => x.type === 'IPv6').map((x) => x.ip)));
    if (localOnly || observedIps.length === 0) {
      checks.push({
        id: 'ip-consistency',
        category: 'Consistency',
        name: 'Multi-Provider IP Consistency',
        status: 'info',
        badgeText: localOnly ? 'Skipped' : 'No Data',
        detail: localOnly ? 'Skipped in Local-Only Mode.' : 'Waiting for provider results.'
      });
    } else if (v4Ips.length > 1 || v6Ips.length > 1) {
      proxyVpnLikely = true;
      riskPoints += 35;
      const msg = [];
      if (v4Ips.length > 1) msg.push('Multiple IPv4s: ' + v4Ips.join(', '));
      if (v6Ips.length > 1) msg.push('Multiple IPv6s: ' + v6Ips.join(', '));
      checks.push({
        id: 'ip-consistency',
        category: 'Consistency',
        name: 'Multi-Provider IP Consistency',
        status: 'warn',
        badgeText: 'Split / Rotating Exit',
        detail: msg.join(' · ') + ' (common with split-tunnel VPNs, rule-based proxies, or rotating exits).'
      });
    } else if (v4Ips.length === 1 && v6Ips.length === 1) {
      checks.push({
        id: 'ip-consistency',
        category: 'Consistency',
        name: 'Multi-Provider IP Consistency',
        status: 'ok',
        badgeText: 'Consistent Dual-Stack',
        detail: 'All providers agree on IPv4 ' + v4Ips[0] + ' and IPv6 ' + v6Ips[0] + '.'
      });
    } else {
      const singleIp = v4Ips[0] || v6Ips[0];
      checks.push({
        id: 'ip-consistency',
        category: 'Consistency',
        name: 'Multi-Provider IP Consistency',
        status: 'ok',
        badgeText: 'Consistent',
        detail: 'All ' + providers.filter((p) => p.status === 'ok').length + ' responding provider(s) report ' + singleIp + '.'
      });
    }

    // 7. Timezone UTC-Offset Consistency
    const browserTz = browserData && browserData.locale ? browserData.locale.timezone : null;
    const browserOffset = browserData && browserData.locale ? browserData.locale.utcOffsetMinutes : null;
    const ipTz = publicIp.timezone || null;
    const ipOffset = ipTz ? getUtcOffsetMinutesForZone(ipTz) : null;

    if (localOnly || !ipTz || ipOffset === null || browserOffset === null) {
      checks.push({
        id: 'tz-mismatch',
        category: 'Consistency',
        name: 'Timezone vs. IP Location',
        status: 'info',
        badgeText: localOnly ? 'Skipped' : 'Unavailable',
        detail: localOnly
          ? 'Skipped in Local-Only Mode.'
          : 'Requires both browser timezone and IP geolocation timezone.'
      });
    } else {
      const deltaMin = Math.abs(browserOffset - ipOffset);
      if (deltaMin >= 60) {
        proxyVpnPossible = true;
        riskPoints += 20;
        const hrs = (deltaMin / 60).toFixed(deltaMin % 60 === 0 ? 0 : 1);
        checks.push({
          id: 'tz-mismatch',
          category: 'Consistency',
          name: 'Timezone vs. IP Location',
          status: 'warn',
          badgeText: 'Mismatch (' + hrs + 'h)',
          detail: 'Browser timezone is ' + browserTz + ' vs. IP timezone ' + ipTz + ' (UTC offset delta: ' + deltaMin + ' min). Common with VPN/proxy usage or travel.'
        });
      } else {
        checks.push({
          id: 'tz-mismatch',
          category: 'Consistency',
          name: 'Timezone vs. IP Location',
          status: 'ok',
          badgeText: 'Matches',
          detail: 'Browser (' + browserTz + ') and IP (' + ipTz + ') share matching UTC offset.'
        });
      }
    }

    // 8. Tor Browser / RFP Client Heuristics
    const rfpSignals = evaluateTorBrowserHeuristics(browserData, hardwareData);
    if (rfpSignals.length >= 3) {
      torLikely = true;
      riskPoints += 40;
      checks.push({
        id: 'tor-client-heuristics',
        category: 'Tor',
        name: 'Tor Browser / RFP Heuristics',
        status: 'warn',
        badgeText: 'Likely Tor Browser',
        detail: rfpSignals.join(' · ')
      });
    } else if (rfpSignals.length >= 1) {
      checks.push({
        id: 'tor-client-heuristics',
        category: 'Tor',
        name: 'Tor Browser / RFP Heuristics',
        status: 'info',
        badgeText: 'Hardened / RFP Traits',
        detail: rfpSignals.join(' · ')
      });
    } else {
      checks.push({
        id: 'tor-client-heuristics',
        category: 'Tor',
        name: 'Tor Browser / RFP Heuristics',
        status: 'ok',
        badgeText: 'Not Detected',
        detail: 'No Tor Browser fingerprinting-resistance traits detected.'
      });
    }

    // 9. WebRTC Public IP Cross-Check (opt-in)
    if (!webrtcCandidates) {
      checks.push({
        id: 'webrtc-leak',
        category: 'Consistency',
        name: 'WebRTC Public IP Cross-Check',
        status: 'info',
        badgeText: 'Opt-in (Not Run)',
        detail: 'Click "Run WebRTC Leak Cross-Check" to compare STUN-discovered srflx IP(s) against your HTTP exit IP.'
      });
    } else {
      const srflxIps = Array.from(
        new Set(
          webrtcCandidates
            .filter((c) => c && c.type === 'srflx' && c.address && !c.isMdns)
            .map((c) => c.address)
        )
      );
      if (!srflxIps.length) {
        checks.push({
          id: 'webrtc-leak',
          category: 'Consistency',
          name: 'WebRTC Public IP Cross-Check',
          status: 'ok',
          badgeText: 'No srflx Exposed',
          detail: 'WebRTC exposed no unmasked public (srflx) IP address.'
        });
      } else {
        const knownLower = new Set(observedIps.map((o) => o.ip.toLowerCase()));
        const mismatches = srflxIps.filter((ip) => !knownLower.has(ip.toLowerCase()));
        if (mismatches.length && knownLower.size > 0) {
          proxyVpnLikely = true;
          riskPoints += 35;
          checks.push({
            id: 'webrtc-leak',
            category: 'Consistency',
            name: 'WebRTC Public IP Cross-Check',
            status: 'alert',
            badgeText: 'Possible Leak / Mismatch',
            detail: 'WebRTC srflx IP (' + mismatches.join(', ') + ') differs from HTTP exit IP(s) (' + observedIps.map((o) => o.ip).join(', ') + ').'
          });
        } else {
          checks.push({
            id: 'webrtc-leak',
            category: 'Consistency',
            name: 'WebRTC Public IP Cross-Check',
            status: 'ok',
            badgeText: 'Consistent',
            detail: 'WebRTC srflx IP (' + srflxIps.join(', ') + ') matches observed HTTP exit IP.'
          });
        }
      }
    }

    const riskScore = Math.min(100, Math.max(0, riskPoints));
    const riskLevel = riskScore >= 60 ? 'High' : riskScore >= 25 ? 'Moderate' : 'Low';

    let torStatus = 'not_detected';
    if (localOnly) torStatus = 'local_only';
    else if (torDetected) torStatus = 'detected';
    else if (torLikely) torStatus = 'likely';

    let proxyVpnStatus = 'not_detected';
    if (localOnly) proxyVpnStatus = 'local_only';
    else if (proxyVpnDetected || torDetected) proxyVpnStatus = 'detected';
    else if (proxyVpnLikely) proxyVpnStatus = 'likely';
    else if (proxyVpnPossible) proxyVpnStatus = 'possible';

    return {
      torStatus,
      proxyVpnStatus,
      datacenterStatus,
      warpStatus,
      riskScore,
      riskLevel,
      observedIps,
      torFeed: torList
        ? {
            status: torList.status,
            source: torList.source,
            listSize: torList.listSize,
            latencyMs: torList.latencyMs
          }
        : null,
      checks
    };
  }

  async function collectProxyAndTor(networkData, browserData, hardwareData, options) {
    const opts = options || {};
    const localOnly = Boolean(opts.localOnly);
    let torList = null;

    if (!localOnly && collectObservedIps(networkData).length > 0) {
      torList = await fetchTorExitList();
    }

    return evaluateProxyAndTorSync(networkData, browserData, hardwareData, {
      localOnly,
      torList,
      webrtcCandidates: opts.webrtcCandidates || null
    });
  }

  CI.Collectors.collectProxyAndTor = collectProxyAndTor;
  CI.Collectors.evaluateProxyAndTorSync = evaluateProxyAndTorSync;
})();
