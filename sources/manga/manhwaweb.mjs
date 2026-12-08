// manhwaweb.com — catalog/reader API client.
//
// The site is a Vite SPA; this talks to the same JSON API the SPA uses
// (https://api.manhwaweb.com). The API itself needs no auth or special headers,
// but the image CDN (img1mw.xyz / img2mw.xyz) answers 403 unless the request
// carries `Referer: https://manhwaweb.com/`, so `image()` exists for proxying.

const API = 'https://api.manhwaweb.com';
const WEB = 'https://manhwaweb.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const HDR = { 'user-agent': UA, accept: 'application/json', referer: `${WEB}/`, origin: WEB };
const IMG_HOSTS = new Set([
  'img1mw.xyz',
  'img2mw.xyz',
  'manhwaweb.com',
  'www.manhwaweb.com',
  'imagizer.imageshack.com', // legacy chapters host their pages here
  'imageshack.com',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, attempt = 0) {
  let res;
  try {
    res = await fetch(API + path, { headers: HDR, signal: AbortSignal.timeout(20000) });
  } catch (e) {
    if (attempt < 2) {
      await sleep(400 * (attempt + 1));
      return api(path, attempt + 1);
    }
    throw new Error(`manhwaweb ${path}: ${e.message}`);
  }
  if (res.status === 429 || res.status >= 500) {
    if (attempt < 3) {
      await sleep(500 * 2 ** attempt + Math.random() * 250);
      return api(path, attempt + 1);
    }
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`manhwaweb ${path} -> ${res.status}: ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`manhwaweb ${path}: expected JSON, got ${text.slice(0, 120)}`);
  }
}

// ---------- normalisation ----------

const titleOf = (raw) => raw.name_esp || raw.the_real_name || raw._name || raw.name || raw._id;

export function genresOf(cats) {
  return (cats || [])
    .map((entry) => {
      if (entry && typeof entry === 'object') {
        const [id, name] = Object.entries(entry)[0] || [];
        if (name) return { id: Number(id), name };
      }
      return null;
    })
    .filter(Boolean);
}

const iso = (ms) => (typeof ms === 'number' ? new Date(ms).toISOString() : null);

/** chapter links look like https://manhwaweb.com/leer/<manhwaId>-<n>_<ver> */
export function chapterIdFromLink(link) {
  if (!link || typeof link !== 'string') return null;
  const m = link.match(/\/leer\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** "<manhwaId>-26.5_01" -> 26.5 */
export function chapterNumberFromId(id) {
  const m = String(id || '').match(/-(\d+(?:\.\d+)?)_[^/]*$/);
  return m ? Number(m[1]) : null;
}

export function normalizeListItem(raw) {
  return {
    id: raw._id || raw.real_id,
    title: titleOf(raw),
    altTitle: raw.the_real_name || raw._name || null,
    cover: raw._imagen || raw.img || null,
    status: raw._status || null,
    type: raw._tipo || null,
    demography: raw._demografi || null,
    erotic: raw._erotico || null,
    platform: raw._plataforma || null,
    chapters: raw._numero_cap ?? raw.numero_cap_esp ?? null,
    genres: genresOf(raw._categoris),
  };
}

export function normalizeChapterEntry(c) {
  const versions = (c.versions || []).map((v) => ({
    id: chapterIdFromLink(v.link),
    link: v.link || null,
    publishedAt: iso(v.create),
    uploaders: (v.joint || []).map((j) => j.name).filter(Boolean),
  }));
  const primary = versions[0] || {};
  return {
    number: c.chapter,
    id: chapterIdFromLink(c.link) || primary.id || null,
    link: c.link || primary.link || null,
    publishedAt: iso(c.create ?? primary.publishedAt),
    previews: c.img || [],
    versions,
  };
}

export function normalizeDetail(raw) {
  const chapters = (raw.chapters || []).map(normalizeChapterEntry);
  chapters.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  return {
    id: raw._id || raw.real_id,
    title: titleOf(raw),
    altTitles: [raw.the_real_name, raw._name, ...(raw.others_name || [])].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i),
    cover: raw._imagen || null,
    synopsis: raw._sinopsis || null,
    status: raw._status || null,
    type: raw._tipo || null,
    demography: raw._demografi || null,
    erotic: raw._erotico || null,
    platform: raw._plataforma || null,
    popularity: raw.popularidad ?? null,
    chaptersCount: raw.numero_cap_esp ?? raw._numero_cap ?? chapters.length,
    genres: genresOf(raw._categoris),
    authors: (raw.autor || []).map((a) => ({ id: a._id, name: a.name })),
    artists: (raw.artista || []).map((a) => ({ id: a._id, name: a.name })),
    hiatus: !!raw._extras?.hiatus,
    groups: (raw.grupos || []).map((g) => ({
      id: g.code?._id ?? null,
      name: g.code?.name || null,
      banner: g.code?.banner || null,
      latestAt: iso(g.date),
    })),
    chapters,
    stats: raw.stats || null,
  };
}

export function normalizeChapterPayload(raw) {
  // `/chapters/see_new/<id>` is flat; the legacy `/chapters/see/<id>` nests the
  // page list under `chapter`. Both are normalised to the same shape.
  const inner = raw.chapter && typeof raw.chapter === 'object' ? raw.chapter : null;
  const pages = raw.img || inner?.img || [];
  return {
    title: raw.name || null,
    chapter: inner ? inner.chapter ?? null : raw.chapter ?? null,
    version: raw.version ?? null,
    erotic: raw.erotico || null,
    pages,
    pageCount: pages.length,
    legacy: !!inner,
  };
}

const navId = (v) => (v && v !== 'no_hay' ? chapterIdFromLink(v) || v : null);

// ---------- endpoints ----------

export async function library({ q = '', estado = '', tipo = '', erotico = '', page = 0 } = {}) {
  const params = new URLSearchParams({
    buscar: q || '',
    estado: estado || '',
    tipo: tipo || '',
    erotico: erotico || '',
    page: String(Math.max(0, Number(page) || 0)),
  });
  const raw = await api(`/manhwa/library?${params}`);
  const items = (raw.data || []).map(normalizeListItem);
  return { page: Number(page) || 0, hasMore: !!raw.next, count: items.length, items };
}

export async function newest() {
  const raw = await api('/manhwa/nuevos');
  return (raw.utimos_mangas_creados || raw.ultimos_mangas_creados || []).map(normalizeListItem);
}

export async function latest() {
  const raw = await api('/latest/new-manhwa');
  const list = raw?.manhwas?._manhwas || [];
  return list.map((m) => ({
    id: m.id_manhwa || m.id_rel,
    title: m.name_manhwa,
    cover: m.img || null,
    chapter: m.chapter ?? null,
    group: m.gru_name || null,
    type: m._tipo || null,
    demography: m._demografi || null,
    platform: m._plataforma || null,
    publishedAt: iso(m.create),
  }));
}

export async function detail(id) {
  if (!id) throw new Error('series id required');
  const [raw, stats] = await Promise.all([
    api(`/manhwa/see/${encodeURIComponent(id)}`),
    api(`/manhwainfo/see/${encodeURIComponent(id)}`).catch(() => null),
  ]);
  const out = normalizeDetail(raw);
  if (stats) out.stats = { likes: stats.like ?? null, visits: stats.visitas ?? null, following: stats.siguiendo ?? null, pending: stats.pendiente ?? null, finished: stats.finalizado ?? null };
  return out;
}

async function chapterRaw(chapterId) {
  const enc = encodeURIComponent(chapterId);
  try {
    return await api(`/chapters/see_new/${enc}`);
  } catch (e) {
    // Chapters uploaded before the versioned reader only exist on `/chapters/see/`.
    if (!/-> 404\b/.test(e.message)) throw e;
    try {
      return await api(`/chapters/see/${enc}`);
    } catch (legacy) {
      throw Object.assign(new Error(`chapter ${chapterId} not found`), { status: 404 });
    }
  }
}

export async function chapter(chapterId) {
  if (!chapterId) throw Object.assign(new Error('chapter id required'), { status: 400 });
  const enc = encodeURIComponent(chapterId);
  const [raw, nav] = await Promise.all([
    chapterRaw(chapterId),
    api(`/chapters/seeprevpost/${enc}`).catch(() => null),
  ]);
  const out = normalizeChapterPayload(raw);
  out.id = chapterId;
  out.series = raw.name || null;
  out.prev = nav ? navId(nav.chapterAnterior) : null;
  out.next = nav ? navId(nav.chapterSiguiente) : null;
  return out;
}

/** chapter number (e.g. 12 or 26.5) -> chapter payload, via the series detail */
export async function read(seriesId, number) {
  const series = await detail(seriesId);
  const want = Number(number);
  const found =
    series.chapters.find((c) => c.number === want) ||
    series.chapters.find((c) => Math.abs((c.number ?? 0) - want) < 1e-9);
  if (!found) {
    const have = series.chapters.map((c) => c.number);
    throw Object.assign(new Error(`chapter ${number} not found (have ${have.length}: ${have.slice(0, 5).join(', ')}${have.length > 5 ? '…' : ''}, last ${have.at(-1)})`), { status: 404 });
  }
  // Try the chapter's own link first, then every scan-group version of it.
  const candidates = [...new Set([found.id, ...(found.versions || []).map((v) => v.id)].filter(Boolean))];
  let lastError = null;
  for (const candidate of candidates) {
    try {
      const out = await chapter(candidate);
      out.seriesId = series.id;
      out.seriesTitle = series.title;
      out.versions = found.versions;
      return out;
    } catch (e) {
      lastError = e;
    }
  }
  throw Object.assign(new Error(`chapter ${number} has no readable version: ${lastError?.message || 'unknown'}`), { status: 404 });
}

export async function author(id) {
  if (!id) throw new Error('author id required');
  const raw = await api(`/manhwa/autor2/${encodeURIComponent(id)}`);
  return {
    author: raw.autor ? { id: raw.autor._id, name: raw.autor.name, altNames: raw.autor.others_name || [], links: raw.autor.links || [] } : null,
    works: (raw.obras || []).map(normalizeListItem),
  };
}

// ---------- image proxy ----------

export function imageUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw Object.assign(new Error('u must be an absolute URL'), { status: 400 });
  }
  if (u.protocol !== 'https:' || !IMG_HOSTS.has(u.hostname)) {
    throw Object.assign(new Error(`host not allowed: ${u.hostname} (allowed: ${[...IMG_HOSTS].join(', ')})`), { status: 400 });
  }
  return u.href;
}

export async function image(raw, { range } = {}) {
  const target = imageUrl(raw);
  const headers = { 'user-agent': UA, referer: `${WEB}/`, accept: 'image/avif,image/webp,image/*,*/*' };
  if (range) headers.range = range;
  const res = await fetch(target, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok && res.status !== 206) throw Object.assign(new Error(`image ${res.status}`), { status: res.status === 404 ? 404 : 502 });
  return {
    status: res.status,
    type: res.headers.get('content-type') || 'application/octet-stream',
    length: res.headers.get('content-length'),
    range: res.headers.get('content-range'),
    body: Buffer.from(await res.arrayBuffer()),
  };
}
