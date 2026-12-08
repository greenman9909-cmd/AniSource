// language: JavaScript, file: sources/anime/tioanime.mjs, runtime: Node.js 20+, target: AniSource TioAnime Provider
/**
 * TioAnime (tioanime.com) — Zero-dependency Spanish anime catalog,
 * episode list, and multi-server embed extractor.
 */

export const ORIGIN = (process.env.TIOANIME_ORIGIN || 'https://tioanime.com').replace(/\/+$/, '');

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

function absUrl(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    return new URL(value.trim(), ORIGIN).href;
  } catch {
    return null;
  }
}

async function fetchHtml(pathOrUrl, { timeoutMs = 15_000 } = {}) {
  const target = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${ORIGIN}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  let res;
  try {
    res = await fetch(target, {
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
        referer: `${ORIGIN}/`,
      },
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw apiError(timedOut ? 'TioAnime request timed out.' : 'TioAnime request failed.', timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE', timedOut ? 504 : 502);
  }
  if (res.status === 404) throw apiError('TioAnime title or episode not found.', 'NOT_FOUND', 404);
  if (!res.ok) throw apiError(`TioAnime returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
  return { html: await res.text(), url: res.url || target };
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

function parseCards(html) {
  const items = [];
  const seen = new Set();
  for (const m of html.matchAll(/<article\s+class="anime"[\s\S]*?<\/article>/gi)) {
    const block = m[0];
    const href = /href="(\/anime\/[^"]+)"/i.exec(block)?.[1];
    if (!href) continue;
    const slug = href.replace(/^\/anime\//i, '').replace(/\/+$/, '');
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const title = decodeHtml(/<h3\s+class="title"[^>]*>([\s\S]*?)<\/h3>/i.exec(block)?.[1] || '') || slug;
    const poster = absUrl(/<img[^>]+src="([^"]+)"/i.exec(block)?.[1]);
    items.push({ slug, title, poster, url: `${ORIGIN}/anime/${slug}` });
  }
  return items;
}

export async function latest() {
  const { html } = await fetchHtml('/');
  const episodes = [];
  for (const m of html.matchAll(/<article\s+class="episode"[\s\S]*?<\/article>/gi)) {
    const block = m[0];
    const href = /href="(\/ver\/([^"]+))"/i.exec(block);
    if (!href) continue;
    const title = decodeHtml(/<h3\s+class="title"[^>]*>([\s\S]*?)<\/h3>/i.exec(block)?.[1] || '');
    const poster = absUrl(/<img[^>]+src="([^"]+)"/i.exec(block)?.[1]);
    const epNum = Number(/-(\d+(?:\.\d+)?)$/.exec(href[2])?.[1]);
    const slug = href[2].replace(/-\d+(?:\.\d+)?$/, '');
    episodes.push({
      slug,
      episode: Number.isFinite(epNum) ? epNum : null,
      title: title || slug,
      poster,
      url: absUrl(href[1]),
    });
  }
  return { origin: ORIGIN, latestEpisodes: episodes, latestAnime: parseCards(html) };
}

export async function search(query, page = 1) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  }
  const safePage = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const params = new URLSearchParams({ q: trimmed });
  if (safePage > 1) params.set('p', String(safePage));
  const { html } = await fetchHtml(`/directorio?${params.toString()}`);
  const items = parseCards(html);
  return { query: trimmed, page: safePage, count: items.length, items };
}

export async function getAnime(slugInput) {
  const slug = String(slugInput ?? '').trim().replace(/^.*\/anime\//i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(slug)) {
    throw apiError('Invalid TioAnime slug.', 'INVALID_INPUT', 400);
  }
  const { html, url } = await fetchHtml(`/anime/${encodeURIComponent(slug)}`);
  const info = extractBalancedJson(html, 'anime_info');
  const rawEps = extractBalancedJson(html, 'episodes') || [];

  const title =
    decodeHtml(/<h1\s+class="title"[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') ||
    (Array.isArray(info) && info[2]) ||
    slug;
  const synopsis = decodeHtml(/<p\s+class="sinopsis"[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1] || '') || null;
  const poster = absUrl(/<div\s+class="thumb"[\s\S]*?<img[^>]+src="([^"]+)"/i.exec(html)?.[1]);
  const year = Number(/<span\s+class="year"[^>]*>(\d{4})<\/span>/i.exec(html)?.[1]) || null;

  const genres = [];
  for (const gm of html.matchAll(/href="\/directorio\?genero=[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const g = decodeHtml(gm[1]);
    if (g && !genres.includes(g)) genres.push(g);
  }

  const resolvedSlug = (Array.isArray(info) && info[1]) || slug;
  const episodes = (Array.isArray(rawEps) ? rawEps : [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
    .map((number) => ({ number, url: `${ORIGIN}/ver/${resolvedSlug}-${number}` }));

  return {
    id: Array.isArray(info) ? info[0] ?? null : null,
    slug: resolvedSlug,
    title,
    year,
    poster,
    genres,
    synopsis,
    episodeCount: episodes.length,
    episodes,
    url,
  };
}

export async function getEpisode(slugOrUrl, episodeNumber) {
  let slug = null;
  let epNum = episodeNumber != null ? Number(episodeNumber) : null;
  let path;

  if (/^https?:\/\//i.test(String(slugOrUrl || ''))) {
    const parsed = new URL(String(slugOrUrl).trim());
    if (!/tioanime\.com$/i.test(parsed.hostname)) throw apiError('URL must be on tioanime.com.', 'INVALID_INPUT', 400);
    path = parsed.href;
    const m = /\/ver\/([a-z0-9_-]+)-(\d+(?:\.\d+)?)\/?$/i.exec(parsed.pathname);
    if (m) {
      slug = m[1];
      epNum = Number(m[2]);
    }
  } else {
    slug = String(slugOrUrl ?? '').trim().replace(/^\/?ver\//i, '').replace(/\/+$/, '');
    if (!slug) throw apiError('slug or episode URL is required.', 'INVALID_INPUT', 400);
    if (!Number.isFinite(epNum)) {
      const m = /^(.+)-(\d+(?:\.\d+)?)$/.exec(slug);
      if (m) {
        slug = m[1];
        epNum = Number(m[2]);
      } else {
        throw apiError('Episode number is required.', 'INVALID_INPUT', 400);
      }
    }
    path = `/ver/${encodeURIComponent(slug)}-${epNum}`;
  }

  const { html, url } = await fetchHtml(path);
  const rawVideos = extractBalancedJson(html, 'videos') || [];
  const servers = (Array.isArray(rawVideos) ? rawVideos : [])
    .filter((entry) => Array.isArray(entry) && typeof entry[1] === 'string')
    .map((entry) => ({
      server: String(entry[0] || 'Server'),
      url: entry[1].replace(/\\\//g, '/'),
    }));

  const title = decodeHtml(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || `${slug} #${epNum}`;

  return {
    provider: 'tioanime',
    slug,
    episode: epNum,
    title,
    url,
    servers,
  };
}
