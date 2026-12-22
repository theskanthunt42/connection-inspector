(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};

  function safe(fn, fallback) {
    try {
      const val = fn();
      return val === undefined ? fallback : val;
    } catch (_err) {
      return fallback;
    }
  }

  async function safeAsync(fn, fallback) {
    try {
      const val = await fn();
      return val === undefined ? fallback : val;
    } catch (_err) {
      return fallback;
    }
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes, decimals) {
    if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
      return 'N/A';
    }
    if (bytes === 0) return '0 B';
    const k = 1024;
    const dm = typeof decimals === 'number' ? decimals : 2;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  function formatMs(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'N/A';
    if (ms < 0) return 'N/A';
    if (ms < 1) return ms.toFixed(2) + ' ms';
    if (ms < 100) return ms.toFixed(1) + ' ms';
    return Math.round(ms) + ' ms';
  }

  function formatDuration(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(sec) || sec < 0) {
      return 'N/A';
    }
    if (!Number.isFinite(sec) || sec === Infinity) return 'Unknown';
    const total = Math.round(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm ' + s + 's';
    return s + 's';
  }

  function fallbackHash64(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (
      (h2 >>> 0).toString(16).padStart(8, '0') +
      (h1 >>> 0).toString(16).padStart(8, '0')
    );
  }

  async function hashString(input) {
    const str = String(input == null ? '' : input);
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof crypto.subtle.digest === 'function' &&
      typeof TextEncoder !== 'undefined'
    ) {
      try {
        const bytes = new TextEncoder().encode(str);
        const buf = await crypto.subtle.digest('SHA-256', bytes);
        const arr = Array.from(new Uint8Array(buf));
        return arr.map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (_err) {
        return 'fnv64-' + fallbackHash64(str);
      }
    }
    return 'fnv64-' + fallbackHash64(str);
  }

  async function fetchWithTimeout(url, timeoutMs, options) {
    const ms = timeoutMs || 4500;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), ms) : null;
    try {
      const fetchOpts = Object.assign({}, options || {});
      if (controller) fetchOpts.signal = controller.signal;
      return await fetch(url, fetchOpts);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyToClipboard(text) {
    const str = String(text == null ? '' : text);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        return true;
      } catch (_err) {
        // Fallback below
      }
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_err) {
      return false;
    }
  }

  let toastTimer = null;
  function showToast(message, type) {
    let el = document.getElementById('ci-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ci-toast';
      el.className = 'ci-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.className = 'ci-toast ci-toast--visible' + (type ? ' ci-toast--' + type : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('ci-toast--visible');
    }, 2600);
  }

  CI.Utils = {
    safe,
    safeAsync,
    escapeHtml,
    formatBytes,
    formatMs,
    formatDuration,
    hashString,
    fallbackHash64,
    fetchWithTimeout,
    downloadFile,
    copyToClipboard,
    showToast
  };
})();
