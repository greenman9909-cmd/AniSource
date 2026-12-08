// language: JavaScript, file: sources/anime/jkanime.mjs, runtime: Node.js 20+, target: AniSource JKAnime Provider
/**
 * JKAnime (jkanime.net) — Zero-dependency Spanish anime catalog, episode list,
 * embed server extractor (base64 remote + jkplayer iframes), and HLS resolver.
 */

export const ORIGIN = (process.env.JKANIME_ORIGIN || 'https://jkanime.net').replace(/\/+$/, '');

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
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(value, base = ORIGIN) {
  if (!value || typeof value !== 'string') return null;
  try {
    return new URL(value.trim(), base).href;
  } catch {
    return null;
  }
}

async function fetchText(pathOrUrl, { referer = `${ORIGIN}/`, timeoutMs = 15_000 } = {}) {
  const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${ORIGIN}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  let res;
  try {
    res = await fetch(target, {
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
        referer,
      },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw apiError(timedOut ? 'JKAnime request timed out.' : 'JKAnime request failed.', timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE', timedOut ? 504 : 502);
  }
  if (res.status === 404) throw apiError('JKAnime title or episode not found.', 'NOT_FOUND', 404);
  if (!res.ok) throw apiError(`JKAnime returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
  return { body: await res.text(), url: res.url || target };
}

function extractBalancedJson(html, varName) {
  const re = new RegExp(`var\\s+${varName}\\s*=\\s*([\\[{])`);
  const match = re.exec(html);
  if (!match) return null;
  const start = match.index + match[0].length - 1;
  const open = match[1];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let quote = '';
  let escaped = false;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function decodeBase64Url(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const decoded = Buffer.from(raw.trim(), 'base64').toString('utf8').trim();
    return /^https?:\/\//i.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export async function search(query, page = 1) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  }
  const safePage = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const path = `/buscar/${encodeURIComponent(trimmed)}${safePage > 1 ? `/${safePage}/` : ''}`;
  const { body: html } = await fetchText(path);

  const items = [];
  const seen = new Set();
  const cardRe = /<div\s+class="[^"]*anime__item[^"]*"[\s\S]*?(?=<div\s+class="[^"]*anime__item|<\/section|<div\s+class="[^"]*navigation|$)/gi;

  for (const m of html.matchAll(cardRe)) {
    const block = m[0];
    const href = /href="(https?:\/\/jkanime\.net\/([a-z0-9-]+)\/)"/i.exec(block);
    if (!href) continue;
    const slug = href[2];
    if (!slug || seen.has(slug) || /^(buscar|directorio|top|horario|letras|noticias|usuario|genero)$/i.test(slug)) continue;
    seen.add(slug);

    const title = decodeHtml(/<h5[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i.exec(block)?.[1] || '') || slug;
    const poster = absUrl(/data-setbg="([^"]+)"|<img[^>]+src="([^"]+)"/i.exec(block)?.[1] || /<img[^>]+src="([^"]+)"/i.exec(block)?.[1]);
    const type = decodeHtml(/<li\s+class="anime"[^>]*>([\s\S]*?)<\/li>/i.exec(block)?.[1] || '') || null;
    const status = decodeHtml(/<li\s+class="eps"[^>]*>([\s\S]*?)<\/li>/i.exec(block)?.[1] || '') || null;

    items.push({ slug, title, type, status, poster, url: `${ORIGIN}/${slug}/` });
  }

  return { query: trimmed, page: safePage, count: items.length, items };
}

export async function getAnime(slugInput) {
  const slug = String(slugInput ?? '').trim().replace(/^.*jkanime\.net\//i, '').replace(/^\/+|\/+$/g, '').split('/')[0];
  if (!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(slug)) {
    throw apiError('Invalid JKAnime slug.', 'INVALID_INPUT', 400);
  }
  const { body: html, url } = await fetchText(`/${encodeURIComponent(slug)}/`);
  const title = decodeHtml(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || slug;
  const synopsis = decodeHtml(/<p\s+class="scroll"[^>]*>([\s\S]*?)<\/p>|<div\s+class="anime__details__text"[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(html)?.[1] || '') || null;
  const poster = absUrl(/anime__details__pic[^>]*data-setbg="([^"]+)"/i.exec(html)?.[1]);

  const genres = [];
  for (const gm of html.matchAll(/href="https?:\/\/jkanime\.net\/genero\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const g = decodeHtml(gm[1]);
    if (g && !genres.includes(g)) genres.push(g);
  }

  const maxEpMatch = [...html.matchAll(/href="#pag\d+"[^>]*>\s*\d+\s*-\s*(\d+)\s*</gi)];
  const totalFromPager = maxEpMatch.reduce((acc, m) => Math.max(acc, Number(m[1]) || 0), 0);
  const lastEpMatch = /Episodios:\s*<\/span>\s*(\d+)/i.exec(html);
  const episodeCount = totalFromPager || (lastEpMatch ? Number(lastEpMatch[1]) : 0);

  const episodes = [];
  for (let i = 1; i <= episodeCount; i += 1) {
    episodes.push({ number: i, url: `${ORIGIN}/${slug}/${i}/` });
  }

  return { slug, title, poster, genres, synopsis, episodeCount, episodes, url };
}

async function probeJkPlayerHls(iframeUrl, referer) {
  try {
    const { body } = await fetchText(iframeUrl, { referer, timeoutMs: 10_000 });
    const m3u8 = /(https?:\/\/[^"'\\\s]+\.m3u8[^"'\\\s]*)/i.exec(body)?.[1] || null;
    return m3u8 ? m3u8.replace(/\\\//g, '/') : null;
  } catch {
    return null;
  }
}

export async function getEpisode(slugOrUrl, episodeNumber) {
  let slug;
  let epNum = episodeNumber != null ? Number(episodeNumber) : null;
  let path;

  if (/^https?:\/\//i.test(String(slugOrUrl || ''))) {
    const parsed = new URL(String(slugOrUrl).trim());
    if (!/jkanime\.net$/i.test(parsed.hostname)) throw apiError('URL must be on jkanime.net.', 'INVALID_INPUT', 400);
    const parts = parsed.pathname.split('/').filter(Boolean);
    slug = parts[0];
    epNum = Number(parts[1] || epNum);
    path = parsed.href;
  } else {
    slug = String(slugOrUrl ?? '').trim().replace(/^\/+|\/+$/g, '');
    if (!slug || !Number.isFinite(epNum) || epNum <= 0) {
      throw apiError('slug and positive episode number are required.', 'INVALID_INPUT', 400);
    }
    path = `/${encodeURIComponent(slug)}/${epNum}/`;
  }

  const { body: html, url } = await fetchText(path);
  const rawServers = extractBalancedJson(html, 'servers') || [];

  const servers = [];
  for (const s of Array.isArray(rawServers) ? rawServers : []) {
    const decoded = decodeBase64Url(s?.remote);
    if (!decoded) continue;
    servers.push({
      server: String(s.server || 'Server'),
      lang: s.lang === 2 ? 'lat' : 'sub',
      size: s.size || null,
      url: decoded,
    });
  }

  const players = [];
  for (const vm of html.matchAll(/video\[(\d+)\]\s*=\s*['"]<iframe[^>]+src="([^"]+)"/gi)) {
    const iframeUrl = absUrl(vm[2], ORIGIN);
    if (!iframeUrl) continue;
    const entry = { index: Number(vm[1]), iframe: iframeUrl, hls: null };
    if (/\/jkplayer\/(um|umv|desu)/i.test(iframeUrl)) {
      entry.hls = await probeJkPlayerHls(iframeUrl, url);
    }
    players.push(entry);
  }

  const title = decodeHtml(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || `${slug} #${epNum}`;

  return {
    provider: 'jkanime',
    slug,
    episode: epNum,
    title,
    url,
    players,
    servers,
  };
}
