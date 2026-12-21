// The whole music library as one list, built on the server once a night (deise-members
// "music-list"). It is downloaded once (about a megabyte, compressed) and kept in this browser
// (IndexedDB), so searching, shuffles, Pick for me and the first song of a mix are worked out here
// at once. Jellyfin is only asked to play the songs. Songs added since last night aren't in it yet:
// the page still asks Jellyfin when the list has nothing (or has no answer for a question).

const DB = "deise-songlist", STORE = "list";

// " the  beatles & co." -> " the beatles and co"
export const fold = s => " " + String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

function idb(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode), st = tx.objectStore(STORE);
      const r = fn(st);
      tx.oncomplete = () => { open.result.close(); res(r?.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); rej(tx.error); };
    };
  });
}
const readCopy = () => idb("readonly", st => st.get("list")).catch(() => null);
const saveCopy = v => idb("readwrite", st => st.put(v, "list")).catch(() => {});

const unzip = async buf => JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text());

// The packed list -> Jellyfin-shaped items (what engine.track() and the album pages read)
function unpack(L) {
  const g = L.g;
  const ar = L.ar.map(([Id, Name, gs]) => ({ Id, Name, genres: gs.map(i => g[i]) }));
  const albums = L.al.map(([Id, Name, AlbumArtist, year, img, aas, gs]) => {
    const a = { Id, Name, AlbumArtist, ProductionYear: year || undefined, ImageTags: img ? { Primary: "1" } : {},
      AlbumArtists: aas.map(i => ({ Id: ar[i].Id, Name: ar[i].Name })), genres: gs.map(i => g[i]) };
    a._n = fold(Name); a._h = a._n + fold(AlbumArtist) + fold(a.AlbumArtists.map(r => r.Name).join(" "));
    return a;
  });
  const songs = L.s.map(([Id, Name, al, arts, secs, n, disc, year, gs, aa]) => {
    const alb = albums[al], items = arts.map(i => ar[i]);
    // a song with no genre of its own borrows its album's, then its artists' (as engine.fillGenres does)
    let Genres = gs.map(i => g[i]);
    if (!Genres.length && alb) Genres = alb.genres;
    if (!Genres.length) Genres = [...new Set(items.flatMap(a => a.genres))];
    return {
      Id, Name, Album: alb?.Name || "", AlbumId: alb?.Id || "", AlbumArtist: aa || alb?.AlbumArtist || "",
      Artists: items.map(a => a.Name), ArtistItems: items.map(a => ({ Id: a.Id, Name: a.Name })),
      AlbumArtists: alb?.AlbumArtists || [], RunTimeTicks: Math.round(secs * 1e7), IndexNumber: n || undefined,
      ParentIndexNumber: disc || undefined, ProductionYear: year || alb?.ProductionYear || undefined, Genres,
    };
  });
  return { ver: L.ver, lib: L.lib, at: L.at, songs, albums };
}

// fetchList(ver) -> { same } / { none } when there's nothing new, or the compressed list (ArrayBuffer)
export function makeSongList({ fetchList }) {
  let list = null, loading = null, loadingVer;
  const byId = new Map(), byAlbum = new Map(), byArtist = new Map(), byYear = new Map();
  let hay = null;   // search text per song, made on the first search

  function use(L) {
    list = unpack(L);
    byId.clear(); byAlbum.clear(); byArtist.clear(); byYear.clear(); hay = null;
    for (const s of list.songs) {
      byId.set(s.Id, s);
      if (s.AlbumId) (byAlbum.get(s.AlbumId) || byAlbum.set(s.AlbumId, []).get(s.AlbumId)).push(s);
      // like Jellyfin's ArtistIds: the song's own artists and its album's artists
      for (const id of new Set([...s.ArtistItems, ...s.AlbumArtists].map(a => a.Id))) (byArtist.get(id) || byArtist.set(id, []).get(id)).push(s);
      if (s.ProductionYear) (byYear.get(s.ProductionYear) || byYear.set(s.ProductionYear, []).get(s.ProductionYear)).push(s);
    }
    return list;
  }

  // ver: the version the server says is current (home's music.listVer); null = no list on the server yet
  async function load(ver, libId) {
    if (list && (!ver || list.ver === ver)) return list;
    // the page draws twice (kept copy of home, then the fresh one): a load already running for
    // another version finishes first, then this one runs
    if (loading) return loadingVer === ver ? loading : loading.then(() => load(ver, libId));
    loadingVer = ver;
    if (typeof DecompressionStream === "undefined" || typeof indexedDB === "undefined") return null;
    loading = (async () => {
      const copy = await readCopy();
      if (copy && copy.lib === libId && (!ver || copy.ver === ver)) return use(copy);
      if (!ver) return copy && copy.lib === libId ? use(copy) : null;
      const r = await fetchList(copy?.ver);
      if (!(r instanceof ArrayBuffer)) return copy && copy.lib === libId ? use(copy) : null;
      const L = await unzip(r);
      saveCopy(L);
      return use(L);
    })().catch(() => list).finally(() => { loading = null; });
    return loading;
  }

  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pickRandom = (pool, n) => {
    if (pool.length <= n * 3) return shuffle([...pool]).slice(0, n);
    const out = new Set();
    while (out.size < n) out.add(pool[Math.floor(Math.random() * pool.length)]);
    return [...out];
  };

  // Jellyfin's /Items for songs, answered from the list. Only the questions the jukebox asks:
  // random picks, by year, artist, album, genre or id. Anything else -> null (ask Jellyfin).
  const KNOWN = new Set(["SortBy", "Limit", "Years", "ArtistIds", "AlbumIds", "Genres", "Ids"]);
  function items(extra = {}) {
    if (!list) return null;
    for (const [k, v] of Object.entries(extra)) if (v !== undefined && !KNOWN.has(k)) return null;
    if (extra.SortBy && extra.SortBy !== "Random") return null;
    let pool = null;
    const narrow = got => { pool = pool ? pool.filter(s => got.has(s)) : [...got]; };
    if (extra.Ids) narrow(new Set(String(extra.Ids).split(",").map(id => byId.get(id)).filter(Boolean)));
    if (extra.AlbumIds) narrow(new Set(String(extra.AlbumIds).split(",").flatMap(id => byAlbum.get(id) || [])));
    if (extra.ArtistIds) narrow(new Set(String(extra.ArtistIds).split(",").flatMap(id => byArtist.get(id) || [])));
    if (extra.Years) narrow(new Set(String(extra.Years).split(",").flatMap(y => byYear.get(+y) || [])));
    if (extra.Genres) {
      const want = new Set(String(extra.Genres).split("|").map(x => x.toLowerCase()));
      const src = pool || list.songs;
      pool = src.filter(s => s.Genres.some(x => want.has(x.toLowerCase())));
    }
    pool ||= list.songs;
    const n = Math.max(0, +extra.Limit || pool.length);
    return extra.SortBy === "Random" ? pickRandom(pool, Math.min(n, pool.length)) : pool.slice(0, n);
  }

  // Songs whose name, artist and album hold every word typed (names that start with the words first)
  function searchSongs(term, n = 30) {
    if (!list) return null;
    const words = fold(term).split(" ").filter(Boolean);
    if (!words.length) return [];
    hay ||= list.songs.map(s => { const nm = fold(s.Name); return [nm, nm + fold(s.Artists.join(" ") || s.AlbumArtist) + fold(s.Album)]; });
    const has = h => words.every(w => h.includes(" " + w));
    const hits = [];
    for (let i = 0; i < hay.length && hits.length < 400; i++) if (has(hay[i][1])) hits.push(i);
    hits.sort((a, b) => (has(hay[a][0]) ? 0 : 1) - (has(hay[b][0]) ? 0 : 1));
    return hits.slice(0, n).map(i => list.songs[i]);
  }

  // An album's songs in disc and track order
  const albumSongs = id => list ? (byAlbum.get(id) || []).slice().sort((a, b) => (a.ParentIndexNumber || 1) - (b.ParentIndexNumber || 1) || (a.IndexNumber || 0) - (b.IndexNumber || 0) || a.Name.localeCompare(b.Name)) : null;

  return {
    load, items, searchSongs, albumSongs,
    get ready() { return !!list; },
    get albums() { return list?.albums || null; },
    get size() { return list?.songs.length || 0; },
    get ver() { return list?.ver || null; },
    // for a quick check in the console
    info: () => list ? { ver: list.ver, songs: list.songs.length, albums: list.albums.length, built: new Date(list.at).toString() } : null,
  };
}
