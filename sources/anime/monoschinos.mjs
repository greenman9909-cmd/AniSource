// language: JavaScript, file: sources/anime/monoschinos.mjs, runtime: Node.js 20+, target: AniSource MonosChinos Provider
/**
 * MonosChinos (monoschinos.st / monoschinos2.com) — Zero-dependency Spanish
 * anime catalog, episode list, and base64 data-player embed extractor.
 */

export const ORIGIN = (process.env.MONOSCHINOS_ORIGIN || 'https://monoschinos.st').replace(/\/+$/, '');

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
    throw apiError(timedOut ? 'MonosChinos request timed out.' : 'MonosChinos request failed.', timedOut ? 'TIMEOUT' : 'UPSTREAM_FAILURE', timedOut ? 504 : 502);
  }
  if (res.status === 404) throw apiError('MonosChinos title or episode not found.', 'NOT_FOUND', 404);
  if (!res.ok) throw apiError(`MonosChinos returned HTTP ${res.status}.`, 'UPSTREAM_FAILURE', 502);
  const finalUrl = res.url || target;
  return { html: await res.text(), url: finalUrl, origin: new URL(finalUrl).origin };
}

function parseAnimeCards(html, origin) {
  const items = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a[^>]+href="(https?:\/\/[^"]+\/anime\/([a-z0-9-]+)|\/anime\/([a-z0-9-]+))"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1];
    const slug = m[2] || m[3];
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const body = m[4];
    const title =
      decodeHtml(/<h3[^>]*>([\s\S]*?)<\/h3>|<h5[^>]*>([\s\S]*?)<\/h5>|<p[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1] || '') ||
      decodeHtml(/alt="([^"]+)"/i.exec(body)?.[1] || '') ||
      slug;
    const poster = absUrl(/data-src="([^"]+)"|src="([^"]+)"/i.exec(body)?.[1] || /src="([^"]+)"/i.exec(body)?.[1], origin);
    items.push({ slug, title, poster, url: absUrl(href, origin) });
  }
  return items;
}

export async function search(query, page = 1) {
  const trimmed = String(query ?? '').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    throw apiError('Search query must be 2-120 characters.', 'INVALID_INPUT', 400);
  }
  const safePage = Number.isInteger(Number(page)) && Number(page) > 0 ? Number(page) : 1;
  const params = new URLSearchParams({ q: trimmed });
  if (safePage > 1) params.set('p', String(safePage));
  const { html, origin } = await fetchHtml(`/buscar?${params.toString()}`);
  const items = parseAnimeCards(html, origin);
  return { query: trimmed, page: safePage, count: items.length, items };
}

export async function getAnime(slugInput) {
  const slug = String(slugInput ?? '').trim().replace(/^.*\/anime\//i, '').replace(/\/+$/, '');
  if (!/^[a-z0-9][a-z0-9_-]{0,199}$/i.test(slug)) {
    throw apiError('Invalid MonosChinos slug.', 'INVALID_INPUT', 400);
  }
  const { html, url, origin } = await fetchHtml(`/anime/${encodeURIComponent(slug)}`);
  const title = decodeHtml(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || slug;
  const synopsis = decodeHtml(/<p\s+class="[^"]*textComplete[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1] || '') || null;
  const poster = absUrl(/<img[^>]+class="[^"]*w-100[^"]*"[^>]+(?:data-src|src)="([^"]+)"/i.exec(html)?.[1], origin);

  const episodes = [];
  const seen = new Set();
  for (const em of html.matchAll(/href="(https?:\/\/[^"]+\/ver\/([^"]+)|\/ver\/([^"]+))"/gi)) {
    const href = em[1];
    const epSlug = em[2] || em[3];
    if (!epSlug || seen.has(epSlug)) continue;
    seen.add(epSlug);
    const num = Number(/(\d+(?:\.\d+)?)$/.exec(epSlug)?.[1]);
    episodes.push({
      number: Number.isFinite(num) ? num : null,
      epSlug,
      url: absUrl(href, origin),
    });
  }
  episodes.sort((a, b) => (a.number ?? 0) - (b.number ?? 0));

  return { slug, title, poster, synopsis, episodeCount: episodes.length, episodes, url };
}

export async function getEpisode(epSlugOrUrl) {
  let target;
  let epSlug = null;
  if (/^https?:\/\//i.test(String(epSlugOrUrl || ''))) {
    const parsed = new URL(String(epSlugOrUrl).trim());
    if (!/monoschinos/i.test(parsed.hostname)) throw apiError('URL must be on monoschinos.', 'INVALID_INPUT', 400);
    target = parsed.href;
    epSlug = parsed.pathname.replace(/^\/ver\//i, '').replace(/\/+$/, '');
  } else {
    epSlug = String(epSlugOrUrl ?? '').trim().replace(/^\/?ver\//i, '').replace(/\/+$/, '');
    if (!epSlug) throw apiError('epSlug or episode URL is required.', 'INVALID_INPUT', 400);
    target = `/ver/${encodeURIComponent(epSlug)}`;
  }

  const { html, url } = await fetchHtml(target);
  const servers = [];
  const seen = new Set();

  for (const pm of html.matchAll(/<button[^>]+data-player="([^"]+)"[^>]*>([\s\S]*?)<\/button>/gi)) {
    const raw = pm[1].trim();
    const label = decodeHtml(pm[2]) || null;
    let decoded = raw;
    if (!/^https?:\/\//i.test(decoded)) {
      try {
        decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
      } catch {
        continue;
      }
    }
    if (!/^https?:\/\//i.test(decoded) || seen.has(decoded)) continue;
    seen.add(decoded);
    const host = new URL(decoded).hostname.replace(/^www\./, '');
    servers.push({
      server: label || host,
      url: decoded,
    });
  }

  // Fallback for non-button data-player tags
  if (servers.length === 0) {
    for (const pm of html.matchAll(/data-player="([^"]+)"/gi)) {
      try {
        const decoded = Buffer.from(pm[1].trim(), 'base64').toString('utf8').trim();
        if (!/^https?:\/\//i.test(decoded) || seen.has(decoded)) continue;
        seen.add(decoded);
        servers.push({ server: new URL(decoded).hostname.replace(/^www\./, ''), url: decoded });
      } catch {
        // skip
      }
    }
  }

  const title = decodeHtml(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] || '') || epSlug;
  return {
    provider: 'monoschinos',
    epSlug,
    title,
    url,
    servers,
  };
}
