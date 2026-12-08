# AniSource

A modular, community-driven toolkit of **extension providers, HLS utilities, and catalog readers** for anime, manga, manhwa, shorts, and art applications. Built with zero-dependency Node.js 20+ ESM so developers can import individual modules directly or wrap them into Stremio-compatible `manifest.json` addons and custom media clients.

---

## Repository Structure

```text
AniSource/
├── core/                         # Shared extension utilities
│   ├── cache.mjs                 # In-memory TTL / LRU caching
│   ├── hls.mjs                   # HLS master & media playlist parser + URL rewriter
│   ├── slug.mjs                  # Title slugification & episode matching helpers
│   ├── tokens.mjs                # HMAC-signed relay tokens & upstream URL checks
│   └── upstream.mjs              # Lightweight fetch & user-agent helper
├── sources/
│   ├── index.mjs                 # Central registry exporting all providers
│   ├── anime/
│   │   └── reanime.mjs           # reanime.cz HLS extraction API
│   ├── manga/
│   │   ├── manhwaweb.mjs         # manhwaweb.com catalog, chapters & image proxy
│   │   └── manga18.mjs           # manga18.me search, title & chapter pages (18+)
│   ├── shorts/
│   │   └── toonspace.mjs         # toon.space animated episodes & vertical feed
│   └── art/
│       └── rule34.mjs            # rule34.world tag search, posts & media stream (18+)
├── templates/
│   └── custom-source.mjs         # 30-line starter template for new extensions
├── server.mjs                    # Unified zero-dependency local dev server
├── CONTRIBUTING.md               # Guide for adding sources & building extensions
└── LICENSE                       # MIT License
```

---

## Quick Start

Requires **Node.js 20+**. Zero `npm install` needed.

```bash
git clone https://github.com/greenman9909-cmd/AniSource.git
cd AniSource
npm run check
npm start
```

Server starts at `http://127.0.0.1:8788`.

- `GET /health` — Health check & active provider list
- `GET /sources` — Full registry of available providers and routes
- `GET /manifest.json` — Stremio-compatible addon manifest skeleton

---

## Available Providers

| Category | Provider | Module | Key Endpoints |
|---|---|---|---|
| **Anime (HLS)** | **Reanime** | `sources/anime/reanime.mjs` | `GET /reanime/resolve?url=`, `GET /reanime/sources?url=` |
| **Manga / Manhwa** | **ManhwaWeb** | `sources/manga/manhwaweb.mjs` | `GET /mw/library`, `/mw/search?q=`, `/mw/new`, `/mw/latest`, `/mw/series/:id[/:chapter]`, `/mw/chapter/:id`, `/mw/author/:id`, `/mw/img?u=` |
| **Manga (18+)** | **Manga18** | `sources/manga/manga18.mjs` | `GET /manga18/search?q=`, `/manga18/genres`, `/manga18/title?id=`, `/manga18/chapters?id=`, `/manga18/chapter?id=` |
| **Shorts & Episodes** | **ToonSpace** | `sources/shorts/toonspace.mjs` | `GET /ts/resolve?url=`, `/ts/feed`, `/ts/shorts`, `/ts/search?q=`, `/ts/explore`, `/ts/toon/:id`, `/ts/episode/:id`, `/ts/stream/:kind/:id` |
| **Art Board (18+)** | **Rule34 World** | `sources/art/rule34.mjs` | `GET /r34/latest`, `/r34/search?tags=`, `/r34/tag/:name`, `/r34/tags?q=`, `/r34/post/:id`, `/r34/stream/:id` |

---

## Using a Provider Inside Your Own Extension

Every provider is a standalone ES module with zero external dependencies:

```js
import { manhwaweb, reanime } from "./sources/index.mjs";

// Search ManhwaWeb catalog
const results = await manhwaweb.library({ q: "solo" });

// Resolve HLS sources from a Reanime episode URL
const stream = await reanime.getSources("https://reanime.cz/...");
```

Want to build your own provider or wrap these into a `manifest.json` extension? Copy [`templates/custom-source.mjs`](templates/custom-source.mjs) and read [`CONTRIBUTING.md`](CONTRIBUTING.md).
