(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  const { escapeHtml, formatBytes, formatMs, formatDuration } = CI.Utils;

  function badge(text, variant) {
    return '<span class="badge badge--' + (variant || 'neutral') + '">' + escapeHtml(text) + '</span>';
  }

  function boolBadge(val, trueLabel, falseLabel) {
    if (val === true) return badge(trueLabel || 'Yes', 'ok');
    if (val === false) return badge(falseLabel || 'No', 'bad');
    return badge('Unavailable', 'neutral');
  }

  function kvRow(label, valueHtml, copyValue) {
    const searchKey = escapeHtml(label + ' ' + String(copyValue !== undefined ? copyValue : valueHtml.replace(/<[^>]+>/g, ' ')));
    const copyBtn = copyValue !== undefined && copyValue !== null && String(copyValue).trim() !== ''
      ? '<button type="button" class="copy-mini" data-copy="' + escapeHtml(String(copyValue)) + '" title="Copy value" aria-label="Copy ' + escapeHtml(label) + '">Copy</button>'
      : '';
    return (
      '<tr class="kv-row" data-search="' + searchKey.toLowerCase() + '">' +
      '<th scope="row">' + escapeHtml(label) + '</th>' +
      '<td class="kv-val"><div class="kv-val-inner"><span class="mono">' + valueHtml + '</span>' + copyBtn + '</div></td>' +
      '</tr>'
    );
  }

  function kvTable(rows) {
    return '<div class="table-wrap"><table class="kv-table"><tbody>' + rows.join('') + '</tbody></table></div>';
  }

  function renderOverview(state) {
    const el = document.getElementById('overview-grid');
    if (!el) return;

    const ip = state.network.publicIp;
    let ipMain = 'Looking up…';
    let ipSub = 'Querying public IP providers';
    if (ip.status === 'ok') {
      ipMain = ip.ip;
      const locParts = [ip.city, ip.countryCode || ip.country].filter(Boolean);
      ipSub = (locParts.length ? locParts.join(', ') + ' · ' : '') + (ip.type || 'IP');
    } else if (ip.status === 'skipped') {
      ipMain = 'Local-Only';
      ipSub = 'External lookup disabled';
    } else if (ip.status === 'unavailable') {
      ipMain = 'Unavailable';
      ipSub = 'Offline or blocked';
    }

    const net = state.network.connection;
    const netMain = state.network.context.online ? (net.supported ? net.effectiveType.toUpperCase() : 'Online') : 'Offline';
    const netSub = net.supported
      ? (net.downlink !== null ? net.downlink + ' Mbps' : 'N/A') + ' · RTT ' + (net.rtt !== null ? net.rtt + ' ms' : 'N/A')
      : state.network.context.isSecureContext ? 'Secure context' : 'Non-secure context';

    const br = state.browser.parsed;
    const scr = state.hardware.screen;
    const comp = state.hardware.compute;
    const ab = state.abilities;

    let ptBadgeHtml = '';
    if (state.proxyTor) {
      const pt = state.proxyTor;
      if (pt.torStatus === 'detected') ptBadgeHtml = badge('Tor Exit', 'bad');
      else if (pt.torStatus === 'likely') ptBadgeHtml = badge('Likely Tor', 'warn');
      else if (pt.proxyVpnStatus === 'detected') ptBadgeHtml = badge('Proxy / VPN', 'bad');
      else if (pt.proxyVpnStatus === 'likely' || pt.proxyVpnStatus === 'possible') ptBadgeHtml = badge('Possible Proxy', 'warn');
      else if (pt.torStatus === 'local_only') ptBadgeHtml = badge('Local-Only', 'neutral');
      else ptBadgeHtml = badge('Direct / Low Risk', 'ok');
    } else if (ip.status === 'pending') {
      ptBadgeHtml = badge('Checking…', 'info');
    }

    el.innerHTML = [
      '<div class="kpi-card" data-search="public ip address location proxy vpn tor ' + escapeHtml(ipMain + ' ' + ipSub).toLowerCase() + '">' +
        '<div class="kpi-label">Public IP Address</div>' +
        '<div class="kpi-value mono">' + escapeHtml(ipMain) + '</div>' +
        '<div class="kpi-sub">' + escapeHtml(ipSub) + '</div>' +
        (ptBadgeHtml ? '<div class="kpi-pill-row">' + ptBadgeHtml + '</div>' : '') +
      '</div>',

      '<div class="kpi-card" data-search="network connection status ' + escapeHtml(netMain + ' ' + netSub).toLowerCase() + '">' +
        '<div class="kpi-label">Connection Status</div>' +
        '<div class="kpi-value">' +
          '<span class="dot ' + (state.network.context.online ? 'dot--ok' : 'dot--bad') + '"></span>' +
          escapeHtml(netMain) +
        '</div>' +
        '<div class="kpi-sub">' + escapeHtml(netSub) + '</div>' +
      '</div>',

      '<div class="kpi-card" data-search="browser engine platform os ' + escapeHtml(br.browserLabel + ' ' + br.osLabel).toLowerCase() + '">' +
        '<div class="kpi-label">Browser / OS</div>' +
        '<div class="kpi-value kpi-value--sm">' + escapeHtml(br.browserLabel) + '</div>' +
        '<div class="kpi-sub">' + escapeHtml(br.osLabel + ' · ' + br.engine) + '</div>' +
      '</div>',

      '<div class="kpi-card" data-search="device viewport screen dpr ' + escapeHtml(br.deviceClass + ' ' + scr.innerWidth + 'x' + scr.innerHeight).toLowerCase() + '">' +
        '<div class="kpi-label">Device &amp; Viewport</div>' +
        '<div class="kpi-value mono kpi-value--sm">' + escapeHtml(scr.innerWidth + '×' + scr.innerHeight) + '</div>' +
        '<div class="kpi-sub">' + escapeHtml(br.deviceClass + ' · ' + scr.devicePixelRatio + 'x DPR') + '</div>' +
      '</div>',

      '<div class="kpi-card" data-search="cpu cores memory hardware ' + escapeHtml((comp.hardwareConcurrency || '') + ' ' + (comp.deviceMemory || '')).toLowerCase() + '">' +
        '<div class="kpi-label">Compute Resources</div>' +
        '<div class="kpi-value mono kpi-value--sm">' + escapeHtml((comp.hardwareConcurrency || '?') + ' Cores') + '</div>' +
        '<div class="kpi-sub">' + escapeHtml(comp.deviceMemory !== null ? '~' + comp.deviceMemory + ' GB RAM (browser cap)' : 'RAM API unavailable') + '</div>' +
      '</div>',

      '<div class="kpi-card kpi-card--gauge" data-search="capability score abilities ' + ab.scorePercent + '% ' + ab.supportedCount + '/' + ab.totalCount + '">' +
        '<div class="gauge" style="--pct: ' + ab.scorePercent + ';">' +
          '<div class="gauge-inner"><span class="mono">' + ab.scorePercent + '%</span></div>' +
        '</div>' +
        '<div class="kpi-meta">' +
          '<div class="kpi-label">Capability Score</div>' +
          '<div class="kpi-value kpi-value--sm mono">' + ab.supportedCount + ' / ' + ab.totalCount + '</div>' +
          '<div class="kpi-sub">Web APIs supported</div>' +
        '</div>' +
      '</div>'
    ].join('');
  }

  function renderNetwork(state) {
    const el = document.getElementById('section-network-body');
    if (!el) return;

    const { context, connection, timing, publicIp } = state.network;

    let ipCardContent = '';
    if (publicIp.status === 'pending') {
      ipCardContent = '<div class="muted-note">Querying external IP &amp; geolocation services…</div>';
    } else if (publicIp.status === 'skipped') {
      ipCardContent = '<div class="muted-note">External IP lookup skipped because <strong>Local-Only Mode</strong> is enabled. Toggle it off in the header to query public IP, ASN, and geolocation.</div>';
    } else if (publicIp.status === 'unavailable') {
      ipCardContent =
        '<div class="muted-note muted-note--warn">Public IP lookup unavailable (offline, blocked by ad-blocker/firewall, or CORS restricted).</div>' +
        (publicIp.errorSummary ? '<p class="small-dim mono">' + escapeHtml(publicIp.errorSummary) + '</p>' : '');
    } else {
      const coords =
        publicIp.latitude !== null && publicIp.longitude !== null
          ? publicIp.latitude.toFixed(4) + ', ' + publicIp.longitude.toFixed(4)
          : 'N/A';
      const ipRows = [
        kvRow('Public IP', escapeHtml(publicIp.ip), publicIp.ip),
        kvRow('IP Version', badge(publicIp.type || 'Unknown', 'info'), publicIp.type),
        kvRow('Country', escapeHtml((publicIp.country || 'N/A') + (publicIp.countryCode ? ' (' + publicIp.countryCode + ')' : '')), publicIp.country),
        kvRow('Region / City', escapeHtml([publicIp.region, publicIp.city].filter(Boolean).join(' / ') || 'N/A'), [publicIp.region, publicIp.city].filter(Boolean).join(', ')),
        kvRow('Postal Code', escapeHtml(publicIp.postal || 'N/A'), publicIp.postal),
        kvRow('Coordinates (Approx.)', escapeHtml(coords), coords !== 'N/A' ? coords : null),
        kvRow('ASN', escapeHtml(publicIp.asn || 'N/A'), publicIp.asn),
        kvRow('ISP / Organization', escapeHtml(publicIp.isp || publicIp.org || 'N/A'), publicIp.isp || publicIp.org),
        kvRow('IP Timezone', escapeHtml(publicIp.timezone || 'N/A'), publicIp.timezone),
        kvRow('Primary / Merged Sources', escapeHtml(publicIp.provider + (publicIp.latencyMs !== null ? ' (' + publicIp.latencyMs + ' ms)' : '') + (publicIp.sources && publicIp.sources.length > 1 ? ' + ' + (publicIp.sources.length - 1) + ' more' : '')), publicIp.sources ? publicIp.sources.join(', ') : publicIp.provider)
      ];
      if (publicIp.edge) {
        const edgeSummary = [
          publicIp.edge.colo ? 'POP ' + publicIp.edge.colo : null,
          publicIp.edge.http || null,
          publicIp.edge.tls || null,
          publicIp.edge.warp ? 'WARP: ' + publicIp.edge.warp : null
        ].filter(Boolean).join(' · ');
        ipRows.push(kvRow('Cloudflare Edge', escapeHtml(edgeSummary || 'N/A'), edgeSummary));
      }
      ipCardContent = kvTable(ipRows);
    }

    const providers = state.network.providers || [];
    let providerRowsHtml = '';
    if (publicIp.status === 'skipped') {
      providerRowsHtml = '<tr><td colspan="6" class="small-dim">Disabled in Local-Only Mode.</td></tr>';
    } else if (!providers.length) {
      providerRowsHtml = '<tr><td colspan="6" class="small-dim">Querying IP intelligence providers…</td></tr>';
    } else {
      providerRowsHtml = providers.map((p) => {
        const ok = p.status === 'ok';
        const flags = [];
        if (p.risk) {
          if (p.risk.isTor === true) flags.push(badge('Tor', 'bad'));
          if (p.risk.isProxy === true) flags.push(badge('Proxy', 'bad'));
          if (p.risk.isVpn === true) flags.push(badge('VPN', 'bad'));
          if (p.risk.isDatacenter === true) flags.push(badge('DC/Host', 'warn'));
          if (p.risk.isMobile === true) flags.push(badge('Mobile', 'info'));
          if (!flags.length && (p.risk.isProxy === false || p.risk.isVpn === false || p.risk.isTor === false)) {
            flags.push(badge('Clean', 'ok'));
          }
          if (typeof p.risk.riskScore === 'number') {
            flags.push(badge('Score ' + p.risk.riskScore, p.risk.riskScore >= 60 ? 'bad' : p.risk.riskScore >= 25 ? 'warn' : 'ok'));
          }
        }
        if (p.edge && p.edge.warp) {
          const w = String(p.edge.warp).toLowerCase();
          flags.push(badge('WARP ' + p.edge.warp, w === 'on' || w === 'plus' ? 'warn' : 'neutral'));
        }
        if (p.edge && p.edge.colo) {
          flags.push(badge('POP ' + p.edge.colo, 'neutral'));
        }

        return (
          '<tr class="' + (ok ? 'provider-row--ok' : 'provider-row--err') + '" data-search="' + escapeHtml(p.name + ' ' + (p.ip || '') + ' ' + (p.locationLabel || '') + ' ' + (p.isp || '')).toLowerCase() + '">' +
            '<td><strong>' + escapeHtml(p.name) + '</strong></td>' +
            '<td class="mono">' + (ok ? escapeHtml(p.ip) + ' <span class="small-dim">' + escapeHtml(p.type || '') + '</span>' : badge(p.error || 'Failed', 'bad')) + '</td>' +
            '<td>' + escapeHtml(p.locationLabel || (p.countryCode || '—')) + '</td>' +
            '<td class="small-dim">' + escapeHtml([p.asn, p.isp || p.org].filter(Boolean).join(' ') || '—') + '</td>' +
            '<td><div class="risk-flags">' + (flags.length ? flags.join('') : '<span class="small-dim">—</span>') + '</div></td>' +
            '<td class="mono small-dim">' + escapeHtml(p.latencyMs !== null ? p.latencyMs + ' ms' : '—') + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    const ds = state.network.dualStack;
    let dualStackHtml = '';
    if (ds && ds.checked) {
      const dsRow = (entry) => {
        if (!entry) return '';
        return entry.status === 'ok'
          ? '<div class="mini-status"><span><strong>' + escapeHtml(entry.label) + '</strong></span><span class="mono">' + escapeHtml(entry.ip) + ' <span class="small-dim">(' + entry.latencyMs + ' ms)</span></span></div>'
          : '<div class="mini-status"><span><strong>' + escapeHtml(entry.label) + '</strong></span>' + badge(entry.error || 'Unavailable', 'neutral') + '</div>';
      };
      dualStackHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:10px;margin-top:12px;">' + dsRow(ds.ipv4) + dsRow(ds.ipv6) + '</div>';
    }

    const providerMatrixCard =
      '<div class="card">' +
        '<h3>' +
          '<span>Multi-Provider IP Comparison Matrix</span>' +
          '<div class="card-actions">' +
            '<button id="btn-query-all-ip" type="button" class="btn btn--primary"' + (publicIp.status === 'skipped' ? ' disabled' : '') + '>Query All Providers &amp; Dual-Stack</button>' +
          '</div>' +
        '</h3>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Provider</th><th>Exit IP</th><th>Location</th><th>ASN / ISP</th><th>Flags / Edge</th><th>Latency</th></tr></thead><tbody>' + providerRowsHtml + '</tbody></table></div>' +
        dualStackHtml +
      '</div>';

    const contextCard = kvTable([
      kvRow('Online State', boolBadge(context.online, 'Online', 'Offline'), String(context.online)),
      kvRow('Secure Context', boolBadge(context.isSecureContext, 'Secure (HTTPS / localhost)', 'Insecure'), String(context.isSecureContext)),
      kvRow('Cross-Origin Isolated', boolBadge(context.crossOriginIsolated, 'Isolated (COOP/COEP)', 'Not Isolated'), String(context.crossOriginIsolated)),
      kvRow('Protocol', escapeHtml(context.protocol) + ' <span class="small-dim">(' + escapeHtml(context.pageProtocolNote) + ')</span>', context.protocol),
      kvRow('Origin', escapeHtml(context.origin), context.origin),
      kvRow('Host / Port', escapeHtml(context.host + ' : ' + context.port), context.host),
      kvRow('Path', escapeHtml(context.pathname), context.pathname),
      kvRow('Referrer', escapeHtml(context.referrer), context.referrer),
      kvRow('Full URL', escapeHtml(context.href), context.href)
    ]);

    const netInfoCard = kvTable([
      kvRow('API Support', boolBadge(connection.supported, 'Supported', 'Unavailable (e.g. Firefox/Safari)'), String(connection.supported)),
      kvRow('Effective Type', escapeHtml(connection.effectiveType), connection.effectiveType),
      kvRow('Connection Type', escapeHtml(connection.type), connection.type),
      kvRow('Downlink Estimate', escapeHtml(connection.downlink !== null ? connection.downlink + ' Mbps' : 'N/A'), connection.downlink),
      kvRow('Max Downlink', escapeHtml(connection.downlinkMax !== null ? connection.downlinkMax + ' Mbps' : 'N/A'), connection.downlinkMax),
      kvRow('Estimated RTT', escapeHtml(connection.rtt !== null ? connection.rtt + ' ms' : 'N/A'), connection.rtt),
      kvRow('Save-Data Mode', boolBadge(connection.saveData, 'Enabled', 'Disabled'), String(connection.saveData))
    ]);

    let waterfallHtml = '<div class="muted-note">Navigation Timing API unavailable.</div>';
    if (timing.supported) {
      const total = Math.max(timing.totalDuration || 1, 1);
      const bars = timing.phases.map((p) => {
        const left = Math.min(100, Math.max(0, (p.start / total) * 100));
        const width = p.duration > 0 ? Math.max(1.5, Math.min(100 - left, (p.duration / total) * 100)) : 0;
        return (
          '<div class="wf-row" data-search="' + escapeHtml(p.label + ' ' + formatMs(p.duration)).toLowerCase() + '">' +
            '<span class="wf-label">' + escapeHtml(p.label) + '</span>' +
            '<div class="wf-track">' +
              (width > 0 ? '<div class="wf-bar" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;background:' + p.color + ';"></div>' : '') +
            '</div>' +
            '<span class="wf-val mono">' + escapeHtml(formatMs(p.duration)) + '</span>' +
          '</div>'
        );
      }).join('');

      waterfallHtml =
        '<div class="waterfall-meta">' +
          badge('Protocol: ' + timing.nextHopProtocol, 'info') +
          badge('Type: ' + timing.type, 'neutral') +
          badge('Redirects: ' + timing.redirectCount, 'neutral') +
          badge('Transfer: ' + formatBytes(timing.transferSize), 'neutral') +
          badge('Encoded: ' + formatBytes(timing.encodedBodySize), 'neutral') +
          badge('Decoded: ' + formatBytes(timing.decodedBodySize), 'neutral') +
          badge('Total: ' + formatMs(timing.loadComplete), 'ok') +
        '</div>' +
        '<div class="waterfall">' + bars + '</div>';
    }

    el.innerHTML =
      '<div class="grid-2">' +
        '<div class="card"><h3>Public IP, Geo &amp; ASN</h3>' + ipCardContent + '</div>' +
        '<div class="card"><h3>Network Information API</h3>' + netInfoCard + '</div>' +
      '</div>' +
      providerMatrixCard +
      '<div class="card"><h3>Origin &amp; Connection Context</h3>' + contextCard + '</div>' +
      '<div class="card"><h3>Navigation Timing Waterfall</h3>' + waterfallHtml + '</div>';
  }

  function renderProxyTor(state) {
    const el = document.getElementById('section-proxy-tor-body');
    if (!el) return;

    const pt = state.proxyTor;
    if (!pt) {
      el.innerHTML = '<div class="card"><div class="muted-note">Running proxy, VPN, and Tor exit-node checks…</div></div>';
      return;
    }

    const torMeta = {
      detected: { cls: 'bad', text: 'Tor Detected', sub: 'Matched exit node list or provider Tor flag' },
      likely: { cls: 'warn', text: 'Likely Tor Browser', sub: 'Multiple client-side RFP traits observed' },
      not_detected: { cls: 'ok', text: 'Not Detected', sub: pt.torFeed && pt.torFeed.status === 'ok' ? 'Checked ' + pt.torFeed.listSize + ' live exit nodes' : 'No Tor indicator triggered' },
      local_only: { cls: 'neutral', text: 'Skipped', sub: 'Local-Only Mode enabled' }
    }[pt.torStatus] || { cls: 'neutral', text: 'Unknown', sub: '' };

    const proxyMeta = {
      detected: { cls: 'bad', text: 'Proxy / VPN Detected', sub: 'Flagged by provider risk API or WARP' },
      likely: { cls: 'warn', text: 'Likely Proxy / VPN', sub: 'Split exit IP or WebRTC mismatch detected' },
      possible: { cls: 'warn', text: 'Possible Proxy / VPN', sub: 'Datacenter ASN or timezone offset mismatch' },
      not_detected: { cls: 'ok', text: 'Not Detected', sub: 'No proxy or VPN signals triggered' },
      local_only: { cls: 'neutral', text: 'Skipped', sub: 'Local-Only Mode enabled' }
    }[pt.proxyVpnStatus] || { cls: 'neutral', text: 'Unknown', sub: '' };

    const dcMeta = {
      yes: { cls: 'warn', text: 'Hosting / Datacenter', sub: 'Cloud, VPS, or VPN-associated ASN' },
      no: { cls: 'ok', text: 'Residential / ISP', sub: 'No datacenter indicator matched' },
      unknown: { cls: 'neutral', text: 'Unknown', sub: 'No ASN data available' }
    }[pt.datacenterStatus] || { cls: 'neutral', text: 'Unknown', sub: '' };

    const riskCls = pt.riskScore >= 60 ? 'bad' : pt.riskScore >= 25 ? 'warn' : 'ok';

    const verdictsHtml =
      '<div class="verdict-grid">' +
        '<div class="verdict-card verdict-card--' + torMeta.cls + '" data-search="tor usage verdict ' + escapeHtml(torMeta.text).toLowerCase() + '">' +
          '<div class="verdict-title">Tor Usage</div>' +
          '<div class="verdict-value">' + escapeHtml(torMeta.text) + '</div>' +
          '<div class="verdict-sub">' + escapeHtml(torMeta.sub) + '</div>' +
        '</div>' +
        '<div class="verdict-card verdict-card--' + proxyMeta.cls + '" data-search="proxy vpn usage verdict ' + escapeHtml(proxyMeta.text).toLowerCase() + '">' +
          '<div class="verdict-title">Proxy / VPN Usage</div>' +
          '<div class="verdict-value">' + escapeHtml(proxyMeta.text) + '</div>' +
          '<div class="verdict-sub">' + escapeHtml(proxyMeta.sub) + '</div>' +
        '</div>' +
        '<div class="verdict-card verdict-card--' + dcMeta.cls + '" data-search="datacenter hosting asn ' + escapeHtml(dcMeta.text).toLowerCase() + '">' +
          '<div class="verdict-title">Network Classification</div>' +
          '<div class="verdict-value">' + escapeHtml(dcMeta.text) + '</div>' +
          '<div class="verdict-sub">' + escapeHtml(dcMeta.sub) + '</div>' +
        '</div>' +
        '<div class="verdict-card verdict-card--' + riskCls + '" data-search="risk score consistency ' + pt.riskScore + ' ' + escapeHtml(pt.riskLevel).toLowerCase() + '">' +
          '<div class="verdict-title">Composite Risk Score</div>' +
          '<div class="verdict-value mono">' + pt.riskScore + ' / 100 · ' + escapeHtml(pt.riskLevel) + '</div>' +
          '<div class="verdict-sub">' + (pt.warpStatus === 'active' ? 'Cloudflare WARP active' : 'Aggregated from ' + pt.checks.length + ' signals') + '</div>' +
        '</div>' +
      '</div>';

    const statusToVariant = { alert: 'bad', warn: 'warn', ok: 'ok', info: 'info', unavailable: 'neutral' };
    const rowsHtml = pt.checks.map((c) => (
      '<tr data-search="' + escapeHtml(c.name + ' ' + c.category + ' ' + c.badgeText + ' ' + c.detail).toLowerCase() + '">' +
        '<td><strong>' + escapeHtml(c.name) + '</strong></td>' +
        '<td>' + badge(c.badgeText, statusToVariant[c.status] || 'neutral') + '</td>' +
        '<td><span class="small-dim">' + escapeHtml(c.category) + '</span></td>' +
        '<td class="wrap-anywhere">' + escapeHtml(c.detail) + '</td>' +
      '</tr>'
    )).join('');

    el.innerHTML =
      verdictsHtml +
      '<div class="card">' +
        '<h3>' +
          '<span>Detection Signals Breakdown</span>' +
          '<div class="card-actions">' +
            '<button id="btn-proxy-webrtc" type="button" class="btn btn--primary">Run WebRTC Leak Cross-Check</button>' +
            '<button id="btn-rerun-proxy-tor" type="button" class="btn"' + (state.ui.localOnly ? ' disabled' : '') + '>Re-run Checks</button>' +
          '</div>' +
        '</h3>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Check</th><th>Result</th><th>Category</th><th>Evidence / Details</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '</div>';
  }

  function renderBrowser(state) {
    const el = document.getElementById('section-browser-body');
    if (!el) return;
    const { userAgent, parsed, clientHints, identity } = state.browser;

    const parsedCard = kvTable([
      kvRow('Browser', escapeHtml(parsed.browserLabel), parsed.browserLabel),
      kvRow('Rendering Engine', escapeHtml(parsed.engine), parsed.engine),
      kvRow('Operating System', escapeHtml(parsed.osLabel), parsed.osLabel),
      kvRow('Device Class', escapeHtml(parsed.deviceClass), parsed.deviceClass),
      kvRow('Raw User-Agent', '<span class="wrap-anywhere">' + escapeHtml(userAgent) + '</span>', userAgent)
    ]);

    const hintsRows = [
      kvRow('UA-CH API', boolBadge(clientHints.supported, 'Supported', 'Unavailable'), String(clientHints.supported))
    ];
    if (clientHints.supported) {
      hintsRows.push(kvRow('Mobile Hint', boolBadge(clientHints.mobile, 'True', 'False'), String(clientHints.mobile)));
      hintsRows.push(kvRow('Platform Hint', escapeHtml(clientHints.platform || 'N/A'), clientHints.platform));
      hintsRows.push(kvRow('Brands', escapeHtml(clientHints.brands.join(', ') || 'N/A'), clientHints.brands.join(', ')));
      if (clientHints.highEntropy) {
        const he = clientHints.highEntropy;
        hintsRows.push(kvRow('Architecture / Bitness', escapeHtml(he.architecture + ' (' + he.bitness + '-bit)'), he.architecture + ' ' + he.bitness));
        hintsRows.push(kvRow('Platform Version', escapeHtml(he.platformVersion), he.platformVersion));
        hintsRows.push(kvRow('UA Full Version', escapeHtml(he.uaFullVersion), he.uaFullVersion));
        hintsRows.push(kvRow('Model', escapeHtml(he.model), he.model));
        hintsRows.push(kvRow('WoW64', boolBadge(he.wow64, 'Yes', 'No'), String(he.wow64)));
        if (he.formFactors && he.formFactors.length) {
          hintsRows.push(kvRow('Form Factors', escapeHtml(he.formFactors.join(', ')), he.formFactors.join(', ')));
        }
      }
    }

    const identityCard = kvTable([
      kvRow('Vendor', escapeHtml(identity.vendor), identity.vendor),
      kvRow('Navigator Platform', escapeHtml(identity.platform), identity.platform),
      kvRow('Primary Language', escapeHtml(identity.language), identity.language),
      kvRow('Preferred Languages', escapeHtml(identity.languages.join(', ') || 'N/A'), identity.languages.join(', ')),
      kvRow('Cookies Enabled', boolBadge(identity.cookieEnabled, 'Enabled', 'Disabled'), String(identity.cookieEnabled)),
      kvRow('Do Not Track (DNT)', escapeHtml(identity.doNotTrack), identity.doNotTrack),
      kvRow('Global Privacy Control', escapeHtml(identity.globalPrivacyControl), identity.globalPrivacyControl),
      kvRow('PDF Viewer Built-in', boolBadge(identity.pdfViewerEnabled, 'Enabled', 'Disabled'), String(identity.pdfViewerEnabled)),
      kvRow('Automation (webdriver)', identity.webdriver ? badge('Detected (true)', 'warn') : badge('Not detected (false)', 'ok'), String(identity.webdriver)),
      kvRow('Max Touch Points', escapeHtml(identity.maxTouchPoints), identity.maxTouchPoints),
      kvRow('Session History Length', escapeHtml(identity.historyLength), identity.historyLength),
      kvRow('Visibility State', badge(identity.visibilityState, identity.visibilityState === 'visible' ? 'ok' : 'neutral'), identity.visibilityState)
    ]);

    el.innerHTML =
      '<div class="card"><h3>User-Agent &amp; Parsed Identity</h3>' + parsedCard + '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h3>User-Agent Client Hints</h3>' + kvTable(hintsRows) + '</div>' +
        '<div class="card"><h3>Navigator &amp; Privacy Signals</h3>' + identityCard + '</div>' +
      '</div>';
  }

  function renderLocale(state) {
    const el = document.getElementById('section-locale-body');
    if (!el) return;
    const loc = state.browser.locale;
    el.innerHTML =
      '<div class="card">' +
      '<div class="live-clock-row">' +
        '<span class="kpi-label">Live Local Time</span>' +
        '<span id="live-local-clock" class="mono live-clock">' + escapeHtml(new Date().toLocaleTimeString()) + '</span>' +
      '</div>' +
      kvTable([
        kvRow('IANA Timezone', escapeHtml(loc.timezone), loc.timezone),
        kvRow('UTC Offset', escapeHtml(loc.utcOffsetFormatted + ' (' + loc.utcOffsetMinutes + ' min)'), loc.utcOffsetFormatted),
        kvRow('DST Observed / Active', escapeHtml((loc.observesDst ? 'Observed' : 'Not observed') + ' / ' + (loc.dstActive ? 'Active now' : 'Inactive')), String(loc.dstActive)),
        kvRow('Resolved Locale', escapeHtml(loc.locale), loc.locale),
        kvRow('Calendar System', escapeHtml(loc.calendar), loc.calendar),
        kvRow('Numbering System', escapeHtml(loc.numberingSystem), loc.numberingSystem),
        kvRow('Hour Cycle', escapeHtml(loc.hourCycle), loc.hourCycle),
        kvRow('Snapshot ISO Timestamp', escapeHtml(loc.localTimeIso), loc.localTimeIso)
      ]) +
      '</div>';
  }

  function renderHardware(state) {
    const el = document.getElementById('section-hardware-body');
    if (!el) return;
    const { compute, screen: scr, mediaFeatures: mf, webgl, webgpu, battery } = state.hardware;

    const computeScreenCard = kvTable([
      kvRow('Logical CPU Cores', escapeHtml(compute.hardwareConcurrency !== null ? compute.hardwareConcurrency : 'N/A'), compute.hardwareConcurrency),
      kvRow('Device Memory (RAM)', escapeHtml(compute.deviceMemory !== null ? '~' + compute.deviceMemory + ' GB (capped by browser)' : 'Unavailable'), compute.deviceMemory),
      kvRow('Screen Resolution', escapeHtml(scr.width + ' × ' + scr.height + ' px'), scr.width + 'x' + scr.height),
      kvRow('Available Work Area', escapeHtml(scr.availWidth + ' × ' + scr.availHeight + ' px'), scr.availWidth + 'x' + scr.availHeight),
      kvRow('Viewport (Inner)', escapeHtml(scr.innerWidth + ' × ' + scr.innerHeight + ' px'), scr.innerWidth + 'x' + scr.innerHeight),
      kvRow('Window (Outer)', escapeHtml(scr.outerWidth + ' × ' + scr.outerHeight + ' px'), scr.outerWidth + 'x' + scr.outerHeight),
      kvRow('Device Pixel Ratio', escapeHtml(scr.devicePixelRatio + 'x'), scr.devicePixelRatio),
      kvRow('Color / Pixel Depth', escapeHtml(scr.colorDepth + '-bit / ' + scr.pixelDepth + '-bit'), scr.colorDepth),
      kvRow('Orientation', escapeHtml(scr.orientationType + (scr.orientationAngle !== null ? ' (' + scr.orientationAngle + '°)' : '')), scr.orientationType),
      kvRow('Multi-Screen Extended', boolBadge(scr.isExtended, 'Yes', 'No'), String(scr.isExtended))
    ]);

    const mediaFeaturesCard = kvTable([
      kvRow('Color Scheme Preference', escapeHtml(mf.colorScheme), mf.colorScheme),
      kvRow('Reduced Motion', escapeHtml(mf.reducedMotion), mf.reducedMotion),
      kvRow('Contrast Preference', escapeHtml(mf.contrast), mf.contrast),
      kvRow('Forced Colors', escapeHtml(mf.forcedColors), mf.forcedColors),
      kvRow('Inverted Colors', escapeHtml(mf.invertedColors), mf.invertedColors),
      kvRow('Color Gamut', escapeHtml(mf.colorGamut), mf.colorGamut),
      kvRow('Dynamic Range', escapeHtml(mf.dynamicRange), mf.dynamicRange),
      kvRow('Primary Pointer', escapeHtml(mf.pointer), mf.pointer),
      kvRow('Any Pointer', escapeHtml(mf.anyPointer), mf.anyPointer),
      kvRow('Hover Capability', escapeHtml(mf.hover), mf.hover),
      kvRow('Any Hover', escapeHtml(mf.anyHover), mf.anyHover)
    ]);

    let batteryHtml = '<div class="muted-note">Battery Status API is unavailable in this browser (removed in Firefox/Safari for privacy).</div>';
    if (battery.supported && typeof battery.levelPercent === 'number') {
      batteryHtml = kvTable([
        kvRow('Charging', boolBadge(battery.charging, 'Charging', 'On Battery'), String(battery.charging)),
        kvRow('Level', '<div class="progress-inline"><div class="progress-track"><div class="progress-fill" style="width:' + battery.levelPercent + '%"></div></div><span>' + battery.levelPercent + '%</span></div>', battery.levelPercent + '%'),
        kvRow('Time to Full', escapeHtml(battery.charging ? formatDuration(battery.chargingTime) : 'N/A'), null),
        kvRow('Time Remaining', escapeHtml(!battery.charging ? formatDuration(battery.dischargingTime) : 'N/A'), null)
      ]);
    }

    let webglHtml = '<div class="muted-note">WebGL is unavailable or disabled.</div>';
    if (webgl.supported) {
      const extChips = (webgl.extensions || [])
        .map((ext) => '<span class="chip mono" data-search="' + escapeHtml(ext).toLowerCase() + '">' + escapeHtml(ext) + '</span>')
        .join('');
      webglHtml =
        kvTable([
          kvRow('Context Version', badge(webgl.contextType, 'ok'), webgl.contextType),
          kvRow('Unmasked Vendor', escapeHtml(webgl.unmaskedVendor), webgl.unmaskedVendor),
          kvRow('Unmasked Renderer', '<span class="wrap-anywhere">' + escapeHtml(webgl.unmaskedRenderer) + '</span>', webgl.unmaskedRenderer),
          kvRow('Masked Vendor / Renderer', escapeHtml(webgl.vendor + ' / ' + webgl.renderer), webgl.renderer),
          kvRow('GL Version', escapeHtml(webgl.version), webgl.version),
          kvRow('GLSL Version', escapeHtml(webgl.shadingLanguageVersion), webgl.shadingLanguageVersion),
          kvRow('Max Texture Size', escapeHtml(webgl.maxTextureSize), webgl.maxTextureSize),
          kvRow('Max Viewport Dims', escapeHtml(webgl.maxViewportDims ? webgl.maxViewportDims.join(' × ') : 'N/A'), webgl.maxViewportDims ? webgl.maxViewportDims.join('x') : null),
          kvRow('Max Vertex Attribs', escapeHtml(webgl.maxVertexAttribs), webgl.maxVertexAttribs),
          kvRow('Antialiasing', boolBadge(webgl.antialias, 'Enabled', 'Disabled'), String(webgl.antialias))
        ]) +
        '<details class="details-block"><summary>WebGL Extensions (' + webgl.extensionsCount + ')</summary><div class="chip-grid">' + extChips + '</div></details>';
    }

    let webgpuHtml = '<div class="muted-note">WebGPU API is not supported in this browser.</div>';
    if (webgpu.supported && webgpu.adapterAvailable === null) {
      webgpuHtml = '<div class="muted-note">Requesting WebGPU adapter…</div>';
    } else if (webgpu.supported && webgpu.adapterAvailable === false) {
      webgpuHtml = '<div class="muted-note muted-note--warn">WebGPU API present, but no GPU adapter could be acquired.</div>';
    } else if (webgpu.supported && webgpu.adapterAvailable) {
      const fChips = (webgpu.features || [])
        .map((f) => '<span class="chip mono">' + escapeHtml(f) + '</span>')
        .join('');
      webgpuHtml =
        kvTable([
          kvRow('Adapter Status', badge('Available', 'ok'), 'Available'),
          kvRow('Vendor / Architecture', escapeHtml(webgpu.vendor + ' / ' + webgpu.architecture), webgpu.vendor),
          kvRow('Device', escapeHtml(webgpu.device), webgpu.device),
          kvRow('Description', escapeHtml(webgpu.description), webgpu.description),
          kvRow('Max Texture 2D', escapeHtml(webgpu.limits ? webgpu.limits.maxTextureDimension2D : 'N/A'), webgpu.limits ? webgpu.limits.maxTextureDimension2D : null),
          kvRow('Max Buffer Size', escapeHtml(webgpu.limits ? formatBytes(webgpu.limits.maxBufferSize) : 'N/A'), webgpu.limits ? webgpu.limits.maxBufferSize : null),
          kvRow('Max Compute Workgroups', escapeHtml(webgpu.limits ? webgpu.limits.maxComputeWorkgroupsPerDimension : 'N/A'), null)
        ]) +
        (fChips ? '<details class="details-block"><summary>WebGPU Features (' + webgpu.featuresCount + ')</summary><div class="chip-grid">' + fChips + '</div></details>' : '');
    }

    el.innerHTML =
      '<div class="grid-2">' +
        '<div class="card"><h3>Compute, Screen &amp; Viewport</h3>' + computeScreenCard + '</div>' +
        '<div class="card"><h3>CSS Media Preferences &amp; Input</h3>' + mediaFeaturesCard + '</div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h3>WebGL / GPU Telemetry</h3>' + webglHtml + '</div>' +
        '<div class="stack">' +
          '<div class="card"><h3>WebGPU Adapter</h3>' + webgpuHtml + '</div>' +
          '<div class="card"><h3>Battery Status</h3>' + batteryHtml + '</div>' +
        '</div>' +
      '</div>';
  }

  function formatCanPlay(val) {
    if (val === 'probably') return badge('probably', 'ok');
    if (val === 'maybe') return badge('maybe', 'warn');
    if (val === 'no') return badge('no', 'bad');
    return badge(val || 'N/A', 'neutral');
  }

  function renderMedia(state) {
    const el = document.getElementById('section-media-body');
    if (!el) return;
    if (!state.media) {
      el.innerHTML = '<div class="card"><div class="muted-note">Probing codecs, image formats, and media devices…</div></div>';
      return;
    }

    const { codecs, images, devices, audio, speech } = state.media;

    const videoRows = codecs.video.map((c) => {
      const dec = c.decodingInfo;
      return (
        '<tr data-search="' + escapeHtml(c.name + ' ' + c.mime).toLowerCase() + '">' +
          '<td><strong>' + escapeHtml(c.name) + '</strong><div class="small-dim mono">' + escapeHtml(c.mime) + '</div></td>' +
          '<td>' + formatCanPlay(c.canPlayType) + '</td>' +
          '<td>' + boolBadge(c.mse, 'Yes', 'No') + '</td>' +
          '<td>' + (dec ? boolBadge(dec.supported, 'Yes', 'No') : badge('N/A', 'neutral')) + '</td>' +
          '<td>' + (dec && dec.supported ? (dec.smooth ? badge('Smooth', 'ok') : badge('No', 'warn')) + ' ' + (dec.powerEfficient ? badge('HW/Eff', 'info') : '') : '<span class="small-dim">—</span>') + '</td>' +
        '</tr>'
      );
    }).join('');

    const audioRows = codecs.audio.map((c) => (
      '<tr data-search="' + escapeHtml(c.name + ' ' + c.mime).toLowerCase() + '">' +
        '<td><strong>' + escapeHtml(c.name) + '</strong><div class="small-dim mono">' + escapeHtml(c.mime) + '</div></td>' +
        '<td>' + formatCanPlay(c.canPlayType) + '</td>' +
        '<td>' + boolBadge(c.mse, 'Yes', 'No') + '</td>' +
      '</tr>'
    )).join('');

    const imgChips = images
      .map((img) => '<div class="mini-status" data-search="' + escapeHtml(img.name).toLowerCase() + '"><span>' + escapeHtml(img.name) + '</span>' + boolBadge(img.supported, 'Supported', 'No') + '</div>')
      .join('');

    let devHtml = '<div class="muted-note">enumerateDevices() unavailable in this context.</div>';
    if (devices.supported) {
      const summaryRow =
        '<div class="waterfall-meta">' +
          badge('Microphones: ' + devices.counts.audioinput, 'info') +
          badge('Cameras: ' + devices.counts.videoinput, 'info') +
          badge('Speakers: ' + devices.counts.audiooutput, 'info') +
          (devices.labelsVisible ? badge('Labels unlocked', 'ok') : badge('Labels masked', 'warn')) +
        '</div>';
      const rows = devices.devices.map((d) => (
        '<tr data-search="' + escapeHtml(d.kind + ' ' + d.label).toLowerCase() + '">' +
          '<td>' + badge(d.kind, 'neutral') + '</td>' +
          '<td>' + escapeHtml(d.label) + '</td>' +
          '<td class="mono small-dim">' + escapeHtml(d.deviceId) + '</td>' +
        '</tr>'
      )).join('');
      devHtml = summaryRow + (rows ? '<div class="table-wrap"><table class="data-table"><thead><tr><th>Kind</th><th>Label</th><th>ID</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<div class="muted-note">No media devices reported.</div>');
    }

    const audioSpeechCard = kvTable([
      kvRow('Web Audio API', boolBadge(audio.supported, 'Supported', 'Unavailable'), String(audio.supported)),
      kvRow('Sample Rate', escapeHtml(audio.sampleRate ? audio.sampleRate + ' Hz' : 'N/A'), audio.sampleRate),
      kvRow('Max Channels', escapeHtml(audio.maxChannelCount !== undefined && audio.maxChannelCount !== null ? audio.maxChannelCount : 'N/A'), audio.maxChannelCount),
      kvRow('Base / Output Latency', escapeHtml((audio.baseLatency !== null && audio.baseLatency !== undefined ? audio.baseLatency + ' ms' : 'N/A') + ' / ' + (audio.outputLatency !== null && audio.outputLatency !== undefined ? audio.outputLatency + ' ms' : 'N/A')), null),
      kvRow('Speech Synthesis', boolBadge(speech.synthesisSupported, speech.voicesCount + ' voice(s)', 'Unavailable'), String(speech.synthesisSupported)),
      kvRow('Speech Recognition', boolBadge(speech.recognitionSupported, 'Supported', 'Unavailable'), String(speech.recognitionSupported))
    ]);

    el.innerHTML =
      '<div class="card"><h3>Video Codec Support Matrix</h3>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr><th>Codec / MIME</th><th>canPlayType</th><th>MSE</th><th>MediaCaps</th><th>Smooth / Eff.</th></tr></thead><tbody>' + videoRows + '</tbody></table></div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h3>Audio Codecs</h3>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Codec / MIME</th><th>canPlayType</th><th>MSE</th></tr></thead><tbody>' + audioRows + '</tbody></table></div>' +
        '</div>' +
        '<div class="stack">' +
          '<div class="card"><h3>Image Format Decoding</h3><div class="mini-grid">' + imgChips + '</div></div>' +
          '<div class="card"><h3>Web Audio &amp; Speech</h3>' + audioSpeechCard + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card"><h3>Media Input / Output Devices</h3>' + devHtml + '</div>';
  }

  function renderStorage(state) {
    const el = document.getElementById('section-storage-body');
    if (!el) return;
    if (!state.storage) {
      el.innerHTML = '<div class="card"><div class="muted-note">Checking storage APIs and quota…</div></div>';
      return;
    }

    const { estimate, persisted, apis } = state.storage;
    const quotaHtml = estimate.supported
      ? kvTable([
          kvRow('Estimated Quota', escapeHtml(formatBytes(estimate.quota)), estimate.quota),
          kvRow('Current Usage', escapeHtml(formatBytes(estimate.usage)), estimate.usage),
          kvRow('Utilization', '<div class="progress-inline"><div class="progress-track"><div class="progress-fill" style="width:' + Math.min(100, Math.max(estimate.percent > 0 ? 1 : 0, estimate.percent)) + '%"></div></div><span>' + estimate.percent + '%</span></div>', estimate.percent + '%'),
          kvRow('Persistent Storage', boolBadge(persisted, 'Granted', 'Not Persistent'), String(persisted))
        ])
      : '<div class="muted-note">StorageManager.estimate() is unavailable in this context (e.g. file:// or restricted iframe).</div>';

    const apiRows = apis.map((a) => (
      '<div class="mini-status" data-search="' + escapeHtml(a.name + ' ' + a.detail).toLowerCase() + '">' +
        '<div><strong>' + escapeHtml(a.name) + '</strong><div class="small-dim">' + escapeHtml(a.detail) + '</div></div>' +
        boolBadge(a.available, 'Available', 'No') +
      '</div>'
    )).join('');

    el.innerHTML =
      '<div class="card"><h3>Origin Storage Quota</h3>' + quotaHtml + '</div>' +
      '<div class="card"><h3>Storage &amp; Background Context APIs</h3><div class="mini-grid mini-grid--2">' + apiRows + '</div></div>';
  }

  function renderPermissions(state) {
    const el = document.getElementById('section-permissions-body');
    if (!el) return;
    if (!state.storage) {
      el.innerHTML = '<div class="card"><div class="muted-note">Querying Permissions API…</div></div>';
      return;
    }

    const { permissions, permissionCounts } = state.storage;
    const summary =
      '<div class="waterfall-meta">' +
        badge('Granted: ' + (permissionCounts.granted || 0), 'ok') +
        badge('Prompt: ' + (permissionCounts.prompt || 0), 'warn') +
        badge('Denied: ' + (permissionCounts.denied || 0), 'bad') +
        badge('Unsupported: ' + (permissionCounts.unsupported || 0), 'neutral') +
      '</div>';

    const chips = permissions.map((p) => {
      const variant = p.state === 'granted' ? 'ok' : p.state === 'prompt' ? 'warn' : p.state === 'denied' ? 'bad' : 'neutral';
      return (
        '<div class="perm-card" data-search="' + escapeHtml(p.label + ' ' + p.name + ' ' + p.state).toLowerCase() + '">' +
          '<div><strong>' + escapeHtml(p.label) + '</strong><div class="small-dim mono">' + escapeHtml(p.name) + '</div></div>' +
          badge(p.state, variant) +
        '</div>'
      );
    }).join('');

    el.innerHTML = '<div class="card">' + summary + '<div class="perm-grid">' + chips + '</div></div>';
  }

  function renderAbilities(state) {
    const el = document.getElementById('section-abilities-body');
    if (!el) return;

    const ab = state.abilities;
    const filter = state.ui.abilitiesStatus || 'all';
    const catFilter = state.ui.abilitiesCategory || 'all';

    const statusButtons = [
      ['all', 'All (' + ab.totalCount + ')'],
      ['supported', 'Supported (' + ab.supportedCount + ')'],
      ['unsupported', 'Unsupported (' + (ab.totalCount - ab.supportedCount) + ')']
    ].map(([key, label]) => (
      '<button type="button" class="pill' + (filter === key ? ' pill--active' : '') + '" data-ability-status="' + key + '">' + escapeHtml(label) + '</button>'
    )).join('');

    const catButtons = [
      '<button type="button" class="pill' + (catFilter === 'all' ? ' pill--active' : '') + '" data-ability-cat="all">All Categories</button>'
    ].concat(
      ab.categories.map((c) => (
        '<button type="button" class="pill' + (catFilter === c.name ? ' pill--active' : '') + '" data-ability-cat="' + escapeHtml(c.name) + '">' +
          escapeHtml(c.name) + ' <span class="pill-count">' + c.supported + '/' + c.total + '</span>' +
        '</button>'
      ))
    ).join('');

    const filtered = ab.items.filter((item) => {
      if (filter === 'supported' && !item.supported) return false;
      if (filter === 'unsupported' && item.supported) return false;
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      return true;
    });

    const cards = filtered.map((item) => (
      '<div class="ability-card ' + (item.supported ? 'ability-card--ok' : 'ability-card--off') + '" data-search="' + escapeHtml(item.name + ' ' + item.desc + ' ' + item.category + ' ' + (item.supported ? 'supported' : 'unsupported')).toLowerCase() + '">' +
        '<div class="ability-top">' +
          '<strong>' + escapeHtml(item.name) + '</strong>' +
          badge(item.supported ? 'Supported' : 'No', item.supported ? 'ok' : 'bad') +
        '</div>' +
        '<div class="ability-desc">' + escapeHtml(item.desc) + '</div>' +
        '<div class="ability-cat">' + escapeHtml(item.category) + '</div>' +
      '</div>'
    )).join('');

    el.innerHTML =
      '<div class="card">' +
        '<div class="filter-bar">' +
          '<div class="pill-group">' + statusButtons + '</div>' +
        '</div>' +
        '<div class="filter-bar">' +
          '<div class="pill-group">' + catButtons + '</div>' +
        '</div>' +
        '<div class="ability-grid">' + (cards || '<div class="muted-note">No abilities match the selected filters.</div>') + '</div>' +
      '</div>';
  }

  function renderFingerprint(state) {
    const el = document.getElementById('section-fingerprint-body');
    if (!el) return;
    if (!state.fingerprint) {
      el.innerHTML = '<div class="card"><div class="muted-note">Computing Canvas, WebGL, Audio, and Font signatures…</div></div>';
      return;
    }

    const fp = state.fingerprint;
    const previewHtml = fp.canvas.dataUrl
      ? '<div class="fp-preview"><img src="' + fp.canvas.dataUrl + '" alt="Canvas rendering signature preview" width="280" height="68" /><span class="small-dim mono">' + escapeHtml(formatBytes(fp.canvas.byteLength)) + ' PNG data</span></div>'
      : '';

    const fontChips = fp.fonts.detected
      .map((f) => '<span class="chip" style="font-family:\'' + escapeHtml(f) + '\', sans-serif;" data-search="' + escapeHtml(f).toLowerCase() + '">' + escapeHtml(f) + '</span>')
      .join('');

    el.innerHTML =
      '<div class="card">' +
        '<div class="callout">' +
          '<strong>Educational Privacy Preview:</strong> Everything below is computed 100% locally in your browser and never transmitted. Websites combine subtle rendering and hardware traits like these to distinguish browsers even without cookies.' +
        '</div>' +
        kvTable([
          kvRow('Hash Algorithm', badge(fp.algorithm, 'info'), fp.algorithm),
          kvRow('Combined Session Signature', '<span class="wrap-anywhere highlight-hash">' + escapeHtml(fp.combinedHash) + '</span>', fp.combinedHash),
          kvRow('Canvas 2D Hash', '<span class="wrap-anywhere">' + escapeHtml(fp.canvas.hash) + '</span>', fp.canvas.hash),
          kvRow('WebGL Parameters Hash', '<span class="wrap-anywhere">' + escapeHtml(fp.webgl.hash) + '</span>', fp.webgl.hash),
          kvRow('OfflineAudioContext Hash', '<span class="wrap-anywhere">' + escapeHtml(fp.audio.hash) + '</span>', fp.audio.hash),
          kvRow('Detected Fonts Hash', '<span class="wrap-anywhere">' + escapeHtml(fp.fonts.hash) + '</span>', fp.fonts.hash)
        ]) +
        previewHtml +
        '<details class="details-block" open><summary>Detected Baseline Fonts (' + fp.fonts.detectedCount + ' of ' + fp.fonts.checkedCount + ' probed)</summary>' +
          '<div class="chip-grid">' + (fontChips || '<span class="small-dim">None detected above baseline delta.</span>') + '</div>' +
        '</details>' +
      '</div>';
  }

  function renderRawJson(state) {
    const el = document.getElementById('raw-json-pre');
    if (!el) return;
    el.textContent = JSON.stringify(buildExportObject(state), null, 2);
  }

  function buildExportObject(state) {
    // Strip large base64 canvas image data URL for clean export
    const fpCopy = state.fingerprint
      ? Object.assign({}, state.fingerprint, {
          canvas: Object.assign({}, state.fingerprint.canvas, { dataUrl: state.fingerprint.canvas.dataUrl ? '[omitted data URL]' : null })
        })
      : null;

    return {
      generatedAt: new Date().toISOString(),
      localOnlyMode: state.ui.localOnly,
      network: state.network,
      proxyTor: state.proxyTor,
      browser: state.browser,
      hardware: state.hardware,
      media: state.media,
      storage: state.storage,
      abilities: {
        supportedCount: state.abilities.supportedCount,
        totalCount: state.abilities.totalCount,
        scorePercent: state.abilities.scorePercent,
        categories: state.abilities.categories,
        items: state.abilities.items
      },
      fingerprint: fpCopy
    };
  }

  function buildMarkdownReport(state) {
    const lines = [];
    const ip = state.network.publicIp;
    lines.push('# Incoming Connection Inspection Report');
    lines.push('');
    lines.push('- **Generated At:** ' + new Date().toISOString());
    lines.push('- **Local-Only Mode:** ' + (state.ui.localOnly ? 'Enabled' : 'Disabled'));
    lines.push('- **Capability Score:** ' + state.abilities.scorePercent + '% (' + state.abilities.supportedCount + '/' + state.abilities.totalCount + ' APIs)');
    lines.push('');
    lines.push('## Network & Origin');
    lines.push('- **Public IP:** ' + (ip.status === 'ok' ? ip.ip + ' (' + (ip.type || 'IP') + ')' : ip.status));
    if (ip.status === 'ok') {
      lines.push('- **Location:** ' + ([ip.city, ip.region, ip.country].filter(Boolean).join(', ') || 'N/A'));
      lines.push('- **ASN / ISP:** ' + ([ip.asn, ip.isp || ip.org].filter(Boolean).join(' ') || 'N/A'));
    }
    lines.push('- **Online:** ' + state.network.context.online);
    lines.push('- **Secure Context:** ' + state.network.context.isSecureContext);
    lines.push('- **Origin:** ' + state.network.context.origin);
    lines.push('- **Effective Connection:** ' + state.network.connection.effectiveType);
    if (state.network.providers && state.network.providers.length) {
      lines.push('');
      lines.push('## IP Providers');
      for (const p of state.network.providers) {
        lines.push('- **' + p.name + ':** ' + (p.status === 'ok' ? p.ip + (p.locationLabel ? ' (' + p.locationLabel + ')' : '') + ' — ' + p.latencyMs + ' ms' : 'Error (' + (p.error || 'failed') + ')'));
      }
    }
    if (state.proxyTor) {
      lines.push('');
      lines.push('## Proxy & Tor Detection');
      lines.push('- **Tor Status:** ' + state.proxyTor.torStatus);
      lines.push('- **Proxy / VPN Status:** ' + state.proxyTor.proxyVpnStatus);
      lines.push('- **Datacenter ASN:** ' + state.proxyTor.datacenterStatus);
      lines.push('- **Risk Score:** ' + state.proxyTor.riskScore + '/100 (' + state.proxyTor.riskLevel + ')');
    }
    lines.push('');
    lines.push('## Browser & Locale');
    lines.push('- **Browser:** ' + state.browser.parsed.browserLabel + ' (' + state.browser.parsed.engine + ')');
    lines.push('- **OS / Device:** ' + state.browser.parsed.osLabel + ' / ' + state.browser.parsed.deviceClass);
    lines.push('- **Language:** ' + state.browser.identity.language);
    lines.push('- **Timezone:** ' + state.browser.locale.timezone + ' (' + state.browser.locale.utcOffsetFormatted + ')');
    lines.push('- **User-Agent:** `' + state.browser.userAgent + '`');
    lines.push('');
    lines.push('## Hardware & Display');
    lines.push('- **CPU Cores:** ' + (state.hardware.compute.hardwareConcurrency || 'N/A'));
    lines.push('- **Device Memory:** ' + (state.hardware.compute.deviceMemory !== null ? '~' + state.hardware.compute.deviceMemory + ' GB' : 'N/A'));
    lines.push('- **Screen:** ' + state.hardware.screen.width + '×' + state.hardware.screen.height + ' @ ' + state.hardware.screen.devicePixelRatio + 'x DPR');
    lines.push('- **Viewport:** ' + state.hardware.screen.innerWidth + '×' + state.hardware.screen.innerHeight);
    lines.push('- **WebGL Renderer:** ' + (state.hardware.webgl.supported ? state.hardware.webgl.unmaskedRenderer : 'Unavailable'));
    lines.push('');
    lines.push('## Abilities Summary');
    for (const c of state.abilities.categories) {
      lines.push('- **' + c.name + ':** ' + c.supported + '/' + c.total);
    }
    if (state.fingerprint) {
      lines.push('');
      lines.push('## Fingerprint Signatures (' + state.fingerprint.algorithm + ')');
      lines.push('- **Combined:** `' + state.fingerprint.combinedHash + '`');
      lines.push('- **Canvas:** `' + state.fingerprint.canvas.hash + '`');
      lines.push('- **WebGL:** `' + state.fingerprint.webgl.hash + '`');
      lines.push('- **Audio:** `' + state.fingerprint.audio.hash + '`');
      lines.push('- **Fonts Detected:** ' + state.fingerprint.fonts.detectedCount + '/' + state.fingerprint.fonts.checkedCount);
    }
    return lines.join('\n');
  }

  function applySearchFilter(query) {
    const q = String(query || '').trim().toLowerCase();
    const countEl = document.getElementById('search-count');
    const searchable = document.querySelectorAll('[data-search]');
    let matches = 0;

    searchable.forEach((node) => {
      if (!q) {
        node.classList.remove('search-hidden');
        return;
      }
      const hay = node.getAttribute('data-search') || '';
      if (hay.indexOf(q) !== -1) {
        node.classList.remove('search-hidden');
        matches += 1;
      } else {
        node.classList.add('search-hidden');
      }
    });

    if (countEl) {
      countEl.textContent = q ? matches + ' match' + (matches === 1 ? '' : 'es') : '';
    }
  }

  function renderEventLog(events) {
    const el = document.getElementById('event-log-list');
    if (!el) return;
    if (!events.length) {
      el.innerHTML = '<div class="muted-note">Listening for connection, viewport, theme, visibility, and gamepad changes…</div>';
      return;
    }
    el.innerHTML = events
      .map(
        (ev) =>
          '<div class="log-entry log-entry--' + escapeHtml(ev.level || 'info') + '">' +
            '<span class="log-time mono">' + escapeHtml(ev.time) + '</span>' +
            '<span class="log-type badge badge--' + escapeHtml(ev.level || 'neutral') + '">' + escapeHtml(ev.type) + '</span>' +
            '<span class="log-msg">' + escapeHtml(ev.message) + '</span>' +
          '</div>'
      )
      .join('');
  }

  function renderAll(state) {
    renderOverview(state);
    renderNetwork(state);
    renderProxyTor(state);
    renderBrowser(state);
    renderLocale(state);
    renderHardware(state);
    renderMedia(state);
    renderStorage(state);
    renderPermissions(state);
    renderAbilities(state);
    renderFingerprint(state);
    renderRawJson(state);
    if (state.ui.searchQuery) applySearchFilter(state.ui.searchQuery);
  }

  CI.Renderer = {
    renderAll,
    renderOverview,
    renderNetwork,
    renderProxyTor,
    renderBrowser,
    renderLocale,
    renderHardware,
    renderMedia,
    renderStorage,
    renderPermissions,
    renderAbilities,
    renderFingerprint,
    renderRawJson,
    renderEventLog,
    applySearchFilter,
    buildExportObject,
    buildMarkdownReport
  };
})();
