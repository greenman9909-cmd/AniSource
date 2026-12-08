<p align="center">
  <img src="assets/banner.svg" alt="AniSource — Modular Extension & Provider Hub" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20%2B%20ESM-38bdf8?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-818cf8?style=for-the-badge" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/Providers-7%20Ready-c084fc?style=for-the-badge" alt="7 Providers" />
  <img src="https://img.shields.io/badge/License-MIT-34d399?style=for-the-badge" alt="MIT License" />
</p>

---

A modular, community-driven toolkit of **extension providers, HLS resolvers, and catalog readers** for anime, manga, manhwa, shorts, and art applications. Built with **zero-dependency Node.js 20+ ESM** so developers can import individual modules directly or wrap them into Stremio-compatible `manifest.json` addons and custom media clients.

## Supported Providers

<table>
  <thead>
    <tr>
      <th align="center">Logo</th>
      <th align="left">Provider</th>
      <th align="left">Category</th>
      <th align="left">Module</th>
      <th align="left">Key Endpoints</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="assets/logos/anipm.png" width="36" height="36" alt="ani.pm" /></td>
      <td><strong><a href="https://anipm.pk">ani.pm</a></strong><br/><sub>Anime Only · Sub / Dub + Hardsub</sub></td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/anipm.mjs"><code>sources/anime/anipm.mjs</code></a></td>
      <td><code>/anipm/search?q=</code><br/><code>/anipm/series/:routeId</code><br/><code>/anipm/resolve?url=&amp;lang=&amp;server=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/kotoplay.png" width="36" height="36" alt="KotoPlay" /></td>
      <td><strong><a href="https://kotoplay.to">KotoPlay</a></strong><br/><sub>Anime · Sub / Dub + Subtitles</sub></td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/kotoplay.mjs"><code>sources/anime/kotoplay.mjs</code></a></td>
      <td><code>/kotoplay/trending</code> · <code>/kotoplay/search?q=</code><br/><code>/kotoplay/series/:routeId</code><br/><code>/kotoplay/resolve?url=&amp;lang=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/reanime.png" width="36" height="36" alt="Reanime" /></td>
      <td><strong><a href="https://reanime.cz">Reanime</a></strong><br/><sub>Anime · Multi-Server HLS</sub></td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/reanime.mjs"><code>sources/anime/reanime.mjs</code></a></td>
      <td><code>/reanime/resolve?url=</code><br/><code>/reanime/sources?url=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/manhwaweb.png" width="36" height="36" alt="ManhwaWeb" /></td>
      <td><strong><a href="https://manhwaweb.com">ManhwaWeb</a></strong><br/><sub>Manga &amp; Manhwa · Image Proxy</sub></td>
      <td><code>manga</code> · <code>reader</code></td>
      <td><a href="sources/manga/manhwaweb.mjs"><code>sources/manga/manhwaweb.mjs</code></a></td>
      <td><code>/mw/library</code> · <code>/mw/search?q=</code><br/><code>/mw/series/:id[/:chapter]</code><br/><code>/mw/img?u=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/manga18.png" width="36" height="36" alt="Manga18" /></td>
      <td><strong><a href="https://manga18.me">Manga18</a></strong><br/><sub>18+ Manga · Chapters &amp; Genres</sub></td>
      <td><code>manga</code> · <code>18+</code></td>
      <td><a href="sources/manga/manga18.mjs"><code>sources/manga/manga18.mjs</code></a></td>
      <td><code>/manga18/search?q=</code> · <code>/manga18/genres</code><br/><code>/manga18/title?id=</code> · <code>/manga18/chapter?id=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/toonspace.png" width="36" height="36" alt="ToonSpace" /></td>
      <td><strong><a href="https://toon.space">ToonSpace</a></strong><br/><sub>Animated Episodes &amp; Vertical Shorts</sub></td>
      <td><code>shorts</code> · <code>video</code></td>
      <td><a href="sources/shorts/toonspace.mjs"><code>sources/shorts/toonspace.mjs</code></a></td>
      <td><code>/ts/feed</code> · <code>/ts/shorts</code> · <code>/ts/search?q=</code><br/><code>/ts/toon/:id</code> · <code>/ts/stream/:kind/:id</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/rule34.png" width="36" height="36" alt="Rule34 World" /></td>
      <td><strong><a href="https://rule34.world">Rule34 World</a></strong><br/><sub>18+ Art Board · Tag Search &amp; Stream</sub></td>
      <td><code>art</code> · <code>18+</code></td>
      <td><a href="sources/art/rule34.mjs"><code>sources/art/rule34.mjs</code></a></td>
      <td><code>/r34/latest</code> · <code>/r34/search?tags=</code><br/><code>/r34/post/:id</code> · <code>/r34/stream/:id</code></td>
    </tr>
  </tbody>
</table>

---

## Repository Structure

```text
AniSource/
├── assets/
│   ├── banner.svg                # Project hero banner
│   └── logos/                    # Official website logos (PNG) for every provider
│       ├── anipm.png
│       ├── kotoplay.png
│       ├── reanime.png
│       ├── manhwaweb.png
│       ├── manga18.png
│       ├── toonspace.png
│       └── rule34.png
├── core/                         # Shared zero-dependency extension utilities
│   ├── cache.mjs                 # In-memory TTL / LRU caching
│   ├── hls.mjs                   # HLS master & media playlist parser + URL rewriter
│   ├── slug.mjs                  # Title slugification & episode matching helpers
│   ├── tokens.mjs                # HMAC-signed relay tokens & upstream URL checks
│   └── upstream.mjs              # Lightweight fetch & user-agent helper
├── sources/
│   ├── index.mjs                 # Central registry exporting all 7 providers + logo metadata
│   ├── anime/
│   │   ├── anipm.mjs             # anipm.pk anime catalog & Settlar HLS resolver
│   │   ├── kotoplay.mjs          # kotoplay.to anime catalog & MegaPlay HLS resolver
│   │   └── reanime.mjs           # reanime.cz HLS extraction API
│   ├── manga/
│   │   ├── manhwaweb.mjs         # manhwaweb.com catalog, chapters & image proxy
│   │   └── manga18.mjs           # manga18.me search, title & chapter pages (18+)
│   ├── shorts/
│   │   └── toonspace.mjs         # toon.space animated episodes & vertical feed
│   └── art/
│       └── rule34.mjs            # rule34.world tag search, posts & media stream (18+)
├── templates/
│   └── custom-source.mjs         # 30-line starter template for building new extensions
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

Server starts at `http://127.0.0.1:8788`:

- `GET /health` — Health check & active provider list
- `GET /sources` — Full provider registry (metadata, logos, and routes)
- `GET /manifest.json` — Stremio-compatible addon manifest skeleton
- `GET /assets/logos/<provider>.png` — Local provider icon assets

---

## Using a Provider Inside Your Own Extension

Every provider is a standalone ES module with zero external dependencies:

```js
import { anipm, kotoplay, manhwaweb } from "./sources/index.mjs";

// Search ani.pm anime catalog and resolve an episode HLS stream
const hits = await anipm.search("frieren");
const ep = await anipm.resolveEpisode(`https://anipm.pk/anime/${hits.items[0].routeId}?ep=1`, { lang: "sub" });

// Fetch trending anime on KotoPlay
const trending = await kotoplay.getTrending(1);

// Search ManhwaWeb catalog
const manga = await manhwaweb.library({ q: "solo" });
```

Want to build your own provider or wrap these into a `manifest.json` extension? Copy [`templates/custom-source.mjs`](templates/custom-source.mjs) and read [`CONTRIBUTING.md`](CONTRIBUTING.md).
