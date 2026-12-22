(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe } = CI.Utils;

  function cssSupports(query) {
    return safe(() => Boolean(window.CSS && typeof CSS.supports === 'function' && CSS.supports(query)), false);
  }

  function cssSelectorSupports(selector) {
    return safe(() => Boolean(window.CSS && typeof CSS.supports === 'function' && CSS.supports('selector(' + selector + ')')), false);
  }

  function wasmSimdSupported() {
    return safe(() => {
      if (typeof WebAssembly !== 'object' || typeof WebAssembly.validate !== 'function') return false;
      // Minimal valid WASM module containing a v128.const instruction
      const bytes = new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123,
        3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11
      ]);
      return WebAssembly.validate(bytes);
    }, false);
  }

  function collectAbilities() {
    const definitions = [
      // Connectivity & Real-Time
      { category: 'Connectivity & Real-Time', name: 'Fetch API', desc: 'Modern HTTP requests & streaming', check: () => typeof window.fetch === 'function' },
      { category: 'Connectivity & Real-Time', name: 'WebSockets', desc: 'Full-duplex TCP messaging', check: () => typeof window.WebSocket === 'function' },
      { category: 'Connectivity & Real-Time', name: 'WebRTC', desc: 'Peer-to-peer media & data channels', check: () => Boolean(window.RTCPeerConnection || window.webkitRTCPeerConnection) },
      { category: 'Connectivity & Real-Time', name: 'WebTransport', desc: 'HTTP/3 QUIC bidirectional transport', check: () => typeof window.WebTransport === 'function' },
      { category: 'Connectivity & Real-Time', name: 'EventSource (SSE)', desc: 'Server-Sent Events stream', check: () => typeof window.EventSource === 'function' },
      { category: 'Connectivity & Real-Time', name: 'Beacon API', desc: 'Async analytics on unload', check: () => typeof navigator.sendBeacon === 'function' },
      { category: 'Connectivity & Real-Time', name: 'Background Sync', desc: 'Deferred network sync via SW', check: () => 'SyncManager' in window },
      { category: 'Connectivity & Real-Time', name: 'Network Information', desc: 'Effective bandwidth & RTT API', check: () => Boolean(navigator.connection || navigator.mozConnection || navigator.webkitConnection) },

      // Compute & Workers
      { category: 'Compute & Workers', name: 'WebAssembly', desc: 'Near-native binary execution', check: () => typeof window.WebAssembly === 'object' },
      { category: 'Compute & Workers', name: 'WASM SIMD', desc: '128-bit vector instructions', check: wasmSimdSupported },
      { category: 'Compute & Workers', name: 'WASM Streaming', desc: 'Compile modules while downloading', check: () => typeof WebAssembly === 'object' && typeof WebAssembly.compileStreaming === 'function' },
      { category: 'Compute & Workers', name: 'SharedArrayBuffer', desc: 'Shared memory across threads (COOP/COEP)', check: () => typeof window.SharedArrayBuffer === 'function' },
      { category: 'Compute & Workers', name: 'Atomics', desc: 'Atomic ops on shared buffers', check: () => typeof window.Atomics === 'object' },
      { category: 'Compute & Workers', name: 'Web Workers', desc: 'Dedicated background threads', check: () => typeof window.Worker === 'function' },
      { category: 'Compute & Workers', name: 'Shared Workers', desc: 'Multi-tab shared worker threads', check: () => typeof window.SharedWorker === 'function' },
      { category: 'Compute & Workers', name: 'Service Workers', desc: 'Offline proxy & push lifecycle', check: () => 'serviceWorker' in navigator },
      { category: 'Compute & Workers', name: 'OffscreenCanvas', desc: 'Canvas rendering inside workers', check: () => typeof window.OffscreenCanvas === 'function' },
      { category: 'Compute & Workers', name: 'WebGPU', desc: 'Modern GPU compute & rendering', check: () => 'gpu' in navigator },
      { category: 'Compute & Workers', name: 'WebGL 2', desc: 'OpenGL ES 3.0 3D graphics', check: () => typeof window.WebGL2RenderingContext === 'function' },
      { category: 'Compute & Workers', name: 'WebCodecs', desc: 'Low-level video/audio encoding', check: () => typeof window.VideoDecoder === 'function' && typeof window.AudioDecoder === 'function' },
      { category: 'Compute & Workers', name: 'WebNN', desc: 'Hardware-accelerated neural net API', check: () => 'ml' in navigator },

      // Hardware & Sensors
      { category: 'Hardware & Sensors', name: 'Web Bluetooth', desc: 'BLE peripheral communication', check: () => 'bluetooth' in navigator },
      { category: 'Hardware & Sensors', name: 'WebUSB', desc: 'Direct USB device access', check: () => 'usb' in navigator },
      { category: 'Hardware & Sensors', name: 'WebHID', desc: 'Human Interface Device access', check: () => 'hid' in navigator },
      { category: 'Hardware & Sensors', name: 'Web Serial', desc: 'Serial port I/O communication', check: () => 'serial' in navigator },
      { category: 'Hardware & Sensors', name: 'Web NFC', desc: 'NFC tag reading & writing', check: () => 'NDEFReader' in window },
      { category: 'Hardware & Sensors', name: 'Gamepad API', desc: 'Controller/joystick input', check: () => typeof navigator.getGamepads === 'function' },
      { category: 'Hardware & Sensors', name: 'Geolocation', desc: 'Device coordinates (opt-in)', check: () => 'geolocation' in navigator },
      { category: 'Hardware & Sensors', name: 'DeviceOrientation', desc: 'Compass & tilt events', check: () => 'DeviceOrientationEvent' in window },
      { category: 'Hardware & Sensors', name: 'DeviceMotion', desc: 'Acceleration & rotation events', check: () => 'DeviceMotionEvent' in window },
      { category: 'Hardware & Sensors', name: 'Generic Sensors', desc: 'Accelerometer & Gyroscope classes', check: () => 'Accelerometer' in window || 'Gyroscope' in window },
      { category: 'Hardware & Sensors', name: 'Screen Wake Lock', desc: 'Prevent display sleep', check: () => 'wakeLock' in navigator },
      { category: 'Hardware & Sensors', name: 'Vibration API', desc: 'Tactile haptic feedback', check: () => typeof navigator.vibrate === 'function' },
      { category: 'Hardware & Sensors', name: 'WebXR', desc: 'VR / AR headset rendering', check: () => 'xr' in navigator },

      // UI, Input & OS Integration
      { category: 'UI, Input & OS Integration', name: 'Clipboard API', desc: 'Async clipboard read/write', check: () => Boolean(navigator.clipboard && navigator.clipboard.writeText) },
      { category: 'UI, Input & OS Integration', name: 'Web Share API', desc: 'Native OS share sheet', check: () => typeof navigator.share === 'function' },
      { category: 'UI, Input & OS Integration', name: 'File System Access', desc: 'Native file open/save handles', check: () => typeof window.showOpenFilePicker === 'function' },
      { category: 'UI, Input & OS Integration', name: 'Pointer Events', desc: 'Unified mouse, pen & touch', check: () => 'PointerEvent' in window },
      { category: 'UI, Input & OS Integration', name: 'Touch Events', desc: 'Multi-touch gesture interface', check: () => 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0 },
      { category: 'UI, Input & OS Integration', name: 'Fullscreen API', desc: 'Immersive fullscreen mode', check: () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled) },
      { category: 'UI, Input & OS Integration', name: 'Picture-in-Picture', desc: 'Floating video overlay', check: () => Boolean(document.pictureInPictureEnabled) },
      { category: 'UI, Input & OS Integration', name: 'Document PiP', desc: 'Floating arbitrary HTML window', check: () => 'documentPictureInPicture' in window },
      { category: 'UI, Input & OS Integration', name: 'EyeDropper API', desc: 'Screen pixel color picker', check: () => 'EyeDropper' in window },
      { category: 'UI, Input & OS Integration', name: 'View Transitions', desc: 'Animated DOM state changes', check: () => typeof document.startViewTransition === 'function' },
      { category: 'UI, Input & OS Integration', name: 'Popover API', desc: 'Native top-layer popovers', check: () => HTMLElement.prototype && 'popover' in HTMLElement.prototype },
      { category: 'UI, Input & OS Integration', name: 'Dialog Element', desc: 'Native modal <dialog>', check: () => typeof window.HTMLDialogElement === 'function' },
      { category: 'UI, Input & OS Integration', name: 'Badging API', desc: 'App icon notification badge', check: () => typeof navigator.setAppBadge === 'function' },
      { category: 'UI, Input & OS Integration', name: 'Notifications API', desc: 'System desktop notifications', check: () => 'Notification' in window },
      { category: 'UI, Input & OS Integration', name: 'Push API', desc: 'Web Push subscriptions', check: () => 'PushManager' in window },

      // Auth, Security & Crypto
      { category: 'Auth, Security & Crypto', name: 'Web Crypto (Subtle)', desc: 'Native SHA/AES/RSA/ECDSA', check: () => Boolean(window.crypto && crypto.subtle) },
      { category: 'Auth, Security & Crypto', name: 'WebAuthn / Passkeys', desc: 'Hardware & biometric login', check: () => typeof window.PublicKeyCredential === 'function' },
      { category: 'Auth, Security & Crypto', name: 'Credential Mgmt', desc: 'Browser credential storage API', check: () => 'credentials' in navigator },
      { category: 'Auth, Security & Crypto', name: 'Payment Request', desc: 'Native browser checkout API', check: () => typeof window.PaymentRequest === 'function' },
      { category: 'Auth, Security & Crypto', name: 'Trusted Types', desc: 'DOM XSS sink protection', check: () => 'trustedTypes' in window },
      { category: 'Auth, Security & Crypto', name: 'Compression Streams', desc: 'Native gzip/deflate streaming', check: () => typeof window.CompressionStream === 'function' },
      { category: 'Auth, Security & Crypto', name: 'Streams API', desc: 'Readable/Writable/Transform streams', check: () => typeof window.ReadableStream === 'function' && typeof window.WritableStream === 'function' },
      { category: 'Auth, Security & Crypto', name: 'Sanitizer API', desc: 'Safe HTML sanitization API', check: () => 'Sanitizer' in window || (Element.prototype && 'setHTML' in Element.prototype) },

      // Internationalization & Layout
      { category: 'Internationalization & Layout', name: 'Intl.Segmenter', desc: 'Locale-aware word/grapheme splitting', check: () => typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function' },
      { category: 'Internationalization & Layout', name: 'Intl.DurationFormat', desc: 'Native duration formatting', check: () => typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function' },
      { category: 'Internationalization & Layout', name: 'CSS Container Queries', desc: 'Component-level responsive rules', check: () => cssSupports('container-type: inline-size') },
      { category: 'Internationalization & Layout', name: 'CSS :has()', desc: 'Relational parent selector', check: () => cssSelectorSupports(':has(*)') },
      { category: 'Internationalization & Layout', name: 'CSS Subgrid', desc: 'Nested grid track inheritance', check: () => cssSupports('grid-template-rows: subgrid') },
      { category: 'Internationalization & Layout', name: 'CSS View Transitions', desc: 'CSS view-transition-name support', check: () => cssSupports('view-transition-name: test') },
      { category: 'Internationalization & Layout', name: 'ResizeObserver', desc: 'Element resize notifications', check: () => typeof window.ResizeObserver === 'function' },
      { category: 'Internationalization & Layout', name: 'IntersectionObserver', desc: 'Viewport visibility tracking', check: () => typeof window.IntersectionObserver === 'function' },
      { category: 'Internationalization & Layout', name: 'PerformanceObserver', desc: 'Real-time perf telemetry stream', check: () => typeof window.PerformanceObserver === 'function' }
    ];

    const items = definitions.map((d) => ({
      category: d.category,
      name: d.name,
      desc: d.desc,
      supported: Boolean(safe(d.check, false))
    }));

    const categoriesMap = new Map();
    let supportedCount = 0;
    for (const item of items) {
      if (item.supported) supportedCount += 1;
      if (!categoriesMap.has(item.category)) {
        categoriesMap.set(item.category, { name: item.category, supported: 0, total: 0 });
      }
      const cat = categoriesMap.get(item.category);
      cat.total += 1;
      if (item.supported) cat.supported += 1;
    }

    const totalCount = items.length;
    const scorePercent = totalCount > 0 ? Math.round((supportedCount / totalCount) * 100) : 0;

    return {
      items,
      categories: Array.from(categoriesMap.values()),
      supportedCount,
      totalCount,
      scorePercent
    };
  }

  CI.Collectors.collectAbilities = collectAbilities;
})();
