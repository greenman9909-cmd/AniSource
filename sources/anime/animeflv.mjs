// language: JavaScript, file: sources/anime/animeflv.mjs, runtime: Node.js 20+, target: AniSource AnimeFLV Provider
/**
 * AnimeFLV (www3.animeflv.net) — Zero-dependency Spanish anime catalog,
 * episode list, embed server, and download link provider.
 *
 * Set ANIMEFLV_ORIGIN if your region requires a mirror (default: https://www3.animeflv.net).
 */

export const DEFAULT_ORIGIN = (process.env.ANIMEFLV_ORIGIN || 'https://www3.animeflv.net').replace(/\/+$/, '');
export const MIRRORS = Object.freeze([
  DEFAULT_ORIGIN,
  'https://www3.animeflv.net',
  'https://www4.animeflv.net',
  'https://animeflv.net',
]);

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
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(pathOrUrl, base = DEFAULT_ORIGIN) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  try {
    return new URL(pathOrUrl.trim(), base).href;
  } catch {
    return null;
  }
}

async function fetchHtml(pathOrUrl, { timeoutMs = 15_000 } = {}) {
  const isAbs = /^https?:\/\//i.test(pathOrUrl);
  const candidates = isAbs
    ? [pathOrUrl]
    : [...new Set(MIRRORS)].map((origin) => `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`);

  let lastErr = null;
  for (const target of candidates) {
    try {
      const res = await fetch(target, {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'accept-language': 'es-ES,es;q=0.9,en;q=0.8',
          referer: `${new URL(target).origin}/`,
        },
        redirect: 'follow',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) {
        throw apiError('AnimeFLV title or episode not found.', 'NOT_FOUND', 404);
      }
      if (!res.ok) {
        lastErr = apiError(`AnimeFLV returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
        continue;
      }
      const html = await res.text();
      if (/just a moment|cf-browser-verification/i.test(html) && html.length < 15_000) {
        lastErr = apiError('AnimeFLV mirror returned a Cloudflare challenge.', 'CHALLENGE', 503);
        continue;
      }
      return { html, url: res.url || target, origin: new URL(res.url || target).origin };
    } catch (err) {
      if (err?.status === 404) throw err;
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      lastErr = apiError(
        timedOut ? 'AnimeFLV request timed out (may require VPN or ANIMEFLV_ORIGIN mirror).' : (err?.message || 'AnimeFLV request failed.'),
        timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE',
        timedOut ? 504 : 502,
      );
    }
  }
  throw lastErr || apiError('Unable to reach AnimeFLV.', 'UPSTREAM_FAILURE', 502);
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
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === open) {
      depth += 1;
    } else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        const raw = html.slice(start, i + 1);
        try {
          return JSON.parse(raw);
        } catch {
          // Handle single-quoted JS string literals safely when present
          try {
            const normalized = raw.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner) =>
              JSON.stringify(inner.replace(/\\'/g, "'")),
            );
            return JSON.parse(normalized);
          } catch {
            return null;
          }
        }
      }
    }
  }
  return null;
}

function parseAnimeCards(html, origin) {
  const items = [];
  const seen = new Set();
  const cardRe = /<article\s+class="Anime[^"]*"[\s\S]*?<\/article>/gi;

  for (const match of html.matchAll(cardRe)) {
    const block = match[0];
    const href = /href="(\/anime\/[^"]+)"/i.exec(block)?.[1];
    if (!href) continue;
    const slug = href.replace(/^\/anime\//i, '').replace(/\/+$/, '');
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const title = decodeHtml(/<h3\s+class="Title"[^>]*>([\s\S]*?)<\/h3>/i.exec(block)?.[1] || '');
    const posterRaw =
      /<img[^>]+(?:data-src|src)="([^"]+)"/i.exec(block)?.[1] || null;
    const type = decodeHtml(/<span\s+class="Type[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1] || '') || null;
    const scoreRaw = /<span\s+class="Vts[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(block)?.[1];
    const score = scoreRaw ? Number.parseFloat(scoreRaw) : null;
    const synopsisMatch = /<div\s+class="Description"[\s\S]*?<p>([\s\S]*?)<\/p>/i.exec(block);
    const synopsis = synopsisMatch ? decodeHtml(synopsisMatch[1]) : null;

    items.push({
      slug,
      title: title || slug,
      type,
      score: Number.isFinite(score) ? score : null,
      poster: absUrl(posterRaw, origin),
      synopsis,
      url: absUrl(href, origin),
    });
  }
  return items;
}

export async function latest() {
  const { html, origin } = await fetchHtml('/');
  const episodes = [];
  const epRe = /<a\s+href="(\/ver\/([^"]+))"[^>]*class="fa-play"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const m of html.matchAll(epRe)) {
    const href = m[1];
    const epSlug = m[2];
    const body = m[3];
    const title = decodeHtml(/<strong\s+class="Title"[^>]*>([\s\S]*?)<\/strong>/i.exec(body)?.[1] || '');
    const epText = decodeHtml(/<span\s+class="Capi"[^>]*>([\s\S]*?)<\/span>/i.exec(body)?.[1] || '');
    const epNum = Number(/(\d+(?:\.\d+)?)/.exec(epText || epSlug)?.[1]);
    const poster = absUrl(/<img[^>]+src="([^"]+)"/i.exec(body)?.[1], origin);
    const animeSlug = epSlug.replace(/-\d+(?:\.\d+)?$/, '');

    episodes.push({
      slug: animeSlug,
      episode: Number.isFinite(epNum) ? epNum : null,
      title: title || animeSlug,
      label: epText || null,
      poster,
      url: absUrl(href, origin),
    });
  }

  return {
    origin,
    latestEpisodes: episodes,
    latestAnime: parseAnimeCards(html, origin),
  };
}

export async function browse({ q = '', genre = '', year = '', type = '', status = '', order = 'default', page = 1 } = {}) {
  const params = new URLSearchParams();
  if (q && String(q).trim()) params.set('q', String(q).trim());
  if (genre) params.set('genre[]', String(genre));
  if (year) params.set('year[]', String(year));
  if (type) params.set('type[]', String(type));
  if (status) params.set('status[]', String(status));
  if (order && order !== 'default') params.set('order', String(order));
  const safePage = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  if (safePage > 1) params.set('page', String(safePage));

  const qs = params.toString();
  const { html, origin } = await fetchHtml(`/browse${qs ? `?${qs}` : ''}`);
  const items = parseAnimeCards(html, origin);
  const hasNext = /rel="next"|&raquo;|class="active"[\s\S]{0,120}<li[^>]*><a/i.test(html);

  return {
    query: String(q || '').trim(),
    page: safePage,
    hasNext,
    count: items.length,
    items,
  };
}

export async function search(query, page = 1) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  }
  return browse({ q: trimmed, page });
}

export async function getAnime(slugInput) {
  const slug = String(slugInput ?? '').trim().replace(/^.*\/anime\//i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(slug)) {
    throw apiError('Invalid AnimeFLV slug.', 'INVALID_INPUT', 400);
  }

  const { html, origin, url } = await fetchHtml(`/anime/${encodeURIComponent(slug)}`);
  const info = extractBalancedJson(html, 'anime_info');
  const rawEpisodes = extractBalancedJson(html, 'episodes');

  const title =
    decodeHtml(/<h1\s+class="Title"[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') ||
    (Array.isArray(info) && typeof info[1] === 'string' ? info[1] : slug);
  const type = decodeHtml(/<span\s+class="Type[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] || '') || null;
  const status = decodeHtml(/<span\s+class="fa-tv"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] || '') || null;
  const synopsis = decodeHtml(/<div\s+class="Description"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1] || '') || null;
  const posterRaw =
    /<div\s+class="AnimeCover"[\s\S]*?<img[^>]+src="([^"]+)"/i.exec(html)?.[1] || null;
  const scoreRaw = /<span\s+class="vtprmd"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1];
  const score = scoreRaw ? Number.parseFloat(scoreRaw) : null;

  const genres = [];
  const genresBlock = /<nav\s+class="Nvgnrs"[^>]*>([\s\S]*?)<\/nav>/i.exec(html)?.[1] || '';
  for (const gm of genresBlock.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)) {
    const g = decodeHtml(gm[1]);
    if (g) genres.push(g);
  }

  const resolvedSlug = (Array.isArray(info) && typeof info[2] === 'string' && info[2]) || slug;
  const episodes = Array.isArray(rawEpisodes)
    ? rawEpisodes
        .filter((entry) => Array.isArray(entry) && entry.length >= 1)
        .map((entry) => {
          const number = Number(entry[0]);
          if (!Number.isFinite(number)) return null;
          return {
            number,
            id: entry[1] ?? null,
            url: `${origin}/ver/${resolvedSlug}-${number}`,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.number - b.number)
    : [];

  return {
    id: Array.isArray(info) ? info[0] ?? null : null,
    slug: resolvedSlug,
    title,
    type,
    status,
    score: Number.isFinite(score) ? score : null,
    poster: absUrl(posterRaw, origin),
    genres,
    synopsis,
    nextEpisode: Array.isArray(info) && typeof info[3] === 'string' ? info[3] : null,
    episodeCount: episodes.length,
    episodes,
    url,
  };
}

function normalizeEmbedUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let value = raw.trim().replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
  if (/^[A-Za-z0-9+/=]{16,}$/.test(value) && !value.startsWith('http')) {
    try {
      const decoded = Buffer.from(value, 'base64').toString('utf8');
      if (/^https?:\/\//i.test(decoded)) value = decoded;
    } catch {
      // keep raw
    }
  }
  if (value.startsWith('//')) value = `https:${value}`;
  return /^https?:\/\//i.test(value) ? value : null;
}

export async function getEpisode(slugOrUrl, episodeNumber) {
  let path;
  let slug = null;
  let epNum = episodeNumber != null ? Number(episodeNumber) : null;

  if (/^https?:\/\//i.test(String(slugOrUrl || ''))) {
    const parsed = new URL(String(slugOrUrl).trim());
    if (!/animeflv\.net$/i.test(parsed.hostname)) {
      throw apiError('URL must be on animeflv.net.', 'INVALID_INPUT', 400);
    }
    path = parsed.href;
    const m = /\/ver\/([a-z0-9_-]+)-(\d+(?:\.\d+)?)\/?$/i.exec(parsed.pathname);
    if (m) {
      slug = m[1];
      epNum = Number(m[2]);
    }
  } else {
    slug = String(slugOrUrl ?? '').trim().replace(/^\/?ver\//i, '').replace(/\/+$/, '');
    if (!slug) throw apiError('slug or episode URL is required.', 'INVALID_INPUT', 400);
    if (epNum != null && Number.isFinite(epNum)) {
      path = `/ver/${encodeURIComponent(slug)}-${epNum}`;
    } else {
      const m = /^(.+)-(\d+(?:\.\d+)?)$/.exec(slug);
      if (m) {
        slug = m[1];
        epNum = Number(m[2]);
        path = `/ver/${encodeURIComponent(slug)}-${epNum}`;
      } else {
        throw apiError('Episode number is required (e.g. slug="one-piece-tv", episode=1).', 'INVALID_INPUT', 400);
      }
    }
  }

  const { html, url, origin } = await fetchHtml(path);
  const rawVideos = extractBalancedJson(html, 'videos');
  const servers = { sub: [], lat: [] };

  if (rawVideos && typeof rawVideos === 'object') {
    for (const [key, list] of Object.entries(rawVideos)) {
      if (!Array.isArray(list)) continue;
      const bucket = /lat|dub|esp/i.test(key) ? 'lat' : 'sub';
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const embedUrl = normalizeEmbedUrl(item.code || item.url || item.embed);
        if (!embedUrl) continue;
        servers[bucket].push({
          server: String(item.server || item.title || 'unknown'),
          title: String(item.title || item.server || 'Server'),
          ads: Number(item.ads || 0) === 1,
          allowMobile: item.allow_mobile !== false,
          url: embedUrl,
        });
      }
    }
  }

  const downloads = [];
  const tableMatch = /<table\s+class="RTbl[^"]*"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i.exec(html);
  if (tableMatch) {
    for (const row of tableMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
      const href = /href="([^"]+)"/i.exec(row[1])?.[1];
      const dlUrl = normalizeEmbedUrl(href);
      if (!dlUrl) continue;
      downloads.push({
        server: decodeHtml(cells[0] || '') || 'Download',
        format: decodeHtml(cells[1] || '') || null,
        language: decodeHtml(cells[2] || '') || null,
        url: dlUrl,
      });
    }
  }

  const title = decodeHtml(/<h1\s+class="Title"[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || null;

  return {
    provider: 'animeflv',
    slug,
    episode: epNum,
    title,
    url,
    origin,
    servers,
    downloads,
  };
}
