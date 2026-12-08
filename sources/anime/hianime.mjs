// language: JavaScript, file: sources/anime/hianime.mjs, runtime: Node.js 20+, target: AniSource HiAnime + MegaCloud Provider
/**
 * HiAnime + MegaCloud (hianime.to / 9animetv.to / megaplay.buzz / vidwish.live)
 * Zero-dependency Node.js 20+ ESM catalog, episode list, server discovery,
 * and MegaCloud / MegaPlay HLS + subtitle extractor.
 *
 * Set HIANIME_ORIGIN if your region requires a mirror (default: https://hianime.to).
 */

export const DEFAULT_ORIGIN = (process.env.HIANIME_ORIGIN || 'https://hianime.to').replace(/\/+$/, '');
export const MIRRORS = Object.freeze([
  DEFAULT_ORIGIN,
  'https://hianime.to',
  'https://hianime.nz',
  'https://kaido.to',
  'https://9animetv.to',
]);
export const FALLBACK_SERVERS = Object.freeze({
  primary: 'https://megaplay.buzz',
  secondary: 'https://vidwish.live',
});

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function apiError(message, code, status) {
  return Object.assign(new Error(message), { code, status });
}

function decodeHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&#x27;|&apos;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchMirror(path, { json = false, headers = {}, timeoutMs = 12_000 } = {}) {
  const origins = [...new Set(MIRRORS)];
  let lastErr = null;
  for (const origin of origins) {
    const target = `${origin}${path.startsWith('/') ? '' : '/'}${path}`;
    try {
      const res = await fetch(target, {
        headers: {
          'user-agent': USER_AGENT,
          'accept-language': 'en-US,en;q=0.9',
          referer: `${origin}/`,
          ...headers,
        },
        redirect: 'follow',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        lastErr = apiError(`HiAnime mirror ${origin} returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
        continue;
      }
      const text = await res.text();
      if (json) return { data: JSON.parse(text), origin };
      return { html: text, origin };
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      lastErr = apiError(
        timedOut ? 'HiAnime request timed out (may require VPN or HIANIME_ORIGIN mirror).' : (err?.message || 'HiAnime request failed.'),
        timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE',
        timedOut ? 504 : 502,
      );
    }
  }
  throw lastErr || apiError('All HiAnime mirrors failed.', 'UPSTREAM_FAILURE', 502);
}

export async function search(query, page = 1) {
  const q = String(query ?? '').trim();
  if (q.length < 2 || q.length > 120) throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  const p = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const { html, origin } = await fetchMirror(`/search?keyword=${encodeURIComponent(q)}&page=${p}`);

  const items = [];
  const seen = new Set();
  for (const m of html.matchAll(/<div\s+class="flw-item"[\s\S]*?<\/div>\s*<\/div>/gi)) {
    const block = m[0];
    const hrefMatch = /href="\/([^"?#]+)"/i.exec(block);
    if (!hrefMatch) continue;
    const id = hrefMatch[1].replace(/^watch\//i, '');
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const title = decodeHtml(/class="film-name"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i.exec(block)?.[1] || '') || id;
    const poster = /data-src="([^"]+)"/i.exec(block)?.[1] || null;
    const sub = Number(/tick-sub[^>]*>(\d+)/i.exec(block)?.[1]) || 0;
    const dub = Number(/tick-dub[^>]*>(\d+)/i.exec(block)?.[1]) || 0;
    const numericId = /-(\d+)$/.exec(id)?.[1] || null;

    items.push({ id, numericId, title, poster, sub, dub, url: `${origin}/${id}` });
  }

  return { provider: 'hianime', origin, query: q, page: p, count: items.length, items };
}

export async function getEpisodes(animeIdInput) {
  const raw = String(animeIdInput ?? '').trim();
  const numericId = /^\d+$/.test(raw) ? raw : /-(\d+)$/.exec(raw)?.[1];
  if (!numericId) throw apiError('Provide a HiAnime numeric id or slug ending in -<id>.', 'INVALID_INPUT', 400);

  const { data, origin } = await fetchMirror(`/ajax/v2/episode/list/${numericId}`, {
    json: true,
    headers: { 'x-requested-with': 'XMLHttpRequest' },
  });
  const html = String(data?.html || '');
  const episodes = [];
  for (const m of html.matchAll(/<a[^>]+class="[^"]*ep-item[^"]*"[^>]*>/gi)) {
    const tag = m[0];
    const number = Number(/data-number="(\d+)"/i.exec(tag)?.[1]);
    const dataId = /data-id="(\d+)"/i.exec(tag)?.[1];
    const title = decodeHtml(/title="([^"]*)"/i.exec(tag)?.[1] || '') || null;
    const href = /href="([^"]+)"/i.exec(tag)?.[1] || null;
    if (!dataId) continue;
    episodes.push({
      number: Number.isFinite(number) ? number : null,
      episodeId: dataId,
      title,
      url: href ? `${origin}${href}` : null,
    });
  }
  return { provider: 'hianime', origin, animeId: numericId, episodeCount: episodes.length, episodes };
}

export async function getServers(episodeIdInput) {
  const epId = String(episodeIdInput ?? '').split('?ep=').pop().trim();
  if (!/^\d{1,12}$/.test(epId)) throw apiError('Invalid numeric episodeId.', 'INVALID_INPUT', 400);

  const { data, origin } = await fetchMirror(`/ajax/v2/episode/servers?episodeId=${epId}`, {
    json: true,
    headers: { 'x-requested-with': 'XMLHttpRequest' },
  });
  const html = String(data?.html || '');
  const servers = [];
  for (const m of html.matchAll(/<div[^>]+class="[^"]*server-item[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)) {
    const tag = m[0];
    const id = /data-id="(\d+)"/i.exec(tag)?.[1];
    const serverId = /data-server-id="(\d+)"/i.exec(tag)?.[1] || null;
    const type = /data-type="([^"]+)"/i.exec(tag)?.[1] || 'sub';
    const name = decodeHtml(m[1]) || 'Server';
    if (!id) continue;
    servers.push({ id, serverId, type, name });
  }
  return { provider: 'hianime', origin, episodeId: epId, servers };
}

export async function resolveMegaPlayFallback(episodeId, { lang = 'sub', server = 'hd-1' } = {}) {
  const epId = String(episodeId ?? '').trim();
  if (!/^\d{1,12}$/.test(epId)) throw apiError('Invalid numeric episodeId.', 'INVALID_INPUT', 400);
  const audio = lang === 'dub' ? 'dub' : 'sub';
  const host = ['hd-1', 'hd-3'].includes(String(server).toLowerCase())
    ? FALLBACK_SERVERS.primary
    : FALLBACK_SERVERS.secondary;

  const embedUrl = `${host}/stream/s-2/${epId}/${audio}`;
  const pageRes = await fetch(embedUrl, {
    headers: { 'user-agent': USER_AGENT, referer: `${host}/` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!pageRes.ok) throw apiError(`MegaPlay embed returned HTTP ${pageRes.status}.`, 'UPSTREAM_FAILURE', 502);
  const html = await pageRes.text();
  const dataId = /data-id="(\d{1,12})"/i.exec(html)?.[1];
  if (!dataId) throw apiError('Could not extract MegaPlay data-id.', 'NO_HLS_SOURCE', 404);

  const srcRes = await fetch(`${host}/stream/getSources?id=${encodeURIComponent(dataId)}`, {
    headers: {
      'user-agent': USER_AGENT,
      referer: embedUrl,
      origin: host,
      'x-requested-with': 'XMLHttpRequest',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!srcRes.ok) throw apiError(`MegaPlay getSources returned HTTP ${srcRes.status}.`, 'UPSTREAM_FAILURE', 502);
  const payload = await srcRes.json();
  const file = payload?.sources?.file || payload?.file || (Array.isArray(payload?.sources) ? payload.sources[0]?.file : null);
  if (!file) throw apiError('MegaPlay returned no HLS source.', 'NO_HLS_SOURCE', 404);

  return {
    provider: 'hianime',
    extractor: 'megaplay-fallback',
    episodeId: epId,
    lang: audio,
    iframe: embedUrl,
    sources: [{ url: file, kind: 'hls', headers: { referer: `${host}/` } }],
    tracks: Array.isArray(payload?.tracks) ? payload.tracks : [],
    intro: payload?.intro ?? null,
    outro: payload?.outro ?? null,
  };
}

export async function getSources(serverIdInput, { episodeId = null, lang = 'sub', server = 'hd-1', fallback = false } = {}) {
  if (fallback && episodeId) {
    return resolveMegaPlayFallback(episodeId, { lang, server });
  }
  const sid = String(serverIdInput ?? '').trim();
  if (!/^\d{1,12}$/.test(sid)) throw apiError('Invalid numeric serverId.', 'INVALID_INPUT', 400);

  const { data } = await fetchMirror(`/ajax/v2/episode/sources?id=${sid}`, {
    json: true,
    headers: { 'x-requested-with': 'XMLHttpRequest' },
  });
  const ajaxLink = data?.link;
  if (!ajaxLink) {
    if (episodeId) return resolveMegaPlayFallback(episodeId, { lang, server });
    throw apiError('HiAnime returned no MegaCloud embed link.', 'NO_HLS_SOURCE', 404);
  }

  const embed = new URL(ajaxLink);
  const segs = embed.pathname.split('/').filter(Boolean);
  const sourceId = segs.pop();
  const basePath = `${embed.origin}/${segs.join('/')}`;
  const res = await fetch(`${basePath}/getSources?id=${encodeURIComponent(sourceId)}`, {
    headers: {
      'user-agent': USER_AGENT,
      referer: ajaxLink,
      origin: embed.origin,
      'x-requested-with': 'XMLHttpRequest',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    if (episodeId) return resolveMegaPlayFallback(episodeId, { lang, server });
    throw apiError(`MegaCloud returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
  }
  const payload = await res.json();
  const sources = Array.isArray(payload?.sources)
    ? payload.sources.map((s) => ({ url: s.file, kind: s.type || 'hls', headers: { referer: `${embed.origin}/` } }))
    : [];

  return {
    provider: 'hianime',
    extractor: 'megacloud',
    serverId: sid,
    iframe: ajaxLink,
    encrypted: typeof payload?.sources === 'string',
    rawEncryptedSources: typeof payload?.sources === 'string' ? payload.sources : null,
    sources,
    tracks: Array.isArray(payload?.tracks) ? payload.tracks : [],
    intro: payload?.intro ?? null,
    outro: payload?.outro ?? null,
  };
}
