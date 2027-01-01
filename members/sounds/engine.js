// The song engine: builds a mix from your own library and keeps the jukebox going like-for-like.
// It asks Jellyfin for candidates (its Instant Mix, the same artists, the same decade, a few
// random songs) and ranks them by artist, genre and era, favourites and play counts. It skips
// songs played lately, the same song twice (the library has duplicate copies), and never plays
// one artist twice in a row.
// Jellyfin has no tempo data, so the server's music scan (music_facts.py) measures each song:
// BPM, where the beats fall, loudness, key and energy. Songs it has measured also flow by tempo
// (or half/double time), a matching key and a similar energy; songs it hasn't still mix by
// artist, genre and era.

import * as DJ from "./dj.js";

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
export const artistKey = t => String(t.artist).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");

// Songs played on this browser lately (newest last), so mixes don't keep repeating them
export const history = {
  get() { try { return JSON.parse(localStorage.getItem(HIST_KEY) || "[]"); } catch { return []; } },
  add(id) { const h = this.get().filter(x => x !== id); h.push(id); try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(-300))); } catch {} },
};

// When songs and artists were played on this browser (the Auto DJ's "not twice in 3 hours" and
// "no artist twice in 30 minutes"), kept for 12 hours
const AT_KEY = "deise-played-at";
export const playedAt = {
  get() { try { const c = Date.now() - 12 * 3600e3; return JSON.parse(localStorage.getItem(AT_KEY) || "[]").filter(x => x.at > c); } catch { return []; } },
  add(t) { const h = this.get(); h.push({ k: songKey(t), a: artistKey(t), at: Date.now() }); try { localStorage.setItem(AT_KEY, JSON.stringify(h.slice(-400))); } catch {} },
};

// ── the Auto DJ's set (spec of 20 Dec 2026) ──
// Songs are picked one at a time by score (key, tempo, energy against the set's energy curve, style),
// with the hard rules first; the set's tempo builds as before, but never more than 4 BPM in 10 minutes.
// records whose file was found missing this session (a listed song whose file has gone): never offered again
// (owner's disco log, 1 Jan: Kool & the Gang "Celebration" skipped three times in 12 minutes)
// (kept for a day in this browser, so a reload doesn't offer them again: "Celebration" came up again after the
// owner reloaded, 1 Jan 16:14)
const GONE_KEY = "deise-gone";
export const goneSongs = new Set();
try { const g = JSON.parse(localStorage.getItem(GONE_KEY) || "{}"); for (const [id, at] of Object.entries(g)) if (Date.now() - at < 24 * 3600e3) goneSongs.add(id); } catch {}
export function markGone(id) {
  if (!id) return; goneSongs.add(id);
  try { const g = JSON.parse(localStorage.getItem(GONE_KEY) || "{}"); g[id] = Date.now(); for (const [k, at] of Object.entries(g)) if (Date.now() - at >= 24 * 3600e3) delete g[k]; localStorage.setItem(GONE_KEY, JSON.stringify(g)); } catch {}
}
export function djChoose(cands, seeds, n, set, { exclude = new Set(), off = new Set(), untagged = "guess", learn = null } = {}) {
  const rand = DJ.seeded(set.seed);
  const used = new Set([...seeds].map(songKey));
  const played = playedAt.get();
  // the seed songs are playing (or about to): they count as played now
  for (const t of seeds) if (!played.some(x => x.k === songKey(t))) played.push({ k: songKey(t), a: artistKey(t), at: set.clock });
  const out = [];
  let prev = [...seeds].reverse().find(t => t?.f?.bpm) || seeds[seeds.length - 1] || null;
  const seedStyles = [...new Set(seeds.flatMap(DJ.stylesOf))];
  // the set's home style: the seeds' (or, with no seeds, the first song's); kept while the set goes on
  if (!set.home?.length && seedStyles.length) set.home = seedStyles;
  // (exclude holds ids and song keys: the same song on another album is the same song)
  const pool = cands.filter(c => c?.id && !exclude.has(c.id) && !exclude.has(songKey(c)) && !goneSongs.has(c.id));
  // a set started from a song starts at that song's energy and joins the planned curve over the first
  // 30% (owner, 20 Dec: a Daft Punk mix opened on slow funk because the curve starts at 3)
  if (set.e0 == null) set.e0 = seeds.length ? DJ.energyOf(seeds[seeds.length - 1]) : 0;
  let at = set.clock;
  // a new set: the first pick starts when the seed song ends
  const last = seeds[seeds.length - 1];
  if (at === set.startAt && last) at += Math.max(60, (last.secs || 240) - 40) * 1000;
  while (out.length < n) {
    const share = (at - set.startAt) / (set.minutes * 60e3);
    const curve = DJ.targetEnergy(Math.max(0, share));
    const energy = curve + Math.max(0, set.e0 - curve) * Math.max(0, 1 - share / 0.3);
    const r = DJ.pick(prev, pool.filter(c => !used.has(songKey(c))), {
      at, energy, tempo: set.target || prev?.f?.bpm || 0, played, off, lastJump: set.lastJump, rand, untagged,
      songKey, artistKey, seedStyles: prev ? null : seedStyles, home: set.home, learn, bounds: set.bounds,
    });
    if (!r) break;
    const c = r.c;
    c.dj = { energy: Math.round(energy * 10) / 10, tier: r.tier, bridge: r.bridge, score: Math.round(r.score * 100) / 100, parts: r.p };
    out.push(c); used.add(songKey(c));
    if (!set.home?.length) { const st = DJ.stylesOf(c); if (st.length) set.home = st; }
    played.push({ k: songKey(c), a: artistKey(c), at });
    if (r.jump) set.lastJump = at;
    at += Math.max(60, (c.secs || 240) - 40) * 1000;   // (the blend overlaps the end a little)
    // the set's tempo: from the first measured song; then it builds by its step, at most 4 BPM in 10 minutes
    if (!set.target && c.f?.bpm) { set.target = c.f.bpm; set.max = set.max || c.f.bpm * 1.15; }
    else if (set.target) {
      set.log = (set.log || []).filter(x => at - x.at < 10 * 60e3);
      const floor = set.log.length ? Math.min(...set.log.map(x => x.bpm)) : set.target;
      // a set below or above its home style's tempos heads there 3% a record (owner's log, 30 Dec: a house
      // set started on Da Funk at 111 BPM hovered at 111-116 with few house records there, mixed in clashing
      // keys and then jumped 10% to 126; eased 5% mixes are 👍)
      const home = DJ.styles().find(x => x.id === set.home?.[0]), lo = home?.bpm?.[0], hi = home?.bpm?.[1];
      if (lo && set.target < lo * 0.99) set.target = Math.min(lo, set.target * 1.03);
      else if (hi && set.target > hi * 1.01) set.target = Math.max(hi, set.target / 1.03);
      else set.target = Math.min(set.max, set.target + set.step, floor + 4);
      if (lo && set.max < lo) set.max = lo;
    }
    (set.log = set.log || []).push({ at, bpm: set.target });
    prev = c;
  }
  set.clock = at;
  return out;
}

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
// (a set picked at one of these speeds starts at the low end and builds slowly to the high end)
export const TEMPOS = { chill: [80, 95], groove: [95, 118], upbeat: [118, 135], fast: [135, 150] };
// how near a song's tempo must be to the set's tempo: 4% first, then 8% (half/double time counts)
const NEAR = Math.log2(1.04), WIDE = Math.log2(1.08);
// A set's tempo: where it is now, how much it climbs after each song, and where it stops
export function newSet(bpm, range) {
  // (startAt/clock/minutes/seed: the Auto DJ's energy curve runs over a 2-hour set, then carries on)
  const dj = { startAt: Date.now(), clock: Date.now(), minutes: 120, seed: Math.floor(Math.random() * 2 ** 31), lastJump: 0 };
  if (range) return { target: range[0], step: (range[1] - range[0]) / 24, max: range[1], own: true, bounds: range.bounds || [range[0], range[1]], ...dj };
  return { target: bpm || 0, step: 0.7, max: bpm ? bpm * 1.15 : 0, ...dj };
}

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
// and at most 3 songs by any one artist in a mix of 20.
// With a set tempo (`tempo`), the rules come in this order:
//   0. with seeds, it must sound like them (same artist or a genre in common), if anything does
//   1. the song must be within 4% of the set's tempo (then 8%, then the nearest there is)
//   2. then the best fit: same sort of music, artist, decade (the score)
//   3. then the best key match with the song before
// and after each song the set's tempo climbs a little (step), up to its top (max).
// measuredOnly: only songs the server has measured (the DJ decks beat-mix every change).
// genre tags too wide to say what a song sounds like on their own
const BROAD = /^(electronic|electronica|electronic\/dance|dance|edm|rock|pop|alternative|alternative rock|indie|other|soundtrack|unknown|various|world|easy listening|music|instrumental)$/i;
const ENERGY_NEAR = 22;
export function choose(cands, seeds, n, { exclude = new Set(), rand = Math.random, tempo = null, measuredOnly = false } = {}) {
  // "Sounds like the seeds": same artist, or at least one genre in common. With seeds this is a
  // gate that comes before tempo: when nothing that sounds right fits the tempo, the tempo gives
  // way (nearest there is), never the sound. Only if nothing at all sounds right does it open up.
  // Broad tags (Electronic, Rock, Pop…) say too little on their own: Death in Vegas and The Shamen
  // share "Electronic" with Daft Punk. So a specific tag (French House, Big Beat, Techno…) or the same
  // artist comes first, and the song's energy must be near the seeds' (energy is a 0-100 library rank).
  // Each step widens only when nothing at all fits the one before.
  const seedArtists = new Set(seeds.map(artistKey).filter(Boolean));
  const gl = g => String(g).toLowerCase();
  const seedGenres = new Set(seeds.flatMap(t => (t.genres || []).map(gl)));
  const seedSpecific = new Set([...seedGenres].filter(g => !BROAD.test(g)));
  const en = seeds.map(t => t.f?.energy).filter(e => e != null);
  const seedEnergy = en.length ? en.reduce((x, y) => x + y, 0) / en.length : null;
  const sameArtist = c => seedArtists.has(artistKey(c));
  const specific = c => sameArtist(c) || (c.genres || []).some(g => seedSpecific.has(gl(g)));
  const anyGenre = c => sameArtist(c) || (c.genres || []).some(g => seedGenres.has(gl(g)));
  const nearEnergy = c => seedEnergy == null || c.f?.energy == null || Math.abs(c.f.energy - seedEnergy) <= ENERGY_NEAR;
  const gates = seeds.length && (seedGenres.size || seedArtists.size)
    ? [c => specific(c) && nearEnergy(c), specific, c => anyGenre(c) && nearEnergy(c), anyGenre, () => true]
    : [() => true];
  const hist = history.get();
  const recent = new Map(hist.map((id, i) => [id, i / hist.length]));
  const usedKeys = new Set([...seeds].map(songKey));
  const seen = new Set();
  let ranked = [];
  for (const c of cands) {
    if (!c?.id || seen.has(c.id) || exclude.has(c.id) || exclude.has(songKey(c))) continue;
    if (measuredOnly && !c.f?.bpm) continue;
    seen.add(c.id);
    ranked.push({ c, s: score(c, seeds, recent) + rand() * 0.9 });
  }
  ranked.sort((a, b) => b.s - a.s);
  const out = [], perArtist = new Map();
  let last = seeds.length ? artistKey(seeds[seeds.length - 1]) : "";
  const cap = Math.max(2, Math.ceil(n * 3 / 20));
  const artistRules = [
    c => artistKey(c) !== last && (perArtist.get(artistKey(c)) || 0) < cap,
    c => artistKey(c) !== last,
    () => true,
  ];
  // (a song at its own tempo comes before one at half or double time: 150 BPM isn't "chilled")
  const direct = c => tempo?.target && c.f?.bpm ? Math.abs(Math.log2(tempo.target / c.f.bpm)) : 9;
  // a chosen speed (Chilled … Fast) means the song's own tempo; a mix also takes half/double time
  const gap = c => tempo?.own ? direct(c) : tempo?.target && c.f?.bpm ? tempoGap(tempo.target, c.f.bpm) : 9;
  const tempoTiers = () => !tempo ? [() => true]
    : !tempo.target ? [c => !!c.f?.bpm, c => !c.f?.bpm]
    : [c => direct(c) <= NEAR, c => gap(c) <= NEAR, c => direct(c) <= WIDE, c => gap(c) <= WIDE, c => !c.f?.bpm, c => !!c.f?.bpm];
  let prev = seeds.length ? seeds[seeds.length - 1] : null;
  while (out.length < n) {
    let pick = null;
    // tempo first, then the artist rules; loosen a rule only when nothing fits
    tiers: for (const gate of gates) for (const tier of tempoTiers()) for (const rule of artistRules) {
      const ok = [];
      for (const r of ranked) { if (!usedKeys.has(songKey(r.c)) && gate(r.c) && tier(r.c) && rule(r.c)) { ok.push(r); if (ok.length >= 40) break; } }
      if (!ok.length) continue;
      const val = r => tempo
        ? r.s + keyFits(prev?.f?.mkey, r.c.f?.mkey) * 0.8 + (tempo.target && r.c.f?.bpm ? (1 - gap(r.c) / WIDE) * 3 : 0)
        : r.s + flow(prev, r.c);
      pick = ok.reduce((best, r) => val(r) > val(best) ? r : best);
      break tiers;
    }
    if (!pick) break;
    const { c } = pick, ak = artistKey(c);
    out.push(c); usedKeys.add(songKey(c)); last = ak; prev = c;
    perArtist.set(ak, (perArtist.get(ak) || 0) + 1);
    if (tempo) {
      // a set with no tempo yet takes it from its first measured song
      if (!tempo.target && c.f?.bpm) { tempo.target = c.f.bpm; tempo.max = tempo.max || c.f.bpm * 1.15; }
      else if (tempo.target) tempo.target = Math.min(tempo.max, tempo.target + tempo.step);
    }
  }
  return out;
}

// api(path) -> Jellyfin JSON; q(obj) -> query string
// facts(keys) -> the scan's rows for those song keys (or null when the function can't say)
// dj(): the Auto DJ's options when it should pick ({ off, untagged }), or null (the jukebox's own picks)
// local(): the night's song list (songlist.js) when this browser has it: random picks, decades,
// artists and genres are then answered here at once instead of by Jellyfin
export function makeEngine({ api, uid, lib, q, facts: fetchFacts, dj = () => null, local = () => null, tempoIndex = () => null }) {
  const items = async extra => {
    const here = local()?.items(extra);
    if (here) return here.map(track);
    return (await api(`/Items?${q({ userId: uid(), ParentId: lib(), Recursive: "true", IncludeItemTypes: "Audio", Fields: FIELDS, EnableUserData: "true", EnableTotalRecordCount: "false", ...extra })}`)).Items.map(track);
  };
  // Jellyfin on the seedbox takes about 60 ms per song it returns, so a big random pick can take
  // 10-20 s. quickSeed asks for a handful (about half a second) so the first song can play while
  // the full pick is gathered behind it.
  // want(t): only a song that passes (e.g. measured, in the chosen speed): then a few more are asked
  // for and their measurements fetched, still far quicker than the full pick
  const quickSeed = async (extra, onSeed, want = null) => {
    let few = await items({ SortBy: "Random", Limit: want ? (local() ? 80 : 24) : 6, ...extra }).catch(() => []);
    if (want) { await fillFacts(few).catch(() => {}); few = few.filter(want); }
    if (few.length) onSeed([few[0]]);
    return few.slice(0, 1);
  };
  const decadeYears = y => Array.from({ length: 10 }, (_, i) => Math.floor(y / 10) * 10 + i).join(",");

  // Many songs have no genre tag of their own: borrow the artist's genres
  // (Jellyfin fills those from MusicBrainz/AudioDB) so "more like this" still works.
  const artistGenres = new Map();
  async function fillGenres(list) {
    if (local()) return list;   // the song list already gave each song its album's or artists' genres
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
  // One copy of a song measured far from its other copies: when two or more other full-length copies agree,
  // theirs is the tempo (owner's log, 31 Dec: one copy of Daft Punk "Teachers" read 112 BPM, the other three
  // 123, and it opened a set at the wrong speed). Only for a plain title: a remix can really differ.
  function sameTempo(t, f, rows) {
    if (!f?.bpm || /[[(]|\s-\s/.test(t.name || "")) return f;
    const others = rows.filter(r => r !== f && r.bpm && r.len >= 120).map(r => r.bpm).sort((a, b) => a - b);
    if (others.length < 2) return f;
    const mid = others[Math.floor(others.length / 2)];
    const agree = others.filter(b => Math.abs(Math.log2(b / mid)) < Math.log2(1.02));
    if (agree.length < 2 || agree.length < others.length * 0.66 || Math.abs(Math.log2(f.bpm / mid)) < Math.log2(1.04)) return f;
    return { ...f, bpm: mid, bpmFrom: f.bpm };
  }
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
      t.f = best && sameTempo(t, best, rows);
    }
    return list;
  }

  // The library's genre names grouped by the Auto DJ style they suggest (asked once)
  let genreStyles = null;
  async function stylePool(seeds) {
    if (!DJ.styles().length) return [];
    const want = new Set(seeds.flatMap(DJ.stylesOf));
    for (const st of [...want]) for (const n of DJ.styleInfo(st)?.near || []) want.add(n);
    return poolFor(want);
  }
  // Songs of these styles from the whole library: with the night's song list here, every song whose
  // style (by hand, album, artist or genre) is one of them, n picked at random; else Jellyfin by genre
  // names, artists and albums
  async function poolFor(want, n = 0) {
    if (!want.size) return [];
    const here = local()?.items({});
    if (here) {
      const all = here.map(track).filter(t => DJ.stylesOf(t).some(st => want.has(st)));
      if (!n || all.length <= n) return all;
      const out = new Set();
      while (out.size < n) out.add(all[Math.floor(Math.random() * all.length)]);
      return [...out];
    }
    if (!genreStyles) {
      genreStyles = new Map();
      try {
        const r = await api(`/MusicGenres?${q({ userId: uid(), ParentId: lib(), Recursive: "true", Limit: 2000 })}`);
        for (const g of r.Items ?? []) { const st = DJ.guessStyle([g.Name]); if (st && !/[|,]/.test(g.Name)) (genreStyles.get(st) || genreStyles.set(st, []).get(st)).push(g.Name); }
      } catch { /* no pool: the other candidates still come */ }
    }
    const names = [...want].flatMap(st => genreStyles.get(st) || []).slice(0, 60);
    const jobs = names.length ? [items({ Genres: names.join("|"), SortBy: "Random", Limit: 300 })] : [];
    // artists and albums given these styles on Track Check (their genre tags may say something else)
    const shuffle = a => a.map(x => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    const arts = shuffle([...DJ.artistStyles()].filter(([, v]) => want.has(v)).map(([k]) => k));
    const ids = arts.map(k => DJ.artistJfId(k)).filter(Boolean).slice(0, 25);
    if (ids.length) jobs.push(items({ ArtistIds: ids.join(","), SortBy: "Random", Limit: 200 }));
    const albs = shuffle([...DJ.albumStyles()].filter(([, v]) => want.has(v)).map(([k]) => k)).slice(0, 25);
    if (albs.length) jobs.push(items({ AlbumIds: albs.join(","), SortBy: "Random", Limit: 120 }));
    const got = await Promise.allSettled(jobs);
    return got.flatMap(r => r.status === "fulfilled" ? r.value : []);
  }

  // The whole library by tempo (owner, 30 Dec: "the DJ jumped tempo when it ran out of close matches"):
  // with every measured song's BPM here (tempoIndex: song key -> [[length, BPM]]), every song within 8%
  // of the set's tempo (or at half or double time) is a candidate, whatever its style, so the picker can
  // find a neighbour or a bridge before it has to jump. Up to `n` of them, at random.
  let byKey = null, byKeyFor = null;
  function tempoPool(bpm, n = 500) {
    const ix = tempoIndex(), here = local();
    if (!ix || !here || !bpm) return [];
    const all = here.items({});
    if (!all) return [];
    if (byKeyFor !== all.length) { byKey = all.map(i => { const t = track(i); return [t, songKey(t)]; }); byKeyFor = all.length; }
    const off = dj()?.off, out = [];
    for (const [t, k] of byKey) {
      const rows = ix.get(k);
      if (!rows) continue;
      const r = rows.find(([len]) => !t.secs || Math.abs(len - t.secs) <= 3);
      if (!r || !r[1]) continue;
      const g = Math.min(...[1, 2, 0.5].map(m => Math.abs(r[1] * m / bpm - 1)));
      if (g > 0.08) continue;
      if (off?.size) { const st = DJ.stylesOf(t); if (!st.length || st.every(x => off.has(x))) continue; }
      out.push(t);
    }
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    // fresh copies: the picker writes onto the songs it takes (t.f, t.dj)
    return out.slice(0, n).map(t => ({ ...t, f: undefined }));
  }

  async function candidates(seeds, withTempo = false, tempo = 0) {
    const jobs = [];
    // the Auto DJ: songs of the same and neighbouring styles from the whole library
    if (dj()) jobs.push(stylePool(seeds));
    // and every measured song near the set's tempo, any style (the picker keeps the style rules)
    const bpm = tempo || [...seeds].reverse().find(t => t?.f?.bpm)?.f.bpm;
    if (dj() && bpm) jobs.push(Promise.resolve(tempoPool(bpm)));
    // with a set tempo, a bigger random pick from the whole library, so enough songs fit the tempo
    if (withTempo) jobs.push(items({ SortBy: "Random", Limit: 300 }));
    // Jellyfin's Instant Mix takes 10-30 s on the busy seedbox; with the song list here, songs of
    // the seeds' own genres stand in for it
    const seedGenres = [...new Set(seeds.slice(-2).flatMap(s => s.genres))];
    if (local() && seedGenres.length) jobs.push(items({ Genres: seedGenres.join("|"), SortBy: "Random", Limit: 160 }));
    else for (const s of seeds.slice(-2)) jobs.push(api(`/Items/${encodeURIComponent(s.id)}/InstantMix?${q({ userId: uid(), Limit: 80, Fields: FIELDS, EnableUserData: "true" })}`).then(r => r.Items.map(track)));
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

  // The Auto DJ's picks (decks and jukebox alike, owner 20 Dec). On the jukebox, songs the scan
  // hasn't measured yet still come, after the measured ones, picked the jukebox's own way.
  // a song the listener's Styles list allows: any song while every style is on; once some are off, only
  // songs in a style that's still on (songs with no known style stay out then: owner, 20 Dec)
  const styleOn = t => { const off = dj()?.off; if (!off?.size) return true; const st = DJ.stylesOf(t); return st.length > 0 && !st.every(x => off.has(x)); };
  const shuffled = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function warmUp(ok, range) {
    const played = new Set(playedAt.get().map(x => x.k));
    let c = ok.filter(t => !played.has(songKey(t)));
    if (!c.length) c = ok;
    if (range && c.some(t => t.f?.bpm)) {
      const top = range[0] + (range[1] - range[0]) / 3;
      const low = c.filter(t => t.f?.bpm && t.f.bpm <= top * 1.01);
      c = low.length ? low : [...c].filter(t => t.f?.bpm).sort((a, b) => a.f.bpm - b.f.bpm).slice(0, 3);
    }
    const calm = c.filter(t => DJ.energyOf(t) <= 6);
    if (calm.length) c = calm;
    // a proper dance record to mix out of: a steady beat that's on nearly all the way through (owner, 31 Dec
    // 23:11: "Daft Punk starts every mix, which is a problem to continue from")
    const solid = c.filter(t => t.f?.steady !== false && (t.f?.bc == null || t.f.bc >= DJ.BEAT_ON_MIN) && (t.f?.bg == null || t.f.bg <= DJ.BEAT_GAP_MAX));
    if (solid.length) c = solid;
    // the artist first, then one of their records: by song, an artist with hundreds of copies (Daft Punk, 577
    // French house songs) opened nearly every set. Not one heard in the last 2 hours, if there's another
    const recent = new Set(playedAt.get().filter(x => Date.now() - x.at < 2 * 3600e3).map(x => x.a));
    const by = new Map();
    for (const t of c) { const a = artistKey(t); (by.get(a) || by.set(a, []).get(a)).push(t); }
    let arts = [...by.keys()].filter(a => !recent.has(a));
    if (!arts.length) arts = [...by.keys()];
    const mine = by.get(arts[Math.floor(Math.random() * arts.length)]);
    return mine[Math.floor(Math.random() * mine.length)];
  }
  // the tempos the chosen styles live at (null when none of them says)
  // Several styles on: the set starts and builds where they overlap (owner's log, 31 Dec: House + French
  // house = 110-128, the set opened at 112 and slid down to 105 with every mix 👎), and no record comes
  // from outside all of them (bounds) until only the loosest picks are left.
  const styleSpeeds = want => {
    const r = DJ.styles().filter(x => want.has(x.id) && x.bpm?.[0] && x.bpm?.[1]);
    if (!r.length) return null;
    const all = [Math.min(...r.map(x => x.bpm[0])), Math.max(...r.map(x => x.bpm[1]))];
    const both = [Math.max(...r.map(x => x.bpm[0])), Math.min(...r.map(x => x.bpm[1]))];
    const out = both[1] - both[0] >= 6 ? both : all;
    out.bounds = all;
    return out;
  };
  const stylesWanted = () => { const off = dj()?.off; return off?.size ? new Set(DJ.styles().map(x => x.id).filter(id => !off.has(id))) : null; };
  function djSet(all, seeds, n, set, exclude, measuredOnly, tempo) {
    const out = djChoose(all, seeds, n, set, { exclude, ...dj() });
    if (measuredOnly || out.length >= n) return out;
    const more = choose(all.filter(c => !c.f?.bpm && styleOn(c) && (c.secs || 0) <= DJ.MAX_SECS), [...seeds, ...out], n - out.length, { exclude: new Set([...exclude, ...out.map(c => c.id)]) });
    return [...out, ...more];
  }

  // The set that's playing: its tempo, carried on when the queue is topped up ("keep going")
  let set = null;
  const seedBpm = seeds => [...seeds].reverse().find(t => t?.f?.bpm)?.f.bpm || 0;
  return {
    track, items, fillFacts,
    get measured() { return anyFacts; },
    get set() { return set; },
    endSet() { set = null; },
    // A mix that starts from one song (or a few): the seed first, then n more like it.
    // fresh: start a new set from the seeds' tempo; otherwise carry on the set that's playing.
    // tempo: false for a plain "more like this" list with no set at all.
    async mixFrom(seeds, n = 30, exclude = new Set(), { fresh = false, tempo = true, measuredOnly = false } = {}) {
      seeds = [].concat(seeds).filter(Boolean);
      const ex = new Set([...exclude, ...seeds.map(s => s.id)]);
      const all = await candidates(seeds, tempo, !fresh && set?.target || 0);
      if (!tempo) return choose(all, seeds, n, { exclude: ex });
      if (fresh || !set) set = newSet(seedBpm(seeds));
      if (dj()) return djSet(all, seeds, n, set, ex, measuredOnly);
      return choose(all, seeds, n, { exclude: ex, tempo: set, measuredOnly });
    },
    // Songs from one decade, mixed so no artist comes twice in a row
    async decade(start, n = 40, { onSeed = null } = {}) {
      set = null;
      const pool = items({ Years: decadeYears(start), SortBy: "Random", Limit: 150 });
      const seeds = onSeed ? await quickSeed({ Years: decadeYears(start) }, onSeed) : [];
      const got = await pool;
      if (!seeds.length) return choose(got, [], n);
      return [...seeds, ...choose(got, seeds, n - 1, { exclude: new Set(seeds.map(s => s.id)) })];
    },
    // A whole artist, best-known songs first, as a mix that builds slowly from their tempo
    async artistMix(artistId, n = 30, { measuredOnly = false, onSeed = null } = {}) {
      const own = (await items({ ArtistIds: artistId, SortBy: "Random", Limit: 60 })).filter(t => t.artistIds.length ? t.artistIds.includes(artistId) : true);
      if (!own.length) return [];
      // the measurements only decide the first song on the decks (measuredOnly); otherwise it starts first
      if (measuredOnly) await fillFacts(own);
      // start on one of their best-known songs, measured if there is one
      const top = [...own].sort((a, b) => (measuredOnly ? !!b.f?.bpm - !!a.f?.bpm : 0) || b.plays - a.plays || (b.fav - a.fav));
      const seeds = top.slice(0, 1);
      onSeed?.(seeds);   // the first song can start while the rest is gathered
      if (!measuredOnly) await fillFacts(own);
      set = newSet(seedBpm(seeds));
      const cands = await candidates([...seeds, ...top.slice(1, 2)], true);
      const more = dj()
        ? djSet([...cands, ...own], seeds, n - seeds.length, set, new Set(seeds.map(s => s.id)), measuredOnly)
        : choose(cands, seeds, n - seeds.length, { exclude: new Set(seeds.map(s => s.id)), tempo: set, measuredOnly });
      return [...seeds, ...more];
    },
    // "Pick for me": random songs from the whole library, without the duplicate copies.
    // With a speed chosen, the set starts at the low end of that speed and builds to the top;
    // "any speed" builds slowly from wherever the first song is.
    // the first song of a Pick for me set: an opener (owner, 31 Dec: house only, the set opened at 126 BPM
    // on its most energetic record, and the same record opened the next set too). Not played in the last
    // 12 hours, in the lowest third of the speeds when a speed range is set, calm rather than peak energy.
    async anything(n = 50, tempo = "", { measuredOnly = false, onSeed = null } = {}) {
      // with styles left out on the Styles list: songs of the styles still on, from the whole library
      // (before, 200 random songs: mostly rock and pop, so a house-only pick ran dry and let anything in)
      const want = dj() ? stylesWanted() : null;
      // "any speed" with styles chosen = those styles' own speeds (owner's log, 31 Dec: house only, any
      // speed, the set opened at 178 BPM and spent the whole half hour coming down through 150-170)
      const range = TEMPOS[tempo] || (want ? styleSpeeds(want) : null);
      const pool = want ? poolFor(want, range ? 600 : 400) : items({ SortBy: "Random", Limit: range ? 400 : 200 });
      // a first song plays straight away (one in the chosen speed, or measured for the decks, and in a
      // style that's on), the rest follows it
      // (never a short interlude, skit or intro, nor a record kept out of DJ sets: owner, 31 Dec 22:47, Basement
      // Jaxx "Gemilude", 47 s, opened set after set: the opener was checked for speed and style only)
      const full = t => (t.secs || t.f?.len || 999) >= DJ.MIN_SECS && !DJ.NOT_FOR_DANCING.test(t.name || "") && !t.f?.skip;
      const fits = t => full(t) && (t.secs || 0) <= DJ.MAX_SECS && (range ? t.f?.bpm >= range[0] * 0.96 && t.f.bpm <= range[1] * 1.04 : !!t.f?.bpm) && styleOn(t);
      let seeds = [];
      if (onSeed && want) {
        // the first song from a quick small ask (the full pool from Jellyfin takes 20-40 s on the busy
        // seedbox: Pick for me hung waiting for it, 21 Dec): a few songs by artists set to a style
        // that's on, or straight from the song list when this browser has it
        const arts = [...DJ.artistStyles()].filter(([, v]) => want.has(v)).map(([k]) => DJ.artistJfId(k)).filter(Boolean);
        for (let i = arts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arts[i], arts[j]] = [arts[j], arts[i]]; }
        // (80 at random from the pool: a pool smaller than its cap comes in library order, so the same
        // few songs opened every set)
        let few = local() ? shuffled(await pool).slice(0, 80)
          : arts.length ? await items({ ArtistIds: arts.slice(0, 12).join(","), SortBy: "Random", Limit: 30 }).catch(() => []) : [];
        if (!few.length) few = (await pool).slice(0, 24);
        await fillFacts(few).catch(() => {});
        const ok = few.filter(range || measuredOnly ? fits : t => full(t) && styleOn(t) && (t.secs || 0) <= DJ.MAX_SECS);
        if (ok.length) { seeds = [warmUp(ok, range)]; onSeed(seeds); }
      } else if (onSeed) seeds = await quickSeed({}, onSeed, range || measuredOnly ? fits : null);
      const got = await fillFacts(await pool);
      if (seeds.length) {
        set = range ? newSet(0, range) : newSet(0);
        const ex = new Set(seeds.map(s => s.id));
        return [...seeds, ...(dj() ? djSet(got, seeds, n - 1, set, ex, measuredOnly) : choose(got, seeds, n - 1, { exclude: ex, tempo: set, measuredOnly }))];
      }
      if (range) {
        const inRange = got.filter(t => t.f?.bpm >= range[0] * 0.96 && t.f.bpm <= range[1] * 1.04);
        if (inRange.length < 5) return null;
        set = newSet(0, range);
      } else set = newSet(0);
      if (dj()) return djSet(got, [], n, set, new Set(), measuredOnly);
      return choose(got, [], n, { tempo: set, measuredOnly });
    },
  };
}
