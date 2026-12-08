// language: JavaScript, file: sources/manga/nexus.mjs, runtime: Node.js 20+, target: AniSource Nexus Scanlation Provider
/**
 * Nexus Scanlation (nexusscanlation.com) — Zero-dependency Spanish/English
 * manga & manhwa catalog, series detail, chapter pages, and CDN image proxy.
 */

export const API_BASE = 'https://api.nexusscanlation.com/api/v1';
export const SITE_ORIGIN = 'https://nexusscanlation.com';
export const CDN_HOST = 'cdn.nexusscanlation.com';
export const PAGE_LIMIT = 24;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const API_HEADERS = Object.freeze({
  'user-agent': USER_AGENT,
  accept: 'application/json, text/plain, */*',
  'accept-language': 'en-US,en;q=0.9,es;q=0.8',
  origin: SITE_ORIGIN,
  referer: `${SITE_ORIGIN}/en/comics`,
});

const IMAGE_HEADERS = Object.freeze({
  'user-agent': USER_AGENT,
  accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  referer: `${SITE_ORIGIN}/`,
});

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CHAPTER_SLUG = /^capitulo-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTENT_TYPES = new Set(['manhwa', 'manga', 'manhua', 'manfra', 'doujinshi', 'novel']);
const ORDERS = new Set(['popular', 'latest', 'recent', 'recientes', 'nuevos']);

function apiError(message, code, status) {
  return Object.assign(new Error(message), { code, status });
}

function numOrNull(v) {
  return Number.isFinite(v) ? v : null;
}

export function validateCdnUrl(value) {
  let url;
  try {
    url = new URL(String(value ?? ''));
  } catch {
    throw apiError('Image URL is not valid.', 'INVALID_IMAGE', 400);
  }
  if (url.protocol !== 'https:' || url.hostname !== CDN_HOST) {
    throw apiError('Only HTTPS Nexus CDN URLs are allowed.', 'INVALID_IMAGE', 400);
  }
  if (!url.pathname.startsWith('/series/') && !url.pathname.startsWith('/avatars/')) {
    throw apiError('Only series and avatar images are allowed.', 'INVALID_IMAGE', 400);
  }
  return url;
}

function proxyPath(value) {
  if (!value) return null;
  try {
    validateCdnUrl(value);
    return `/nexus/img?u=${encodeURIComponent(value)}`;
  } catch {
    return null;
  }
}

function normalizeItem(row) {
  if (!row || typeof row !== 'object') return null;
  const slug = typeof row.slug === 'string' ? row.slug : '';
  if (!slug || !SLUG.test(slug)) return null;
  return {
    provider: 'nexus',
    id: typeof row.id === 'string' ? row.id : null,
    slug,
    title: String(row.titulo ?? slug),
    description: typeof row.descripcion === 'string' ? row.descripcion : null,
    type: typeof row.tipo === 'string' ? row.tipo : null,
    status: typeof row.estado === 'string' ? row.estado : null,
    classification: typeof row.clasificacion === 'string' ? row.clasificacion : null,
    year: numOrNull(row.anio_publicacion),
    rating: numOrNull(row.rating_promedio),
    views: numOrNull(row.vistas_total),
    chapters: numOrNull(row.capitulos_count),
    adult: /18/.test(String(row.clasificacion ?? '')),
    cover: typeof row.portada_url === 'string' ? row.portada_url : null,
    coverProxy: proxyPath(row.portada_url),
  };
}

async function getJson(path, params = {}) {
  const url = new URL(path.replace(/^\/+/, ''), `${API_BASE}/`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  let res;
  try {
    res = await fetch(url, { headers: API_HEADERS, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw apiError('Nexus API could not be reached.', 'UPSTREAM_UNREACHABLE', 502);
  }
  const text = await res.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw apiError('Nexus returned a non-JSON response.', 'UPSTREAM_PAYLOAD', 502);
  }
  if (!res.ok) {
    throw apiError(
      typeof payload?.message === 'string' ? payload.message : `Nexus returned HTTP ${res.status}.`,
      res.status === 404 ? 'NOT_FOUND' : 'UPSTREAM_FAILURE',
      res.status === 404 ? 404 : res.status === 403 ? 403 : 502,
    );
  }
  return payload;
}

export async function search(query, page = 1) {
  const q = String(query ?? '').trim().replace(/\s+/g, ' ');
  if (q.length < 2 || q.length > 120) throw apiError('Search needs 2-120 characters.', 'INVALID_QUERY', 400);
  const p = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const data = await getJson('catalog/search', { q, page: p, limit: PAGE_LIMIT });
  return {
    provider: 'nexus',
    query: q,
    page: p,
    items: (Array.isArray(data?.data) ? data.data : []).map(normalizeItem).filter(Boolean),
    meta: data?.meta ?? null,
  };
}

export async function catalog({ page = 1, order = 'popular', type = null } = {}) {
  const p = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const ord = ORDERS.has(String(order).toLowerCase()) ? String(order).toLowerCase() : 'popular';
  const tp = type && CONTENT_TYPES.has(String(type).toLowerCase()) ? String(type).toLowerCase() : null;
  const data = await getJson('catalog', { orden: ord, page: p, limit: PAGE_LIMIT, ...(tp ? { tipo: tp } : {}) });
  return {
    provider: 'nexus',
    page: p,
    order: ord,
    items: (Array.isArray(data?.data) ? data.data : []).map(normalizeItem).filter(Boolean),
    meta: data?.meta ?? null,
  };
}

export async function series(slugInput) {
  const slug = String(slugInput ?? '').trim();
  if (!SLUG.test(slug)) throw apiError('Invalid Nexus series slug.', 'INVALID_SERIES', 400);
  const data = await getJson(`series/${encodeURIComponent(slug)}`);
  const serie = data?.serie;
  if (!serie || typeof serie !== 'object') throw apiError('Nexus returned no series.', 'NOT_FOUND', 404);

  const chapters = (Array.isArray(data?.capitulos) ? data.capitulos : [])
    .filter((row) => row && typeof row.slug === 'string' && Number.isInteger(Number(row.numero)))
    .map((row) => ({
      id: typeof row.id === 'string' ? row.id : null,
      number: Number(row.numero),
      slug: row.slug,
      language: typeof row.idioma === 'string' ? row.idioma : null,
      pages: numOrNull(row.total_paginas),
      premium: row.es_premium === true,
      publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
    }))
    .sort((a, b) => a.number - b.number);

  return {
    ...normalizeItem(serie),
    altTitles: Array.isArray(serie.titulos_alt) ? serie.titulos_alt.filter((t) => typeof t === 'string') : [],
    genres: Array.isArray(serie.generos) ? serie.generos.map((g) => g?.nombre).filter(Boolean) : [],
    banner: typeof serie.banner_url === 'string' ? serie.banner_url : null,
    bannerProxy: proxyPath(serie.banner_url),
    chapters,
  };
}

export async function chapter(slugInput, chapterSlugInput) {
  const slug = String(slugInput ?? '').trim();
  const chapterSlug = String(chapterSlugInput ?? '').trim();
  if (!SLUG.test(slug)) throw apiError('Invalid Nexus series slug.', 'INVALID_SERIES', 400);
  if (!CHAPTER_SLUG.test(chapterSlug)) throw apiError('Invalid Nexus chapter slug (expected capitulo-*).', 'INVALID_CHAPTER', 400);

  const payload = await getJson(`series/${encodeURIComponent(slug)}/capitulos/${encodeURIComponent(chapterSlug)}`);
  const data = payload?.data;
  if (!data || typeof data !== 'object') throw apiError('Nexus returned no chapter.', 'NOT_FOUND', 404);
  if (data.locked === true || data.es_premium === true) {
    throw apiError('This chapter is premium/locked on Nexus.', 'CHAPTER_LOCKED', 402);
  }

  const pages = (Array.isArray(data.paginas) ? data.paginas : [])
    .filter((pg) => pg && typeof pg.url === 'string')
    .map((pg) => ({
      number: Number(pg.orden) || 0,
      width: numOrNull(pg.w),
      height: numOrNull(pg.h),
      url: pg.url,
      proxy: proxyPath(pg.url),
    }))
    .filter((pg) => pg.proxy)
    .sort((a, b) => a.number - b.number);

  return {
    provider: 'nexus',
    seriesSlug: slug,
    seriesUrl: `${SITE_ORIGIN}/series/${slug}`,
    chapter: {
      id: typeof data.id === 'string' ? data.id : null,
      number: Number(data.numero) || null,
      slug: String(data.slug ?? chapterSlug),
      totalPages: Number(data.total_paginas) || pages.length,
    },
    pages,
  };
}

export async function image(rawUrl, { range } = {}) {
  const url = validateCdnUrl(rawUrl);
  const headers = { ...IMAGE_HEADERS };
  if (range) headers.range = range;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw apiError(`Nexus CDN returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', res.status === 404 ? 404 : 502);
  return {
    status: res.status,
    type: res.headers.get('content-type') || 'image/webp',
    length: res.headers.get('content-length'),
    range: res.headers.get('content-range'),
    body: Buffer.from(await res.arrayBuffer()),
  };
}
