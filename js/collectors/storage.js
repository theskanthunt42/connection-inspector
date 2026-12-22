(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, safeAsync } = CI.Utils;

  const PERMISSION_NAMES = [
    { name: 'geolocation', label: 'Geolocation' },
    { name: 'notifications', label: 'Notifications' },
    { name: 'camera', label: 'Camera' },
    { name: 'microphone', label: 'Microphone' },
    { name: 'clipboard-read', label: 'Clipboard Read' },
    { name: 'clipboard-write', label: 'Clipboard Write' },
    { name: 'persistent-storage', label: 'Persistent Storage' },
    { name: 'accelerometer', label: 'Accelerometer' },
    { name: 'gyroscope', label: 'Gyroscope' },
    { name: 'magnetometer', label: 'Magnetometer' },
    { name: 'midi', label: 'MIDI Access' },
    { name: 'screen-wake-lock', label: 'Screen Wake Lock' },
    { name: 'window-management', label: 'Window Management' },
    { name: 'local-fonts', label: 'Local Fonts' },
    { name: 'storage-access', label: 'Storage Access' },
    { name: 'background-sync', label: 'Background Sync' }
  ];

  function testWebStorage(type) {
    return safe(() => {
      const store = window[type];
      if (!store) return { available: false, writable: false, keys: 0 };
      const key = '__ci_probe_test__';
      store.setItem(key, '1');
      const ok = store.getItem(key) === '1';
      store.removeItem(key);
      return { available: true, writable: ok, keys: store.length };
    }, { available: false, writable: false, keys: 0 });
  }

  function testCookieWrite() {
    return safe(() => {
      const name = '__ci_cookie_probe__';
      document.cookie = name + '=1; SameSite=Lax; path=/';
      const ok = document.cookie.indexOf(name + '=1') !== -1;
      document.cookie = name + '=; Max-Age=0; path=/';
      return {
        enabled: Boolean(navigator.cookieEnabled),
        writable: ok,
        count: document.cookie ? document.cookie.split(';').filter((s) => s.trim()).length : 0
      };
    }, { enabled: false, writable: false, count: 0 });
  }

  async function collectStorageAndPermissions() {
    const localStorageInfo = testWebStorage('localStorage');
    const sessionStorageInfo = testWebStorage('sessionStorage');
    const cookieInfo = testCookieWrite();

    let estimate = { supported: false };
    let persisted = null;

    if (safe(() => navigator.storage && typeof navigator.storage.estimate === 'function', false)) {
      const est = await safeAsync(() => navigator.storage.estimate(), null);
      if (est) {
        const quota = typeof est.quota === 'number' ? est.quota : null;
        const usage = typeof est.usage === 'number' ? est.usage : null;
        estimate = {
          supported: true,
          quota,
          usage,
          percent: quota && usage !== null && quota > 0 ? Math.round((usage / quota) * 10000) / 100 : 0,
          usageDetails: est.usageDetails || null
        };
      }
    }

    if (safe(() => navigator.storage && typeof navigator.storage.persisted === 'function', false)) {
      persisted = await safeAsync(() => navigator.storage.persisted(), null);
    }

    const apis = [
      { name: 'Cookies', available: cookieInfo.enabled, detail: cookieInfo.writable ? 'Read/Write OK' : 'Blocked or restricted' },
      { name: 'localStorage', available: localStorageInfo.available && localStorageInfo.writable, detail: localStorageInfo.writable ? localStorageInfo.keys + ' existing key(s)' : 'Unavailable / blocked' },
      { name: 'sessionStorage', available: sessionStorageInfo.available && sessionStorageInfo.writable, detail: sessionStorageInfo.writable ? sessionStorageInfo.keys + ' existing key(s)' : 'Unavailable / blocked' },
      { name: 'IndexedDB', available: safe(() => Boolean(window.indexedDB), false), detail: safe(() => (window.indexedDB ? 'Available' : 'Unavailable'), 'Unavailable') },
      { name: 'Cache API', available: safe(() => 'caches' in window, false), detail: safe(() => ('caches' in window ? 'Available' : 'Requires secure context or unsupported'), 'Unavailable') },
      { name: 'OPFS (getDirectory)', available: safe(() => Boolean(navigator.storage && typeof navigator.storage.getDirectory === 'function'), false), detail: safe(() => (navigator.storage && navigator.storage.getDirectory ? 'Origin Private File System' : 'Unavailable'), 'Unavailable') },
      { name: 'BroadcastChannel', available: safe(() => typeof window.BroadcastChannel === 'function', false), detail: safe(() => (window.BroadcastChannel ? 'Cross-tab messaging' : 'Unavailable'), 'Unavailable') },
      { name: 'Service Worker', available: safe(() => 'serviceWorker' in navigator, false), detail: safe(() => ('serviceWorker' in navigator ? 'Available' : 'Requires HTTPS / unsupported'), 'Unavailable') },
      { name: 'SharedWorker', available: safe(() => typeof window.SharedWorker === 'function', false), detail: safe(() => (window.SharedWorker ? 'Available' : 'Unavailable'), 'Unavailable') },
      { name: 'Web Locks API', available: safe(() => Boolean(navigator.locks && typeof navigator.locks.request === 'function'), false), detail: safe(() => (navigator.locks ? 'Available' : 'Unavailable'), 'Unavailable') }
    ];

    const permissions = await Promise.all(
      PERMISSION_NAMES.map(async (item) => {
        if (!safe(() => navigator.permissions && typeof navigator.permissions.query === 'function', false)) {
          return { name: item.name, label: item.label, state: 'unsupported' };
        }
        try {
          const status = await navigator.permissions.query({ name: item.name });
          return { name: item.name, label: item.label, state: status && status.state ? status.state : 'unknown' };
        } catch (_err) {
          return { name: item.name, label: item.label, state: 'unsupported' };
        }
      })
    );

    const permissionCounts = permissions.reduce(
      (acc, p) => {
        acc[p.state] = (acc[p.state] || 0) + 1;
        return acc;
      },
      { granted: 0, prompt: 0, denied: 0, unsupported: 0 }
    );

    return {
      estimate,
      persisted,
      cookies: cookieInfo,
      localStorage: localStorageInfo,
      sessionStorage: sessionStorageInfo,
      apis,
      permissions,
      permissionCounts
    };
  }

  CI.Collectors.collectStorageAndPermissions = collectStorageAndPermissions;
})();
