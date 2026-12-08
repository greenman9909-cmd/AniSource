// Slug helpers. Upstream stores each title under "<anilistId>-<title-slug>".

export function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2018\u2019\u02bc`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Some titles are stored without the ampersand word ("A&C" -> "ac"),
// so keep both readings as candidates.
function slugVariants(value) {
  const withAnd = slugify(value);
  const withoutAnd = slugify(String(value ?? '').replace(/&/g, ' '));
  return withAnd === withoutAnd ? [withAnd] : [withAnd, withoutAnd];
}

// "frieren-beyond-journeys-end-6351-zwjfua" -> "frieren-beyond-journeys-end"
export function slugFromRouteId(routeId) {
  const match = /^(.*)-(\d+)-[a-z0-9]{4,}$/i.exec(String(routeId ?? ''));
  return match ? match[1] : '';
}

export function folderCandidates(series) {
  const seen = new Set();
  const out = [];
  const push = (slug) => {
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  };

  push(slugFromRouteId(series?.routeId));
  for (const title of [series?.title, series?.romaji, ...(series?.providerTitles ?? [])]) {
    for (const slug of slugVariants(title)) push(slug);
  }
  // "Sengoku Youko 2nd Season" and "Sengoku Youko: Senma Konton-hen" style
  // duplicates are covered by providerTitles/romaji above.
  const id = series?.anilistId ?? series?.id;
  if (!id) return [];
  return out.map((slug) => `${id}-${slug}`);
}

export function episodeFile(number) {
  const n = Number(number);
  return Number.isFinite(n) && n > 0 ? `E${String(Math.trunc(n)).padStart(4, '0')}` : null;
}
