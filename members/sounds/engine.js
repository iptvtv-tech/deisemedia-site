// The song engine: builds a mix from your own library and keeps the jukebox going like-for-like.
// It asks Jellyfin for candidates (its Instant Mix, the same artists, the same decade, a few
// random songs) and ranks them by artist, genre and era, favourites and play counts. It skips
// songs played lately, the same song twice (the library has duplicate copies), and never plays
// one artist twice in a row.
// Jellyfin has no tempo data, so the server's music scan (music_facts.py) measures each song:
// BPM, where the beats fall, loudness, key and energy. Songs it has measured also flow by tempo
// (or half/double time), a matching key and a similar energy; songs it hasn't still mix by
// artist, genre and era.

const FIELDS = "Genres,ProductionYear,PremiereDate,ParentIndexNumber,IndexNumber";
const HIST_KEY = "deise-played";

// Some files carry no tags and keep everything in the name: "060 - Four Non Blondes - What's Up (1993)"
const NAMED = /^\s*\d{1,4}\s*[-.]\s*(.+?)\s+-\s+(.+?)\s*$/;
const yearIn = s => { const m = String(s || "").match(/\b(19[5-9]\d|20[0-4]\d)\b/); return m ? +m[1] : 0; };

// A Jellyfin Audio item -> the track the page plays
export function track(i) {
  let name = i.Name || "", artist = (i.Artists ?? [])[0] || i.AlbumArtist || "";
  if (!artist.trim()) {
    const m = name.match(NAMED);
    if (m) { artist = m[1]; name = m[2].replace(/\s*\((19|20)\d\d\)\s*$/, ""); }
  }
  return {
    id: i.Id, name, artist: artist.trim(), album: i.Album || "", albumId: i.AlbumId || i.ParentId || "",
    artistIds: (i.ArtistItems ?? []).map(a => a.Id), secs: (i.RunTimeTicks || 0) / 1e7, n: i.IndexNumber,
    genres: (i.Genres ?? []).filter(g => g && !/^<?unknown>?$|^misc$|^other$/i.test(g)),
    year: i.ProductionYear || (i.PremiereDate ? +i.PremiereDate.slice(0, 4) : 0) || yearIn(i.Name) || yearIn(i.Album),
    fav: !!i.UserData?.IsFavorite, plays: i.UserData?.PlayCount || 0,
  };
}

// "Don't Worry Be Happy [September 1988]" and "Don't Worry, Be Happy (Remastered)" are one song
export const songKey = t => `${String(t.artist).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "")}|${String(t.name).toLowerCase()
  .replace(/\s*[[(].*?[\])]/g, "").replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo).*$/, "").replace(/\bfeat\.?.*$/, "").replace(/[^a-z0-9]/g, "")}`;
const artistKey = t => String(t.artist).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");

// Songs played on this browser lately (newest last), so mixes don't keep repeating them
export const history = {
  get() { try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch { return []; } },
  add(id) { const h = this.get().filter(x => x !== id); h.push(id); try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(-300))); } catch {} },
};

// ── tempo, key and energy (only for songs the server's scan has measured: t.f) ──
// 0 = same tempo, also counting half and double time; 0.09 is about 6%
export const tempoGap = (a, b) => { const r = Math.log2(a / b); return Math.min(Math.abs(r), Math.abs(r - 1), Math.abs(r + 1)); };
// Camelot wheel: the same key, one step round, or the relative major/minor sound right together
export function keyFits(a, b) {
  const m = /^(\d+)([AB])$/, x = m.exec(a || ""), y = m.exec(b || "");
  if (!x || !y) return 0;
  const step = Math.min((+x[1] - +y[1] + 12) % 12, (+y[1] - +x[1] + 12) % 12);
  if (x[2] === y[2]) return step === 0 ? 1 : step === 1 ? 0.8 : 0;
  return step === 0 ? 0.7 : 0;
}
// How well song b follows song a
export function flow(a, b) {
  const fa = a?.f, fb = b?.f;
  if (!fa?.bpm || !fb?.bpm) return 0;
  let s = Math.max(0, 1 - tempoGap(fa.bpm, fb.bpm) / 0.09) * 1.6;
  s += keyFits(fa.mkey, fb.mkey) * 0.6;
  if (fa.energy != null && fb.energy != null) s += Math.max(0, 1 - Math.abs(fa.energy - fb.energy) / 35) * 0.8;
  return s;
}
// "Pick for me" speeds
export const TEMPOS = { chill: [0, 95], groove: [95, 118], upbeat: [118, 135], fast: [135, 999] };

// How well a candidate fits the seeds (higher is better)
export function score(c, seeds, recent) {
  let s = 0;
  const ak = artistKey(c);
  if (seeds.some(t => artistKey(t) === ak && ak)) s += 2.2;
  const g = new Set(c.genres.map(x => x.toLowerCase()));
  if (g.size) {
    let best = 0;
    for (const t of seeds) {
      const tg = t.genres.map(x => x.toLowerCase());
      if (!tg.length) continue;
      const both = tg.filter(x => g.has(x)).length;
      best = Math.max(best, both / new Set([...tg, ...g]).size);
    }
    s += best * 2.5;
  }
  const years = seeds.map(t => t.year).filter(Boolean);
  if (c.year && years.length) {
    const mid = years.reduce((a, b) => a + b, 0) / years.length;
    s += Math.max(0, 1 - Math.abs(c.year - mid) / 15) * 2;
  }
  if (c.fav) s += 0.8;
  s += Math.min(1, Math.log10(1 + c.plays) / 2) * 0.6;
  const r = recent.get(c.id);
  if (r !== undefined) s -= 3 * (1 - r);   // played lately: pushed down, more so the more recent
  return s;
}

// Pick n songs from the ranked candidates: no repeats, one artist never twice in a row,
// and at most 3 songs by any one artist in a mix of 20
export function choose(cands, seeds, n, { exclude = new Set(), rand = Math.random } = {}) {
  const hist = history.get();
  const recent = new Map(hist.map((id, i) => [id, i / hist.length]));
  const usedKeys = new Set([...seeds].map(songKey));
  const seen = new Set();
  const ranked = [];
  for (const c of cands) {
    if (!c?.id || seen.has(c.id) || exclude.has(c.id)) continue;
    seen.add(c.id);
    ranked.push({ c, s: score(c, seeds, recent) + rand() * 0.9 });
  }
  ranked.sort((a, b) => b.s - a.s);
  const out = [], perArtist = new Map();
  let last = seeds.length ? artistKey(seeds[seeds.length - 1]) : "";
  const cap = Math.max(2, Math.ceil(n * 3 / 20));
  // each time, take the best-ranked song that fits; loosen the artist rules only when nothing fits
  const fits = [
    c => artistKey(c) !== last && (perArtist.get(artistKey(c)) || 0) < cap,
    c => artistKey(c) !== last,
    () => true,
  ];
  let prev = seeds.length ? seeds[seeds.length - 1] : null;
  while (out.length < n) {
    let pick = null;
    for (const rule of fits) {
      // of the best dozen that fit, take the one that follows the last song best (tempo, key, energy)
      const ok = [];
      for (const r of ranked) { if (!usedKeys.has(songKey(r.c)) && rule(r.c)) { ok.push(r); if (ok.length >= 12) break; } }
      if (!ok.length) continue;
      pick = ok.reduce((best, r) => (r.s + flow(prev, r.c)) > (best.s + flow(prev, best.c)) ? r : best);
      break;
    }
    if (!pick) break;
    const { c } = pick, ak = artistKey(c);
    out.push(c); usedKeys.add(songKey(c)); last = ak; prev = c;
    perArtist.set(ak, (perArtist.get(ak) || 0) + 1);
  }
  return out;
}

// api(path) -> Jellyfin JSON; q(obj) -> query string
// facts(keys) -> the scan's rows for those song keys (or null when the function can't say)
export function makeEngine({ api, uid, lib, q, facts: fetchFacts }) {
  const items = async extra => (await api(`/Items?${q({ userId: uid(), ParentId: lib(), Recursive: "true", IncludeItemTypes: "Audio", Fields: FIELDS, EnableUserData: "true", ...extra })}`)).Items.map(track);
  const decadeYears = y => Array.from({ length: 10 }, (_, i) => Math.floor(y / 10) * 10 + i).join(",");

  // Many songs have no genre tag of their own: borrow the artist's genres
  // (Jellyfin fills those from MusicBrainz/AudioDB) so "more like this" still works.
  const artistGenres = new Map();
  async function fillGenres(list) {
    const need = [...new Set(list.filter(t => !t.genres.length).flatMap(t => t.artistIds))].filter(id => !artistGenres.has(id));
    for (let i = 0; i < need.length; i += 40) {
      const ids = need.slice(i, i + 40);
      ids.forEach(id => artistGenres.set(id, []));
      try {
        const r = await api(`/Items?${q({ userId: uid(), Ids: ids.join(","), Fields: "Genres" })}`);
        for (const a of r.Items ?? []) artistGenres.set(a.Id, track({ Genres: a.Genres }).genres);
      } catch { /* leave them empty */ }
    }
    for (const t of list) if (!t.genres.length) t.genres = [...new Set(t.artistIds.flatMap(id => artistGenres.get(id) ?? []))];
    return list;
  }

  // Attach what the server's scan measured (t.f, or null) to each song: matched by song key and length
  const factRows = new Map();
  let anyFacts = false;
  async function fillFacts(list) {
    if (!fetchFacts) return list;
    const need = [...new Set(list.filter(t => t && t.f === undefined).map(songKey))].filter(k => !factRows.has(k) && /^[a-z0-9]{0,120}\|[a-z0-9]{1,160}$/.test(k));
    for (let i = 0; i < need.length; i += 400) {
      const keys = need.slice(i, i + 400);
      try {
        const rows = await fetchFacts(keys);
        if (!rows) break;
        keys.forEach(k => factRows.set(k, []));
        for (const r of rows) { factRows.get(r.k)?.push(r); anyFacts = true; }
      } catch { break; }
    }
    for (const t of list) {
      if (!t || t.f !== undefined) continue;
      const rows = factRows.get(songKey(t));
      if (!rows) continue;
      let best = null;
      for (const r of rows) if (!t.secs || Math.abs(r.len - t.secs) <= 3) if (!best || Math.abs(r.len - t.secs) < Math.abs(best.len - t.secs)) best = r;
      t.f = best;
    }
    return list;
  }

  async function candidates(seeds) {
    const jobs = [];
    for (const s of seeds.slice(-2)) jobs.push(api(`/Items/${encodeURIComponent(s.id)}/InstantMix?${q({ userId: uid(), Limit: 80, Fields: FIELDS, EnableUserData: "true" })}`).then(r => r.Items.map(track)));
    const ids = [...new Set(seeds.flatMap(s => s.artistIds))].slice(0, 3);
    if (ids.length) jobs.push(items({ ArtistIds: ids.join(","), SortBy: "Random", Limit: 40 }));
    const yr = seeds.map(s => s.year).find(Boolean);
    if (yr) jobs.push(items({ Years: decadeYears(yr), SortBy: "Random", Limit: 60 }));
    jobs.push(items({ SortBy: "Random", Limit: 60 }));
    const lists = await Promise.allSettled(jobs);
    const all = lists.flatMap(r => r.status === "fulfilled" ? r.value : []);
    await Promise.all([fillGenres([...seeds, ...all]), fillFacts([...seeds, ...all])]);
    return all;
  }

  return {
    track, items, fillFacts,
    get measured() { return anyFacts; },
    // A mix that starts from one song (or a few): the seed first, then n more like it
    async mixFrom(seeds, n = 30, exclude = new Set()) {
      seeds = [].concat(seeds).filter(Boolean);
      const ex = new Set([...exclude, ...seeds.map(s => s.id)]);
      return choose(await candidates(seeds), seeds, n, { exclude: ex });
    },
    // Songs from one decade, mixed so no artist comes twice in a row
    async decade(start, n = 40) {
      const got = await items({ Years: decadeYears(start), SortBy: "Random", Limit: 150 });
      return choose(got, [], n);
    },
    // A whole artist, best-known songs first, as a mix
    async artistMix(artistId, n = 30) {
      const own = (await items({ ArtistIds: artistId, SortBy: "Random", Limit: 60 })).filter(t => t.artistIds.length ? t.artistIds.includes(artistId) : true);
      if (!own.length) return [];
      const top = [...own].sort((a, b) => b.plays - a.plays || (b.fav - a.fav));
      const seeds = top.slice(0, 2);
      const more = choose(await candidates(seeds), seeds, n - seeds.length, { exclude: new Set(seeds.map(s => s.id)) });
      return [...seeds, ...more];
    },
    // "Pick for me": random songs from the whole library, without the duplicate copies,
    // in an order that flows. With a speed chosen, only measured songs at that tempo.
    async anything(n = 50, tempo = "") {
      const range = TEMPOS[tempo];
      const got = await fillFacts(await items({ SortBy: "Random", Limit: range ? 400 : 150 }));
      if (!range) return choose(got, [], n);
      const fit = got.filter(t => t.f?.bpm >= range[0] && t.f.bpm < range[1]);
      return fit.length >= 5 ? choose(fit, [], n) : null;
    },
  };
}
