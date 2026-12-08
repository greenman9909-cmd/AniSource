// language: JavaScript, file: sources/anime/kotoplay.mjs, runtime: Node.js 20+, target: AniSource KotoPlay Provider
/**
 * KotoPlay (kotoplay.to) anime catalog & MegaPlay direct HLS resolver.
 * Supports title search, trending feeds, series episode lists, AES-CBC source
 * payload decryption, variant verification, subtitles, and intro/outro markers.
 */

import { parseManifest } from '../../core/hls.mjs';

export const KOTO_ORIGIN = 'https://kotoplay.to';
export const KOTO_HOSTS = Object.freeze(['kotoplay.to', 'www.kotoplay.to']);
export const MEGA_ORIGIN = 'https://megaplay.buzz';
export const MEGA_HOSTS = Object.freeze(['megaplay.buzz', 'www.megaplay.buzz']);

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const JSON_TYPE = 'application/json';
const SOURCE_ENC_KEY = 'i?LMTAx0Q6,:}50U';
const SOURCE_ENC_IV = "W0;27ToaUpl_P%'c";
const MAX_VARIANTS = 12;
const MAX_VERIFY = 3;
const MAX_SEARCH = 24;

function apiError(message, code, status) {
  return Object.assign(new Error(message), { code, status });
}

function allowedHost(value, hosts) {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/\.$/, '');
    return hosts.includes(host);
  } catch {
    return false;
  }
}

async function request(url, { json = false, timeoutMs = 15_000, maxBytes = 4 * 1024 * 1024, headers = {} } = {}) {
  let target;
  try {
    target = new URL(url);
  } catch {
    throw apiError('The upstream URL is invalid.', 'UPSTREAM_FAILURE', 502);
  }

  if (target.protocol !== 'https:' || target.username || target.password) {
    throw apiError('The upstream URL is not safe.', 'UPSTREAM_FAILURE', 502);
  }

  let response;
  try {
    response = await fetch(target, {
      headers: {
        'user-agent': USER_AGENT,
        'accept-language': 'en-US,en;q=0.9',
        referer: `${MEGA_ORIGIN}/`,
        ...headers,
      },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw apiError(
      timedOut ? 'The upstream request timed out.' : 'The upstream request failed.',
      timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE',
      timedOut ? 504 : 502,
    );
  }

  if (!response.ok) {
    throw apiError(
      response.status === 404
        ? 'KotoPlay does not have that title, episode or stream.'
        : `The upstream service returned HTTP ${response.status}.`,
      response.status === 404 ? 'EPISODE_NOT_FOUND' : 'UPSTREAM_FAILURE',
      response.status === 404 ? 404 : 502,
    );
  }

  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > maxBytes) {
    throw apiError('The upstream response was larger than the allowed limit.', 'UPSTREAM_FAILURE', 502);
  }

  const body = await response.text();
  if (body.length > maxBytes) {
    throw apiError('The upstream response was larger than the allowed limit.', 'UPSTREAM_FAILURE', 502);
  }

  if (!json) return { body, url: response.url || target.href, status: response.status };

  try {
    return { data: JSON.parse(body), url: response.url || target.href };
  } catch {
    throw apiError('The upstream service returned invalid JSON.', 'UPSTREAM_FAILURE', 502);
  }
}

function kotoHeaders() {
  return {
    accept: JSON_TYPE,
    referer: `${KOTO_ORIGIN}/`,
    origin: KOTO_ORIGIN,
  };
}

function megaHeaders(embedUrl) {
  return {
    accept: 'application/json, text/javascript, */*; q=0.01',
    referer: embedUrl,
    origin: MEGA_ORIGIN,
    'x-requested-with': 'XMLHttpRequest',
  };
}

function absolute(value, base = KOTO_ORIGIN) {
  if (typeof value !== 'string' || !value) return null;
  try {
    return new URL(value, base).href;
  } catch {
    return null;
  }
}

function decodeEntities(value) {
  if (typeof value !== 'string') return null;
  return value
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function integer(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function score(value) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeTitle(item) {
  if (!item || typeof item.slug !== 'string' || typeof item.title !== 'string') return null;
  const genres = Array.isArray(item.genres)
    ? item.genres.map((genre) => (typeof genre === 'string' ? genre : genre?.name)).filter(Boolean).slice(0, 4)
    : [];
  return {
    routeId: item.slug,
    title: decodeEntities(item.title),
    native: decodeEntities(item.alternative) ?? null,
    year: integer(item.year),
    type: typeof item.type === 'string' ? item.type : null,
    status: typeof item.status === 'string' ? item.status : null,
    episodeCount: integer(item.ep_count) ?? integer(item.episodes),
    sub: integer(item.sub_count ?? item.is_sub) !== null && Number(item.sub_count ?? item.is_sub) > 0,
    dub: integer(item.dub_count ?? item.is_dub) !== null && Number(item.dub_count ?? item.is_dub) > 0,
    score: score(item.score ?? item.user_score),
    poster: absolute(item.poster, KOTO_ORIGIN),
    genres,
    synopsis: decodeEntities(item.short_description),
  };
}

function chapterEpisode(chapter) {
  const value = String(chapter?.chapter_number ?? '').trim();
  return /^\d{1,5}$/.test(value) ? Number(value) : null;
}

export async function searchTitles(query, page = 1) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search needs 2-120 characters.', 'INVALID_INPUT', 400);
  }
  const safePage = Number.isInteger(page) && page > 0 && page <= 50 ? page : 1;

  const { data } = await request(
    `${KOTO_ORIGIN}/data/browse?keyword=${encodeURIComponent(trimmed)}&page=${safePage}`,
    { json: true, headers: kotoHeaders(), maxBytes: 4 * 1024 * 1024 },
  );

  const items = Array.isArray(data?.anime) ? data.anime : [];
  return {
    query: trimmed,
    items: items.map(normalizeTitle).filter(Boolean).slice(0, MAX_SEARCH),
    has_more: data?.has_more === true,
    page: Number.isInteger(data?.page) ? data.page : safePage,
  };
}

export async function getTrending(page = 1) {
  const safePage = Number.isInteger(page) && page > 0 && page <= 20 ? page : 1;
  const { data } = await request(
    `${KOTO_ORIGIN}/data/browse?view=trending&page=${safePage}`,
    { json: true, headers: kotoHeaders(), maxBytes: 4 * 1024 * 1024 },
  );
  const items = Array.isArray(data?.anime) ? data.anime : [];
  return {
    page: safePage,
    has_more: data?.has_more === true,
    items: items.map(normalizeTitle).filter(Boolean).slice(0, MAX_SEARCH),
  };
}

export async function getSeries(routeId) {
  const slug = String(routeId ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug)) {
    throw apiError('The route id is not a valid KotoPlay slug.', 'INVALID_INPUT', 400);
  }

  const { data } = await request(`${KOTO_ORIGIN}/data/anime?slug=${encodeURIComponent(slug)}`, {
    json: true,
    headers: kotoHeaders(),
  });

  const titles = Array.isArray(data?.anime) ? data.anime : [];
  const main = titles.find((item) => item?.slug === slug) ?? titles[0];
  if (!main) {
    throw apiError('KotoPlay does not have that title.', 'EPISODE_NOT_FOUND', 404);
  }

  const chapters = Array.isArray(main.chapters) ? main.chapters : [];
  const episodes = chapters
    .map((chapter) => {
      const number = chapterEpisode(chapter);
      if (!number) return null;
      return {
        number,
        title: decodeEntities(chapter.title) ?? null,
        jpTitle: decodeEntities(chapter.jp_title) ?? null,
        id: integer(chapter.id),
        sId:
          typeof chapter.s_id === 'string' || Number.isInteger(chapter.s_id)
            ? String(chapter.s_id)
            : null,
        sub: Number(chapter.is_sub) > 0,
        dub: Number(chapter.is_dub) > 0,
        filler: Number(chapter.is_filler) === 1,
        views: integer(chapter.views),
        url: `${KOTO_ORIGIN}/watch/${main.slug}/${number}`,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.number - b.number);

  const normalized = normalizeTitle(main) ?? {};
  return {
    ...normalized,
    routeId: main.slug,
    title: decodeEntities(main.title) ?? main.slug,
    native: decodeEntities(main.alternative) ?? null,
    year: integer(main.year),
    type: typeof main.type === 'string' ? main.type : null,
    status: typeof main.status === 'string' ? main.status : null,
    episodeCount: Number.isInteger(Number(main.ep_count)) ? Number(main.ep_count) : episodes.length,
    sub: episodes.some((episode) => episode.sub),
    dub: episodes.some((episode) => episode.dub),
    score: score(main.score ?? main.user_score),
    poster: absolute(main.poster, KOTO_ORIGIN),
    background: absolute(main.background_image ?? main.spotlight_bg, KOTO_ORIGIN),
    genres: Array.isArray(main.genres)
      ? main.genres.map((genre) => genre?.name).filter(Boolean).slice(0, 6)
      : [],
    synopsis: decodeEntities(main.description ?? main.short_description),
    source: 'kotoplay.to',
    seasons: Array.isArray(data.seasons) ? data.seasons.length : 1,
    episodes,
  };
}

export async function getServers(chapterId) {
  const id = String(chapterId ?? '');
  if (!/^\d{1,9}$/.test(id)) {
    throw apiError('The KotoPlay chapter id is invalid.', 'INVALID_INPUT', 400);
  }
  const { data } = await request(`${KOTO_ORIGIN}/data/servers?chapter=${id}`, {
    json: true,
    headers: kotoHeaders(),
    maxBytes: 512 * 1024,
  });
  if (!data?.ok || !data?.servers || typeof data.s_id !== 'string') {
    throw apiError('KotoPlay did not return a server selection.', 'NO_HLS_SOURCE', 404);
  }
  return {
    chapterId: Number(data.chapter_id),
    sId: data.s_id,
    servers: data.servers,
  };
}

function padKey(value, length) {
  const bytes = new Uint8Array(length);
  bytes.set(new TextEncoder().encode(String(value)).subarray(0, length));
  return bytes;
}

function base64UrlDecode(value) {
  let text = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const remainder = text.length % 4;
  if (remainder) text += '='.repeat(4 - remainder);
  return new Uint8Array(Buffer.from(text, 'base64'));
}

export async function decryptSourcePayload(encoded) {
  if (typeof encoded !== 'string' || encoded.length === 0 || encoded.length > 16_384) {
    throw apiError('MegaPlay returned an invalid encrypted source.', 'UPSTREAM_FAILURE', 502);
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      padKey(SOURCE_ENC_KEY, 32),
      { name: 'AES-CBC' },
      false,
      ['decrypt'],
    );
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: padKey(SOURCE_ENC_IV, 16) },
      key,
      base64UrlDecode(encoded),
    );
    const payload = JSON.parse(new TextDecoder().decode(plain));
    if (!payload || typeof payload.file !== 'string' || !payload.file) {
      throw new Error('missing file');
    }
    return payload;
  } catch {
    throw apiError('MegaPlay encrypted source could not be decoded.', 'UPSTREAM_FAILURE', 502);
  }
}

async function playerDataId(embedUrl) {
  try {
    const { body } = await request(embedUrl, {
      timeoutMs: 15_000,
      maxBytes: 512 * 1024,
      headers: { accept: 'text/html,application/xhtml+xml', referer: `${KOTO_ORIGIN}/` },
    });
    return /data-id="(\d{1,12})"/.exec(body)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function resolveMegaServer(selected, lang) {
  const embedUrl = absolute(selected.link, MEGA_ORIGIN);
  if (!embedUrl || !allowedHost(embedUrl, MEGA_HOSTS)) return null;

  const sid = /\/stream\/s-2\/([^/?#]+)/.exec(new URL(embedUrl).pathname)?.[1] ?? null;
  const playerId = await playerDataId(embedUrl);
  const ids = [...new Set([playerId, sid].filter(Boolean))];
  if (ids.length === 0) return null;

  for (const id of ids) {
    let data;
    try {
      ({ data } = await request(
        `${MEGA_ORIGIN}/stream/getSources?id=${encodeURIComponent(id)}&platform=OTHER&st=other&_=${Date.now()}`,
        {
          json: true,
          headers: megaHeaders(embedUrl),
          maxBytes: 512 * 1024,
          timeoutMs: 20_000,
        },
      ));
    } catch {
      continue;
    }

    let payload = data;
    if (!payload?.file && payload?.enc) {
      try {
        payload = { ...data, ...(await decryptSourcePayload(payload.enc)) };
      } catch {
        payload = null;
      }
    }
    if (!payload?.file) continue;

    return {
      server: String(selected.name ?? 'MegaPlay'),
      embedUrl,
      sid,
      file: absolute(payload.file, MEGA_ORIGIN),
      tracks: Array.isArray(payload.tracks) ? payload.tracks : [],
      lang,
      intro: data.intro ?? payload.intro ?? null,
      outro: data.outro ?? payload.outro ?? null,
    };
  }
  return null;
}

async function megaSource(servers, lang) {
  const candidates = (Array.isArray(servers?.[lang]) ? servers[lang] : []).filter(
    (item) => typeof item?.link === 'string' && item.link.length > 0,
  );
  if (candidates.length === 0) {
    throw apiError(
      lang === 'dub'
        ? 'KotoPlay does not expose an English dub for this episode.'
        : 'KotoPlay does not expose a subtitled stream for this episode.',
      'LANGUAGE_UNAVAILABLE',
      409,
    );
  }

  const ordered = [
    ...candidates.filter((item) => /^HD-1$/i.test(String(item?.name ?? ''))),
    ...candidates.filter((item) => !/^HD-1$/i.test(String(item?.name ?? ''))),
  ];

  for (const selected of ordered) {
    const resolved = await resolveMegaServer(selected, lang);
    if (resolved) return resolved;
  }

  throw apiError('MegaPlay did not expose an HLS source for this episode.', 'NO_HLS_SOURCE', 404);
}

async function verifyVariant(variant) {
  try {
    const { body } = await request(variant.url, { timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024 });
    return /^#EXTM3U/.test(body.replace(/^\uFEFF/, '').trimStart());
  } catch {
    return false;
  }
}

export async function resolveEpisode(episodeUrl, { lang = 'sub' } = {}) {
  let parsed;
  try {
    parsed = new URL(episodeUrl);
  } catch {
    throw apiError('The KotoPlay episode URL is invalid.', 'INVALID_INPUT', 400);
  }

  if (!allowedHost(parsed.href, KOTO_HOSTS) || parsed.protocol !== 'https:') {
    throw apiError('The URL is not a KotoPlay watch page.', 'INVALID_INPUT', 400);
  }

  const watch = /^\/watch\/([^/]+)\/(?:ep-)?(\d{1,5})\/?$/.exec(parsed.pathname);
  if (!watch) {
    throw apiError('Expected URL format: https://kotoplay.to/watch/<slug>/<episode>.', 'INVALID_INPUT', 400);
  }

  const routeId = decodeURIComponent(watch[1]);
  const episodeNumber = Number(watch[2]);
  const series = await getSeries(routeId);
  const episode = series.episodes.find((item) => item.number === episodeNumber);
  if (!episode) {
    throw apiError('That episode is not listed for this KotoPlay title.', 'EPISODE_NOT_FOUND', 404);
  }

  const normalizedLang = lang === 'dub' ? 'dub' : 'sub';
  const available = normalizedLang === 'dub' ? episode.dub : episode.sub;
  if (!available) {
    throw apiError(
      normalizedLang === 'dub'
        ? 'This episode has no English dub on KotoPlay.'
        : 'This episode has no subtitled stream on KotoPlay.',
      'LANGUAGE_UNAVAILABLE',
      409,
    );
  }
  if (!episode.id) {
    throw apiError('KotoPlay did not expose this episode id.', 'NO_HLS_SOURCE', 404);
  }

  const selection = await getServers(episode.id);
  const mega = await megaSource(selection.servers, normalizedLang);
  if (!mega.file) {
    throw apiError('MegaPlay did not expose a playable HLS manifest.', 'NO_HLS_SOURCE', 404);
  }

  const { body: master, url: masterUrl } = await request(mega.file, {
    timeoutMs: 20_000,
    maxBytes: 4 * 1024 * 1024,
    headers: { referer: `${MEGA_ORIGIN}/` },
  });
  const parsedManifest = parseManifest(master, masterUrl);

  const verified = [];
  for (const variant of parsedManifest.variants.slice(0, MAX_VARIANTS)) {
    const ok = await verifyVariant(variant);
    verified.push({ ...variant, verified: ok });
    if (ok && verified.filter((item) => item.verified).length >= MAX_VERIFY) break;
  }

  const subtitles = mega.tracks
    .filter((track) => {
      if (!track || typeof track.file !== 'string') return false;
      const kind = String(track.kind ?? '').toLowerCase();
      return kind === 'captions' || kind === 'subtitles' || kind === '' || /\.vtt(?:$|\?)/i.test(track.file);
    })
    .filter((track) => !/thumbnail/i.test(String(track.kind ?? track.file)))
    .slice(0, 24)
    .map((track, index) => ({
      url: absolute(track.file, MEGA_ORIGIN),
      name: decodeEntities(track.label) ?? `Track ${index + 1}`,
      lang: String(track.label ?? '').toLowerCase().startsWith('english') ? 'en' : '',
      default: track.default === true || index === 0,
      forced: false,
    }))
    .filter((track) => track.url);

  return {
    episode_url: `${KOTO_ORIGIN}/watch/${routeId}/${episodeNumber}`,
    provider: 'kotoplay',
    title: series.title,
    route_id: routeId,
    season: 1,
    episode: episodeNumber,
    lang: normalizedLang,
    episode_meta: {
      title: episode.title,
      jp_title: episode.jpTitle,
      filler: episode.filler,
      s_id: mega.sid,
      chapter_id: episode.id,
    },
    intro: mega.intro,
    outro: mega.outro,
    sources: [
      {
        id: `megaplay-${routeId}-${episodeNumber}-${normalizedLang}`,
        name: mega.server,
        kind: 'hls',
        playable: true,
        url: mega.file,
        type: parsedManifest.type,
        language: normalizedLang,
        headers: { referer: `${MEGA_ORIGIN}/` },
        variants:
          verified.length > 0
            ? verified
            : parsedManifest.variants.map((variant) => ({ ...variant, verified: false })),
        subtitles,
        audio: parsedManifest.audio,
      },
    ],
    note: 'Manifest URLs are short-lived and tied to the resolved episode. Relay segments with Referer: https://megaplay.buzz/.',
  };
}
