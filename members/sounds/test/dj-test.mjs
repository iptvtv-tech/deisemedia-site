// The Auto DJ's rules, checked without any sound: node members/sounds/test/dj-test.mjs
// 1,000 generated sets of 40 songs from a made-up library; every pick and every planned transition
// must obey the spec's tables and hard rules.
import * as DJ from "../dj.js";
import { djChoose, newSet, songKey, goneSongs } from "../engine.js";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
let fails = 0;
const check = (ok, msg) => { if (!ok) { fails++; if (fails < 20) console.log("FAIL", msg); } };

// the server's starter styles (copied from the function's DEFAULT_STYLES ids and neighbours)
DJ.setStyles([
  { id: "house", near: ["french-house", "disco", "tech-house", "funk"], bpm: [118, 128], e: 6, g: "house|deep house" },
  { id: "french-house", near: ["house", "disco", "funk"], bpm: [110, 128], e: 6, g: "french house|filter house" },
  { id: "disco", near: ["house", "french-house", "funk"], bpm: [110, 130], e: 6, g: "disco|nu-disco" },
  { id: "funk", near: ["disco", "house", "hip-hop"], bpm: [95, 120], e: 6, g: "funk" },
  { id: "tech-house", near: ["house", "techno"], bpm: [122, 130], e: 7, g: "tech house" },
  { id: "techno", near: ["tech-house"], bpm: [125, 140], e: 8, g: "techno" },
  { id: "dnb", near: ["hip-hop"], half: true, bpm: [160, 178], e: 8, g: "drum and bass|jungle" },
  { id: "hip-hop", near: ["funk", "dnb"], half: true, bpm: [80, 100], e: 6, g: "hip hop|rap" },
  { id: "rock", near: ["pop"], bpm: [90, 160], e: 7, g: "rock|hard rock" },
  { id: "pop", near: ["rock", "disco"], bpm: [90, 130], e: 5, g: "pop|dance-pop" },
  { id: "electronica", near: ["house"], bpm: [90, 130], e: 5, g: "electronic|electronica|idm" },
]);

// unit checks from the spec's tables
const f = (mkey, extra = {}) => ({ bpm: 124, bpm_conf: 0.8, mkey, key_conf: 0.9, ...extra });
check(DJ.keyScore(f("8A"), f("8A")).s === 1, "same key 1.0");
check(DJ.keyScore(f("8A"), f("7A")).s === 0.9 && DJ.keyScore(f("8A"), f("9A")).s === 0.9, "one step 0.9");
check(DJ.keyScore(f("8A"), f("8B")).s === 0.85, "swap 0.85");
check(DJ.keyScore(f("8A"), f("10A")).s === 0.6, "+2 lift 0.6");
check(DJ.keyScore(f("8A"), f("9B")).s === 0.5 && DJ.keyScore(f("8A"), f("7B")).s === 0.5, "diagonal 0.5");
check(DJ.keyScore(f("8A"), f("3A")).s === 0, "else 0");
check(DJ.keyScore(f("8A"), { ...f("3A"), key_conf: 0.4 }).s === 0.5, "unsure key 0.5");
check(DJ.keyScore(f("12A"), f("1A")).s === 0.9, "wheel wraps");
check(DJ.guessStyle(["Electronic", "French House"]) === "french-house", "longest genre word wins");
check(DJ.guessStyle(["Deep House"]) === "house", "deep house = house");
check(DJ.guessStyle(["Electronic"]) === null && DJ.guessStyle(["Dance"]) === null && DJ.guessStyle(["Rock"]) === "rock", "Electronic/Dance alone give no style, Rock still rock");
check(DJ.tempoGap(87, 174, true).gap === 0, "half time when both styles share a pulse");
// a scan "drifts" is ignored for machine-made dance styles, kept for others, and a hand "drifts" always wins
check(DJ.steadyFor({ genres: ["Deep House"], f: { steady: false } }), "house: the scan's drift is ignored");
check(!DJ.steadyFor({ genres: ["Hard Rock"], f: { steady: false } }), "rock: the scan's drift counts");
check(!DJ.steadyFor({ genres: ["Deep House"], f: { steady: false, steadyHand: true } }), "a hand 'drifts' wins");
check(DJ.tempoGap(87, 174, false).gap > 0.15, "no half time otherwise");
check(Math.abs(DJ.targetEnergy(0) - 3) < 1e-9 && Math.abs(DJ.targetEnergy(0.9) - 9) < 1e-9 && Math.abs(DJ.targetEnergy(0.65) - 6) < 1e-9, "energy curve");

// a made-up library: 1,200 songs over the styles, with tempos near each style's range
const rnd = DJ.seeded(42);
const sty = DJ.styles();
const lib = [];
for (let i = 0; i < 1200; i++) {
  const s = sty[Math.floor(rnd() * sty.length)];
  const bpm = DJ.normBpm(s.bpm[0] + rnd() * (s.bpm[1] - s.bpm[0]));
  const key = `${1 + Math.floor(rnd() * 12)}${rnd() < 0.5 ? "A" : "B"}`;
  lib.push({ id: "id" + i, name: "Song " + i, artist: "Artist " + Math.floor(rnd() * 300), genres: [s.g.split("|").find(w => !DJ.BROAD_TAG.test(w))], secs: 180 + rnd() * 240,
    f: { bpm, bpm_conf: 0.2 + rnd() * 0.8, bar: 0.5, mkey: key, key_conf: rnd(), e10: Math.max(1, Math.min(10, Math.round(s.e + (rnd() - 0.5) * 4))),
      steady: rnd() > 0.08, len: 300 } });
}

const counts = { blend: 0, nolap: 0, echo: 0, cut: 0, bars: { 32: 0, 16: 0, 8: 0 } };
for (let run = 0; run < 1000; run++) {
  const seed = lib[Math.floor(rnd() * lib.length)];
  const set = newSet(seed.f.bpm);
  const cands = lib.filter(() => rnd() < 0.45);
  const off = run % 5 === 0 ? new Set(["rock"]) : new Set();
  const list = djChoose(cands, [seed], 40, set, { off });
  check(list.length >= 30, `run ${run}: only ${list.length} songs picked`);
  const seq = [seed, ...list];
  const keys = new Set();
  for (let i = 0; i < seq.length; i++) {
    const t = seq[i];
    check(!keys.has(songKey(t)), `run ${run}: a song twice in one set`); keys.add(songKey(t));
    if (i > 0) {
      // no artist twice in 30 minutes (~7 songs) unless the picker had to relax it (tier 3 or 5+)
      // (same clock as the picker: each song lasts its length less 40 s of blend)
      const times = [0];
      for (let j = 1; j <= i; j++) times.push(times[j - 1] + Math.max(60, seq[j - 1].secs - 40));
      const back = seq.slice(0, i).filter((x, j) => times[i] - times[j] < 30 * 60).map(x => x.artist);
      if (t.dj.tier < 5 && t.dj.tier !== 3) check(!back.includes(t.artist), `run ${run}: artist again within 30 min`);
      // the style is kept until tier 4 (related styles) and only dropped at tier 5+
      if (t.dj.tier < 4) check(DJ.styleRel(DJ.stylesOf(seq[i - 1]), DJ.stylesOf(t)) >= 0.7, `run ${run}: style left before tier 4`);
      // every song suits the set's home style (the seed's) too, until tier 4 / 5
      if (t.dj.tier < 4) check(DJ.styleRel(DJ.stylesOf(seed), DJ.stylesOf(t)) >= 0.7, `run ${run}: drifted from the home style before tier 4`);
      if (t.dj.tier === 4) check(DJ.styleRel(DJ.stylesOf(seed), DJ.stylesOf(t)) >= 0.3, `run ${run}: unrelated to the home style at tier 4`);
      counts.tiers = counts.tiers || {}; counts.tiers[t.dj.tier] = (counts.tiers[t.dj.tier] || 0) + 1;
      if (off.size && t.dj.tier < 5) check(!DJ.stylesOf(t).every(s => off.has(s)), `run ${run}: a style turned off was played`);
      const p = DJ.plan(seq[i - 1], t, { jumpOk: true });
      // the transition tables
      if (p.type === "blend") {
        counts.blend++; counts.bars[p.bars]++;
        if (p.loose) { check(!(DJ.steadyFor(seq[i - 1]) && DJ.steadyFor(t)) && p.bars === 8 && p.gap <= 0.08, "a loose blend: drifting beats only, 8 bars, within 8%"); continue; }
        check(DJ.steadyFor(seq[i - 1]) && DJ.steadyFor(t), "blend with a drifting beat");
        check(p.gap <= 0.08, "blend over 8% apart");
        // (drums-led retired 2 Jan: clashing keys never blend)
        check(p.key.s > 0, "no blend with clashing keys");
        if (p.gap > 0.04) check(p.bars <= 16, "4-8% gap must be 16 bars or less");
        const floor = DJ.isFloor(seq[i - 1]) && DJ.isFloor(t);
        if (p.key.s < 0.85 && p.key.kind !== "unknown" && p.move !== "drums") check(p.bars <= 16, "known key score under 0.85 must be 16 bars or less");
        if (p.key.kind === "unknown" && p.m === 1 && p.gap <= 0.04 && p.lift < 2) check(p.bars === 16, "a key not known yet: 16 bars");
        if (p.lift >= 2) check(p.bars <= 16, "an energy lift: 16 bars or less");
        if (p.m !== 1) check(p.bars === 8, "half-time must be 8 bars");
        else if (["lift", "diag"].includes(p.key.kind)) check(p.bars === (floor ? 16 : 8), "key lift/diagonal: 16 bars for dance records, else 8");
        if (floor && p.m === 1) check(p.bars >= 16, "two dance-floor records never under 16 bars");
        check(Math.abs(t.f.bpm * p.rate / (seq[i - 1].f.bpm * p.m) - 1) < 1e-9, "rate puts the new song on the old tempo");
      } else {
        counts[p.type === "nolap" ? "nolap" : p.type]++;
        check(p.type !== "cut", "no hard cuts");
        // (a disco drop-in on two drifting disco records is its own reason: owner, 1 Jan 14:40 and 19:17)
        // (and a drifting beat more than 4% apart: 1 Jan 23:15, "lost the beat in the blend")
        check(p.drop || p.key.s === 0 || p.gap > 0.08 || p.style === 0 || (p.gap > 0.04 && /drifting beat/.test(p.why)), "no-overlap transition without a reason");
      }
    }
  }
}
// the styles split out of electronica (30 Dec) are machine-made too: the scan's "drifts" doesn't count,
// a "drifts" set by hand still does
DJ.setStyles([{ id: "electro", near: [], g: "electro" }, { id: "ambient-idm", near: [], g: "idm" }]);
check(DJ.steadyFor({ f: { bpm: 124, steady: false }, genres: ["Electro"] }), "electro is machine-steady");
check(DJ.steadyFor({ f: { bpm: 124, steady: false }, genres: ["IDM"] }), "ambient-idm is machine-steady");
check(!DJ.steadyFor({ f: { bpm: 124, steady: false, steadyHand: true }, genres: ["Electro"] }), "a hand 'drifts' still wins");
// the beat first (30 Dec): with anything else that fits, no record whose beat drops out for over 15% of
// it, no interludes/intros/skits, energy at most 2 steps from the last record, beat-all-through first
{
  // (every call gets new songs: the DJ remembers what it played and won't repeat a song within hours)
  let u = 0;
  DJ.setStyles([{ id: "house", near: [], bpm: [118, 128], e: 6, g: "house|deep house" }]);
  const hs = (i, extra = {}, fx = {}) => ({ id: "b" + i, name: "Groove " + i + "." + ++u, artist: "Beat " + i + "." + u, genres: ["Deep House"], secs: 360,
    ...extra, f: { bpm: 124, bpm_conf: 0.9, bar: 0.5, mkey: "8A", key_conf: 0.9, e10: 6, steady: true, len: 360, bg: 3, bc: 90, ...fx } });
  const seed = hs(0);
  const once = cands => djChoose(cands, [seed], 1, newSet(124), { off: new Set() })[0];
  for (let r = 0; r < 20; r++) {
    const ok = () => hs(9, {}, { bpm: 125 });
    check(once([hs(1, {}, { bg: 30 }), ok()]).id === "b9", "a record whose beat drops out for 30% loses to one that keeps it");
    check(once([hs(2, { name: "Mj Fm Interlude" }), ok()]).id === "b9", "an interlude never comes when a dance record fits");
    check(once([hs(3, { name: "Intro" }), hs(4, { name: "Outro (Reprise)" }), ok()]).id === "b9", "intros, outros, reprises stay out");
    check(once([hs(5, {}, { e10: 10 }), ok()]).id === "b9", "energy 6 -> 10 loses to a record within 2 steps");
    check(once([hs(6, {}, { bc: 50 }), hs(7, {}, { bc: 95, bpm: 124.5 })]).id === "b7", "beat all the way through comes first");
  }
  check(once([hs(1, {}, { bg: 30 })])?.id === "b1", "a thin-beat record still comes when it's all there is");
  check(once([hs(2, { name: "Interlude" })])?.id === "b2", "an interlude still comes when it's all there is");
  check(!DJ.NOT_FOR_DANCING.test("Introspection") && !DJ.NOT_FOR_DANCING.test("Outrage") && DJ.NOT_FOR_DANCING.test("Skit #2"), "whole words only");
}
// a house set started below house tempos (owner's log, 30 Dec: Da Funk at 111 BPM) heads up into
// 118-128 about 3% a record instead of hovering and then jumping
{
  DJ.setStyles([{ id: "house", near: [], bpm: [118, 128], e: 6, g: "house|deep house" }]);
  const r2 = DJ.seeded(7), hl = [];
  for (let i = 0; i < 400; i++) hl.push({ id: "h" + i, name: "Up " + i, artist: "Climb " + i, genres: ["Deep House"], secs: 360,
    f: { bpm: 108 + r2() * 22, bpm_conf: 0.9, bar: 0.5, mkey: `${1 + Math.floor(r2() * 12)}A`, key_conf: 0.9, e10: 6, steady: true, len: 360 } });
  const seed = { id: "s", name: "Da Funk", artist: "Daft", genres: ["Deep House"], secs: 330, f: { bpm: 111, bpm_conf: 0.9, bar: 0.5, mkey: "9B", key_conf: 0.9, e10: 6, steady: true, len: 330 } };
  const set = newSet(111), out = djChoose(hl, [seed], 6, set, { off: new Set() });
  const seq = [seed, ...out].map(t => t.f.bpm);
  check(seq[5] >= 117, `reaches house tempo by the 5th record: ${seq.map(Math.round)}`);
  for (let i = 1; i < seq.length; i++) check(DJ.tempoGap(seq[i - 1], seq[i]).gap <= 0.06, `no tempo jump on the way: ${seq.map(Math.round)}`);
}
// no zig-zag round the set's tempo (owner's log, 30 Dec: 130 -> 120.5 -> 131.4): a record 8% from the one
// before loses to one close to both, even when both are near the set's tempo
{
  DJ.setStyles([{ id: "house", near: [], bpm: [118, 128], e: 6, g: "house|deep house" }]);
  let u = 0;
  const hz = (bpm, mkey = "8A") => ({ id: "z" + bpm, name: "Zig " + ++u, artist: "Zag " + u, genres: ["Deep House"], secs: 360,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 6, steady: true, len: 360 } });
  for (let r = 0; r < 10; r++) {
    const set = newSet(125); set.target = 125;
    const got = djChoose([hz(120.5), hz(128.5, "9A")], [hz(130)], 1, set, { off: new Set() })[0];
    check(got?.f.bpm === 128.5, `from 130: 128.5 (near both) before 120.5 (near the set, 8% from the record): got ${got?.f.bpm}`);
  }
}
// owner's log, 31 Dec 22:13: after a quietly mastered house record ("Kiss Da Funk", 120 BPM, -19.9 LUFS, e10 2
// but punchy) the DJ found nothing within its energy step and fell through to "Oh Yeah" at 137 BPM in a
// House set (118-128). Now the step goes by the smaller of the two energy measures, and nothing from outside
// the set's speeds comes before the last two tiers.
{
  DJ.setStyles([{ id: "house", near: [], bpm: [118, 128], e: 6, g: "house|deep house" }]);
  let u = 0;
  const hz = (bpm, e10, energy, mkey = "4B") => ({ id: "q" + ++u, name: "Quiet " + u, artist: "Quiet artist " + u, genres: ["Deep House"], secs: 300,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10, energy, steady: true, len: 300, lufs: -10 } });
  check(DJ.energyStep({ f: { e10: 2, energy: 69 } }, { f: { e10: 9, energy: 65 } }) === 0, "a quiet master's step: punch and brightness count");
  check(DJ.energyStep({ f: { e10: 2, energy: 20 } }, { f: { e10: 9, energy: 90 } }) === 6, "a real step stays a step");
  for (let r = 0; r < 10; r++) {
    const set = newSet(0, [118, 128]); set.target = 121;
    const got = djChoose([hz(137, 3, 65), hz(121, 9, 66), hz(123, 8, 62)], [hz(120.1, 2, 69)], 1, set, { off: new Set() })[0];
    check(got && got.f.bpm < 131 && got.dj.tier <= 4, `after a quiet master: a house record in the set's speeds (got ${got?.f.bpm} at pick ${got?.dj.tier})`);
    const set2 = newSet(0, [118, 128]); set2.target = 121;
    const got2 = djChoose([hz(137, 2, 69), hz(121, 9, 20, "10A")], [hz(120.1, 2, 69)], 1, set2, { off: new Set() })[0];
    check(got2?.f.bpm === 121, `outside the set's speeds only in the last two tiers (got ${got2?.f.bpm} at pick ${got2?.dj.tier})`);
  }
}
// owner's log, 1 Jan 00:20-01:43: pairs more than 3 BPM apart 7 of 14 👎, closer 4 of 29; drums-led mixes for
// clashing keys 4 of 5 👎. Within a tier: close (2.5%) with keys that fit first, and a clash only when nothing else
{
  DJ.setStyles([{ id: "house", near: [], bpm: [118, 128], e: 6, g: "house|deep house" }]);
  let u = 0;
  const hz = (bpm, mkey, e10 = 6) => ({ id: "c" + ++u, name: "Close " + u, artist: "Close artist " + u, genres: ["Deep House"], secs: 330,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10, energy: 60, steady: true, len: 330, lufs: -9, bc: 90, bg: 3 } });
  for (let r = 0; r < 10; r++) {
    const s1 = newSet(0, [118, 128]); s1.target = 124;
    // (on the old rule the same-key record 3 BPM away won on score over a key lift 0.5 BPM away)
    const g1 = djChoose([hz(127.8, "8A"), hz(124.5, "10A"), hz(124.4, "3B")], [hz(124, "8A")], 1, s1, { off: new Set() })[0];
    check(g1?.f.bpm === 124.5, `close with a fitting key first (got ${g1?.f.bpm} ${g1?.f.mkey})`);
    const s2 = newSet(0, [118, 128]); s2.target = 124;
    const g2 = djChoose([hz(124.4, "3B"), hz(127.5, "9A")], [hz(124, "8A")], 1, s2, { off: new Set() })[0];
    check(g2?.f.mkey === "9A", `a clash only when nothing near fits (got ${g2?.f.bpm} ${g2?.f.mkey})`);
  }
}
// owner's disco log, 1 Jan 12:13-12:47: soft live-drum album tracks, the same artist three in a row, four
// "Cosmic Girl" sides in 9 minutes
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 128], e: 6, g: "disco" }]);
  let u = 0;
  const dz = (bpm, energy, artist, name, mkey = "8A") => ({ id: "d" + ++u, name: name || "Disco " + u, artist: artist || "Disco artist " + u, genres: ["Disco"], secs: 300,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy, steady: false, len: 300, lufs: -12, bc: 90, bg: 3 } });
  for (let r = 0; r < 10; r++) {
    const s1 = newSet(0, [110, 128]); s1.target = 120;
    const g1 = djChoose([dz(120.2, 42), dz(121, 62)], [dz(120, 60)], 1, s1, { off: new Set() })[0];
    check(g1?.f.energy === 62, `a soft album track (energy 42) waits (got ${g1?.f.energy})`);
    const s2 = newSet(0, [110, 128]); s2.target = 120;
    const g2 = djChoose([dz(120.1, 60, "Chic"), dz(121.5, 60, "Sister Sledge", null, "9A")], [dz(120, 60, "Chic")], 1, s2, { off: new Set() })[0];
    check(g2?.artist === "Sister Sledge", `not the same artist back to back (got ${g2?.artist})`);
    const s3 = newSet(0, [110, 128]); s3.target = 120;
    const seed = dz(120, 60, "Dimitri From Paris", "h1-jamiroquai - cosmic girl (dimitri from paris remix dubwize)_repack");
    const out = djChoose([dz(120, 60, "Dimitri From Paris", "g1-jamiroquai - cosmic girl (dimitri from paris remix)_repack"), dz(121, 60, "Other", "Other Tune", "9A"), dz(121.2, 60, "Third", "Third Tune", "7A")], [seed], 2, s3, { off: new Set() });
    check(!out.some(t => /cosmic girl/.test(t.name)), `another side of the same tune waits (got ${out.map(t => t.name).join(", ")})`);
  }
}
// owner's disco log, 1 Jan 13:06-13:31: "the tempo is going up/down too much for disco, should start slow and
// keep building"; all three 👎 mixes went down (123.8 -> 120.5, 120.5 -> 116.4). A disco set takes a record at or
// above the one before when one fits; easing back only when nothing else does. House is left as it was.
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }, { id: "house", near: [], bpm: [118, 128], e: 6, g: "house" }]);
  let u = 0;
  const dz = (bpm, mkey, g = "Disco") => ({ id: "b" + ++u, name: "Build " + u, artist: "Build artist " + u, genres: [g], secs: 300,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady: g !== "Disco", len: 300, lufs: -12, bc: 90, bg: 3 } });
  for (let r = 0; r < 10; r++) {
    const s1 = newSet(0, [110, 130]); s1.target = 123.5;
    // (on the old rule the lower record wins: nearer the set's tempo and its key fits better)
    const g1 = djChoose([dz(121.5, "8A"), dz(124.8, "9A")], [dz(123.8, "8A")], 1, s1, { off: new Set() })[0];
    check(g1?.f.bpm === 124.8, `a disco set builds: up rather than down (got ${g1?.f.bpm})`);
    const s2 = newSet(0, [110, 130]); s2.target = 123.5;
    const g2 = djChoose([dz(121.5, "8A")], [dz(123.8, "8A")], 1, s2, { off: new Set() })[0];
    check(g2?.f.bpm === 121.5, `a disco set eases back when nothing else fits (got ${g2?.f.bpm})`);
    const s3 = newSet(0, [118, 128]); s3.target = 123.5;
    const g3 = djChoose([dz(122.9, "8A", "House"), dz(124.8, "3B", "House")], [dz(123.8, "8A", "House")], 1, s3, { off: new Set() })[0];
    check(g3?.f.bpm === 122.9, `a house set is left as it was (got ${g3?.f.bpm})`);
  }
}
// owner, 1 Jan 15:07: Purple Disco Machine and Lindstrom moved to their own Nu-disco style (machine-steady
// like house, not the 70s live drums): it counts as a steady dance-floor style
{
  DJ.setStyles([{ id: "nu-disco", near: ["house"], bpm: [115, 128], e: 7, g: "nu-disco" }, { id: "house", near: ["nu-disco"], bpm: [118, 128], e: 6, g: "house" }]);
  const nd = { name: "N", artist: "Purple Disco Machine", genres: ["Nu-Disco"], f: { bpm: 122, steady: false } };
  check(DJ.steadyFor(nd) && DJ.isFloor(nd), "a nu-disco record counts as a steady dance-floor record");
}
// owner's disco log, 1 Jan 15:17-15:45 ("are we after making the selection worse?"): 11 of 23 mixes brought in
// Donna Summer; "Heaven Knows" twice running under two credits; "Celebration" offered three times with its
// file gone; 114 -> 131 BPM in half an hour; 50 songs filed as disco one by one never came up
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }, { id: "soul", near: [], bpm: [80, 130], e: 5, g: "soul" }]);
  let u = 0;
  const dz = (bpm, artist, name, mkey = "8A", g = "Disco") => ({ id: "w" + ++u, name: name || "Song " + u, artist: artist || "Artist " + u, genres: [g], secs: 240,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady: false, len: 240, lufs: -12, bc: 90, bg: 3 } });
  for (let r = 0; r < 10; r++) {
    // twice in the last half hour: a third Donna Summer record waits while another artist fits
    const s1 = newSet(0, [110, 130]); s1.target = 120;
    const seeds = [dz(119.5, "Donna Summer"), dz(119.8, "Chic"), dz(120, "Donna Summer feat. Brooklyn Dreams")];
    seeds.push(dz(120, "Kool & the Gang"));
    const g1 = djChoose([dz(120.3, "Donna Summer", "Another One"), dz(121, "Tavares", null, "9A")], seeds, 1, s1, { off: new Set() })[0];
    check(g1?.artist === "Tavares", `an artist heard twice in half an hour waits (got ${g1?.artist})`);
    // the same title under a longer credit is the same song
    const s2 = newSet(0, [110, 130]); s2.target = 131;
    const g2 = djChoose([dz(131.3, "Donna Summer", "Heaven Knows"), dz(131, "Sylvester", "Other", "9A")], [dz(131.9, "Donna Summer feat. Brooklyn Dreams", "Heaven Knows"), dz(130, "Chic")], 1, s2, { off: new Set() })[0];
    check(g2?.artist === "Sylvester", `the same song under another credit waits (got ${g2?.artist} ${g2?.name})`);
    // a building set doesn't run ahead of its tempo
    const s3 = newSet(0, [110, 130]); s3.target = 118;
    const g3 = djChoose([dz(124.5, "Far Ahead"), dz(119, "Step Up", null, "9A")], [dz(118, "Old One")], 1, s3, { off: new Set() })[0];
    check(g3?.f.bpm === 119, `a building set climbs a step at a time (got ${g3?.f.bpm})`);
    // a record found missing isn't offered again
    const s4 = newSet(0, [110, 130]); s4.target = 120;
    const gone = dz(120.1, "Kool & the Gang", "Celebration"), alt = dz(121, "Thelma Houston", null, "9A");
    goneSongs.add(gone.id);
    const g4 = djChoose([gone, alt], [dz(120, "Old Two")], 1, s4, { off: new Set() })[0];
    check(g4?.id === alt.id, `a record found missing isn't offered again (got ${g4?.name})`);
    goneSongs.delete(gone.id);
  }
  // a song filed as disco on its own (its artist is soul) counts as disco before its facts are loaded
  const one = { artist: "The Trammps", name: "Disco Inferno", genres: ["Soul"] };
  DJ.setSongStyles({ [songKey(one)]: "disco" });
  check(DJ.styleOf(one) === "disco", `a song filed one by one is in its style before its facts load (got ${DJ.styleOf(one)})`);
  DJ.setSongStyles({});
}
console.log("transitions:", JSON.stringify(counts));
console.log(fails ? `${fails} rule(s) broken` : "all rules kept (1,000 sets)");
// owner's disco log, 1 Jan 16:45-19:13: quick cuts "a little too late, dropped or off the beat"; blends
// "could have been better picked" (9 of 22 short blends ran two full songs in clashing keys together)
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }]);
  const dz = (mkey, steady = false, bpm = 120) => ({ id: mkey + steady, name: "S", artist: "A", genres: ["Disco"], secs: 240,
    f: { bpm, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady, len: 240 } });
  let p = DJ.plan(dz("8A"), dz("2A"), {});
  check(p.drop && /\(keys clash\)/.test(p.why), `disco, keys clash: a drop-in marked in the log (${p.type}: ${p.why})`);
  p = DJ.plan(dz("8A", true), dz("9A"), { introB: true });
  check(!p.drop && p.move === "short8", `disco, keys fit, a beat intro and no fade: the short blend (${p.type} ${p.move})`);
  // (from a live drummer: a drop-in, not a blend over the drum intro; skills test 2 Jan 00:06, The Boss -> Money Money)
  p = DJ.plan(dz("8A"), dz("9A"), { introB: true });
  check(p.drop, `disco, a drum intro but the old record on live drums: a drop-in (${p.type} ${p.move})`);
  // (no room to blend and no fade: a drop-in now, where it was a loose blend of two songs; owner's log 1 Jan 20:37,
  // Feel The Need In Me -> Cosmic Girl 👎)
  p = DJ.plan(dz("8A"), dz("9A"), {});
  check(p.drop, `disco, keys fit, no room to blend: a drop-in (${p.type} ${p.move})`);
  p = DJ.plan(dz("8A"), dz("9A"), { dropIn: true });
  check(p.drop && !/keys/.test(p.why), `disco, keys fit, a fade or a cold start: a drop-in (${p.type}: ${p.why})`);
  // (since 1 Jan 23:30 two steady beats blend only with room to blend: their blends of two songs clashed)
  p = DJ.plan(dz("8A", true), dz("9A", true), { introB: true });
  check(!p.drop && p.type === "blend", `two steady machine beats with a drum intro: a blend, like house (${p.type} ${p.move})`);
  p = DJ.plan(dz("8A", false, 120), dz("2A", false, 125), {});
  check(!p.drop, `more than 3% apart: no drop-in (${p.type} ${p.move})`);
  // the kick finder: kicks 0.06 s after the grid, with a little swing and noise
  const beat = 0.5, pts = [];
  for (let t = 100; t < 112; t += 0.005) {
    const x = ((t - 0.06 - 100) % beat + beat) % beat - 0.004 * Math.sin(t * 7);
    pts.push([t, (x >= 0 && x < 0.06 ? Math.exp(-x / 0.02) : 0) + 0.01 + 0.01 * Math.random()]);
  }
  const sh = DJ.kickShift(pts, 100, beat, 0);
  check(sh != null && Math.abs(sh - 0.06) < 0.015, `kick finder: 0.06 s late (${sh})`);
  check(DJ.kickShift(pts.map(([t]) => [t, 0.3 + 0.01 * Math.random()]), 100, beat, 0) == null, "kick finder: no kick, no answer");
}

// owner's log, 1 Jan 19:54: Move Your Feet -> Coma Cat (nu-disco, both full songs at the join), a 16-bar blend "didn't blend well"
{
  DJ.setStyles([{ id: "nu-disco", near: [], bpm: [115, 128], e: 7, g: "nu-disco" }, { id: "house", near: ["nu-disco"], bpm: [118, 128], e: 7, g: "house" }]);
  const nd = (mkey, g = "Nu-Disco") => ({ id: mkey + g, name: "S", artist: "A", genres: [g], secs: 180,
    f: { bpm: 119, bpm_conf: 0.9, bar: 1, mkey, key_conf: 0.9, e10: 6, energy: 60, steady: true, len: 180 } });
  let p = DJ.plan(nd("8A"), nd("8B"), { fullSongs: true });
  check(p.type === "blend" && p.bars === 4 && /two full songs/.test(p.why), `nu-disco, two full songs on steady beats: a 4-bar overlap (${p.type} ${p.bars}: ${p.why})`);
  const ndd = m => ({ ...nd(m), id: m + "d", f: { ...nd(m).f, steady: false, steadyHand: true } });
  p = DJ.plan(nd("8A"), ndd("8B"), { fullSongs: true });
  check(p.drop && /two full songs/.test(p.why), `nu-disco, two full songs, one on live drums: a drop-in (${p.type}: ${p.why})`);
  p = DJ.plan(nd("8A"), nd("8B"), {});
  check(p.type === "blend", `nu-disco with room to blend: a blend (${p.type})`);
  p = DJ.plan(nd("8A", "House"), nd("8B", "House"), { fullSongs: true });
  check(p.type === "blend", `house keeps its blends (${p.type})`);
}

// owner's log, 1 Jan 20:00-20:10: all 12 disco mixes were quick cuts; a drum intro or a stripped-down ending gives room to blend
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }]);
  const dz = (mkey, steady = false) => ({ id: mkey + steady, name: "S", artist: "A", genres: ["Disco"], secs: 240, f: { bpm: 116, bpm_conf: 0.9, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady, len: 240 } });
  let p = DJ.plan(dz("8A", true), dz("8A"), { dropIn: true, introB: true });
  check(p.type === "blend" && /drum intro/.test(p.why), `disco, the old one fades but the new one has a drum intro: a blend (${p.type}: ${p.why})`);
  p = DJ.plan(dz("8A", true), dz("8A"), { dropIn: true, outroA: true });
  check(p.type === "blend" && /stripped-down/.test(p.why), `disco, a stripped-down ending: a blend (${p.type}: ${p.why})`);
  p = DJ.plan(dz("8A"), dz("2A"), { dropIn: true, introB: true });
  check(p.drop, `disco, keys clash: still a drop-in (${p.type})`);
  p = DJ.plan(dz("8A"), dz("8A"), { dropIn: true });
  check(p.drop, `disco, no room: a drop-in (${p.type})`);
}

// owner's log, 1 Jan 20:29-20:52: both 👎 were disco next to soul (Tragedy -> Another Star, 3.04% apart, Another Star a
// live drummer the scan called steady at 0.82); the drum-break loop (skill 1)
{
  DJ.setStyles([{ id: "disco", near: ["soul"], bpm: [110, 130], e: 6, g: "disco" }, { id: "soul", near: ["disco"], bpm: [90, 130], e: 5, g: "soul" }, { id: "house", near: ["disco"], bpm: [118, 128], e: 7, g: "house" }]);
  const t = (g, mkey, bpm, steady = true, conf = 1) => ({ id: g + mkey + bpm, name: "S", artist: "A" + g, genres: [g], secs: 300,
    f: { bpm, bpm_conf: conf, bar: 0.1, mkey, key_conf: 0.9, e10: 5, energy: 60, steady, len: 300 } });
  let p = DJ.plan(t("Disco", "10A", 118.3), t("Soul", "12A", 121.9, true, 0.82), {});
  check(p.drop, `disco into soul, a live drummer at 0.82, 3.04% apart: a drop-in (${p.type} ${p.move}: ${p.why})`);
  p = DJ.plan(t("Disco", "10A", 118.3), t("Soul", "12A", 120, true, 0.95), {});
  check(p.drop, `disco into soul, two firm beats 1.4% apart, no room to blend: a drop-in (Rock With You -> Love Is Just A Breath Away) (${p.type} ${p.move})`);
  p = DJ.plan(t("Disco", "10A", 118.3), t("Soul", "11A", 120, true, 0.95), { introB: true });
  check(!p.drop, `the same with a real drum intro: a blend (${p.type} ${p.move})`);
  p = DJ.plan(t("Disco", "10A", 118.3), t("Soul", "11A", 120, false, 0.56), { introB: true });
  check(p.drop, `a drum intro on a beat the scan could hardly find (0.56): a drop-in (${p.type} ${p.move})`);
  p = DJ.plan(t("Disco", "7B", 131.3, false), t("Disco", "9A", 123.3, false), {});
  check(p.type !== "blend", `two live drummers 6% apart: no loose blend (${p.type}: ${p.why})`);
  p = DJ.plan(t("Disco", "8A", 120, false), t("Disco", "9A", 121, false), { breakA: { k: 60, lb: 2, run: 4, at: 64 }, outroA: true });
  check(p.move === "loop", `a break to loop beats a blend over the stripped ending (${p.move})`);
  p = DJ.plan(t("Disco", "9B", 127.1), t("Disco", "8B", 122.7), {});
  check(p.drop, `two firm disco beats 3.6% apart (The Wanderer -> Funkytown): a drop-in, not a long blend (${p.type} ${p.move})`);
  p = DJ.plan(t("Disco", "10A", 120, false), t("House", "10A", 120, false), {});
  check(!p.drop, `disco into house: not the disco rules (${p.type} ${p.move})`);
  const brk = { k: 60, lb: 2, run: 4, at: 64 };
  p = DJ.plan(t("Disco", "8A", 120, false), t("Disco", "9A", 121, false), { breakA: brk, dropIn: true });
  check(p.move === "loop" && p.bars === 16 && /drum break looped \(2 bars\)/.test(p.why), `a drum break near the end: looped (${p.type} ${p.move}: ${p.why})`);
  p = DJ.plan(t("Disco", "8A", 120, false), t("Disco", "2A", 121, false), { breakA: brk });
  check(p.drop, `keys clash: no loop, a drop-in (${p.move})`);
  p = DJ.plan(t("Disco", "8A", 120, true, 0.95), t("Disco", "9A", 121, false), { breakA: brk, introB: true });
  check(p.move !== "loop" && /drum intro/.test(p.why), `a drum intro on the new record still wins (${p.move}: ${p.why})`);
  // where to loop: the last stripped stretch of 2+ bars in range
  const L = Array(100).fill(1), M = Array(100).fill(1);
  for (const k of [20, 21, 22, 23, 80, 81, 82, 83, 84]) { M[k] = 0.5; }
  M[90] = 0.5; L[70] = 0.3;
  let sp = DJ.loopSpot({ L, M, from: 55, to: 92 });
  check(sp && sp.k === 81 && sp.lb === 2 && sp.at === 85, `loop spot: the last 4 of bars 80-84 (${JSON.stringify(sp)})`);
  sp = DJ.loopSpot({ L, M, from: 85, to: 92 });
  check(sp == null, `loop spot: a single stripped bar isn't enough (${JSON.stringify(sp)})`);
  M[91] = 0.5; sp = DJ.loopSpot({ L, M, from: 85, to: 95 });
  check(sp && sp.lb === 1 && sp.k === 90 && sp.at === 92, `loop spot: 2 bars give a 1-bar loop (${JSON.stringify(sp)})`);
  // kicks in real sound: a live drummer (beats 0.47-0.49 s apart), each kick 60 Hz with a fast decay, over hats and noise
  const sr = 48000, x = new Float32Array(sr * 6), ks = [];
  let tk = 0.13;
  for (let b = 0; tk < 5.8; b++) { ks.push(Math.round(tk * sr)); tk += 0.47 + 0.02 * Math.sin(b); }
  for (const k0 of ks) for (let j = 0; j < sr * 0.1 && k0 + j < x.length; j++) x[k0 + j] += 0.8 * Math.exp(-j / (sr * 0.03)) * Math.sin(2 * Math.PI * 60 * j / sr);
  for (let i = 0; i < x.length; i++) x[i] += 0.05 * Math.sin(2 * Math.PI * 7000 * i / sr) * (((i / sr) % 0.24) < 0.03 ? 1 : 0) + 0.01 * (Math.random() - 0.5);
  const on = DJ.kickOnsets(x, sr, 0.28);
  // (the filter delays every kick the same few ms; what a loop needs is that they're found alike: the spread)
  const err = ks.map(k0 => { let b = on[0]; for (const o of on) if (Math.abs(o - k0) < Math.abs(b - k0)) b = o; return (b - k0) / sr * 1000; });
  const spread = Math.max(...err) - Math.min(...err);
  check(on.length === ks.length && spread < 1 && Math.max(...err.map(Math.abs)) < 6, `kick finder on sound: ${on.length} of ${ks.length} kicks, all ${Math.min(...err).toFixed(1)}-${Math.max(...err).toFixed(1)} ms late`);
  // a whole bar's repeat on live drums whose single kicks wander by up to 30 ms (the bar itself 2.040 s, with a snare and
  // a busy bass line): found within 3 ms
  {
    const y = new Float32Array(sr * 9), barS = 2.04, hit = (t, f, amp, dec) => { const k0 = Math.round(t * sr); for (let j = 0; j < sr * 0.15 && k0 + j < y.length; j++) y[k0 + j] += amp * Math.exp(-j / (sr * dec)) * Math.sin(2 * Math.PI * f * j / sr); };
    for (let b = 0; b < 4; b++) for (let q = 0; q < 4; q++) {
      const t = 0.1 + b * barS + q * barS / 4;
      hit(t + 0.03 * Math.sin(7 * b + 3 * q), 55, 0.9, 0.03); hit(t + barS / 8, 90, 0.4, 0.05);
      if (q % 2) hit(t + 0.005, 200, 0.5, 0.02);
    }
    const rp = DJ.repeatLen(y, sr, 2.0 * sr);
    check(rp && Math.abs(rp.len / sr - barS) < 0.003, `a live bar's repeat: ${(rp?.len / sr)?.toFixed(4)} s of ${barS} (match ${rp?.match?.toFixed(2)})`);
  }
  const le = DJ.loopEnds(on, ks[2] + 0.05 * sr, (ks[10] - ks[2]) * 1.02, 0.47 * sr);
  check(le && Math.abs(le.a - on[2]) < 2 && Math.abs(le.b - on[10]) < 2, `loop ends on the kicks (${JSON.stringify(le)})`);
}

// disco and nu-disco sets: keys that don't clash first, even a little further away in tempo (owner, 2 Jan 01:02, "the
// track choice makes the mix"; skills tests: clashing keys 2 of 10 👍)
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }]);
  const rec = (id, mkey, bpm) => ({ id, name: id, artist: "Artist " + id, genres: ["Disco"], secs: 240, f: { bpm, bpm_conf: 0.95, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady: false, len: 240 } });
  const ctx = () => ({ at: 1e12, energy: 5, tempo: 120, played: [], songKey: t => t.id, artistKey: t => t.artist, home: ["disco"], bounds: null });
  const prev = rec("p", "8A", 120);
  const r = DJ.pick(prev, [rec("clash", "2A", 120.5), rec("fits", "9A", 124.2)], ctx());
  check(r?.c.id === "fits", `disco set: keys that fit 3.5% away before keys that clash 0.4% away (${r?.c.id}, tier ${r?.tier})`);
  const r2 = DJ.pick(prev, [rec("clash", "2A", 120.5)], ctx());
  check(r2?.c.id === "clash" && r2.tier >= 6, `disco set: a clash only when nothing else is left, at the last tiers (${r2?.c.id}, tier ${r2?.tier})`);
}

// the same song under another version or a misspelt title isn't played again soon (owner's disco set, 2 Jan 15:14-15:27,
// three Sylvester "You Make Me Feel"s in 13 minutes)
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 135], e: 6, g: "disco" }]);
  const rec = (id, name, bpm = 131) => ({ id, name, artist: "Sylvester", genres: ["Disco"], secs: 240, f: { bpm, bpm_conf: 0.95, bar: 0.5, mkey: "4A", key_conf: 0.9, e10: 5, energy: 60, steady: false, len: 240 } });
  const other = { id: "o", name: "Contact", artist: "Edwin Starr", genres: ["Disco"], secs: 240, f: { bpm: 131.4, bpm_conf: 0.95, bar: 0.5, mkey: "3A", key_conf: 0.9, e10: 5, energy: 60, steady: false, len: 240 } };
  const key = t => `${t.artist.toLowerCase().replace(/[^a-z0-9]/g, "")}|${t.name.toLowerCase().replace(/\s*[[(].*?[\])]/g, "").replace(/[^a-z0-9]/g, "")}`;
  const ctx = () => ({ at: 1e12, energy: 5, tempo: 131, played: [{ k: "sylvester|youmakemefeel", a: "sly", at: 1e12 - 10 * 60e3 }], songKey: key, artistKey: t => t.artist.toLowerCase(), home: ["disco"], bounds: null });
  for (const n of ["You Make Me Feal (Mighty Real)", "You Make Me Feel (Mighty Real) 2007 Remix"]) {
    const r = DJ.pick(other, [rec("s", n, 131.2), { ...other, id: "o2", name: "Ain't No Stoppin Us Now", artist: "McFadden & Whitehead", f: { ...other.f, bpm: 116, mkey: "9B" } }], ctx());
    const r0 = DJ.pick(other, [rec("s", n, 131.2)], { ...ctx(), played: [] });
    check(r0?.c.id === "s", `"${n}" is picked when nothing like it was played (${r0?.c.name})`);
    check(r?.c.id !== "s", `"${n}" counts as the song played 10 minutes ago (${r?.c.name})`);
  }
}


// disco 12-inch mixes and remixes (owner's set, 2 Jan 12:26-12:49: 6 of 7 👎 were drop-ins into or out of a 12-inch,
// "should be more blends on remixes"; 12:53 "70s remixes work well at the right time with other remixes")
{
  DJ.setStyles([{ id: "disco", near: [], bpm: [110, 130], e: 6, g: "disco" }]);
  const dz = (name, mkey, bpm = 118) => ({ id: name, name, artist: "A " + name, genres: ["Disco"], secs: 400, f: { bpm, bpm_conf: 1, bar: 0.5, mkey, key_conf: 0.9, e10: 5, energy: 60, steady: false, len: 400 } });
  let p = DJ.plan(dz("Heaven Must Be Missing An Angel", "9B"), dz("As Long As You Love Me (Walter Gibbons 12\" Remix)", "9A"), { dropIn: true });
  check(p.type === "blend" && p.bars === 16 && p.keepLen && /into a 12-inch/.test(p.why), `into a 12-inch on drifting beats: a 16-bar blend (${p.type} ${p.bars}: ${p.why})`);
  p = DJ.plan(dz("Handsome Man (Larry Levan Remix)", "10A"), dz("Dim All The Lights (Edit)", "10B"), { dropIn: true });
  check(p.type === "blend" && /out of a 12-inch/.test(p.why), `out of a 12-inch: a blend too (${p.type}: ${p.why})`);
  p = DJ.plan(dz("Be Mine Tonight (Shep Pettibone Mix)", "8A"), dz("Fun (12'' Version)", "2A"), { dropIn: true });
  check(p.drop, `a 12-inch but the keys clash: still a drop-in (${p.type})`);
  p = DJ.plan(dz("Heaven Must Be Missing An Angel", "9B"), dz("Rock With You", "9A"), { dropIn: true });
  check(p.drop, `two originals on drifting beats: still a drop-in (${p.type})`);
  const ctx = () => ({ at: 1e12, energy: 5, tempo: 118, played: [], songKey: t => t.id, artistKey: t => t.artist, home: ["disco"], bounds: null });
  let r = DJ.pick(dz("Love Is The Message (Extended Mix)", "9A"), [dz("Rock With You", "9A", 118.3), dz("Handsome Man (Larry Levan Remix)", "9A", 118.6)], ctx());
  check(r?.c.name.includes("Remix"), `disco set: a remix after a remix when both fit (${r?.c.name})`);
  r = DJ.pick(dz("Ladies Night", "9A"), [dz("Handsome Man (Larry Levan Remix)", "9A", 118.3), dz("Rock With You", "9A", 118.6)], ctx());
  check(r?.c.name === "Rock With You", `disco set: an original after an original when both fit (${r?.c.name})`);
}

console.log(fails ? `${fails} rule(s) broken in all` : "all checks kept");
process.exit(fails ? 1 : 0);
