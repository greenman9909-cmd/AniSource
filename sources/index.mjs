// language: JavaScript, file: sources/index.mjs, runtime: Node.js 20+, target: AniSource Registry
export * as anipm from "./anime/anipm.mjs";
export * as kotoplay from "./anime/kotoplay.mjs";
export * as animeflv from "./anime/animeflv.mjs";
export * as reanime from "./anime/reanime.mjs";
export * as manhwaweb from "./manga/manhwaweb.mjs";
export * as manga18 from "./manga/manga18.mjs";
export * as toonspace from "./shorts/toonspace.mjs";
export * as rule34 from "./art/rule34.mjs";

export const SOURCES = [
  {
    id: "anipm",
    name: "ani.pm (Anime)",
    site: "https://anipm.pk",
    logo: "assets/logos/anipm.png",
    category: "anime",
    kind: "hls",
    routes: ["/anipm/search?q=", "/anipm/series/:routeId", "/anipm/resolve?url=&lang=&server="],
    module: "./anime/anipm.mjs",
  },
  {
    id: "kotoplay",
    name: "KotoPlay",
    site: "https://kotoplay.to",
    logo: "assets/logos/kotoplay.png",
    category: "anime",
    kind: "hls",
    routes: ["/kotoplay/trending?page=", "/kotoplay/search?q=", "/kotoplay/series/:routeId", "/kotoplay/servers?chapter=", "/kotoplay/resolve?url=&lang="],
    module: "./anime/kotoplay.mjs",
  },
  {
    id: "animeflv",
    name: "AnimeFLV",
    site: "https://www3.animeflv.net",
    logo: "assets/logos/animeflv.png",
    category: "anime",
    kind: "embed",
    routes: ["/animeflv/latest", "/animeflv/search?q=", "/animeflv/browse", "/animeflv/anime/:slug", "/animeflv/episode?slug=&ep="],
    module: "./anime/animeflv.mjs",
  },
  {
    id: "reanime",
    name: "Reanime",
    site: "https://reanime.cz",
    logo: "assets/logos/reanime.png",
    category: "anime",
    kind: "hls",
    routes: ["/reanime/resolve?url=", "/reanime/sources?url="],
    module: "./anime/reanime.mjs",
  },
  {
    id: "manhwaweb",
    name: "ManhwaWeb",
    site: "https://manhwaweb.com",
    logo: "assets/logos/manhwaweb.png",
    category: "manga",
    kind: "reader",
    routes: ["/mw/library", "/mw/search?q=", "/mw/new", "/mw/latest", "/mw/series/:id", "/mw/chapter/:id", "/mw/author/:id", "/mw/img?u="],
    module: "./manga/manhwaweb.mjs",
  },
  {
    id: "manga18",
    name: "Manga18",
    site: "https://manga18.me",
    logo: "assets/logos/manga18.png",
    category: "manga",
    kind: "reader",
    adult: true,
    routes: ["/manga18/search?q=", "/manga18/genres", "/manga18/title?id=", "/manga18/chapters?id=", "/manga18/chapter?id="],
    module: "./manga/manga18.mjs",
  },
  {
    id: "toonspace",
    name: "ToonSpace",
    site: "https://toon.space",
    logo: "assets/logos/toonspace.png",
    category: "shorts",
    kind: "video",
    routes: ["/ts/resolve?url=", "/ts/feed", "/ts/shorts", "/ts/search?q=", "/ts/explore", "/ts/toon/:id", "/ts/episode/:id", "/ts/stream/:kind/:id"],
    module: "./shorts/toonspace.mjs",
  },
  {
    id: "rule34",
    name: "Rule34 World",
    site: "https://rule34.world",
    logo: "assets/logos/rule34.png",
    category: "art",
    kind: "board",
    adult: true,
    routes: ["/r34/latest", "/r34/search?tags=", "/r34/tag/:name", "/r34/tags?q=", "/r34/post/:id", "/r34/stream/:id"],
    module: "./art/rule34.mjs",
  },
];
