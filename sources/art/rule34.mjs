// rule34.world — adult (18+) image/video board.
//
// The site is an Angular SSR app over its own API at https://rule34.world/api/v2.
// No auth is needed for reads. Media lives on the Bunny CDN
// https://rule34storage.b-cdn.net/posts/<floor(id/1000)>/<id>/<id>.<variant>
// where the variant names come from https://rule34.world/app.json → storage.fileNameByType.
//
//   POST /api/v2/post/search/root   body: {includeTags:[], take, skip, cursor, sort, type, status}
//   GET  /api/v2/post/<id>          one post with tags + file map
//   GET  /api/v2/tag?limit=N        popular tags
//   GET  /api/v2/tag/search/<q>     tag autocomplete
//
// Everything here is 18+ content; keep it behind the app's own age gate.

const BASE = 'https://rule34.world';
const API = `${BASE}/api/v2`;
const CDN = 'https://rule34storage.b-cdn.net';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HDR = { 'user-agent': UA, accept: 'application/json', referer: `${BASE}/`, origin: BASE };

export class R34Error extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url, init = {}, attempt = 0) {
  let res;
  try {
    res = await fetch(url, { ...init, headers: { ...HDR, ...(init.headers || {}) }, signal: AbortSignal.timeout(25000) });
  } catch (e) {
    if (attempt < 2) {
      await sleep(400 * (attempt + 1));
      return request(url, init, attempt + 1);
    }
    throw new R34Error(`rule34 ${url}: ${e.message}`);
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    await sleep(500 * 2 ** attempt + Math.random() * 250);
    return request(url, init, attempt + 1);
  }
  return res;
}

// ---------- app config (file naming) ----------

let cfgCache = { at: 0, value: null };

export async function config() {
  if (cfgCache.value && Date.now() - cfgCache.at < 60 * 60 * 1000) return cfgCache.value;
  const res = await request(`${BASE}/app.json`);
  if (!res.ok) throw new R34Error(`app.json -> ${res.status}`);
  const json = await res.json();
  const names = json?.storage?.fileNameByType || {};
  const pull = json?.storage?.storages?.find((s) => s?.parameters?.PullZoneName)?.parameters?.PullZoneName;
  cfgCache = {
    at: Date.now(),
    value: { names, cdn: pull ? `https://${pull}.b-cdn.net` : CDN, storage: json?.storage || null },
  };
  return cfgCache.value;
}

// ---------- normalisers ----------

const TYPE = { 0: 'image', 1: 'video', 2: 'gif' };
const IMAGE_VARIANTS = { full: '10', preview: '13', small: '14', thumb: '11', thumbEx: '12' };
const VIDEO_VARIANTS = { original: '100', '480': '112', '720': '113', '1080': '114' };

function mediaUrl(id, name, cdn) {
  return `${cdn}/posts/${Math.floor(id / 1000)}/${id}/${id}.${name}`;
}

export function normalizePost(p, cfg) {
  if (!p) return null;
  const files = p.files || {};
  const has = (key) => Array.isArray(files[key]) && files[key].length > 0;
  const names = cfg.names || {};
  const cdn = cfg.cdn;

  const pick = (variantMap) => {
    const out = {};
    for (const [label, key] of Object.entries(variantMap)) {
      if (!has(key) || !names[key]) continue;
      out[label] = mediaUrl(p.id, names[key], cdn);
    }
    return out;
  };

  const type = TYPE[p.type] || String(p.type);
  const pictures = pick(IMAGE_VARIANTS);
  const videos = type === 'video' ? pick(VIDEO_VARIANTS) : {};

  return {
    id: p.id,
    type,
    width: p.width ?? null,
    height: p.height ?? null,
    orientation: p.width && p.height ? (p.width >= p.height ? 'landscape' : 'portrait') : null,
    likes: p.likes ?? null,
    views: p.views ?? null,
    comments: p.comments ?? null,
    createdAt: p.created || null,
    postedAt: p.posted || null,
    url: `${BASE}/post/${p.id}`,
    thumb: pictures.thumb || null,
    preview: pictures.preview || null,
    small: pictures.small || null,
    image: type !== 'video' ? pictures.full || null : null,
    video: type === 'video' ? videos : null,
    stream: type === 'video' ? `/r34/stream/${p.id}` : null,
    tags: (p.tags || []).map((t) => t.value).filter(Boolean),
  };
}

// ---------- reads ----------

export async function search({ tags = [], take = 30, cursor = null, skip = 0, sort, type, status } = {}) {
  const include = tags.map((t) => String(t).trim()).filter(Boolean);
  const size = Math.min(Math.max(Number(take) || 30, 1), 100);
  const body = { includeTags: include, take: size, skip: Math.max(0, Number(skip) || 0), countTotal: true };
  if (cursor) body.cursor = String(cursor);
  if (sort !== undefined && sort !== null && sort !== '') body.sort = Number(sort);
  if (type !== undefined && type !== null && type !== '') body.type = Number(type);
  if (status !== undefined && status !== null && status !== '') body.status = Number(status);

  const res = await request(`${API}/post/search/root`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new R34Error(`search -> ${res.status}`, res.status === 400 ? 400 : 502);
  const json = await res.json();
  const cfg = await config();
  const items = (json.items || []).map((p) => normalizePost(p, cfg));
  return {
    query: { tags: include, take: size, sort: body.sort ?? null, type: body.type ?? null },
    count: items.length,
    cursor: json.cursor ?? null,
    next: items.length ? items[items.length - 1].id : null,
    items,
  };
}

export async function post(id) {
  const res = await request(`${API}/post/${encodeURIComponent(id)}`);
  if (res.status === 404) throw new R34Error(`post ${id} not found`, 404);
  if (!res.ok) throw new R34Error(`post ${id} -> ${res.status}`);
  const text = await res.text();
  if (!text.trim() || !text.trimStart().startsWith("{")) throw new R34Error(`post ${id} not found`, 404);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new R34Error(`post ${id}: invalid JSON`, 502);
  }
  const cfg = await config();
  return normalizePost(json, cfg);
}

export async function tags({ limit = 30, q = null } = {}) {
  const size = Math.min(Math.max(Number(limit) || 30, 1), 100);
  const url = q ? `${API}/tag/search/${encodeURIComponent(q)}?limit=${size}` : `${API}/tag?limit=${size}`;
  const res = await request(url);
  if (!res.ok) throw new R34Error(`tags -> ${res.status}`);
  const list = await res.json();
  return (Array.isArray(list) ? list : []).slice(0, size).map((t) => ({
    id: t.id,
    name: t.value,
    count: t.count ?? null,
    popularity: t.popularity ?? null,
    type: t.type ?? null,
  }));
}

/** Resolve the best playable file for a video post. */
export async function videoSource(id, quality = 'original') {
  const item = await post(id);
  if (!item?.video) throw new R34Error(`post ${id} is not a video`, 404);
  const order = quality === 'original' ? ['original', '1080', '720', '480'] : [quality, '1080', '720', '480', 'original'];
  for (const key of order) if (item.video[key]) return { url: item.video[key], quality: key, item };
  throw new R34Error(`post ${id} has no playable file`, 404);
}

/** Upstream media response (Range forwarded), for piping. */
export async function openMedia(url, range) {
  const headers = { 'user-agent': UA, referer: `${BASE}/` };
  if (range) headers.range = range;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok && res.status !== 206) throw new R34Error(`cdn ${res.status}`, res.status === 404 ? 404 : 502);
  return res;
}
