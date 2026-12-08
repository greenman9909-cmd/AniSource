# Contributing & Building Extensions with AniSource

AniSource is organized so every provider is a self-contained ES module (`sources/<category>/<name>.mjs`) that can be imported directly by any Node.js, Electron, Cloudflare Worker, or Stremio-compatible `manifest.json` addon.

## Adding a New Source Provider

1. Copy [`templates/custom-source.mjs`](templates/custom-source.mjs) into `sources/<category>/<your-source>.mjs` (`anime`, `movies`, `manga`, `shorts`, or `art`).
2. Keep modules pure ESM with native `fetch` and helpers from `core/` (`cache.mjs`, `hls.mjs`, `slug.mjs`, `tokens.mjs`, `upstream.mjs`).
3. Export normalized functions (`search`, `detail`, `resolveStream` / `chapter`) and register your module in `sources/index.mjs`.
4. Mount its routes in `server.mjs` and verify with:

```bash
npm run check
npm start
```

## Wrapping a Source as a `manifest.json` Addon

Any client supporting standard `manifest.json` catalogs and stream endpoints can consume AniSource by returning:

- `GET /manifest.json` — Addon ID, version, resources (`catalog`, `meta`, `stream`), and supported types.
- `GET /catalog/:type/:id.json` — Array of `{ id, type, name, poster }`.
- `GET /stream/:type/:id.json` — Array of `{ title, url, behaviorHints: { notWebReady, proxyHeaders } }`.

Use `core/hls.mjs` (`rewriteMaster` / `rewriteMedia`) and `core/tokens.mjs` (`signToken` / `verifyToken`) whenever an upstream CDN requires custom `Referer` / `Origin` headers or HMAC-signed relay URLs.
