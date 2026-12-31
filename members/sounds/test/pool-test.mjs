// The Auto DJ's candidates from the whole library by tempo (owner, 30 Dec): node members/sounds/test/pool-test.mjs
// A made-up library where the set's own style has nothing near its tempo, but a bridge style does. With
// every song's tempo known (tempoIndex) the picks must stay within 8%; without it the DJ has to jump.
import * as DJ from "../dj.js";
import { makeEngine, songKey, track } from "../engine.js";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; console.log("FAIL", msg); } };

DJ.setStyles([
  { id: "electronica", near: ["breaks", "french-house"], bpm: [90, 130], e: 5, g: "electronica" },
  { id: "breaks", near: ["electronica"], bpm: [120, 140], e: 7, g: "breaks" },
  { id: "french-house", near: ["house", "electronica"], bpm: [110, 128], e: 6, g: "french house" },
  { id: "house", near: ["french-house"], bpm: [118, 128], e: 6, g: "house" },
  { id: "rock", near: [], bpm: [90, 160], e: 7, g: "rock" },
]);

function lib() {
  const songs = [], facts = new Map();
  const add = (genre, bpm, n) => {
    for (let i = 0; i < n; i++) {
      const id = `${genre}${bpm}-${i}`, secs = 240 + (i % 50);
      songs.push({ Id: id, Name: `${genre} song ${bpm} ${i}`, Artists: [`${genre} artist ${i % 40}`], ArtistItems: [{ Id: `a-${genre}-${i % 40}` }], RunTimeTicks: secs * 1e7, Genres: [genre], ProductionYear: 2000 });
      const k = songKey(track(songs[songs.length - 1]));
      facts.set(k, { k, len: secs, bpm: bpm + (i % 5) * 0.2, bpm_conf: 0.9, mkey: `${(i % 12) + 1}A`, key_conf: 0.9, e10: 6, steady: true });
    }
  };
  add("electronica", 120, 1);       // the seed
  add("electronica", 150, 60);      // the set's style: all far off its tempo
  add("breaks", 150, 40);           // a neighbour: far off too
  add("house", 175, 40);            // "house" measured at double time or mis-filed (owner's log, 31 Dec)
  add("house", 127, 6);             // house at the top of its speeds: not an opener
  add("house", 121, 40);            // a bridge style (via French house): right on the tempo
  add("french house", 105, 40);     // slow French house, below the house speeds (owner's log, 31 Dec)
  add("rock", 100, 8000);           // the rest of the library: unrelated
  return { songs, facts };
}
const { songs, facts } = lib();
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const local = {
  items(extra = {}) {
    let pool = songs;
    if (extra.Ids) { const ids = new Set(String(extra.Ids).split(",")); pool = pool.filter(s => ids.has(s.Id)); }
    if (extra.ArtistIds) { const ids = new Set(String(extra.ArtistIds).split(",")); pool = pool.filter(s => s.ArtistItems.some(a => ids.has(a.Id))); }
    if (extra.AlbumIds || extra.Years) pool = pool.filter(() => false);
    if (extra.Genres) { const g = new Set(String(extra.Genres).toLowerCase().split("|")); pool = pool.filter(s => s.Genres.some(x => g.has(x.toLowerCase()))); }
    const n = +extra.Limit || pool.length;
    return extra.SortBy === "Random" ? shuffle([...pool]).slice(0, n) : pool.slice(0, n);
  },
};
const tempoIx = new Map([...facts.values()].map(f => [f.k, [[f.len, f.bpm]]]));
async function run(withIndex) {
  const engine = makeEngine({
    api: async () => { throw new Error("no Jellyfin here"); }, uid: () => "u", lib: () => "lib", q: o => new URLSearchParams(o).toString(),
    facts: async keys => keys.filter(k => facts.has(k)).map(k => facts.get(k)),
    dj: () => ({ off: new Set(), untagged: "guess", learn: null }), local: () => local, tempoIndex: () => withIndex ? tempoIx : null,
  });
  const seed = track(songs[0]);
  await engine.fillFacts([seed]);
  const out = await engine.mixFrom(seed, 6, new Set(), { fresh: true, measuredOnly: true });
  return out.slice(1);
}
let jumps = 0, within = 0;
for (let r = 0; r < 20; r++) {
  const picks = await run(true);
  check(picks.length >= 3, `run ${r}: picks came (${picks.length})`);
  const first = picks[0];
  check(first && Math.abs(first.f.bpm / 120 - 1) <= 0.08, `run ${r}: the first pick is within 8% of 120 (${first?.f?.bpm} ${first?.name})`);
  check(first && DJ.styleOf(first) === "house", `run ${r}: it's the bridge style on the tempo (${DJ.styleOf(first)})`);
  const old = (await run(false))[0];
  if (old && Math.abs(old.f.bpm / 120 - 1) > 0.08) jumps++; else within++;
}
console.log(`without the tempo index the first pick jumped tempo in ${jumps} of 20 runs (so the test can tell)`);
check(jumps >= 5, "without the index many first picks have to jump");
// the pool keeps the listener's switched-off styles out
{
  const engine = makeEngine({
    api: async () => { throw new Error("no"); }, uid: () => "u", lib: () => "lib", q: o => new URLSearchParams(o).toString(),
    facts: async keys => keys.filter(k => facts.has(k)).map(k => facts.get(k)),
    dj: () => ({ off: new Set(["house"]), untagged: "guess", learn: null }), local: () => local, tempoIndex: () => tempoIx,
  });
  const seed = track(songs[0]); await engine.fillFacts([seed]);
  const out = await engine.mixFrom(seed, 6, new Set(), { fresh: true, measuredOnly: true });
  check(!out.slice(1).some(t => DJ.styleOf(t) === "house"), "a style switched off never comes from the tempo pool");
}
// Pick for me at "any speed" with only house on stays at house speeds (owner's log, 31 Dec: it opened at
// 178 BPM and the whole set ran 148-178)
for (let r = 0; r < 10; r++) {
  const engine = makeEngine({
    api: async () => { throw new Error("no"); }, uid: () => "u", lib: () => "lib", q: o => new URLSearchParams(o).toString(),
    facts: async keys => keys.filter(k => facts.has(k)).map(k => facts.get(k)),
    dj: () => ({ off: new Set(["electronica", "breaks", "french-house", "rock"]), untagged: "guess", learn: null }), local: () => local, tempoIndex: () => tempoIx,
  });
  let seed = null;
  const out = (await engine.anything(12, "", { measuredOnly: true, onSeed: s => { seed = s[0]; } })) || [];
  check(seed && seed.f.bpm < 133, `run ${r}: the first song is at house speed (${seed?.f?.bpm})`);
  check(seed && seed.f.bpm <= 118 + 10 / 3 + 1.3, `run ${r}: the first song is in the lowest third of house speeds, an opener (${seed?.f?.bpm})`);
  check(out.length >= 6 && out.every(t => t.f?.bpm < 133), `run ${r}: the set stays at house speeds (${out.map(t => Math.round(t.f?.bpm)).join(" ")})`);
}
// (added only now, so the runs above are as before) short house interludes, calm and at opener speed (owner, 31 Dec 22:47: Basement Jaxx "Gemilude", 47 s,
// opened set after set)
for (let i = 0; i < 30; i++) {
  const id = `lude-${i}`;
  songs.push({ Id: id, Name: `Lude ${i}`, Artists: [`house artist ${i}`], ArtistItems: [{ Id: `a-house-${i}` }], RunTimeTicks: 47 * 1e7, Genres: ["house"], ProductionYear: 2000 });
  const k = songKey(track(songs[songs.length - 1]));
  facts.set(k, { k, len: 47, bpm: 119, bpm_conf: 0.9, mkey: "8A", key_conf: 0.9, e10: 2, steady: true });
}
// one artist with hundreds of copies at opener speed (owner, 31 Dec 23:11: "Daft Punk starts every mix")
for (let i = 0; i < 300; i++) {
  songs.push({ Id: `big-${i}`, Name: `Big song ${i}`, Artists: ["Big Artist"], ArtistItems: [{ Id: "a-big" }], RunTimeTicks: 250 * 1e7, Genres: ["french house"], ProductionYear: 2000 });
  const k = songKey(track(songs[songs.length - 1]));
  facts.set(k, { k, len: 250, bpm: 119.5, bpm_conf: 0.9, mkey: "8A", key_conf: 0.9, e10: 5, steady: true });
}
let bigOpens = 0;
// House + French house on: the set opens and stays where the two overlap (owner's log, 31 Dec: it opened
// at 112 and slid to 105, every mix 👎); nothing from below both styles' speeds
for (let r = 0; r < 10; r++) {
  const engine = makeEngine({
    api: async () => { throw new Error("no"); }, uid: () => "u", lib: () => "lib", q: o => new URLSearchParams(o).toString(),
    facts: async keys => keys.filter(k => facts.has(k)).map(k => facts.get(k)),
    dj: () => ({ off: new Set(["electronica", "breaks", "rock"]), untagged: "guess", learn: null }), local: () => local, tempoIndex: () => tempoIx,
  });
  let seed = null;
  const out = (await engine.anything(12, "", { measuredOnly: true, onSeed: s => { seed = s[0]; } })) || [];
  check(seed && seed.f.bpm >= 118 * 0.96 && seed.f.bpm <= 118 + 10 / 3 + 1.3, `run ${r}: House + French house opens at house speed (${seed?.f?.bpm})`);
  check(seed && seed.secs >= 120, `run ${r}: the set opens on a whole record, not an interlude (${seed?.name}, ${seed?.secs} s)`);
  if (seed?.artist === "Big Artist") bigOpens++;
  check(out.length >= 6 && out.every(t => t.f?.bpm >= 110 * 0.98 && t.f?.bpm < 131), `run ${r}: House + French house stays in 110-128 (${out.map(t => Math.round(t.f?.bpm)).join(" ")})`);
}
check(bigOpens <= 6, `an artist with 300 copies opened ${bigOpens} of 10 sets (artist first, then a song)`);
// one copy of a song measured far from its other copies takes theirs (Daft Punk "Teachers": 112 vs 123 x3)
{
  const rows = [[173, 123.18], [174, 123.2], [182, 112.33], [354, 123.17]].map(([len, bpm]) => ({ k: "daftpunk|teachers", len, bpm }));
  const remix = [[200, 100], [300, 128], [310, 128]].map(([len, bpm]) => ({ k: "x|song", len, bpm }));
  const engine = makeEngine({
    api: async () => { throw new Error("no"); }, uid: () => "u", lib: () => "lib", q: o => new URLSearchParams(o).toString(),
    facts: async keys => [...rows, ...remix].filter(r => keys.includes(r.k)), dj: () => null, local: () => null,
  });
  const t = { id: "t", artist: "Daft Punk", name: "Teachers", secs: 182 }, u = { id: "u", artist: "Daft Punk", name: "Teachers", secs: 173 };
  const m = { id: "m", artist: "X", name: "Song (Slow Mix)", secs: 200 }, n = { id: "n", artist: "X", name: "Song", secs: 200 };
  await engine.fillFacts([t, u, m, n]);
  check(Math.abs(t.f.bpm - 123.18) < 0.1, `the odd copy of Teachers takes the others' tempo (${t.f.bpm})`);
  check(u.f.bpm === 123.18, "a copy that agrees keeps its own");
  check(m.f.bpm === 100, "a remix keeps its own tempo");
  check(Math.abs(n.f.bpm - 128) < 0.1, "a plain title takes its copies' tempo");
}
console.log(fails ? `${fails} failed` : "tempo pool: all checks passed");
process.exit(fails ? 1 : 0);
