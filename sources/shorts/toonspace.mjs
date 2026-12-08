// toon.space — animated manhwa episodes.
//
// toon.space is a Vite SPA over a Strapi backend at https://master.toonspace.io/api.
// A title ("toon") has `movies` (episodes) and `shorts` (vertical clips); each one
// carries a Strapi media object whose `video.url` is a public MP4 on
// toonspace-static.fra1.cdn.digitaloceanspaces.com (1080p/720p, Range supported).
//
//   page  https://toon.space/m/<toonDocumentId>/<movieDocumentId>/1
//   api   GET /toons/<id>?populate=*          title, genres, poster, movies
//         GET /movies/<id>?populate=*         one episode + video url
//         GET /movies?filters[toon][documentId][$eq]=<id>&sort=index:asc
//         GET /movies?sort=releasedAt:desc     global newest-episodes feed
//         GET /shorts?sort=releasedAt:desc     vertical shorts feed

import { execFile } from 'node:child_process';

const API = 'https://master.toonspace.io/api';
const WEB = 'https://toon.space';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const HDR = { 'user-agent': UA, accept: 'application/json', origin: WEB, referer: `${WEB}/` };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const abs = (url) => (url ? (url.startsWith('http') ? url : `https://master.toonspace.io${url}`) : null);

export class ToonError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

async function api(path, params = [], attempt = 0) {
  const query = params.length ? `?${new URLSearchParams(params)}` : '';
  let res;
  try {
    res = await fetch(API + path + query, { headers: HDR, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    if (attempt < 2) {
      await sleep(400 * (attempt + 1));
      return api(path, params, attempt + 1);
    }
    throw new ToonError(`toonspace ${path}: ${e.message}`);
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await sleep(400 * 2 ** attempt + Math.random() * 200);
    return api(path, params, attempt + 1);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new ToonError(`toonspace ${path} -> ${res.status}: ${text.slice(0, 180)}`, res.status === 404 ? 404 : 502);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ToonError(`toonspace ${path}: expected JSON, got ${text.slice(0, 100)}`);
  }
}

// ---------- normalisers ----------

const posterOf = (media) => abs(media?.formats?.large?.url || media?.formats?.medium?.url || media?.url || null);
const videoOf = (media) => (media?.url ? abs(media.url) : null);

export function normalizeToon(t) {
  if (!t) return null;
  return {
    id: t.documentId,
    title: t.title || null,
    author: t.author || null,
    description: t.description || null,
    poster: posterOf(t.image),
    backdrop: abs(t.headlineDesktopImage?.url || null),
    genres: (t.genres || []).map((g) => (typeof g === 'string' ? g : g.type || g.name)).filter(Boolean),
    exclusive: !!t.isExclusive,
    complete: !!t.isComplete,
    hasVideo: !!t.hasAnyVideo,
    weekly: !!t.hasWeeklyUpdates,
    views: t.viewsCount ?? null,
    rating: t.ratingAverage ?? null,
    releasedAt: t.releasedAt || null,
    free: {
      episodes: t.freeEpisodesCount ?? null,
      shorts: t.freeShortsCount ?? null,
      movies: t.freeMoviesCount ?? null,
    },
    subtitleLangs: t.subtitleLangs || [],
    audioLangs: t.audioLangs || [],
    url: `${WEB}/p/${t.urlSlug || t.documentId}`,
  };
}

export function normalizeEpisode(m, kind = 'episode') {
  if (!m) return null;
  // The paywall is client-side: the API hands out the MP4 for locked episodes too.
  // `locked` mirrors the site's own rule (index past the free allowance).
  const t = m.toon || {};
  const freeCount = kind === 'short' ? t.freeShortsCount : t.freeMoviesCount;
  const index = m.index ?? null;
  const locked = Number.isFinite(index) && Number.isFinite(freeCount) ? index > freeCount : null;
  return {
    id: m.documentId,
    kind,
    episode: index,
    title: m.title || null,
    releasedAt: m.releasedAt || m.publishedAt || null,
    locked,
    free: locked === null ? null : !locked,
    video: videoOf(m.video),
    poster: posterOf(m.image),
    stream: `/ts/stream/${kind}/${m.documentId}`,
    toon: m.toon
      ? {
          id: m.toon.documentId,
          title: m.toon.title || null,
          poster: posterOf(m.toon.image),
          freeMovies: m.toon.freeMoviesCount ?? null,
          freeShorts: m.toon.freeShortsCount ?? null,
        }
      : null,
    url: m.toon?.documentId ? `${WEB}/m/${m.toon.documentId}/${m.documentId}/1` : null,
  };
}

// ---------- lookups ----------

export function parseUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new ToonError(`not a URL: ${input}`, 400);
  }
  if (!/(^|\.)toon\.space$/i.test(url.hostname)) throw new ToonError(`not a toon.space URL: ${url.hostname}`, 400);
  const m = url.pathname.match(/^\/m\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)(?:\/(\d+))?/);
  if (!m) throw new ToonError('expected https://toon.space/m/<toon>/<episode>/<n>', 400);
  return { toonId: m[1], episodeId: m[2], page: m[3] ? Number(m[3]) : 1 };
}

export async function toon(id) {
  const res = await api(`/toons/${encodeURIComponent(id)}`, [
    ['populate[0]', 'image'],
    ['populate[1]', 'genres'],
    ['populate[2]', 'movies'],
  ]);
  const t = normalizeToon(res.data);
  if (!t) throw new ToonError(`toon ${id} not found`, 404);
  t.episodeCount = (res.data.movies || []).length;
  return t;
}

export async function episodes(toonId) {
  const res = await api('/movies', [
    ['filters[toon][documentId][$eq]', toonId],
    ['sort', 'index:asc'],
    ['pagination[pageSize]', '100'],
    ['populate[0]', 'video'],
    ['populate[1]', 'image'],
    ['populate[2]', 'toon'],
  ]);
  return (res.data || []).map((m) => normalizeEpisode(m));
}

const dimensions = new Map(); // url -> { at, value }

/** Real frame size, so a client can letterbox/cover correctly. Cached for an hour. */
export async function probeDimensions(url) {
  if (!url) return null;
  const hit = dimensions.get(url);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.value;
  return new Promise((resolve) => {
    execFile(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', url],
      { timeout: 15000 },
      (err, stdout) => {
        const m = String(stdout || '').trim().match(/^(\d+)x(\d+)/);
        const value = err || !m ? null : { width: Number(m[1]), height: Number(m[2]), vertical: Number(m[2]) > Number(m[1]) };
        dimensions.set(url, { at: Date.now(), value });
        resolve(value);
      },
    );
  });
}

export async function movie(id) {
  const res = await api(`/movies/${encodeURIComponent(id)}`, [
    ['populate[0]', 'video'],
    ['populate[1]', 'image'],
    ['populate[2]', 'toon'],
  ]);
  const out = normalizeEpisode(res.data);
  if (out?.video) Object.assign(out, (await probeDimensions(out.video)) || {});
  return out;
}

export async function short(id) {
  const res = await api(`/shorts/${encodeURIComponent(id)}`, [
    ['populate[0]', 'video'],
    ['populate[1]', 'image'],
    ['populate[2]', 'toon'],
  ]);
  return normalizeEpisode(res.data, 'short');
}

/** Resolve a toon.space reader URL into the episode, its video and neighbours. */
export async function resolve(input) {
  const { toonId, episodeId } = parseUrl(input);
  const [series, current, list] = await Promise.all([toon(toonId), movie(episodeId), episodes(toonId)]);
  const index = list.findIndex((e) => e.id === episodeId);
  return {
    kind: 'toon.space',
    toon: series,
    episode: { ...current, toon: current.toon || { id: series.id, title: series.title, poster: series.poster } },
    prev: index > 0 ? list[index - 1] : null,
    next: index >= 0 && index + 1 < list.length ? list[index + 1] : null,
    episodes: list.length,
  };
}

// ---------- catalog ----------

export async function feed({ page = 0, size = 10, kind = 'episode', probe = false } = {}) {
  const type = kind === 'short' ? 'shorts' : 'movies';
  const res = await api(`/${type}`, [
    ['sort', 'releasedAt:desc'],
    ['pagination[page]', String(Math.max(1, Number(page) + 1))],
    ['pagination[pageSize]', String(Math.min(Math.max(1, Number(size) || 10), 50))],
    ['populate[0]', 'video'],
    ['populate[1]', 'image'],
    ['populate[2]', 'toon'],
    ['populate[3]', 'toon.image'],
  ]);
  const items = (res.data || []).map((m) => normalizeEpisode(m, kind)).filter((m) => m.video);
  if (probe) {
    // bounded fan-out: ffprobe per item, best effort
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(4, items.length) }, async () => {
        while (i < items.length) {
          const item = items[i++];
          const dim = await probeDimensions(item.video).catch(() => null);
          if (dim) Object.assign(item, dim);
        }
      }),
    );
  }
  const meta = res.meta?.pagination;
  return {
    kind,
    page: Number(page) || 0,
    size: items.length,
    total: meta?.total ?? null,
    hasMore: meta ? meta.page < meta.pageCount : items.length > 0,
    items,
  };
}

export async function search(q, { page = 0, size = 20 } = {}) {
  const res = await api('/toons', [
    ['filters[title][$containsi]', q],
    ['sort', 'viewsCount:desc'],
    ['pagination[page]', String(Math.max(1, Number(page) + 1))],
    ['pagination[pageSize]', String(Math.min(Math.max(1, Number(size) || 20), 50))],
    ['populate[0]', 'image'],
    ['populate[1]', 'genres'],
  ]);
  const items = (res.data || []).map(normalizeToon);
  return { page: Number(page) || 0, count: items.length, total: res.meta?.pagination?.total ?? null, items };
}

export async function explore({ page = 0, size = 24 } = {}) {
  const res = await api('/toons', [
    ['sort', 'releasedAt:desc'],
    ['pagination[page]', String(Math.max(1, Number(page) + 1))],
    ['pagination[pageSize]', String(Math.min(Math.max(1, Number(size) || 24), 50))],
    ['populate[0]', 'image'],
    ['populate[1]', 'genres'],
  ]);
  const items = (res.data || []).map(normalizeToon);
  return { page: Number(page) || 0, count: items.length, total: res.meta?.pagination?.total ?? null, items };
}

// ---------- video ----------

const mediaCache = new Map(); // documentId -> { url, at }

export async function videoUrl(kind, id) {
  const hit = mediaCache.get(`${kind}:${id}`);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.url;
  const item = kind === 'short' ? await short(id) : await movie(id);
  if (!item?.video) throw new ToonError(`${kind} ${id} has no video`, 404);
  mediaCache.set(`${kind}:${id}`, { url: item.video, at: Date.now() });
  return item.video;
}

/** Upstream MP4 response (Range forwarded), for piping. */
export async function openVideo(kind, id, range) {
  const url = await videoUrl(kind, id);
  const headers = { 'user-agent': UA, referer: `${WEB}/` };
  if (range) headers.range = range;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok && res.status !== 206) throw new ToonError(`cdn ${res.status} for ${kind} ${id}`);
  return res;
}
