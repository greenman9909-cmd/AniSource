#!/usr/bin/env node
// language: JavaScript, file: server.mjs, runtime: Node.js 20+, target: AniSource Extension Dev Server
/**
 * AniSource — Modular extension & provider dev server.
 *
 * Routes:
 *   GET /health                        Server status
 *   GET /sources                       Registered source modules, logos, and route list
 *   GET /manifest.json                 Stremio-compatible addon manifest skeleton
 *   GET /assets/logos/:file            Provider website icons (PNG)
 *   GET /anipm/*                       anipm.pk anime catalog & Settlar HLS extraction
 *   GET /kotoplay/*                    kotoplay.to anime catalog & MegaPlay HLS extraction
 *   GET /jkanime/*                     jkanime.net Spanish anime catalog, jkplayer HLS & embeds
 *   GET /tioanime/*                    tioanime.com Spanish anime catalog, episodes & embeds
 *   GET /monoschinos/*                 monoschinos.st Spanish anime catalog, episodes & embeds
 *   GET /animeflv/*                    animeflv.net Spanish anime catalog, episodes & servers
 *   GET /hianime/*                     hianime.to + MegaCloud / MegaPlay HLS extraction
 *   GET /reanime/resolve | /sources    reanime.cz HLS extraction
 *   GET /mw/*                          manhwaweb.com catalog, chapters & image proxy
 *   GET /nexus/*                       nexusscanlation.com catalog, chapters & CDN image proxy
 *   GET /manga18/*                     manga18.me search, title & chapter pages
 *   GET /ts/*                          toon.space animated episodes, shorts & Range stream
 *   GET /r34/*                         rule34.world posts, tags & media stream
 */

import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { SOURCES, anipm, kotoplay, jkanime, tioanime, monoschinos, animeflv, hianime, reanime, manhwaweb, nexus, manga18, toonspace, rule34 } from "./sources/index.mjs";

const PORT = Number(process.env.PORT) || 8788;
const HOST = process.env.HOST || "127.0.0.1";
const ROOT_DIR = dirname(fileURLToPath(import.meta.url));
const LOGOS_DIR = join(ROOT_DIR, "assets", "logos");

const json = (res, code, obj, extra = {}) => {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(code, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    ...extra,
  });
  res.end(body);
};

const fail = (res, code, message) => json(res, code, { error: message });

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "*",
      });
      return res.end();
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || `${HOST}:${PORT}`}`);
    const p = url.pathname;

    if (p === "/" || p === "/health") {
      return json(res, 200, { ok: true, service: "AniSource", sources: SOURCES.map((s) => s.id) });
    }

    if (p === "/sources") {
      return json(res, 200, { sources: SOURCES });
    }

    if (p === "/manifest.json") {
      return json(res, 200, {
        id: "org.anisource.community",
        version: "1.1.0",
        name: "AniSource Extension Hub",
        description: "Modular community provider pack for anime, manga, manhwa, and media extensions.",
        resources: ["catalog", "meta", "stream"],
        types: ["anime", "series", "movie"],
        catalogs: [],
      });
    }

    /* ---------------- Static Provider Logos ---------------- */
    if (p.startsWith("/assets/logos/")) {
      const name = p.slice("/assets/logos/".length);
      if (!/^[a-z0-9_-]+\.png$/i.test(name)) return fail(res, 400, "invalid logo filename");
      try {
        const buf = await readFile(join(LOGOS_DIR, name));
        res.writeHead(200, {
          "content-type": "image/png",
          "cache-control": "public, max-age=86400",
          "access-control-allow-origin": "*",
        });
        return res.end(buf);
      } catch {
        return fail(res, 404, "logo not found");
      }
    }

    /* ---------------- Anime: anipm.pk (Anime Only) ---------------- */
    if (p.startsWith("/anipm/")) {
      if (p === "/anipm/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        return json(res, 200, await anipm.search(q));
      }
      if (p.startsWith("/anipm/series/")) {
        const routeId = decodeURIComponent(p.slice("/anipm/series/".length));
        if (!routeId) return fail(res, 400, "routeId required");
        return json(res, 200, await anipm.getSeries(routeId));
      }
      if (p === "/anipm/resolve") {
        const target = url.searchParams.get("url");
        if (!target) return fail(res, 400, "url required, e.g. /anipm/resolve?url=https://anipm.pk/anime/<route-id>?ep=1");
        return json(res, 200, await anipm.resolveEpisode(target, {
          lang: url.searchParams.get("lang") || undefined,
          server: url.searchParams.get("server") || "both",
        }));
      }
      return fail(res, 404, "unknown /anipm route");
    }

    /* ---------------- Anime: kotoplay.to ---------------- */
    if (p.startsWith("/kotoplay/")) {
      if (p === "/kotoplay/trending") {
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await kotoplay.getTrending(Number.isFinite(page) ? page : 1));
      }
      if (p === "/kotoplay/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await kotoplay.searchTitles(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/kotoplay/series/")) {
        const routeId = decodeURIComponent(p.slice("/kotoplay/series/".length));
        if (!routeId) return fail(res, 400, "routeId required");
        return json(res, 200, await kotoplay.getSeries(routeId));
      }
      if (p === "/kotoplay/servers") {
        const chapter = url.searchParams.get("chapter");
        if (!chapter) return fail(res, 400, "chapter required");
        return json(res, 200, await kotoplay.getServers(chapter));
      }
      if (p === "/kotoplay/resolve") {
        const target = url.searchParams.get("url");
        if (!target) return fail(res, 400, "url required, e.g. /kotoplay/resolve?url=https://kotoplay.to/watch/<slug>/1");
        return json(res, 200, await kotoplay.resolveEpisode(target, {
          lang: url.searchParams.get("lang") || "sub",
        }));
      }
      return fail(res, 404, "unknown /kotoplay route");
    }

    /* ---------------- Anime: jkanime.net ---------------- */
    if (p.startsWith("/jkanime/")) {
      if (p === "/jkanime/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await jkanime.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/jkanime/anime/")) {
        const slug = decodeURIComponent(p.slice("/jkanime/anime/".length));
        if (!slug) return fail(res, 400, "slug required");
        return json(res, 200, await jkanime.getAnime(slug));
      }
      if (p === "/jkanime/episode") {
        const targetUrl = url.searchParams.get("url");
        if (targetUrl) return json(res, 200, await jkanime.getEpisode(targetUrl));
        const slug = url.searchParams.get("slug");
        const ep = Number(url.searchParams.get("ep") ?? url.searchParams.get("episode"));
        if (!slug || !Number.isFinite(ep)) return fail(res, 400, "url or slug+ep required");
        return json(res, 200, await jkanime.getEpisode(slug, ep));
      }
      return fail(res, 404, "unknown /jkanime route");
    }

    /* ---------------- Anime: tioanime.com ---------------- */
    if (p.startsWith("/tioanime/")) {
      if (p === "/tioanime/latest") return json(res, 200, await tioanime.latest());
      if (p === "/tioanime/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await tioanime.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/tioanime/anime/")) {
        const slug = decodeURIComponent(p.slice("/tioanime/anime/".length));
        if (!slug) return fail(res, 400, "slug required");
        return json(res, 200, await tioanime.getAnime(slug));
      }
      if (p === "/tioanime/episode") {
        const targetUrl = url.searchParams.get("url");
        if (targetUrl) return json(res, 200, await tioanime.getEpisode(targetUrl));
        const slug = url.searchParams.get("slug");
        const ep = url.searchParams.get("ep") ?? url.searchParams.get("episode");
        if (!slug) return fail(res, 400, "url or slug required");
        return json(res, 200, await tioanime.getEpisode(slug, ep != null ? Number(ep) : undefined));
      }
      return fail(res, 404, "unknown /tioanime route");
    }

    /* ---------------- Anime: monoschinos.st ---------------- */
    if (p.startsWith("/monoschinos/")) {
      if (p === "/monoschinos/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await monoschinos.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/monoschinos/anime/")) {
        const slug = decodeURIComponent(p.slice("/monoschinos/anime/".length));
        if (!slug) return fail(res, 400, "slug required");
        return json(res, 200, await monoschinos.getAnime(slug));
      }
      if (p === "/monoschinos/episode") {
        const ep = url.searchParams.get("url") || url.searchParams.get("ep");
        if (!ep) return fail(res, 400, "url or ep required");
        return json(res, 200, await monoschinos.getEpisode(ep));
      }
      return fail(res, 404, "unknown /monoschinos route");
    }

    /* ---------------- Anime: hianime.to + MegaCloud ---------------- */
    if (p.startsWith("/hianime/")) {
      if (p === "/hianime/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await hianime.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/hianime/episodes/")) {
        const animeId = decodeURIComponent(p.slice("/hianime/episodes/".length));
        if (!animeId) return fail(res, 400, "animeId required");
        return json(res, 200, await hianime.getEpisodes(animeId));
      }
      if (p.startsWith("/hianime/servers/")) {
        const epId = decodeURIComponent(p.slice("/hianime/servers/".length));
        if (!epId) return fail(res, 400, "episodeId required");
        return json(res, 200, await hianime.getServers(epId));
      }
      if (p === "/hianime/sources") {
        const serverId = url.searchParams.get("serverId");
        const episodeId = url.searchParams.get("episodeId");
        const lang = url.searchParams.get("lang") || "sub";
        const server = url.searchParams.get("server") || "hd-1";
        const fallback = url.searchParams.get("fallback") === "1";
        if (!serverId && !episodeId) return fail(res, 400, "serverId or episodeId required");
        return json(res, 200, await hianime.getSources(serverId || "0", { episodeId, lang, server, fallback: fallback || !serverId }));
      }
      return fail(res, 404, "unknown /hianime route");
    }

    /* ---------------- Anime: animeflv.net ---------------- */
    if (p.startsWith("/animeflv/")) {
      if (p === "/animeflv/latest") {
        return json(res, 200, await animeflv.latest());
      }
      if (p === "/animeflv/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await animeflv.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p === "/animeflv/browse") {
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await animeflv.browse({
          q: url.searchParams.get("q") || "",
          genre: url.searchParams.get("genre") || "",
          year: url.searchParams.get("year") || "",
          type: url.searchParams.get("type") || "",
          status: url.searchParams.get("status") || "",
          order: url.searchParams.get("order") || "default",
          page: Number.isFinite(page) ? page : 1,
        }));
      }
      if (p.startsWith("/animeflv/anime/")) {
        const slug = decodeURIComponent(p.slice("/animeflv/anime/".length));
        if (!slug) return fail(res, 400, "slug required");
        return json(res, 200, await animeflv.getAnime(slug));
      }
      if (p === "/animeflv/episode") {
        const targetUrl = url.searchParams.get("url");
        if (targetUrl) return json(res, 200, await animeflv.getEpisode(targetUrl));
        const slug = url.searchParams.get("slug");
        const ep = url.searchParams.get("ep") ?? url.searchParams.get("episode");
        if (!slug) return fail(res, 400, "url or slug required");
        return json(res, 200, await animeflv.getEpisode(slug, ep != null ? Number(ep) : undefined));
      }
      return fail(res, 404, "unknown /animeflv route");
    }

    /* ---------------- Anime: reanime.cz ---------------- */
    if (p === "/reanime/resolve") {
      const target = url.searchParams.get("url");
      if (!target) return fail(res, 400, "url required, e.g. /reanime/resolve?url=https://reanime.cz/...");
      return json(res, 200, await reanime.resolvePage(target));
    }
    if (p === "/reanime/sources") {
      const target = url.searchParams.get("url");
      if (!target) return fail(res, 400, "url required");
      return json(res, 200, await reanime.getSources(target));
    }

    /* ---------------- Manga & Manhwa: manhwaweb.com ---------------- */
    if (p === "/mw" || p.startsWith("/mw/")) {
      if (p === "/mw/library" || p === "/mw/search") {
        const q = url.searchParams.get("q") ?? url.searchParams.get("buscar") ?? "";
        if (p === "/mw/search" && !q.trim()) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 0);
        return json(res, 200, await manhwaweb.library({
          q,
          estado: url.searchParams.get("estado") || "",
          tipo: url.searchParams.get("tipo") || "",
          erotico: url.searchParams.get("erotico") || "",
          page: Number.isFinite(page) ? page : 0,
        }));
      }
      if (p === "/mw/new") return json(res, 200, { items: await manhwaweb.newest() });
      if (p === "/mw/latest") return json(res, 200, { items: await manhwaweb.latest() });
      if (p.startsWith("/mw/series/")) {
        const rest = decodeURIComponent(p.slice("/mw/series/".length));
        const slash = rest.lastIndexOf("/");
        if (slash === -1) return json(res, 200, await manhwaweb.detail(rest));
        const id = rest.slice(0, slash);
        const number = rest.slice(slash + 1);
        if (!/^-?\d+(?:\.\d+)?$/.test(number)) return fail(res, 400, "chapter must be a number");
        return json(res, 200, await manhwaweb.read(id, number));
      }
      if (p.startsWith("/mw/chapter/")) {
        const id = decodeURIComponent(p.slice("/mw/chapter/".length));
        if (!id) return fail(res, 400, "chapter id required");
        return json(res, 200, await manhwaweb.chapter(id));
      }
      if (p.startsWith("/mw/author/")) {
        const id = decodeURIComponent(p.slice("/mw/author/".length));
        if (!id) return fail(res, 400, "author id required");
        return json(res, 200, await manhwaweb.author(id));
      }
      if (p === "/mw/img") {
        const target = url.searchParams.get("u");
        if (!target) return fail(res, 400, "u required");
        const img = await manhwaweb.image(target, { range: req.headers.range });
        const headers = {
          "content-type": img.type,
          "cache-control": "public, max-age=86400",
          "access-control-allow-origin": "*",
          "accept-ranges": "bytes",
        };
        if (img.length) headers["content-length"] = img.length;
        if (img.range) headers["content-range"] = img.range;
        res.writeHead(img.status === 206 ? 206 : 200, headers);
        return res.end(img.body);
      }
      return fail(res, 404, "unknown /mw route");
    }

    /* ---------------- Manga & Manhwa: nexusscanlation.com ---------------- */
    if (p.startsWith("/nexus/")) {
      if (p === "/nexus/catalog") {
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await nexus.catalog({
          page: Number.isFinite(page) ? page : 1,
          order: url.searchParams.get("order") || "popular",
          type: url.searchParams.get("type") || null,
        }));
      }
      if (p === "/nexus/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 1);
        return json(res, 200, await nexus.search(q, Number.isFinite(page) ? page : 1));
      }
      if (p.startsWith("/nexus/series/")) {
        const slug = decodeURIComponent(p.slice("/nexus/series/".length));
        if (!slug) return fail(res, 400, "slug required");
        return json(res, 200, await nexus.series(slug));
      }
      if (p.startsWith("/nexus/chapter/")) {
        const parts = p.slice("/nexus/chapter/".length).split("/").map(decodeURIComponent).filter(Boolean);
        if (parts.length < 2) return fail(res, 400, "series slug and chapter slug required");
        return json(res, 200, await nexus.chapter(parts[0], parts[1]));
      }
      if (p === "/nexus/img") {
        const target = url.searchParams.get("u");
        if (!target) return fail(res, 400, "u required");
        const img = await nexus.image(target, { range: req.headers.range });
        const headers = {
          "content-type": img.type,
          "cache-control": "public, max-age=86400",
          "access-control-allow-origin": "*",
          "accept-ranges": "bytes",
        };
        if (img.length) headers["content-length"] = img.length;
        if (img.range) headers["content-range"] = img.range;
        res.writeHead(img.status === 206 ? 206 : 200, headers);
        return res.end(img.body);
      }
      return fail(res, 404, "unknown /nexus route");
    }

    /* ---------------- Manga: manga18.me ---------------- */
    if (p.startsWith("/manga18/")) {
      if (p === "/manga18/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        return json(res, 200, { items: await manga18.search(q) });
      }
      if (p === "/manga18/genres") return json(res, 200, { genres: await manga18.listGenres() });
      if (p === "/manga18/title") {
        const id = url.searchParams.get("id");
        if (!id) return fail(res, 400, "id required");
        return json(res, 200, await manga18.fetchTitle(id));
      }
      if (p === "/manga18/chapters") {
        const id = url.searchParams.get("id");
        if (!id) return fail(res, 400, "id required");
        return json(res, 200, { chapters: await manga18.fetchChapters(id) });
      }
      if (p === "/manga18/chapter") {
        const id = url.searchParams.get("id");
        if (!id) return fail(res, 400, "id required");
        return json(res, 200, await manga18.fetchChapterContent(id));
      }
      return fail(res, 404, "unknown /manga18 route");
    }

    /* ---------------- Shorts & Animated Episodes: toon.space ---------------- */
    if (p === "/ts" || p.startsWith("/ts/")) {
      if (p === "/ts/resolve") {
        const target = url.searchParams.get("url");
        if (!target) return fail(res, 400, "url required");
        return json(res, 200, await toonspace.resolve(target));
      }
      if (p === "/ts/feed" || p === "/ts/shorts") {
        const page = Number(url.searchParams.get("page") || 0);
        const size = Number(url.searchParams.get("size") || 10);
        return json(res, 200, await toonspace.feed({
          page: Number.isFinite(page) ? page : 0,
          size,
          kind: p === "/ts/shorts" ? "short" : "episode",
          probe: url.searchParams.get("probe") === "1",
        }));
      }
      if (p === "/ts/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return fail(res, 400, "q required");
        const page = Number(url.searchParams.get("page") || 0);
        return json(res, 200, await toonspace.search(q, { page: Number.isFinite(page) ? page : 0, size: Number(url.searchParams.get("size") || 20) }));
      }
      if (p === "/ts/explore") {
        const page = Number(url.searchParams.get("page") || 0);
        return json(res, 200, await toonspace.explore({ page: Number.isFinite(page) ? page : 0, size: Number(url.searchParams.get("size") || 24) }));
      }
      if (p.startsWith("/ts/toon/")) {
        const id = decodeURIComponent(p.slice("/ts/toon/".length));
        if (!id) return fail(res, 400, "toon id required");
        const [info, eps] = await Promise.all([toonspace.toon(id), toonspace.episodes(id)]);
        return json(res, 200, { ...info, episodeCount: eps.length, episodes: eps });
      }
      if (p.startsWith("/ts/episode/") || p.startsWith("/ts/short/")) {
        const isShort = p.startsWith("/ts/short/");
        const id = decodeURIComponent(p.slice((isShort ? "/ts/short/" : "/ts/episode/").length));
        if (!id) return fail(res, 400, "id required");
        return json(res, 200, isShort ? await toonspace.short(id) : await toonspace.movie(id));
      }
      if (p.startsWith("/ts/stream/")) {
        const rest = p.slice("/ts/stream/".length).split("/");
        const kind = rest[0] === "short" ? "short" : "movie";
        const id = decodeURIComponent(rest.slice(1).join("/"));
        if (!id) return fail(res, 400, "id required");
        const up = await toonspace.openVideo(kind, id, req.headers.range);
        const headers = {
          "content-type": up.headers.get("content-type") || "video/mp4",
          "accept-ranges": "bytes",
          "cache-control": "public, max-age=3600",
          "access-control-allow-origin": "*",
        };
        for (const key of ["content-length", "content-range"]) {
          const v = up.headers.get(key);
          if (v) headers[key] = v;
        }
        res.writeHead(up.status === 206 ? 206 : 200, headers);
        if (!up.body) return res.end();
        const stream = Readable.fromWeb(up.body);
        stream.on("error", () => res.destroy());
        req.on("close", () => stream.destroy());
        return stream.pipe(res);
      }
      return fail(res, 404, "unknown /ts route");
    }

    /* ---------------- Art Board (18+): rule34.world ---------------- */
    if (p === "/r34" || p.startsWith("/r34/")) {
      const take = Number(url.searchParams.get("take") || 30);
      const cursor = url.searchParams.get("cursor") || null;
      const sort = url.searchParams.get("sort");
      const type = url.searchParams.get("type");
      const adultHeader = { "x-content-rating": "adult" };

      if (p === "/r34/latest") return json(res, 200, await rule34.search({ take, cursor, sort, type }), adultHeader);
      if (p === "/r34/search") {
        const raw = (url.searchParams.get("tags") || "").trim();
        const tags = raw ? raw.split(",").map((t) => t.trim()).filter(Boolean) : [];
        if (!tags.length) return fail(res, 400, "tags required");
        return json(res, 200, await rule34.search({ tags, take, cursor, skip: Number(url.searchParams.get("skip") || 0), sort, type }), adultHeader);
      }
      if (p.startsWith("/r34/tag/")) {
        const name = decodeURIComponent(p.slice("/r34/tag/".length));
        if (!name) return fail(res, 400, "tag name required");
        return json(res, 200, await rule34.search({ tags: [name], take, cursor, sort, type }), adultHeader);
      }
      if (p === "/r34/tags") return json(res, 200, await rule34.tags({ limit: Number(url.searchParams.get("limit") || 30), q: url.searchParams.get("q") }), adultHeader);
      if (p.startsWith("/r34/post/")) {
        const id = decodeURIComponent(p.slice("/r34/post/".length));
        if (!/^\d+$/.test(id)) return fail(res, 400, "numeric post id required");
        return json(res, 200, await rule34.post(id), adultHeader);
      }
      if (p.startsWith("/r34/stream/")) {
        const id = decodeURIComponent(p.slice("/r34/stream/".length));
        if (!/^\d+$/.test(id)) return fail(res, 400, "numeric post id required");
        const src = await rule34.videoSource(id, url.searchParams.get("quality") || "original");
        if (!src?.url) return fail(res, 404, "media stream unavailable");
        const up = await rule34.openMedia(src.url, req.headers.range);
        const headers = {
          "content-type": up.headers.get("content-type") || "application/octet-stream",
          "accept-ranges": "bytes",
          "cache-control": "public, max-age=3600",
          "access-control-allow-origin": "*",
          "x-content-rating": "adult",
        };
        for (const key of ["content-length", "content-range"]) {
          const v = up.headers.get(key);
          if (v) headers[key] = v;
        }
        res.writeHead(up.status === 206 ? 206 : 200, headers);
        if (!up.body) return res.end();
        const stream = Readable.fromWeb(up.body);
        stream.on("error", () => res.destroy());
        req.on("close", () => stream.destroy());
        return stream.pipe(res);
      }
      return fail(res, 404, "unknown /r34 route");
    }

    return fail(res, 404, "Not found. Try GET /sources or GET /health.");
  } catch (err) {
    return fail(res, err?.status || 500, err?.message || "Internal error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AniSource listening on http://${HOST}:${PORT} (${SOURCES.length} providers)`);
});
