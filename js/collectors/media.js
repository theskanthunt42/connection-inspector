(function () {
  'use strict';

  const CI = (window.ConnInspector = window.ConnInspector || {});
  CI.Collectors = CI.Collectors || {};
  const { safe, safeAsync } = CI.Utils;

  const VIDEO_CODECS = [
    { name: 'H.264 (AVC Baseline)', mime: 'video/mp4; codecs="avc1.42E01E"', width: 1280, height: 720, bitrate: 2500000, framerate: 30 },
    { name: 'H.264 (AVC High)', mime: 'video/mp4; codecs="avc1.640028"', width: 1920, height: 1080, bitrate: 6000000, framerate: 30 },
    { name: 'H.265 (HEVC Main)', mime: 'video/mp4; codecs="hvc1.1.6.L93.B0"', width: 1920, height: 1080, bitrate: 5000000, framerate: 30 },
    { name: 'VP8 (WebM)', mime: 'video/webm; codecs="vp8"', width: 1280, height: 720, bitrate: 2000000, framerate: 30 },
    { name: 'VP9 (Profile 0)', mime: 'video/webm; codecs="vp09.00.10.08"', width: 1920, height: 1080, bitrate: 4000000, framerate: 30 },
    { name: 'AV1 (Main 8-bit)', mime: 'video/mp4; codecs="av01.0.08M.08"', width: 1920, height: 1080, bitrate: 3500000, framerate: 30 },
    { name: 'Theora (Ogg)', mime: 'video/ogg; codecs="theora"', width: 640, height: 480, bitrate: 1000000, framerate: 30, skipMediaCaps: true },
    { name: 'MPEG-4 Visual', mime: 'video/mp4; codecs="mp4v.20.8"', width: 640, height: 480, bitrate: 1000000, framerate: 30, skipMediaCaps: true }
  ];

  const AUDIO_CODECS = [
    { name: 'Opus (WebM)', mime: 'audio/webm; codecs="opus"' },
    { name: 'AAC-LC (MP4)', mime: 'audio/mp4; codecs="mp4a.40.2"' },
    { name: 'MP3', mime: 'audio/mpeg' },
    { name: 'FLAC', mime: 'audio/flac' },
    { name: 'Vorbis (Ogg)', mime: 'audio/ogg; codecs="vorbis"' },
    { name: 'WAV / PCM', mime: 'audio/wav; codecs="1"' },
    { name: 'Dolby AC-3', mime: 'audio/mp4; codecs="ac-3"' },
    { name: 'Dolby E-AC-3', mime: 'audio/mp4; codecs="ec-3"' }
  ];

  function checkImageDataUri(dataUri) {
    return new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(false), 1500);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img.width > 0 && img.height > 0);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      img.src = dataUri;
    });
  }

  async function collectImageFormats() {
    const tests = [
      {
        name: 'WebP (Lossy)',
        uri: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
      },
      {
        name: 'WebP (Lossless)',
        uri: 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
      },
      {
        name: 'AVIF',
        uri: 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscnAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A='
      },
      {
        name: 'SVG',
        uri: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxIiBoZWlnaHQ9IjEiLz4='
      },
      {
        name: 'PNG',
        uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
      },
      {
        name: 'GIF',
        uri: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
      }
    ];

    const results = await Promise.all(
      tests.map(async (t) => ({
        name: t.name,
        supported: await safeAsync(() => checkImageDataUri(t.uri), false)
      }))
    );
    return results;
  }

  async function collectMediaDevices() {
    if (!safe(() => navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function', false)) {
      return {
        supported: false,
        counts: { audioinput: 0, videoinput: 0, audiooutput: 0 },
        labelsVisible: false,
        devices: []
      };
    }

    const list = await safeAsync(() => navigator.mediaDevices.enumerateDevices(), []);
    const counts = { audioinput: 0, videoinput: 0, audiooutput: 0 };
    let labelsVisible = false;
    const devices = (list || []).map((d) => {
      if (d.kind in counts) counts[d.kind] += 1;
      if (d.label) labelsVisible = true;
      return {
        kind: d.kind,
        label: d.label || '(hidden — grant permission to reveal)',
        deviceId: d.deviceId ? d.deviceId.slice(0, 12) + (d.deviceId.length > 12 ? '…' : '') : '(masked)',
        groupId: d.groupId ? d.groupId.slice(0, 8) + (d.groupId.length > 8 ? '…' : '') : '(masked)'
      };
    });

    return {
      supported: true,
      counts,
      total: devices.length,
      labelsVisible,
      devices
    };
  }

  function collectAudioAndSpeech() {
    const AudioCtx = safe(() => window.AudioContext || window.webkitAudioContext || null, null);
    let audio = { supported: false };
    if (AudioCtx) {
      const ctx = safe(() => new AudioCtx(), null);
      if (ctx) {
        audio = {
          supported: true,
          sampleRate: safe(() => ctx.sampleRate, null),
          maxChannelCount: safe(() => ctx.destination.maxChannelCount, null),
          baseLatency: safe(() => (typeof ctx.baseLatency === 'number' ? Math.round(ctx.baseLatency * 10000) / 10 : null), null),
          outputLatency: safe(() => (typeof ctx.outputLatency === 'number' ? Math.round(ctx.outputLatency * 10000) / 10 : null), null),
          state: safe(() => ctx.state, 'unknown')
        };
        safe(() => ctx.close && ctx.close(), null);
      }
    }

    const speechSynthesisSupported = safe(() => 'speechSynthesis' in window && typeof window.speechSynthesis.getVoices === 'function', false);
    const voicesCount = speechSynthesisSupported ? safe(() => window.speechSynthesis.getVoices().length, 0) : 0;
    const speechRecognitionSupported = safe(() => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition), false);

    return {
      audio,
      speech: {
        synthesisSupported: speechSynthesisSupported,
        voicesCount,
        recognitionSupported: speechRecognitionSupported
      }
    };
  }

  function collectCodecsSync() {
    const videoEl = safe(() => document.createElement('video'), null);
    const audioEl = safe(() => document.createElement('audio'), null);
    const hasMSE = safe(() => typeof window.MediaSource === 'function' && typeof window.MediaSource.isTypeSupported === 'function', false);

    const video = VIDEO_CODECS.map((c) => ({
      name: c.name,
      mime: c.mime,
      canPlayType: videoEl ? safe(() => videoEl.canPlayType(c.mime) || 'no', 'error') : 'unavailable',
      mse: hasMSE ? safe(() => window.MediaSource.isTypeSupported(c.mime), false) : null,
      decodingInfo: null
    }));

    const audio = AUDIO_CODECS.map((c) => ({
      name: c.name,
      mime: c.mime,
      canPlayType: audioEl ? safe(() => audioEl.canPlayType(c.mime) || 'no', 'error') : 'unavailable',
      mse: hasMSE ? safe(() => window.MediaSource.isTypeSupported(c.mime), false) : null
    }));

    return { hasMSE, video, audio };
  }

  async function collectMedia() {
    const codecs = collectCodecsSync();
    const hasMediaCapabilities = safe(
      () => navigator.mediaCapabilities && typeof navigator.mediaCapabilities.decodingInfo === 'function',
      false
    );

    if (hasMediaCapabilities) {
      await Promise.all(
        VIDEO_CODECS.map(async (c, idx) => {
          if (c.skipMediaCaps) return;
          const info = await safeAsync(
            () =>
              navigator.mediaCapabilities.decodingInfo({
                type: 'file',
                video: {
                  contentType: c.mime,
                  width: c.width,
                  height: c.height,
                  bitrate: c.bitrate,
                  framerate: c.framerate
                }
              }),
            null
          );
          if (info) {
            codecs.video[idx].decodingInfo = {
              supported: Boolean(info.supported),
              smooth: Boolean(info.smooth),
              powerEfficient: Boolean(info.powerEfficient)
            };
          }
        })
      );
    }

    const [images, devices] = await Promise.all([collectImageFormats(), collectMediaDevices()]);
    const audioSpeech = collectAudioAndSpeech();

    return {
      codecs,
      images,
      devices,
      audio: audioSpeech.audio,
      speech: audioSpeech.speech
    };
  }

  CI.Collectors.collectMedia = collectMedia;
  CI.Collectors.collectMediaDevices = collectMediaDevices;
})();
