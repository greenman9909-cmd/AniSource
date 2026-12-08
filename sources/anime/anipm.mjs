// language: JavaScript, file: sources/anime/anipm.mjs, runtime: Node.js 20+, target: AniSource AniPM Anime Provider
/**
 * ani.pm / anipm.pk — Anime-only catalog & HLS stream resolver.
 * Covers /api/anime/* search, series metadata, playback bootstrap, Settlar
 * playout session extraction, and verified HLS variants (default + beta hardsub).
 */

import net from 'node:net';
import { promises as dns } from 'node:dns';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { parseManifest } from '../../core/hls.mjs';

export const EPISODE_HOSTS = Object.freeze(['ani.pm', 'www.ani.pm', 'anipm.pk', 'www.anipm.pk']);
export const API_HOSTS = Object.freeze(['anipm.pk']);
export const API_ORIGIN = 'https://anipm.pk';
export const EMBED_HOSTS = Object.freeze(['embed.settlar.io']);
export const EMBED_ORIGIN = 'https://embed.settlar.io';
export const MEDIA_HOSTS = Object.freeze(['media.settlar.io']);

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const JSON_ACCEPT = 'application/json';
const ROUTE_PATH = /^\/(?:anime|ani)\/([A-Za-z0-9][A-Za-z0-9-]{1,199})\/?$/;
const EP_PATTERN = /^[A-Za-z0-9._~-]{1,512}$/;
const ROUTE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const DNS_TTL_MS = 60_000;
const SERIES_TTL_MS = 60_000;
const SERIES_CACHE_LIMIT = 100;
const SEARCH_TTL_MS = 30_000;
const MAX_SEARCH_ITEMS = 24;
const MAX_VARIANTS = 12;

const dnsCache = new Map();
const seriesCache = new Map();
const searchCache = new Map();
let curlAvailablePromise = null;

function apiError(message, code, status) {
  return Object.assign(new Error(message), { code, status });
}

function normalizeHost(hostname) {
  return String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

function isPrivateIpv4(ip) {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = octets;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function isPrivateAddress(address) {
  const ip = String(address ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) return isPrivateIpv4(ip.slice(7));
    const first = Number.parseInt(ip.split(':')[0] || '0', 16);
    if (!Number.isFinite(first)) return true;
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00;
  }
  return true;
}

function assertAllowedTarget(url, allowedHosts) {
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw apiError('Only standard https URLs without credentials are allowed.', 'INVALID_INPUT', 400);
  }
  const host = normalizeHost(url.hostname);
  if (!host || !allowedHosts.includes(host)) {
    throw apiError(`Refusing to fetch unexpected host: ${host || '(none)'}.`, 'INVALID_INPUT', 400);
  }
}

async function assertPublicHost(hostname) {
  const host = normalizeHost(hostname);
  const cached = dnsCache.get(host);
  if (cached && Date.now() - cached.at < DNS_TTL_MS) {
    if (cached.error) throw cached.error;
    return;
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    const err = apiError(`Could not resolve ${host}.`, 'UPSTREAM_FAILURE', 502);
    dnsCache.set(host, { at: Date.now(), error: err });
    throw err;
  }
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    const err = apiError(`Refusing private or unresolvable host ${host}.`, 'INVALID_INPUT', 400);
    dnsCache.set(host, { at: Date.now(), error: err });
    throw err;
  }
  dnsCache.set(host, { at: Date.now(), error: null });
}

function runCurl(args, stdin, timeoutMs) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn('curl', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (error) {
      return resolve({ spawnError: error });
    }
    let stdout = '';
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ timedOut: true });
    }, timeoutMs + 2_000);
    child.stdout.on('data', (chunk) => {
      if (stdout.length < 16_384) stdout += chunk.toString('utf8');
    });
    child.stdin.on('error', () => {});
    child.on('error', (error) => finish({ spawnError: error }));
    child.on('close', (code) => finish({ code, stdout }));
    child.stdin.end(stdin);
  });
}

async function detectCurl() {
  if (!curlAvailablePromise) {
    curlAvailablePromise = runCurl(['--version'], '', 5_000).then((r) => r.code === 0);
  }
  return curlAvailablePromise;
}

function parseHeaderDump(text) {
  const blocks = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('HTTP/')) {
      current = { statusLine: line, headers: new Map() };
      blocks.push(current);
      continue;
    }
    if (!current || !line) continue;
    const colon = line.indexOf(':');
    if (colon > 0) current.headers.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
  }
  const last = blocks[blocks.length - 1];
  if (!last) return null;
  return { status: Number.parseInt(last.statusLine.split(/\s+/)[1], 10), headers: last.headers };
}

async function curlGet(target, { headers, timeoutMs, maxBytes }) {
  const dir = await mkdtemp(join(tmpdir(), 'anisource-anipm-'));
  const bodyPath = join(dir, 'body');
  const headerPath = join(dir, 'headers');
  try {
    const args = [
      '--silent', '--show-error', '--globoff',
      '--proto', '=https', '--proto-redir', '=https', '--max-redirs', '0',
      '--connect-timeout', String(Math.max(1, Math.min(10, Math.ceil(timeoutMs / 1000)))),
      '--max-time', String(Math.max(1, Math.ceil(timeoutMs / 1000))),
      '--max-filesize', String(maxBytes),
      '--user-agent', USER_AGENT,
      '--header', 'accept-language: en-US,en;q=0.9',
    ];
    for (const [k, v] of Object.entries(headers)) args.push('--header', `${k}: ${v}`);
    args.push('--dump-header', headerPath, '--output', bodyPath, '--write-out', '%{http_code}', '--config', '-');

    const escaped = target.href.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const result = await runCurl(args, `url = "${escaped}"\n`, timeoutMs);
    if (result.timedOut || result.code === 28) throw apiError(`Request to ${target.host} timed out.`, 'TIMEOUT', 504);
    if (result.code !== 0) throw apiError(`Request to ${target.host} failed (curl exit ${result.code}).`, 'UPSTREAM_FAILURE', 502);

    const headerText = await readFile(headerPath, 'utf8').catch(() => '');
    const parsed = parseHeaderDump(headerText);
    const status = Number.isInteger(parsed?.status) ? parsed.status : Number.parseInt(String(result.stdout).trim(), 10) || 0;
    const raw = await readFile(bodyPath).catch(() => Buffer.alloc(0));
    if (raw.byteLength > maxBytes) throw apiError('Upstream response exceeded size limit.', 'UPSTREAM_FAILURE', 502);
    return { status, headers: parsed?.headers ?? new Map(), body: raw.toString('utf8'), url: target.href };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function fetchGet(target, { headers, timeoutMs, maxBytes, accept }) {
  let response;
  try {
    response = await fetch(target, {
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, accept, 'accept-language': 'en-US,en;q=0.9', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw apiError(
      timedOut ? `Request to ${target.host} timed out.` : `Request to ${target.host} failed.`,
      timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE',
      timedOut ? 504 : 502,
    );
  }
  const body = await response.text();
  if (Buffer.byteLength(body, 'utf8') > maxBytes) {
    throw apiError('Upstream response exceeded size limit.', 'UPSTREAM_FAILURE', 502);
  }
  return { status: response.status, headers: response.headers, body, url: target.href };
}

async function safeGet(input, { allowedHosts, headers = {}, timeoutMs = 20_000, maxBytes = 4 * 1024 * 1024, accept = '*/*' } = {}) {
  let current = input instanceof URL ? new URL(input.href) : new URL(String(input));
  const useCurl = await detectCurl();

  for (let hop = 0; hop <= 4; hop += 1) {
    assertAllowedTarget(current, allowedHosts);
    await assertPublicHost(current.hostname);
    const res = useCurl
      ? await curlGet(current, { headers, timeoutMs, maxBytes })
      : await fetchGet(current, { headers, timeoutMs, maxBytes, accept });
    if (!REDIRECT_STATUSES.has(res.status)) return res;
    const loc = res.headers.get('location');
    if (!loc) throw apiError(`Redirect from ${current.host} missing location.`, 'UPSTREAM_FAILURE', 502);
    current = new URL(loc, current);
  }
  throw apiError('Too many upstream redirects.', 'UPSTREAM_FAILURE', 502);
}

function assertOk(res, context, notFoundMessage) {
  if (res.status >= 200 && res.status < 300) return;
  if (res.status === 401 || res.status === 403) throw apiError(`${context} refused access (HTTP ${res.status}).`, 'PLAYBACK_ACCESS_REQUIRED', 403);
  if (res.status === 404) throw apiError(notFoundMessage || `${context} returned HTTP 404.`, 'EPISODE_NOT_FOUND', 404);
  throw apiError(`${context} returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
}

function parseJson(res, context) {
  try {
    return JSON.parse(res.body);
  } catch {
    throw apiError(`${context} returned invalid JSON.`, 'UPSTREAM_FAILURE', 502);
  }
}

function absolutePoster(poster) {
  if (typeof poster !== 'string' || !poster) return null;
  const url = new URL(poster, API_ORIGIN);
  if (url.pathname === '/api/anime/cover' && !url.searchParams.has('w')) {
    url.searchParams.set('w', '360');
    url.searchParams.set('format', 'webp');
  }
  return url.href;
}

function normalizeTitle(item) {
  return {
    routeId: item.routeId,
    title: item.title,
    native: item.native ?? null,
    year: item.year ?? null,
    type: item.type ?? null,
    status: item.status ?? null,
    episodeCount: item.episodeCount ?? null,
    sub: Number.isInteger(item.subCount) && item.subCount > 0,
    dub: Number.isInteger(item.dubCount) && item.dubCount > 0,
    score: typeof item.score === 'number' ? item.score : null,
    poster: absolutePoster(item.poster),
    genres: Array.isArray(item.genres) ? item.genres.slice(0, 3) : [],
    synopsis: typeof item.synopsis === 'string' ? item.synopsis : null,
  };
}

export function parseEpisodeUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw apiError('episode_url must be a valid absolute https URL.', 'INVALID_INPUT', 400);
  }
  const host = normalizeHost(url.hostname);
  if (url.protocol !== 'https:' || !EPISODE_HOSTS.includes(host)) {
    throw apiError('episode_url must be on anipm.pk or ani.pm.', 'INVALID_INPUT', 400);
  }
  const match = ROUTE_PATH.exec(url.pathname);
  if (!match) {
    throw apiError('Expected anime URL: https://anipm.pk/anime/<route-id>?ep=<episode>.', 'INVALID_INPUT', 400);
  }
  const ep = url.searchParams.get('ep');
  if (!ep || !EP_PATTERN.test(ep)) {
    throw apiError('A valid "ep" query parameter is required.', 'INVALID_INPUT', 400);
  }
  return { href: url.href, host, routeId: match[1].toLowerCase(), ep };
}

export async function search(query) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  }

  const key = trimmed.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) return cached.value;

  const res = await safeGet(`${API_ORIGIN}/api/anime/search?q=${encodeURIComponent(trimmed)}`, {
    allowedHosts: API_HOSTS,
    headers: { accept: JSON_ACCEPT },
    accept: JSON_ACCEPT,
    timeoutMs: 12_000,
    maxBytes: 2 * 1024 * 1024,
  });
  assertOk(res, 'ani.pm anime search');
  const data = parseJson(res, 'ani.pm anime search');
  if (!data || !Array.isArray(data.items)) {
    throw apiError('ani.pm search returned an unexpected payload.', 'UPSTREAM_FAILURE', 502);
  }

  const value = {
    query: trimmed,
    items: data.items
      .filter((item) => item && typeof item.routeId === 'string' && typeof item.title === 'string')
      .slice(0, MAX_SEARCH_ITEMS)
      .map(normalizeTitle),
    studios: Array.isArray(data.studios) ? data.studios.slice(0, 12) : [],
    genres: Array.isArray(data.genres) ? data.genres.slice(0, 12) : [],
    did_you_mean: typeof data.didYouMean === 'string' ? data.didYouMean : null,
  };
  searchCache.set(key, { at: Date.now(), value });
  return value;
}

export async function getSeriesRaw(routeId) {
  const clean = String(routeId ?? '').trim().toLowerCase();
  if (clean.length < 3 || clean.length > 160 || !ROUTE_ID_PATTERN.test(clean)) {
    throw apiError('Invalid ani.pm anime routeId.', 'INVALID_INPUT', 400);
  }

  const cached = seriesCache.get(clean);
  if (cached && Date.now() - cached.at < SERIES_TTL_MS) return cached.promise;

  const promise = (async () => {
    const res = await safeGet(`${API_ORIGIN}/api/anime/series/${encodeURIComponent(clean)}?routes=e4`, {
      allowedHosts: API_HOSTS,
      headers: { accept: JSON_ACCEPT },
      accept: JSON_ACCEPT,
      timeoutMs: 15_000,
      maxBytes: 4 * 1024 * 1024,
    });
    assertOk(res, 'ani.pm anime catalog', 'No anime matches that routeId on anipm.pk.');
    const data = parseJson(res, 'ani.pm anime catalog');
    if (!data || !Number.isInteger(data.id) || !Array.isArray(data.episodes)) {
      throw apiError('ani.pm catalog returned an unexpected payload.', 'UPSTREAM_FAILURE', 502);
    }
    return data;
  })();

  seriesCache.set(clean, { at: Date.now(), promise });
  promise.catch(() => {
    if (seriesCache.get(clean)?.promise === promise) seriesCache.delete(clean);
  });
  while (seriesCache.size > SERIES_CACHE_LIMIT) {
    seriesCache.delete(seriesCache.keys().next().value);
  }
  return promise;
}

export async function getSeries(routeId) {
  const data = await getSeriesRaw(routeId);
  return {
    ...normalizeTitle(data),
    source: data.source ?? null,
    episodes: (data.episodes ?? [])
      .filter((ep) => ep && Number.isInteger(ep.number))
      .map((ep) => ({
        number: ep.number,
        title: ep.title ?? null,
        sub: ep.sub === true,
        dub: ep.dub === true,
        runtimeSeconds: Number.isFinite(ep.runtimeSeconds) ? ep.runtimeSeconds : null,
        aired: typeof ep.aired === 'string' ? ep.aired : null,
        url: `${API_ORIGIN}/anime/${data.routeId}?ep=${ep.number}`,
      }))
      .sort((a, b) => a.number - b.number),
  };
}

async function resolveSettlarSource(bootstrap, language, server, hard) {
  const channel = hard ? `${language}hard` : language;
  const query = new URLSearchParams({
    selection: bootstrap.selection,
    provider: 'anipm',
    ep: String(bootstrap.episodeNumber ?? ''),
    channel,
    telemetry: '0',
  });
  const sessRes = await safeGet(`${API_ORIGIN}/api/anime/settlar/session?${query.toString()}`, {
    allowedHosts: API_HOSTS,
    headers: { accept: JSON_ACCEPT },
    accept: JSON_ACCEPT,
    timeoutMs: 20_000,
    maxBytes: 128 * 1024,
  });
  assertOk(sessRes, 'ani.pm player session', 'Player session did not return an embed for this episode.');
  const sessData = parseJson(sessRes, 'ani.pm player session');
  if (!sessData?.embedUrl) throw apiError('Player session missing embedUrl.', 'NO_HLS_SOURCE', 404);

  const embedUrl = new URL(sessData.embedUrl);
  const token = embedUrl.searchParams.get('t');
  if (embedUrl.hostname !== EMBED_HOSTS[0] || embedUrl.pathname !== '/embed/v1' || !token) {
    throw apiError('Player session returned an unexpected embed token.', 'UPSTREAM_FAILURE', 502);
  }

  const embedRes = await safeGet(`${EMBED_ORIGIN}/api/embed/session?t=${encodeURIComponent(token)}`, {
    allowedHosts: EMBED_HOSTS,
    headers: { origin: EMBED_ORIGIN, referer: `${EMBED_ORIGIN}/` },
    timeoutMs: 20_000,
    maxBytes: 256 * 1024,
  });
  assertOk(embedRes, 'Settlar playout session', 'Playout session expired before the HLS source could be read.');
  const embedData = parseJson(embedRes, 'Settlar playout session');
  if (embedData?.kind !== 'hls' || !embedData?.source) {
    throw apiError('Player did not expose an HLS manifest URL.', 'NO_HLS_SOURCE', 404);
  }

  const manifestUrl = new URL(embedData.source);
  assertAllowedTarget(manifestUrl, MEDIA_HOSTS);
  const manifestRes = await safeGet(manifestUrl, {
    allowedHosts: MEDIA_HOSTS,
    timeoutMs: 20_000,
    maxBytes: 4 * 1024 * 1024,
  });
  assertOk(manifestRes, 'Settlar media CDN', 'Media CDN did not return an HLS manifest.');
  const parsed = parseManifest(manifestRes.body, manifestRes.url);

  const variants = [];
  if (parsed.type === 'master') {
    for (const variant of parsed.variants.slice(0, MAX_VARIANTS)) {
      try {
        const vUrl = new URL(variant.url);
        if (!MEDIA_HOSTS.includes(normalizeHost(vUrl.hostname))) continue;
        const probe = await safeGet(vUrl, { allowedHosts: MEDIA_HOSTS, timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024 });
        if (probe.status >= 200 && probe.status < 300 && probe.body.replace(/^\uFEFF/, '').trimStart().startsWith('#EXTM3U')) {
          variants.push({ ...variant, verified: true });
        }
      } catch {
        // skip unverified variant
      }
    }
  }

  return {
    url: manifestRes.url,
    type: parsed.type,
    language,
    server,
    hard,
    variants,
    subtitles: parsed.subtitles ?? [],
    audio: parsed.audio ?? [],
  };
}

export async function resolveEpisode(rawEpisodeUrl, { lang, server = 'both' } = {}) {
  const episodeUrl = parseEpisodeUrl(rawEpisodeUrl);
  const requestedLang = lang === 'dub' || lang === 'sub' ? lang : null;
  const requestedServer = server === 'default' || server === 'beta' ? server : 'both';

  const series = await getSeriesRaw(episodeUrl.routeId);
  const provider = typeof series.source === 'string' && series.source ? series.source : 'settlar';
  const bootUrl =
    `${API_ORIGIN}/api/anime/playback-bootstrap/${encodeURIComponent(provider)}/${series.id}` +
    `?ep=${encodeURIComponent(String(episodeUrl.ep))}&lang=${encodeURIComponent(requestedLang ?? 'sub')}`;

  const bootRes = await safeGet(bootUrl, {
    allowedHosts: API_HOSTS,
    headers: { accept: JSON_ACCEPT },
    accept: JSON_ACCEPT,
    timeoutMs: 20_000,
    maxBytes: 4 * 1024 * 1024,
  });
  assertOk(bootRes, 'ani.pm playback bootstrap', 'This episode is not listed for that anime on anipm.pk.');
  const bootData = parseJson(bootRes, 'ani.pm playback bootstrap');
  const selection = typeof bootData?.settlarSelection === 'string' ? bootData.settlarSelection : null;
  if (!selection) throw apiError('Playback bootstrap returned no source selection.', 'NO_HLS_SOURCE', 404);

  const effectiveLang = bootData.effectiveLanguage === 'dub' || bootData.effectiveLanguage === 'sub'
    ? bootData.effectiveLanguage
    : (requestedLang ?? 'sub');
  if (requestedLang && effectiveLang !== requestedLang) {
    throw apiError(`The ${requestedLang} track is not available for this episode.`, 'LANGUAGE_UNAVAILABLE', 409);
  }
  if (bootData.availability && bootData.availability[effectiveLang] === false) {
    throw apiError('The requested audio track is not available for this episode.', 'LANGUAGE_UNAVAILABLE', 409);
  }

  const bootstrap = {
    selection,
    language: effectiveLang,
    episodeNumber: Number.isInteger(bootData.episode) ? bootData.episode : null,
    packages: bootData.anipmPackages && typeof bootData.anipmPackages === 'object' ? bootData.anipmPackages : null,
  };

  const epPkg = bootstrap.packages?.episodes?.[String(bootstrap.episodeNumber)] ?? null;
  const hasBeta = Boolean(epPkg && epPkg[effectiveLang === 'dub' ? 'dubhard' : 'subhard'] === true);
  if (requestedServer === 'beta' && !hasBeta) {
    throw apiError('The beta hardsub server is not available for this episode.', 'SERVER_UNAVAILABLE', 409);
  }

  const sources = [];
  if (requestedServer !== 'beta') {
    sources.push(await resolveSettlarSource(bootstrap, effectiveLang, 'default', false));
  }
  if (requestedServer !== 'default' && hasBeta) {
    try {
      sources.push(await resolveSettlarSource(bootstrap, effectiveLang, 'beta', true));
    } catch (err) {
      if (requestedServer === 'beta') throw err;
    }
  }

  if (!sources.length) {
    throw apiError('No playable HLS source was returned for this episode.', 'NO_HLS_SOURCE', 404);
  }

  return {
    provider: 'anipm',
    episode_url: episodeUrl.href,
    title: series.title,
    route_id: episodeUrl.routeId,
    episode: bootstrap.episodeNumber,
    lang: effectiveLang,
    server: requestedServer,
    sources,
    note: 'Signed Settlar HLS URLs are short-lived and session-bound. Request immediately before playback with a browser User-Agent.',
  };
}
