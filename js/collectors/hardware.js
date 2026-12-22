(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, safeAsync } = CI.Utils;

  function matchMediaFirst(queries) {
    if (typeof window.matchMedia !== 'function') return 'Unsupported';
    for (const [label, q] of queries) {
      if (safe(() => window.matchMedia(q).matches, false)) return label;
    }
    return 'No preference';
  }

  function collectMediaFeatures() {
    return {
      colorScheme: matchMediaFirst([
        ['dark', '(prefers-color-scheme: dark)'],
        ['light', '(prefers-color-scheme: light)']
      ]),
      reducedMotion: matchMediaFirst([
        ['reduce', '(prefers-reduced-motion: reduce)'],
        ['no-preference', '(prefers-reduced-motion: no-preference)']
      ]),
      contrast: matchMediaFirst([
        ['more', '(prefers-contrast: more)'],
        ['less', '(prefers-contrast: less)'],
        ['custom', '(prefers-contrast: custom)'],
        ['no-preference', '(prefers-contrast: no-preference)']
      ]),
      forcedColors: matchMediaFirst([
        ['active', '(forced-colors: active)'],
        ['none', '(forced-colors: none)']
      ]),
      invertedColors: matchMediaFirst([
        ['inverted', '(inverted-colors: inverted)'],
        ['none', '(inverted-colors: none)']
      ]),
      colorGamut: matchMediaFirst([
        ['rec2020 (Ultra-wide)', '(color-gamut: rec2020)'],
        ['p3 (Display P3)', '(color-gamut: p3)'],
        ['srgb (Standard)', '(color-gamut: srgb)']
      ]),
      dynamicRange: matchMediaFirst([
        ['high (HDR)', '(dynamic-range: high)'],
        ['standard (SDR)', '(dynamic-range: standard)']
      ]),
      pointer: matchMediaFirst([
        ['fine (Mouse/Trackpad)', '(pointer: fine)'],
        ['coarse (Touch)', '(pointer: coarse)'],
        ['none', '(pointer: none)']
      ]),
      anyPointer: matchMediaFirst([
        ['fine', '(any-pointer: fine)'],
        ['coarse', '(any-pointer: coarse)'],
        ['none', '(any-pointer: none)']
      ]),
      hover: matchMediaFirst([
        ['hover', '(hover: hover)'],
        ['none', '(hover: none)']
      ]),
      anyHover: matchMediaFirst([
        ['hover', '(any-hover: hover)'],
        ['none', '(any-hover: none)']
      ])
    };
  }

  function collectScreen() {
    const scr = safe(() => window.screen, {});
    const orient = safe(() => scr.orientation, null);
    return {
      width: safe(() => scr.width, 0),
      height: safe(() => scr.height, 0),
      availWidth: safe(() => scr.availWidth, 0),
      availHeight: safe(() => scr.availHeight, 0),
      colorDepth: safe(() => scr.colorDepth, 0),
      pixelDepth: safe(() => scr.pixelDepth, 0),
      devicePixelRatio: safe(() => window.devicePixelRatio || 1, 1),
      orientationType: orient ? safe(() => orient.type, 'Unknown') : 'Unsupported',
      orientationAngle: orient ? safe(() => orient.angle, 0) : null,
      isExtended: safe(() => (typeof scr.isExtended === 'boolean' ? scr.isExtended : null), null),
      innerWidth: safe(() => window.innerWidth, 0),
      innerHeight: safe(() => window.innerHeight, 0),
      outerWidth: safe(() => window.outerWidth, 0),
      outerHeight: safe(() => window.outerHeight, 0)
    };
  }

  function collectWebGL() {
    const canvas = safe(() => document.createElement('canvas'), null);
    if (!canvas) {
      return { supported: false, webgl2: false, extensions: [] };
    }
    let gl = safe(() => canvas.getContext('webgl2', { powerPreference: 'high-performance' }), null);
    const isWebGL2 = Boolean(gl);
    if (!gl) {
      gl = safe(
        () => canvas.getContext('webgl') || canvas.getContext('experimental-webgl'),
        null
      );
    }
    if (!gl) {
      return { supported: false, webgl2: false, extensions: [] };
    }

    const debugExt = safe(() => gl.getExtension('WEBGL_debug_renderer_info'), null);
    const unmaskedVendor = debugExt
      ? safe(() => gl.getParameter(debugExt.UNMASKED_VENDOR_WEBGL), null)
      : null;
    const unmaskedRenderer = debugExt
      ? safe(() => gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL), null)
      : null;
    const maxViewportDims = safe(() => {
      const d = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      return d ? [d[0], d[1]] : null;
    }, null);
    const attrs = safe(() => gl.getContextAttributes(), null);
    const extensions = safe(() => Array.from(gl.getSupportedExtensions() || []), []);

    const result = {
      supported: true,
      webgl2: isWebGL2,
      contextType: isWebGL2 ? 'WebGL 2.0' : 'WebGL 1.0',
      vendor: safe(() => gl.getParameter(gl.VENDOR), 'Unknown'),
      renderer: safe(() => gl.getParameter(gl.RENDERER), 'Unknown'),
      unmaskedVendor: unmaskedVendor || 'Hidden / Unavailable',
      unmaskedRenderer: unmaskedRenderer || 'Hidden / Unavailable',
      version: safe(() => gl.getParameter(gl.VERSION), 'Unknown'),
      shadingLanguageVersion: safe(() => gl.getParameter(gl.SHADING_LANGUAGE_VERSION), 'Unknown'),
      maxTextureSize: safe(() => gl.getParameter(gl.MAX_TEXTURE_SIZE), null),
      maxCubeMapTextureSize: safe(() => gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE), null),
      maxViewportDims,
      maxVertexAttribs: safe(() => gl.getParameter(gl.MAX_VERTEX_ATTRIBS), null),
      maxCombinedTextureImageUnits: safe(() => gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS), null),
      antialias: attrs ? Boolean(attrs.antialias) : null,
      extensionsCount: extensions.length,
      extensions
    };

    safe(() => {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose && typeof lose.loseContext === 'function') lose.loseContext();
    }, null);

    return result;
  }

  async function collectWebGPU() {
    if (!safe(() => navigator.gpu && typeof navigator.gpu.requestAdapter === 'function', false)) {
      return { supported: false, adapterAvailable: false };
    }
    const adapter = await safeAsync(() => navigator.gpu.requestAdapter(), null);
    if (!adapter) {
      return { supported: true, adapterAvailable: false };
    }

    let info = safe(() => adapter.info || null, null);
    if (!info && typeof adapter.requestAdapterInfo === 'function') {
      info = await safeAsync(() => adapter.requestAdapterInfo(), null);
    }

    const features = safe(() => Array.from(adapter.features || []), []);
    const limits = safe(() => adapter.limits || null, null);

    return {
      supported: true,
      adapterAvailable: true,
      vendor: info && info.vendor ? info.vendor : 'Unknown',
      architecture: info && info.architecture ? info.architecture : 'Unknown',
      device: info && info.device ? info.device : '(not exposed)',
      description: info && info.description ? info.description : '(not exposed)',
      featuresCount: features.length,
      features,
      limits: limits
        ? {
            maxTextureDimension2D: safe(() => limits.maxTextureDimension2D, null),
            maxBufferSize: safe(() => limits.maxBufferSize, null),
            maxComputeWorkgroupsPerDimension: safe(() => limits.maxComputeWorkgroupsPerDimension, null),
            maxStorageBufferBindingSize: safe(() => limits.maxStorageBufferBindingSize, null)
          }
        : null
    };
  }

  async function collectBattery() {
    if (!safe(() => typeof navigator.getBattery === 'function', false)) {
      return { supported: false };
    }
    const bat = await safeAsync(() => navigator.getBattery(), null);
    if (!bat) {
      return { supported: false };
    }
    return {
      supported: true,
      charging: Boolean(bat.charging),
      levelPercent: typeof bat.level === 'number' ? Math.round(bat.level * 100) : null,
      chargingTime: bat.chargingTime,
      dischargingTime: bat.dischargingTime
    };
  }

  function collectHardwareSync() {
    return {
      compute: {
        hardwareConcurrency: safe(() => (typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null), null),
        deviceMemory: safe(() => (typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null), null)
      },
      screen: collectScreen(),
      mediaFeatures: collectMediaFeatures(),
      webgl: collectWebGL(),
      webgpu: { supported: safe(() => Boolean(navigator.gpu), false), adapterAvailable: null },
      battery: { supported: safe(() => typeof navigator.getBattery === 'function', false) }
    };
  }

  async function collectHardware() {
    const data = collectHardwareSync();
    const [webgpu, battery] = await Promise.all([collectWebGPU(), collectBattery()]);
    data.webgpu = webgpu;
    data.battery = battery;
    return data;
  }

  CI.Collectors.collectHardwareSync = collectHardwareSync;
  CI.Collectors.collectHardware = collectHardware;
  CI.Collectors.collectScreen = collectScreen;
  CI.Collectors.collectMediaFeatures = collectMediaFeatures;
  CI.Collectors.collectBattery = collectBattery;
})();
