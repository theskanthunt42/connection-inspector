(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  const { safe, fetchWithTimeout, formatMs } = CI.Utils;

  let activeWakeLock = null;

  async function runLatencyProbe(options) {
    const localOnly = Boolean(options && options.localOnly);
    const targets = [];

    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      targets.push({ label: 'Current Origin', url: window.location.pathname || '/', mode: 'same-origin' });
    }
    if (!localOnly) {
      targets.push({ label: 'Cloudflare Trace', url: 'https://www.cloudflare.com/cdn-cgi/trace', mode: 'cors' });
      targets.push({ label: 'ipify Endpoint', url: 'https://api64.ipify.org?format=json', mode: 'cors' });
    }

    if (targets.length === 0) {
      return {
        ok: false,
        summary: 'No targets available (file:// with Local-Only Mode enabled).',
        results: []
      };
    }

    const results = [];
    for (const t of targets) {
      const samples = [];
      let lastError = null;
      for (let i = 0; i < 3; i++) {
        const sep = t.url.indexOf('?') === -1 ? '?' : '&';
        const bustUrl = t.url + sep + '_ci_ping=' + Date.now() + '_' + i;
        const t0 = performance.now();
        try {
          await fetchWithTimeout(bustUrl, 4000, {
            method: 'GET',
            cache: 'no-store',
            mode: t.mode
          });
          samples.push(Math.round((performance.now() - t0) * 10) / 10);
        } catch (err) {
          lastError = err && err.name === 'AbortError' ? 'timeout' : 'blocked/unreachable';
        }
      }

      if (samples.length > 0) {
        const min = Math.min.apply(null, samples);
        const max = Math.max.apply(null, samples);
        const avg = Math.round((samples.reduce((a, b) => a + b, 0) / samples.length) * 10) / 10;
        results.push({
          label: t.label,
          ok: true,
          samples,
          min: formatMs(min),
          avg: formatMs(avg),
          max: formatMs(max)
        });
      } else {
        results.push({
          label: t.label,
          ok: false,
          error: lastError || 'failed'
        });
      }
    }

    return {
      ok: results.some((r) => r.ok),
      summary: results
        .map((r) =>
          r.ok
            ? r.label + ': avg ' + r.avg + ' (min ' + r.min + ' / max ' + r.max + ')'
            : r.label + ': ' + r.error
        )
        .join('\n'),
      results
    };
  }

  function parseIceCandidate(candidateStr) {
    // Format: candidate:<foundation> <component> <protocol> <priority> <ip> <port> typ <type> ...
    const parts = candidateStr.trim().split(/\s+/);
    if (parts.length < 8) return null;
    const protocol = parts[2];
    const address = parts[4];
    const port = parts[5];
    const typIdx = parts.indexOf('typ');
    const type = typIdx !== -1 && parts[typIdx + 1] ? parts[typIdx + 1] : 'unknown';
    const isMdns = /\.local$/i.test(address);
    return {
      type,
      protocol: protocol ? protocol.toUpperCase() : 'UNKNOWN',
      address,
      port,
      isMdns
    };
  }

  function runWebRtcProbe() {
    return new Promise((resolve) => {
      const RTC = safe(() => window.RTCPeerConnection || window.webkitRTCPeerConnection || null, null);
      if (!RTC) {
        resolve({ ok: false, summary: 'WebRTC RTCPeerConnection is unavailable in this browser.', candidates: [] });
        return;
      }

      let pc = null;
      const seen = new Set();
      const candidates = [];
      let finished = false;

      const finish = (note) => {
        if (finished) return;
        finished = true;
        if (pc) {
          safe(() => pc.close(), null);
          pc = null;
        }
        const lines = candidates.map(
          (c) => c.type.toUpperCase() + ' · ' + c.protocol + ' · ' + c.address + ':' + c.port + (c.isMdns ? ' (mDNS obfuscated)' : '')
        );
        resolve({
          ok: candidates.length > 0,
          summary: candidates.length > 0
            ? 'Discovered ' + candidates.length + ' ICE candidate(s):\n' + lines.join('\n')
            : note || 'No ICE candidates exposed (may be blocked by browser privacy policy or offline).',
          candidates
        });
      };

      const timer = setTimeout(() => finish('Timed out after 3.2s with no candidates.'), 3200);

      try {
        pc = new RTC({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pc.createDataChannel('ci-ice-probe');

        pc.onicecandidate = (evt) => {
          if (!evt || !evt.candidate) {
            clearTimeout(timer);
            finish();
            return;
          }
          const parsed = parseIceCandidate(evt.candidate.candidate || '');
          if (parsed) {
            const key = parsed.type + '|' + parsed.protocol + '|' + parsed.address + '|' + parsed.port;
            if (!seen.has(key)) {
              seen.add(key);
              candidates.push(parsed);
            }
          }
        };

        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .catch((err) => {
            clearTimeout(timer);
            finish('Offer creation failed: ' + (err && err.message ? err.message : 'unknown error'));
          });
      } catch (err) {
        clearTimeout(timer);
        finish('WebRTC error: ' + (err && err.message ? err.message : 'unknown error'));
      }
    });
  }

  function runGeolocationProbe() {
    return new Promise((resolve) => {
      if (!safe(() => 'geolocation' in navigator, false)) {
        resolve({ ok: false, summary: 'Geolocation API is not supported in this browser.' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const c = pos.coords;
          const lines = [
            'Latitude:  ' + c.latitude.toFixed(6),
            'Longitude: ' + c.longitude.toFixed(6),
            'Accuracy:  ±' + Math.round(c.accuracy) + ' m'
          ];
          if (c.altitude !== null) lines.push('Altitude:  ' + Math.round(c.altitude) + ' m');
          if (c.speed !== null) lines.push('Speed:     ' + c.speed.toFixed(2) + ' m/s');
          if (c.heading !== null) lines.push('Heading:   ' + Math.round(c.heading) + '°');
          resolve({ ok: true, summary: lines.join('\n'), coords: c });
        },
        (err) => {
          const map = { 1: 'Permission denied', 2: 'Position unavailable', 3: 'Request timed out' };
          resolve({ ok: false, summary: (map[err.code] || 'Error') + ': ' + (err.message || '') });
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    });
  }

  async function runClipboardProbe() {
    if (!safe(() => Boolean(navigator.clipboard), false)) {
      return { ok: false, summary: 'Async Clipboard API is unavailable (requires secure context).' };
    }
    const marker = 'ConnInspector probe @ ' + new Date().toISOString();
    let writeOk = false;
    let readText = null;
    let writeErr = null;
    let readErr = null;

    if (typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(marker);
        writeOk = true;
      } catch (err) {
        writeErr = err && err.message ? err.message : 'denied';
      }
    }
    if (typeof navigator.clipboard.readText === 'function') {
      try {
        readText = await navigator.clipboard.readText();
      } catch (err) {
        readErr = err && err.message ? err.message : 'permission denied';
      }
    }

    const lines = [
      'Write: ' + (writeOk ? 'OK ("' + marker + '")' : 'Failed (' + (writeErr || 'unsupported') + ')'),
      'Read:  ' + (readText !== null ? 'OK (length ' + readText.length + ' chars)' : 'Unavailable/Denied (' + (readErr || 'unsupported') + ')')
    ];
    return { ok: writeOk || readText !== null, summary: lines.join('\n') };
  }

  async function runNotificationProbe() {
    if (!safe(() => 'Notification' in window, false)) {
      return { ok: false, summary: 'Notifications API is not supported in this browser.' };
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch (err) {
        return { ok: false, summary: 'Permission request failed: ' + (err && err.message ? err.message : 'error') };
      }
    }
    if (perm !== 'granted') {
      return { ok: false, summary: 'Notification permission is "' + perm + '".' };
    }
    try {
      new Notification('Connection Inspector', {
        body: 'Test notification delivered successfully.'
      });
      return { ok: true, summary: 'Permission granted and test notification dispatched.' };
    } catch (err) {
      return { ok: false, summary: 'Failed to display notification: ' + (err && err.message ? err.message : 'error') };
    }
  }

  function runVibrationProbe() {
    if (!safe(() => typeof navigator.vibrate === 'function', false)) {
      return { ok: false, summary: 'Vibration API is not supported on this browser/device.' };
    }
    const triggered = safe(() => navigator.vibrate([80, 40, 80]), false);
    return {
      ok: Boolean(triggered),
      summary: triggered
        ? 'Triggered pattern [80ms on, 40ms pause, 80ms on]. (Desktop hardware may ignore silently.)'
        : 'Vibration call returned false (ignored or unsupported by OS).'
    };
  }

  async function toggleWakeLockProbe() {
    if (!safe(() => navigator.wakeLock && typeof navigator.wakeLock.request === 'function', false)) {
      return { ok: false, active: false, summary: 'Screen Wake Lock API is not supported.' };
    }
    if (activeWakeLock && !activeWakeLock.released) {
      try {
        await activeWakeLock.release();
        activeWakeLock = null;
        return { ok: true, active: false, summary: 'Screen Wake Lock released.' };
      } catch (err) {
        return { ok: false, active: true, summary: 'Release failed: ' + (err && err.message ? err.message : 'error') };
      }
    }
    try {
      activeWakeLock = await navigator.wakeLock.request('screen');
      activeWakeLock.addEventListener('release', () => {
        activeWakeLock = null;
      });
      return { ok: true, active: true, summary: 'Screen Wake Lock ACQUIRED (display will stay awake until released or tab hidden).' };
    } catch (err) {
      return { ok: false, active: false, summary: 'Wake Lock request failed: ' + (err && err.message ? err.message : 'denied') };
    }
  }

  async function runUnlockMediaLabelsProbe() {
    if (!safe(() => navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function', false)) {
      return { ok: false, summary: 'getUserMedia is not available (requires secure context).' };
    }
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    } catch (_bothErr) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (audioErr) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        } catch (_videoErr) {
          return { ok: false, summary: 'Media permission denied or no devices available: ' + (audioErr && audioErr.message ? audioErr.message : 'denied') };
        }
      }
    }

    // Stop tracks immediately after permission is granted
    if (stream) {
      stream.getTracks().forEach((t) => safe(() => t.stop(), null));
    }

    const updatedDevices = await CI.Collectors.collectMediaDevices();
    return {
      ok: true,
      devices: updatedDevices,
      summary: 'Temporary stream stopped immediately. Unlocked ' + updatedDevices.total + ' device label(s).'
    };
  }

  CI.Probes = {
    runLatencyProbe,
    runWebRtcProbe,
    runGeolocationProbe,
    runClipboardProbe,
    runNotificationProbe,
    runVibrationProbe,
    toggleWakeLockProbe,
    runUnlockMediaLabelsProbe,
    isWakeLockActive: () => Boolean(activeWakeLock && !activeWakeLock.released)
  };
})();
