import { fetchText } from "../../core/upstream.mjs";

/** reanime.cz watch page -> title + per-tab servers + extractable info */
export function resolvePage(pageUrl) {
  try {
    const r = fetchText(pageUrl);
    if (!r.ok) throw new Error(`page fetch failed (${r.status})`);

    const html = r.text;

    const title = (html.match(/<title>([^<]*)/) || [, ""])[1]
      .replace(/\s*-\s*Re:ANIME.*$/i, "")
      .trim();

    // reanime.cz uses FlixCloud for streaming. The video sources are obtained
    // asynchronously via JavaScript. What we can extract from the initial HTML:
    // - Title
    // - Any direct .m3u8 URLs (typically none in initial HTML)
    // - FlixCloud fex token if present (for later manifest decoding)
    const fexMatch = html.match(/[?&]fex=([A-Za-z0-9_-]+)/);
    const flixRefs = html.match(/["'](?:https?:)?\/\/[^"']*\.m3u8[^"']*["']/g);

    const servers = [];
    if (flixRefs) {
      for (const m of flixRefs) {
        const urlMatch = m.match(/["'](https?:\/\/(?:[^"']+\.)?[^"']+\.[^"']+)["']/);
        if (urlMatch) {
          servers.push({ url: urlMatch[1], raw: m });
        }
      }
    }

    // Also collect any data attributes that might contain episode/metadata
    const dataEpisode = html.match(/data-episode="([^"]+)"/g);
    const dataSeason = html.match(/data-season="([^"]+)"/g);

    return {
      page: pageUrl,
      title,
      servers,
      fex: fexMatch ? fexMatch[1] : null,
      data: {
        episode: dataEpisode ? dataEpisode.map(m => m.match(/data-episode="([^"]+)"/)[1]) : [],
        season: dataSeason ? dataSeason.map(m => m.match(/data-season="([^"]+)"/)[1]) : [],
      },
    };
  } catch (e) {
    return { page: pageUrl, title: "Error", error: String(e.message), servers: [] };
  }
}

/** Get video sources from reanime.cz episode page.
 *  Returns HLS-ready URLs where available. Most sources will need
 *  JavaScript execution to fully populate (FlixCloud encoded manifests).
 */
export async function getSources(pageUrl) {
  const page = resolvePage(pageUrl);
  const sources = [];

  // Add any directly found .m3u8 URLs
  for (const srv of page.servers) {
    if (srv.url.endsWith(".m3u8")) {
      sources.push({
        name: srv.url,
        type: "hls",
        url: srv.url,
        default: true,
      });
    } else {
      sources.push({
        name: srv.url,
        type: "progress",
        url: srv.url,
      });
    }
  }

  // Try FlixCloud decode if fex token is present
  if (page.fex) {
    try {
      // FlixCloud payload is typically found in a script tag or meta tag
      // The actual decoding requires the fex token + challenge flow
      // For now, mark that FlixCloud decoding is needed
      sources.unshift({
        name: "FlixCloud (encoded)",
        type: "hls-flix",
        url: `https://flix.cloud/manifest?fex=${page.fex}`,
        needsDecoding: true,
        default: true,
      });
    } catch (e) {
      // ignore
    }
  }

  return sources;
}

/** Full HLS manifest extraction for reanime.cz.
 *  Returns the decoded master playlist or null if not available.
 *  FlixCloud manifests are Base64+XOR encoded and require the fex token
 *  from the watch page plus the challenge flow to decrypt.
 */
export async function getHlsManifest(pageUrl) {
  const page = resolvePage(pageUrl);

  // If we have an fex token, attempt FlixCloud decoding
  if (page.fex) {
    // The FlixCloud manifest URL pattern
    const flixUrl = `https://flix.cloud/manifest?fex=${page.fex}`;
    try {
      const r = await fetchText(flixUrl);
      if (r.ok && r.text.includes("#EXTM3U")) {
        return { manifest: r.text, source: "flix-direct", title: page.title };
      }
      // If we get JSON with playlist key
      try {
        const parsed = JSON.parse(r.text);
        if (parsed.playlist) {
          return { manifest: parsed.playlist, source: "flix-json", title: page.title };
        }
      } catch (e) {
        // not JSON, continue
      }
    } catch (e) {
      // flix URL not reachable directly, continue
    }
  }

  // Fallback: look for any .m3u8 in the page servers
  if (page.servers.length > 0) {
    const m3u8 = page.servers.find(s => s.url.endsWith(".m3u8"));
    if (m3u8) {
      return { manifest: m3u8.url, source: "direct-m3u8", title: page.title };
    }
  }

  return { manifest: null, source: "none", title: page.title };
}