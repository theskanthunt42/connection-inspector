(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, safeAsync, hashString } = CI.Utils;

  const FONT_CANDIDATES = [
    'Arial',
    'Arial Black',
    'Avenir',
    'Calibri',
    'Cambria',
    'Comic Sans MS',
    'Consolas',
    'Courier New',
    'Fira Code',
    'Georgia',
    'Helvetica',
    'Helvetica Neue',
    'Impact',
    'Inter',
    'Menlo',
    'Monaco',
    'Palatino',
    'Roboto',
    'Segoe UI',
    'SF Pro Display',
    'Tahoma',
    'Times New Roman',
    'Trebuchet MS',
    'Verdana'
  ];

  async function collectCanvasFingerprint() {
    return safeAsync(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 280;
      canvas.height = 68;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { supported: false, hash: 'Unavailable', dataUrl: null };

      // Gradient background
      const grad = ctx.createLinearGradient(0, 0, 280, 68);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, '#1e3a5f');
      grad.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 280, 68);

      // Geometry
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.beginPath();
      ctx.arc(46, 34, 22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.beginPath();
      ctx.arc(70, 34, 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.font = 'bold 16px "Arial", sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText('ConnInspector Ω 123', 102, 29);

      ctx.font = '12px "Georgia", serif';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('Signal Probe · ★◆● ▲', 102, 49);

      const dataUrl = canvas.toDataURL('image/png');
      const hash = await hashString(dataUrl);
      return {
        supported: true,
        hash,
        dataUrl,
        byteLength: dataUrl.length
      };
    }, { supported: false, hash: 'Blocked / Error', dataUrl: null });
  }

  async function collectWebGLHash(webglData) {
    if (!webglData || !webglData.supported) {
      return { supported: false, hash: 'Unavailable' };
    }
    const payload = [
      webglData.contextType,
      webglData.vendor,
      webglData.renderer,
      webglData.unmaskedVendor,
      webglData.unmaskedRenderer,
      webglData.version,
      webglData.shadingLanguageVersion,
      webglData.maxTextureSize,
      webglData.maxVertexAttribs,
      (webglData.extensions || []).join(',')
    ].join('|');
    const hash = await hashString(payload);
    return { supported: true, hash };
  }

  async function collectAudioHash() {
    const OfflineCtx = safe(() => window.OfflineAudioContext || window.webkitOfflineAudioContext || null, null);
    if (!OfflineCtx) {
      return { supported: false, hash: 'Unavailable' };
    }
    return safeAsync(async () => {
      const ctx = new OfflineCtx(1, 44100, 44100);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(10000, ctx.currentTime);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-50, ctx.currentTime);
      comp.knee.setValueAtTime(40, ctx.currentTime);
      comp.ratio.setValueAtTime(12, ctx.currentTime);
      comp.attack.setValueAtTime(0, ctx.currentTime);
      comp.release.setValueAtTime(0.25, ctx.currentTime);

      osc.connect(comp);
      comp.connect(ctx.destination);
      osc.start(0);

      const rendered = await Promise.race([
        ctx.startRendering(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1800))
      ]);
      const channel = rendered.getChannelData(0);
      let sum = 0;
      for (let i = 4500; i < 5000; i++) {
        sum += Math.abs(channel[i] || 0);
      }
      const hash = await hashString(sum.toFixed(12) + ':' + channel.length);
      return { supported: true, hash, sampleSum: sum.toFixed(8) };
    }, { supported: false, hash: 'Unavailable / Blocked' });
  }

  function detectInstalledFonts() {
    return safe(() => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return [];

      const testString = 'mmmmmmmmmmlli1WW@#%';
      const baseSize = '72px';
      const bases = ['monospace', 'sans-serif', 'serif'];
      const baseWidths = {};
      for (const base of bases) {
        ctx.font = baseSize + ' ' + base;
        baseWidths[base] = ctx.measureText(testString).width;
      }

      const detected = [];
      for (const font of FONT_CANDIDATES) {
        let matched = false;
        for (const base of bases) {
          ctx.font = baseSize + ' "' + font + '", ' + base;
          const width = ctx.measureText(testString).width;
          if (Math.abs(width - baseWidths[base]) > 0.1) {
            matched = true;
            break;
          }
        }
        if (matched) detected.push(font);
      }
      return detected;
    }, []);
  }

  async function collectFingerprint(webglData) {
    const [canvasFp, webglFp, audioFp] = await Promise.all([
      collectCanvasFingerprint(),
      collectWebGLHash(webglData),
      collectAudioHash()
    ]);
    const fonts = detectInstalledFonts();
    const fontsHash = await hashString(fonts.join('|'));

    const combinedPayload = [
      canvasFp.hash,
      webglFp.hash,
      audioFp.hash,
      fontsHash,
      safe(() => navigator.userAgent, ''),
      safe(() => navigator.language, ''),
      safe(() => screen.width + 'x' + screen.height + 'x' + screen.colorDepth, ''),
      safe(() => navigator.hardwareConcurrency || '', ''),
      safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone || '', '')
    ].join('||');

    const combinedHash = await hashString(combinedPayload);
    const hashAlgorithm = combinedHash.startsWith('fnv64-') ? 'FNV-64 (fallback, non-secure context)' : 'SHA-256 (Web Crypto)';

    return {
      algorithm: hashAlgorithm,
      combinedHash,
      canvas: canvasFp,
      webgl: webglFp,
      audio: audioFp,
      fonts: {
        checkedCount: FONT_CANDIDATES.length,
        detectedCount: fonts.length,
        detected: fonts,
        hash: fontsHash
      }
    };
  }

  CI.Collectors.collectFingerprint = collectFingerprint;
})();
