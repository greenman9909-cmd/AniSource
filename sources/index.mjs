// language: JavaScript, file: sources/index.mjs, runtime: Node.js 20+, target: AniSource Registry
export * as reanime from "./anime/reanime.mjs";
export * as manhwaweb from "./manga/manhwaweb.mjs";
export * as manga18 from "./manga/manga18.mjs";
export * as toonspace from "./shorts/toonspace.mjs";
export * as rule34 from "./art/rule34.mjs";

export const SOURCES = [
  {
    id: "reanime",
    name: "Reanime",
    category: "anime",
    kind: "hls",
    routes: ["/reanime/resolve?url=", "/reanime/sources?url="],
    module: "./anime/reanime.mjs",
  },
  {
    id: "manhwaweb",
    name: "ManhwaWeb",
    category: "manga",
    kind: "reader",
    routes: ["/mw/library", "/mw/search?q=", "/mw/new", "/mw/latest", "/mw/series/:id", "/mw/chapter/:id", "/mw/author/:id", "/mw/img?u="],
    module: "./manga/manhwaweb.mjs",
  },
  {
    id: "manga18",
    name: "Manga18",
    category: "manga",
    kind: "reader",
    adult: true,
    routes: ["/manga18/search?q=", "/manga18/genres", "/manga18/title?id=", "/manga18/chapters?id=", "/manga18/chapter?id="],
    module: "./manga/manga18.mjs",
  },
  {
    id: "toonspace",
    name: "ToonSpace",
    category: "shorts",
    kind: "video",
    routes: ["/ts/resolve?url=", "/ts/feed", "/ts/shorts", "/ts/search?q=", "/ts/explore", "/ts/toon/:id", "/ts/episode/:id", "/ts/stream/:kind/:id"],
    module: "./shorts/toonspace.mjs",
  },
  {
    id: "rule34",
    name: "Rule34 World",
    category: "art",
    kind: "board",
    adult: true,
    routes: ["/r34/latest", "/r34/search?tags=", "/r34/tag/:name", "/r34/tags?q=", "/r34/post/:id", "/r34/stream/:id"],
    module: "./art/rule34.mjs",
  },
];
