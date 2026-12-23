(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  const { safe, downloadFile, copyToClipboard, showToast } = CI.Utils;
  const C = CI.Collectors;
  const R = CI.Renderer;
  const P = CI.Probes;

  const THEME_KEY = 'ci_theme_pref';
  const MAX_EVENTS = 100;

  const state = {
    network: null,
    proxyTor: null,
    webrtcCandidates: null,
    browser: null,
    hardware: null,
    media: null,
    storage: null,
    abilities: null,
    fingerprint: null,
    events: [],
    ui: {
      localOnly: false,
      searchQuery: '',
      abilitiesStatus: 'all',
      abilitiesCategory: 'all'
    }
  };

  function logEvent(type, message, level) {
    const entry = {
      time: new Date().toLocaleTimeString(),
      type,
      message,
      level: level || 'info'
    };
    state.events.unshift(entry);
    if (state.events.length > MAX_EVENTS) state.events.length = MAX_EVENTS;
    R.renderEventLog(state.events);
  }

  function updateHeaderStatus() {
    const dot = document.getElementById('live-status-dot');
    const txt = document.getElementById('live-status-text');
    const online = safe(() => navigator.onLine, true);
    if (dot) {
      dot.classList.toggle('pulse-dot--off', !online);
    }
    if (txt) {
      const mode = state.ui.localOnly ? ' · Local-Only' : '';
      txt.textContent = (online ? 'Online' : 'Offline') + mode;
    }
  }

  function applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = next === 'dark' ? 'Light' : 'Dark';
    safe(() => localStorage.setItem(THEME_KEY, next), null);
  }

  function initTheme() {
    const saved = safe(() => localStorage.getItem(THEME_KEY), null);
    if (saved === 'light' || saved === 'dark') {
      applyTheme(saved);
      return;
    }
    const prefersLight = safe(() => window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches, false);
    applyTheme(prefersLight ? 'light' : 'dark');
  }

  let runId = 0;
  async function runInspection(reason) {
    const currentRun = ++runId;
    const isInitial = reason === 'initial';

    // Phase 1: fast synchronous render
    state.network = C.collectNetworkSync();
    state.proxyTor = null;
    state.browser = C.collectBrowserSync();
    state.hardware = C.collectHardwareSync();
    state.abilities = C.collectAbilities();
    state.media = null;
    state.storage = null;
    state.fingerprint = null;

    R.renderAll(state);
    updateHeaderStatus();
    if (isInitial) {
      logEvent('INIT', 'Initial synchronous snapshot rendered', 'ok');
    } else {
      logEvent('REFRESH', 'Telemetry refresh started (' + reason + ')', 'info');
    }

    // Phase 2: async collectors in parallel, updating each section as it lands
    const netPromise = C.collectNetwork({ localOnly: state.ui.localOnly }).then(async (net) => {
      if (currentRun !== runId) return;
      state.network = net;
      R.renderOverview(state);
      R.renderNetwork(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
      const ipStatus = net.publicIp.status;
      const okCount = (net.providers || []).filter((p) => p.status === 'ok').length;
      logEvent(
        'NETWORK',
        ipStatus === 'ok'
          ? 'Public IP resolved across ' + okCount + '/' + (net.providers || []).length + ' provider(s) (primary: ' + net.publicIp.provider + ')'
          : ipStatus === 'skipped'
          ? 'Public IP lookup skipped (Local-Only Mode)'
          : 'Public IP lookup unavailable (offline or blocked)',
        ipStatus === 'ok' ? 'ok' : ipStatus === 'skipped' ? 'neutral' : 'warn'
      );

      // Run Proxy / VPN / Tor detection right after IP lookup lands
      const pt = await C.collectProxyAndTor(state.network, state.browser, state.hardware, {
        localOnly: state.ui.localOnly,
        webrtcCandidates: state.webrtcCandidates
      });
      if (currentRun !== runId) return;
      state.proxyTor = pt;
      R.renderOverview(state);
      R.renderProxyTor(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
      logEvent(
        'PROXY/TOR',
        'Risk score ' + pt.riskScore + '/100 (' + pt.riskLevel + ') · Tor: ' + pt.torStatus + ' · Proxy/VPN: ' + pt.proxyVpnStatus,
        pt.torStatus === 'detected' || pt.proxyVpnStatus === 'detected' ? 'warn' : 'ok'
      );
    });

    const browserPromise = C.collectBrowser().then((br) => {
      if (currentRun !== runId) return;
      state.browser = br;
      R.renderOverview(state);
      R.renderBrowser(state);
      R.renderLocale(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
    });

    const hwPromise = C.collectHardware().then((hw) => {
      if (currentRun !== runId) return;
      state.hardware = hw;
      R.renderOverview(state);
      R.renderHardware(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
      bindBatteryListeners();
    });

    const mediaPromise = C.collectMedia().then((media) => {
      if (currentRun !== runId) return;
      state.media = media;
      R.renderMedia(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
    });

    const storagePromise = C.collectStorageAndPermissions().then((storage) => {
      if (currentRun !== runId) return;
      state.storage = storage;
      R.renderStorage(state);
      R.renderPermissions(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
    });

    const fpPromise = C.collectFingerprint(state.hardware.webgl).then((fp) => {
      if (currentRun !== runId) return;
      state.fingerprint = fp;
      R.renderFingerprint(state);
      R.renderRawJson(state);
      if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
    });

    await Promise.allSettled([
      netPromise,
      browserPromise,
      hwPromise,
      mediaPromise,
      storagePromise,
      fpPromise
    ]);

    if (currentRun === runId) {
      logEvent('READY', 'All telemetry collectors finished', 'ok');
    }
  }

  let batteryBound = false;
  function bindBatteryListeners() {
    if (batteryBound || !safe(() => typeof navigator.getBattery === 'function', false)) return;
    batteryBound = true;
    safe(() => {
      navigator.getBattery().then((bat) => {
        const updateBat = async (label) => {
          state.hardware.battery = await C.collectBattery();
          R.renderHardware(state);
          R.renderRawJson(state);
          logEvent('BATTERY', label + ' (' + state.hardware.battery.levelPercent + '%)', 'info');
        };
        bat.addEventListener('chargingchange', () => updateBat(bat.charging ? 'Charging started' : 'On battery'));
        bat.addEventListener('levelchange', () => updateBat('Battery level changed'));
      });
    }, null);
  }

  function bindLiveListeners() {
    window.addEventListener('online', () => {
      state.network.context.online = true;
      updateHeaderStatus();
      R.renderOverview(state);
      R.renderNetwork(state);
      logEvent('ONLINE', 'Network connection restored', 'ok');
    });

    window.addEventListener('offline', () => {
      state.network.context.online = false;
      updateHeaderStatus();
      R.renderOverview(state);
      R.renderNetwork(state);
      logEvent('OFFLINE', 'Network connection lost', 'bad');
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        state.hardware.screen = C.collectScreen();
        R.renderOverview(state);
        R.renderHardware(state);
        logEvent('VIEWPORT', 'Resized to ' + window.innerWidth + '×' + window.innerHeight, 'info');
      }, 200);
    });

    document.addEventListener('visibilitychange', () => {
      state.browser.identity.visibilityState = document.visibilityState;
      R.renderBrowser(state);
      logEvent('VISIBILITY', 'Tab state changed to "' + document.visibilityState + '"', 'neutral');
    });

    const conn = C.getConnectionObject();
    if (conn && typeof conn.addEventListener === 'function') {
      conn.addEventListener('change', () => {
        state.network.connection = C.collectNetworkInfo();
        R.renderOverview(state);
        R.renderNetwork(state);
        logEvent('CONN', 'Network info changed (' + state.network.connection.effectiveType + ')', 'info');
      });
    }

    if (typeof window.matchMedia === 'function') {
      const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSchemeChange = (e) => {
        state.hardware.mediaFeatures = C.collectMediaFeatures();
        R.renderHardware(state);
        logEvent('THEME', 'OS color scheme changed to ' + (e.matches ? 'dark' : 'light'), 'neutral');
      };
      if (typeof darkMq.addEventListener === 'function') {
        darkMq.addEventListener('change', onSchemeChange);
      }
    }

    window.addEventListener('gamepadconnected', (e) => {
      logEvent('GAMEPAD', 'Connected: ' + (e.gamepad ? e.gamepad.id : 'controller'), 'ok');
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      logEvent('GAMEPAD', 'Disconnected: ' + (e.gamepad ? e.gamepad.id : 'controller'), 'warn');
    });

    // Live clock ticker
    setInterval(() => {
      const clock = document.getElementById('live-local-clock');
      if (clock) clock.textContent = new Date().toLocaleTimeString();
    }, 1000);
  }

  function setProbeOutput(id, text, ok) {
    const out = document.getElementById(id);
    if (!out) return;
    out.textContent = text;
    out.classList.remove('probe-result--ok', 'probe-result--bad');
    if (ok === true) out.classList.add('probe-result--ok');
    else if (ok === false) out.classList.add('probe-result--bad');
  }

  function wireProbeButton(btnId, outId, label, runner) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      setProbeOutput(outId, 'Running ' + label + '…', null);
      logEvent('PROBE', 'Started: ' + label, 'info');
      try {
        const res = await runner();
        setProbeOutput(outId, res.summary || 'Done.', Boolean(res.ok));
        logEvent('PROBE', label + (res.ok ? ' succeeded' : ' finished with notice'), res.ok ? 'ok' : 'warn');
        if (res.devices && state.media) {
          state.media.devices = res.devices;
          R.renderMedia(state);
          R.renderRawJson(state);
        }
        if (btnId === 'probe-webrtc' && res.candidates) {
          state.webrtcCandidates = res.candidates;
          const pt = await C.collectProxyAndTor(state.network, state.browser, state.hardware, {
            localOnly: state.ui.localOnly,
            webrtcCandidates: state.webrtcCandidates
          });
          state.proxyTor = pt;
          R.renderOverview(state);
          R.renderProxyTor(state);
          R.renderRawJson(state);
        }
        if (btnId === 'probe-wakelock') {
          btn.textContent = P.isWakeLockActive() ? 'Release Wake Lock' : 'Acquire Wake Lock';
        }
      } catch (err) {
        setProbeOutput(outId, 'Error: ' + (err && err.message ? err.message : String(err)), false);
        logEvent('PROBE', label + ' failed', 'bad');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function bindControls() {
    // Search
    const search = document.getElementById('global-search');
    if (search) {
      search.addEventListener('input', () => {
        state.ui.searchQuery = search.value;
        R.applySearchFilter(search.value);
      });
    }

    // Local-Only toggle
    const localToggle = document.getElementById('toggle-local-only');
    if (localToggle) {
      localToggle.addEventListener('change', () => {
        state.ui.localOnly = localToggle.checked;
        updateHeaderStatus();
        runInspection(localToggle.checked ? 'Local-Only enabled' : 'Local-Only disabled');
        showToast(localToggle.checked ? 'Local-Only Mode enabled' : 'External IP lookup enabled', 'ok');
      });
    }

    // Refresh
    const btnRefresh = document.getElementById('btn-refresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        runInspection('manual refresh');
        showToast('Telemetry refreshed', 'ok');
      });
    }

    // Theme
    const btnTheme = document.getElementById('btn-theme');
    if (btnTheme) {
      btnTheme.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme');
        applyTheme(cur === 'dark' ? 'light' : 'dark');
      });
    }

    // Copy JSON
    const btnCopyJson = document.getElementById('btn-copy-json');
    if (btnCopyJson) {
      btnCopyJson.addEventListener('click', async () => {
        const json = JSON.stringify(R.buildExportObject(state), null, 2);
        const ok = await copyToClipboard(json);
        showToast(ok ? 'JSON snapshot copied to clipboard' : 'Copy failed', ok ? 'ok' : 'bad');
      });
    }

    // Export JSON
    const btnExportJson = document.getElementById('btn-export-json');
    if (btnExportJson) {
      btnExportJson.addEventListener('click', () => {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        downloadFile(
          'connection-report-' + stamp + '.json',
          JSON.stringify(R.buildExportObject(state), null, 2),
          'application/json;charset=utf-8'
        );
        showToast('Exported JSON report', 'ok');
      });
    }

    // Export Markdown
    const btnExportMd = document.getElementById('btn-export-md');
    if (btnExportMd) {
      btnExportMd.addEventListener('click', () => {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        downloadFile(
          'connection-report-' + stamp + '.md',
          R.buildMarkdownReport(state),
          'text/markdown;charset=utf-8'
        );
        showToast('Exported Markdown report', 'ok');
      });
    }

    // Clear Event Log
    const btnClearLog = document.getElementById('btn-clear-events');
    if (btnClearLog) {
      btnClearLog.addEventListener('click', () => {
        state.events = [];
        R.renderEventLog(state.events);
      });
    }

    // Delegated clicks: copy-mini buttons and ability filter pills
    document.addEventListener('click', async (e) => {
      const copyBtn = e.target.closest('.copy-mini');
      if (copyBtn) {
        const val = copyBtn.getAttribute('data-copy');
        const ok = await copyToClipboard(val);
        showToast(ok ? 'Copied value' : 'Copy failed', ok ? 'ok' : 'bad');
        return;
      }

      const statusBtn = e.target.closest('[data-ability-status]');
      if (statusBtn) {
        state.ui.abilitiesStatus = statusBtn.getAttribute('data-ability-status');
        R.renderAbilities(state);
        if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
        return;
      }

      const catBtn = e.target.closest('[data-ability-cat]');
      if (catBtn) {
        state.ui.abilitiesCategory = catBtn.getAttribute('data-ability-cat');
        R.renderAbilities(state);
        if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
        return;
      }

      const queryAllBtn = e.target.closest('#btn-query-all-ip');
      if (queryAllBtn && !state.ui.localOnly) {
        queryAllBtn.disabled = true;
        queryAllBtn.textContent = 'Querying…';
        logEvent('NETWORK', 'Querying extended IP providers & dual-stack IPv4/IPv6', 'info');
        try {
          const [extResults, dsResults] = await Promise.all([
            state.network.extendedQueried ? Promise.resolve([]) : C.collectExtendedIpProviders(),
            C.collectDualStack()
          ]);
          const mergedProviders = (state.network.providers || []).slice();
          extResults.forEach((er) => {
            if (!mergedProviders.some((mp) => mp.name === er.name)) mergedProviders.push(er);
          });
          state.network.providers = mergedProviders;
          state.network.extendedQueried = true;
          state.network.dualStack = dsResults;
          state.network.publicIp = C.mergeProviderResults(mergedProviders);
          state.proxyTor = await C.collectProxyAndTor(state.network, state.browser, state.hardware, {
            localOnly: state.ui.localOnly,
            webrtcCandidates: state.webrtcCandidates
          });
          R.renderOverview(state);
          R.renderNetwork(state);
          R.renderProxyTor(state);
          R.renderRawJson(state);
          if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
          logEvent('NETWORK', 'Extended providers & dual-stack check complete', 'ok');
          showToast('All IP providers & dual-stack queried', 'ok');
        } catch (_err) {
          showToast('Extended provider check failed', 'bad');
        }
        return;
      }

      const webrtcProxyBtn = e.target.closest('#btn-proxy-webrtc');
      if (webrtcProxyBtn) {
        webrtcProxyBtn.disabled = true;
        webrtcProxyBtn.textContent = 'Checking WebRTC…';
        logEvent('PROBE', 'Running WebRTC leak cross-check', 'info');
        const res = await P.runWebRtcProbe();
        state.webrtcCandidates = res.candidates || [];
        setProbeOutput('probe-webrtc-out', res.summary || 'Done.', Boolean(res.ok));
        state.proxyTor = await C.collectProxyAndTor(state.network, state.browser, state.hardware, {
          localOnly: state.ui.localOnly,
          webrtcCandidates: state.webrtcCandidates
        });
        R.renderOverview(state);
        R.renderProxyTor(state);
        R.renderRawJson(state);
        if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
        logEvent('PROBE', 'WebRTC leak cross-check complete', 'ok');
        showToast('WebRTC cross-check updated', 'ok');
        return;
      }

      const rerunPtBtn = e.target.closest('#btn-rerun-proxy-tor');
      if (rerunPtBtn && !state.ui.localOnly) {
        rerunPtBtn.disabled = true;
        rerunPtBtn.textContent = 'Re-running…';
        state.proxyTor = await C.collectProxyAndTor(state.network, state.browser, state.hardware, {
          localOnly: state.ui.localOnly,
          webrtcCandidates: state.webrtcCandidates
        });
        R.renderOverview(state);
        R.renderProxyTor(state);
        R.renderRawJson(state);
        if (state.ui.searchQuery) R.applySearchFilter(state.ui.searchQuery);
        showToast('Proxy & Tor checks refreshed', 'ok');
      }
    });

    // Active sidebar link on scroll
    const navLinks = Array.from(document.querySelectorAll('.nav-link[href^="#"]'));
    const sections = navLinks
      .map((a) => document.querySelector(a.getAttribute('href')))
      .filter(Boolean);

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((en) => en.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length > 0) {
            const id = '#' + visible[0].target.id;
            navLinks.forEach((a) => a.classList.toggle('nav-link--active', a.getAttribute('href') === id));
          }
        },
        { rootMargin: '-80px 0px -65% 0px', threshold: 0.01 }
      );
      sections.forEach((sec) => observer.observe(sec));
    }

    // Interactive probes
    wireProbeButton('probe-latency', 'probe-latency-out', 'Latency / RTT Probe', () =>
      P.runLatencyProbe({ localOnly: state.ui.localOnly })
    );
    wireProbeButton('probe-webrtc', 'probe-webrtc-out', 'WebRTC ICE Discovery', P.runWebRtcProbe);
    wireProbeButton('probe-geo', 'probe-geo-out', 'Geolocation Test', P.runGeolocationProbe);
    wireProbeButton('probe-clipboard', 'probe-clipboard-out', 'Clipboard Test', P.runClipboardProbe);
    wireProbeButton('probe-notify', 'probe-notify-out', 'Notification Test', P.runNotificationProbe);
    wireProbeButton('probe-vibrate', 'probe-vibrate-out', 'Vibration Test', P.runVibrationProbe);
    wireProbeButton('probe-wakelock', 'probe-wakelock-out', 'Screen Wake Lock', P.toggleWakeLockProbe);
    wireProbeButton('probe-media-labels', 'probe-media-labels-out', 'Unlock Media Labels', P.runUnlockMediaLabelsProbe);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    bindControls();
    bindLiveListeners();
    runInspection('initial');
  });
})();
