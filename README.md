<p align="center">
  <img src="assets/banner.png" alt="AniSource — Open Extension & Stream Provider Hub" width="100%" />
</p>

<p align="center">
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-20%2B%20ESM-18181b?style=for-the-badge&logo=node.js&logoColor=ffffff&labelColor=09090b" alt="Node.js 20+" /></a>
  <img src="https://img.shields.io/badge/Dependencies-Zero-18181b?style=for-the-badge&labelColor=09090b" alt="Zero Dependencies" />
  <a href="#supported-providers"><img src="https://img.shields.io/badge/Providers-13%20Modules-e11d48?style=for-the-badge&labelColor=09090b" alt="13 Modules" /></a>
  <a href="#supported-providers"><img src="https://img.shields.io/badge/Live%20Verified-10%2F13-16a34a?style=for-the-badge&labelColor=09090b" alt="10/13 Live Verified" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-18181b?style=for-the-badge&labelColor=09090b" alt="MIT License" /></a>
  <a href="https://ko-fi.com/maximilian54"><img src="https://img.shields.io/badge/Support%20on%20Ko--fi-ff5e5b?style=for-the-badge&logo=kofi&logoColor=white" alt="Support on Ko-fi" /></a>
</p>

<p align="center">
  <strong>Zero-dependency ES module toolkit</strong> of HLS stream resolvers, catalog readers, and media providers for anime, manga, manhwa, shorts, and art extensions. Import any provider directly or mount it inside Stremio-compatible addons and custom media clients.
</p>

---

## Supported Providers

<sub>Status legend: ✅ Working (live-verified) · ⚠️ Geo/Mirror (requires VPN or custom <code>*_ORIGIN</code> env mirror in ISP-blocked regions) · ❌ Upstream layout changed</sub>

<table>
  <thead>
    <tr>
      <th align="center" width="56">Site</th>
      <th align="left">Provider</th>
      <th align="center" width="76">Status</th>
      <th align="left">Kind</th>
      <th align="left">Module</th>
      <th align="left">Dev Server Routes</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="assets/logos/anipm.png" width="36" height="36" alt="ani.pm" /></td>
      <td><strong><a href="https://anipm.pk">ani.pm</a></strong><br/><sub>Anime Only · Sub / Dub + Hardsub</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/anipm.mjs"><code>anipm.mjs</code></a></td>
      <td><code>/anipm/search?q=</code><br/><code>/anipm/series/:routeId</code><br/><code>/anipm/resolve?url=&amp;lang=&amp;server=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/kotoplay.png" width="36" height="36" alt="KotoPlay" /></td>
      <td><strong><a href="https://kotoplay.to">KotoPlay</a></strong><br/><sub>Anime · Sub / Dub + Subtitles</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/kotoplay.mjs"><code>kotoplay.mjs</code></a></td>
      <td><code>/kotoplay/trending</code> · <code>/kotoplay/search?q=</code><br/><code>/kotoplay/series/:routeId</code><br/><code>/kotoplay/resolve?url=&amp;lang=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/jkanime.png" width="36" height="36" alt="JKAnime" /></td>
      <td><strong><a href="https://jkanime.net">JKAnime</a></strong><br/><sub>Spanish Anime · jkplayer HLS + Embeds</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>hls+embed</code></td>
      <td><a href="sources/anime/jkanime.mjs"><code>jkanime.mjs</code></a></td>
      <td><code>/jkanime/search?q=</code><br/><code>/jkanime/anime/:slug</code><br/><code>/jkanime/episode?slug=&amp;ep=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/tioanime.png" width="36" height="36" alt="TioAnime" /></td>
      <td><strong><a href="https://tioanime.com">TioAnime</a></strong><br/><sub>Spanish Anime · Multi-Server Embeds</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>embed</code></td>
      <td><a href="sources/anime/tioanime.mjs"><code>tioanime.mjs</code></a></td>
      <td><code>/tioanime/latest</code> · <code>/tioanime/search?q=</code><br/><code>/tioanime/anime/:slug</code><br/><code>/tioanime/episode?slug=&amp;ep=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/monoschinos.png" width="36" height="36" alt="MonosChinos" /></td>
      <td><strong><a href="https://monoschinos.st">MonosChinos</a></strong><br/><sub>Spanish Anime · Decoded Player Embeds</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>embed</code></td>
      <td><a href="sources/anime/monoschinos.mjs"><code>monoschinos.mjs</code></a></td>
      <td><code>/monoschinos/search?q=</code><br/><code>/monoschinos/anime/:slug</code><br/><code>/monoschinos/episode?ep=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/reanime.png" width="36" height="36" alt="Reanime" /></td>
      <td><strong><a href="https://reanime.cz">Reanime</a></strong><br/><sub>Anime · Multi-Server HLS</sub></td>
      <td align="center">✅</td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/reanime.mjs"><code>reanime.mjs</code></a></td>
      <td><code>/reanime/resolve?url=</code><br/><code>/reanime/sources?url=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/animeflv.png" width="36" height="36" alt="AnimeFLV" /></td>
      <td><strong><a href="https://www3.animeflv.net">AnimeFLV</a></strong><br/><sub>Spanish Anime · Set <code>ANIMEFLV_ORIGIN</code> if blocked</sub></td>
      <td align="center">⚠️</td>
      <td><code>anime</code> · <code>embed</code></td>
      <td><a href="sources/anime/animeflv.mjs"><code>animeflv.mjs</code></a></td>
      <td><code>/animeflv/latest</code> · <code>/animeflv/search?q=</code><br/><code>/animeflv/anime/:slug</code><br/><code>/animeflv/episode?slug=&amp;ep=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/hianime.png" width="36" height="36" alt="HiAnime" /></td>
      <td><strong><a href="https://hianime.to">HiAnime + MegaCloud</a></strong><br/><sub>Anime HLS · Set <code>HIANIME_ORIGIN</code> if blocked</sub></td>
      <td align="center">⚠️</td>
      <td><code>anime</code> · <code>hls</code></td>
      <td><a href="sources/anime/hianime.mjs"><code>hianime.mjs</code></a></td>
      <td><code>/hianime/search?q=</code> · <code>/hianime/episodes/:id</code><br/><code>/hianime/servers/:epId</code><br/><code>/hianime/sources?serverId=&amp;lang=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/manhwaweb.png" width="36" height="36" alt="ManhwaWeb" /></td>
      <td><strong><a href="https://manhwaweb.com">ManhwaWeb</a></strong><br/><sub>Manga &amp; Manhwa · Image Proxy</sub></td>
      <td align="center">✅</td>
      <td><code>manga</code> · <code>reader</code></td>
      <td><a href="sources/manga/manhwaweb.mjs"><code>manhwaweb.mjs</code></a></td>
      <td><code>/mw/library</code> · <code>/mw/search?q=</code><br/><code>/mw/series/:id[/:chapter]</code><br/><code>/mw/img?u=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/nexus.png" width="36" height="36" alt="Nexus Scanlation" /></td>
      <td><strong><a href="https://nexusscanlation.com">Nexus Scanlation</a></strong><br/><sub>Manga &amp; Manhwa · CDN Image Proxy</sub></td>
      <td align="center">✅</td>
      <td><code>manga</code> · <code>reader</code></td>
      <td><a href="sources/manga/nexus.mjs"><code>nexus.mjs</code></a></td>
      <td><code>/nexus/catalog</code> · <code>/nexus/search?q=</code><br/><code>/nexus/series/:slug</code><br/><code>/nexus/chapter/:slug/:ch</code> · <code>/nexus/img?u=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/manga18.png" width="36" height="36" alt="Manga18" /></td>
      <td><strong><a href="https://manga18.me">Manga18</a></strong><br/><sub>18+ Manga · Upstream HTML changed</sub></td>
      <td align="center">❌</td>
      <td><code>manga</code> · <code>18+</code></td>
      <td><a href="sources/manga/manga18.mjs"><code>manga18.mjs</code></a></td>
      <td><code>/manga18/search?q=</code> · <code>/manga18/genres</code><br/><code>/manga18/title?id=</code> · <code>/manga18/chapter?id=</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/toonspace.png" width="36" height="36" alt="ToonSpace" /></td>
      <td><strong><a href="https://toon.space">ToonSpace</a></strong><br/><sub>Animated Episodes &amp; Vertical Shorts</sub></td>
      <td align="center">✅</td>
      <td><code>shorts</code> · <code>video</code></td>
      <td><a href="sources/shorts/toonspace.mjs"><code>toonspace.mjs</code></a></td>
      <td><code>/ts/feed</code> · <code>/ts/shorts</code> · <code>/ts/search?q=</code><br/><code>/ts/toon/:id</code> · <code>/ts/stream/:kind/:id</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/logos/rule34.png" width="36" height="36" alt="Rule34 World" /></td>
      <td><strong><a href="https://rule34.world">Rule34 World</a></strong><br/><sub>18+ Art Board · Tag Search &amp; Stream</sub></td>
      <td align="center">✅</td>
      <td><code>art</code> · <code>18+</code></td>
      <td><a href="sources/art/rule34.mjs"><code>rule34.mjs</code></a></td>
      <td><code>/r34/latest</code> · <code>/r34/search?tags=</code><br/><code>/r34/post/:id</code> · <code>/r34/stream/:id</code></td>
    </tr>
  </tbody>
</table>

---

## Quick Start

Requires **Node.js 20+**. Zero `npm install` needed.

```bash
git clone https://github.com/greenman9909-cmd/AniSource.git
cd AniSource
npm run check
npm start
```

Server listens on `http://127.0.0.1:8788`:

| Endpoint | Description |
|---|---|
| `GET /health` | Server health check & active provider list |
| `GET /sources` | Full provider registry with site metadata, logos, and routes |
| `GET /manifest.json` | Stremio-compatible addon manifest skeleton |
| `GET /assets/logos/<id>.png` | Static PNG provider icons for custom client UIs |

---

## Direct Module Usage

Every provider ships as a standalone ES module with zero external dependencies:

```js
import { anipm, jkanime, kotoplay, nexus } from "./sources/index.mjs";

// Search ani.pm anime catalog and resolve an episode HLS stream
const hits = await anipm.search("frieren");
const ep = await anipm.resolveEpisode(
  `https://anipm.pk/anime/${hits.items[0].routeId}?ep=1`,
  { lang: "sub" },
);

// Extract Spanish episode servers + jkplayer HLS from JKAnime
const jk = await jkanime.getEpisode("sousou-no-frieren", 1);

// Fetch trending anime on KotoPlay
const trending = await kotoplay.getTrending(1);

// Browse Nexus Scanlation catalog
const manga = await nexus.catalog({ page: 1 });
```

---

## Repository Structure

```text
AniSource/
├── assets/
│   ├── banner.png                # Hero banner artwork
│   └── logos/                    # Official website logos (PNG) for all 13 providers
├── core/                         # Shared zero-dependency utilities
│   ├── cache.mjs                 # In-memory TTL / LRU caching
│   ├── hls.mjs                   # HLS master & media playlist parser + URL rewriter
│   ├── slug.mjs                  # Title slugification & episode matching helpers
│   ├── tokens.mjs                # HMAC-signed relay tokens & upstream URL checks
│   └── upstream.mjs              # Lightweight fetch & user-agent helper
├── sources/
│   ├── index.mjs                 # Central registry exporting all 13 providers + logo metadata
│   ├── anime/                    # anipm · kotoplay · jkanime · tioanime · monoschinos · animeflv · hianime · reanime
│   ├── manga/                    # manhwaweb · nexus · manga18
│   ├── shorts/                   # toonspace
│   └── art/                      # rule34
├── templates/
│   └── custom-source.mjs         # Starter template for new community providers
├── server.mjs                    # Unified zero-dependency local dev server
├── CONTRIBUTING.md               # Guide for adding sources & building extensions
└── LICENSE                       # MIT License
```

---

## Contributing & Support

- **Add or fix a provider:** Copy [`templates/custom-source.mjs`](templates/custom-source.mjs) and follow [`CONTRIBUTING.md`](CONTRIBUTING.md).
- **Support development:** AniSource is free and open source. If these modules save you time, you can [buy me a coffee on Ko-fi](https://ko-fi.com/maximilian54).

<p align="center">
  <a href="https://ko-fi.com/maximilian54"><img src="https://img.shields.io/badge/Support%20on%20Ko--fi-ff5e5b?style=for-the-badge&logo=kofi&logoColor=white" alt="Support on Ko-fi" /></a>
</p>
