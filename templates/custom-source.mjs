// language: JavaScript, file: templates/custom-source.mjs, runtime: Node.js 20+, target: AniSource Provider Template
import { cached } from "../core/cache.mjs";
import { slugify } from "../core/slug.mjs";

const BASE = "https://example.org";

export async function search(query) {
  const key = `example:search:${slugify(query)}`;
  return cached(key, 5 * 60 * 1000, async () => {
    const res = await fetch(`${BASE}/api/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
    const data = await res.json();
    return (data.items || []).map((item) => ({
      id: String(item.id),
      title: String(item.title || ""),
      poster: item.poster || null,
      year: item.year || null,
    }));
  });
}

export async function detail(id) {
  const res = await fetch(`${BASE}/api/title/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
  return res.json();
}

export async function resolveStream(id, episode = 1) {
  const res = await fetch(`${BASE}/api/stream/${encodeURIComponent(id)}/${Number(episode)}`);
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`);
  const data = await res.json();
  return {
    kind: "hls",
    url: data.playlistUrl,
    headers: { Referer: `${BASE}/` },
    subtitles: data.subtitles || [],
  };
}
