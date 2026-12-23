# Connection Inspector

A zero-dependency static website that inspects and displays detailed telemetry, network context, hardware traits, and browser API abilities for incoming client connections.

## Features

- **Overview KPIs**: Public IP (with live Proxy/VPN/Tor badge), connection status, browser/OS, device/viewport, CPU/RAM, and a circular Web API Capability Score gauge.
- **Network & Timing**: Parallel multi-provider IP/Geo/ASN lookup (`ip.sb`, `ipquery.io`, `freeipapi.com`, `geojs.io`, `cloudflare`, plus fallback/extended `ipapi.co`, `ipwho.is`, `ipify` and on-demand dual-stack `api-ipv4.ip.sb` / `api-ipv6.ip.sb`), origin security context, Network Information API, and a visual Navigation Timing waterfall.
- **Proxy & Tor Detection**: Live hourly Tor exit node list check, provider Tor/proxy/VPN/datacenter risk flags (`ipquery.io`, `freeipapi.com`), Cloudflare WARP detection, hosting/VPN ASN keyword heuristics, multi-provider exit IP consistency check, timezone UTC-offset comparison, Tor Browser / RFP client heuristics, and opt-in WebRTC leak cross-check.
- **Browser & Identity**: Parsed User-Agent, User-Agent Client Hints (including high-entropy values), privacy signals (`DNT`, `GPC`), automation detection, and language metadata.
- **Locale & Time**: Live local clock, IANA timezone, UTC offset, DST status, and `Intl` defaults.
- **Hardware & GPU**: Logical cores, device memory, screen/viewport metrics, CSS media preferences, WebGL/WebGL2 GPU & extension inspector, WebGPU adapter details, and Battery status.
- **Media & Codecs**: Video/audio codec support matrix (`canPlayType`, `MediaSource`, `MediaCapabilities`), image format decoding, media device enumeration, Web Audio, and Speech APIs.
- **Storage & Permissions**: Origin storage quota estimate, persistence/worker API tests, and non-intrusive Permissions API matrix.
- **Web API Abilities**: 65+ feature checks across 6 categories with status and category filters.
- **Fingerprint Preview**: Client-side Canvas, WebGL, Audio, and Font hashes with a visual canvas preview (educational only; never transmitted).
- **Interactive Probes**: Strictly opt-in buttons for Latency/RTT pings, WebRTC ICE discovery, Geolocation, Clipboard, Notifications, Vibration, Screen Wake Lock, and unlocking media device labels.
- **Live Event Monitor & Export**: Real-time change log, global search, dark/light theme toggle, Copy JSON, Export JSON, and Export Markdown.

## Privacy & Local-Only Mode

- No intrusive permission prompts run on page load.
- All fingerprinting, codec, storage, and hardware inspections run entirely locally in the browser.
- Toggle **Local-Only** in the header to disable external public IP/geolocation lookups and public latency ping targets.

## Running Locally

You can open `index.html` directly in a browser, or serve it with any static HTTP server (recommended so HTTPS/localhost-only APIs like Clipboard, Web Crypto, and StorageManager are available):

```bash
python3 -m http.server 8765 --directory /Volumes/Random/Builds/connection-inspector
```

Then visit `http://127.0.0.1:8765`.

## Sibling Editions

- **Connection Inspector Lite** (ultra-lightweight ES3 / CSS 2.1 edition for legacy handsets like N900, iOS 4+, Android 2.3+, Symbian, KaiOS, retro PCs IE 6–11, and embedded browsers):
  - Live: https://theskanthunt42.github.io/connection-inspector-lite/
  - Repo: https://github.com/theskanthunt42/connection-inspector-lite
- **Connection Inspector TXT** (text-based browsers `links`/`links2`/`lynx`/`w3m`/`elinks`, pure-HTML zero-JS core, split frames, and offline acid tests):
  - Live: https://theskanthunt42.github.io/connection-inspector-txt/
  - Repo: https://github.com/theskanthunt42/connection-inspector-txt
