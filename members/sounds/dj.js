// The Auto DJ's rules, from the "Auto DJ mixing spec" (20 Dec 2026). Pure functions: no sound, no page,
// so the rules can be tested on their own (members/sounds/test/dj-test.mjs runs 1,000 generated sets).
//
// Each song's facts come from the server's scan (music_facts.py) with the owner's hand fixes from the
// Track Check page laid over them (a hand value always wins). What the rules read from t.f:
//   bpm, bpm_conf, bar (first downbeat, s), mkey (Camelot) + key_conf, e10 (energy 1-10),
//   steady (false = the beat drifts: never beat-matched), sec (sections in bars from the first
//   downbeat: i intro end, d drops, b breakdowns, o outro start, n bars), style/style2 (hand),
//   cue_in/cue_out (hand, bars), skip (hand: never played by the DJ)

// ── styles ──
let STYLES = [];
const byId = new Map();
const guessCache = new Map();   // genre tags -> guessed style (emptied when the styles change)
// styles set for whole artists / albums on Track Check ("By artist"): artist key -> [style, Jellyfin id], album id -> style
let byArtist = new Map(), byAlbum = new Map(), artistJf = new Map();
export const artistKey = a => String(a || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");
export function setStyles(list, { artists, albums } = {}) {
  if (artists) {
    byArtist = new Map(Object.entries(artists).map(([k, v]) => [k, [].concat(v)[0]]));
    artistJf = new Map(Object.entries(artists).map(([k, v]) => [k, [].concat(v)[1] || ""]));
  }
  if (albums) byAlbum = new Map(Object.entries(albums));
  STYLES = Array.isArray(list) ? list : [];
  byId.clear(); guessCache.clear();
  for (const s of STYLES) byId.set(s.id, { ...s, near: new Set(s.near || []), words: String(s.g || "").toLowerCase().split("|").map(w => w.trim()).filter(Boolean) });
}
export const styles = () => STYLES;
export const styleInfo = id => byId.get(id) || null;
// A style for a song with none set by hand, from its genre tags: the longest matching genre word wins
// ("french house" beats "house", "house" beats "electronic")
// Tags too wide to say what a song sounds like on their own (owner, 20 Dec): a song tagged only
// "Electronic" or "Dance" gets no style from them (Air, Björk, Gorillaz and Chemical Brothers all say
// "Electronic"), so it can't slip into a house mix; set those artists' styles on Track Check instead.
// (Plain Rock and Pop still give rock and pop: fine for a rock or pop mix.)
export const BROAD_TAG = /^(electronic|electronica|electronic\/dance|dance|edm|other|soundtrack|unknown|various|world|easy listening|music|instrumental)$/i;
export function guessStyle(genres) {
  const key = (genres || []).join("|").toLowerCase();
  if (guessCache.has(key)) return guessCache.get(key);
  let best = null, len = 0;
  for (const g0 of genres || []) {
    const g = String(g0).toLowerCase().trim();
    if (BROAD_TAG.test(g)) continue;
    for (const s of byId.values()) for (const w of s.words) {
      if (w.length <= len) continue;
      if (g === w || new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(g)) { best = s.id; len = w.length; }
    }
  }
  if (guessCache.size > 5000) guessCache.clear();
  guessCache.set(key, best);
  return best;
}
// the song's style: by hand, else its album's, else its artist's (Track Check), else guessed from its genres (null = none)
// songs given a style by hand (Track Check, or filed one by one), known before the song's facts are loaded, so
// the DJ's pools find them (owner, 1 Jan: 50 classic disco records filed one by one never came up in a disco
// set: the pools sorted songs by style before their facts, and so their hand style, were known)
let bySong = new Map();
export function setSongStyles(m) { bySong = m instanceof Map ? m : new Map(Object.entries(m || {})); }
const songKeyOf = t => t?.artist == null || t?.name == null ? "" : `${artistKey(t.artist)}|${String(t.name).toLowerCase()
  .replace(/\s*[[(].*?[\])]/g, "").replace(/\s+-\s+.*(remaster|version|edit|mix|live|mono|stereo).*$/, "").replace(/\bfeat\.?.*$/, "").replace(/[^a-z0-9]/g, "")}`;
export const setStyleOf = t => t?.f?.style || (bySong.size && bySong.get(songKeyOf(t))) || (t?.albumId && byAlbum.get(t.albumId)) || byArtist.get(artistKey(t?.artist)) || null;
export const styleOf = t => setStyleOf(t) || guessStyle(t?.genres) || null;
export const artistStyles = () => byArtist;
export const artistJfId = k => artistJf.get(k) || "";
export const albumStyles = () => byAlbum;
export const stylesOf = t => [styleOf(t), t?.f?.style2].filter(Boolean);
// how well two styles follow each other: 1 the same, 0.7 neighbours, 0.3 a bridge style exists between
// them (a style that neighbours both), 0 nothing in common
export function styleRel(a, b) {
  const A = [].concat(a || []), B = [].concat(b || []);
  if (!A.length || !B.length) return 0.3;   // unknown: neither close nor far
  let best = 0;
  for (const x of A) for (const y of B) {
    if (x === y) return 1;
    const sx = byId.get(x), sy = byId.get(y);
    if (!sx || !sy) continue;
    if (sx.near.has(y) || sy.near.has(x)) best = Math.max(best, 0.7);
    else if ([...sx.near].some(n => n === y || sy.near.has(n) || byId.get(n)?.near.has(y))) best = Math.max(best, 0.3);
  }
  return best;
}
const halfStyle = t => stylesOf(t).some(s => byId.get(s)?.half);

// ── tempo ──
// BPM held in 70-180 (64 counts as 128)
export const normBpm = b => { if (!b) return 0; while (b < 70) b *= 2; while (b > 180) b /= 2; return b; };
// The gap between two tempos as a share (0.04 = 4%), after trying the incoming tempo as it is, halved
// and doubled. Half/double time only between styles that share a pulse (hip-hop, dnb, dubstep, reggae…)
export function tempoGap(a, b, half = false) {
  if (!a || !b) return { gap: 9, m: 1 };
  let best = { gap: Math.abs(a / b - 1), m: 1 };
  if (half) for (const m of [0.5, 2]) { const g = Math.abs(a / (b * m) - 1); if (g < best.gap) best = { gap: g, m }; }
  return best;
}
export const synced = f => !!f?.bpm && (f.bpm_conf ?? 1) >= 0.1;
export const steady = f => f?.steady !== false;
// Machine-made dance styles: the beat comes off a drum machine or sequencer, so a "drifts" from the scan
// is far more likely the scan's mistake than a real drift (it flagged 14 of 48 Daft Punk songs). For these
// the scan's "drifts" is ignored; a "drifts" set by hand on Track Check still wins, and a blend whose beats
// really do slide apart is caught while it plays and echoed out. Disco and funk keep the test (real drummers).
// (electro and ambient-idm came out of electronica on 30 Dec; without them here, Justice, Mylo, Hot Chip,
// LCD Soundsystem and Kraftwerk were treated as live drums: 8-bar loose blends, owner's log 30 Dec 17:03)
// styles whose sets keep building in tempo, easing back only when nothing else fits (owner, 1 Jan: disco)
export const BUILD_STYLES = new Set(["disco"]);
export const MACHINE_STYLES = new Set(["house", "nu-disco", "french-house", "tech-house", "techno", "trance", "garage", "dance", "electronica", "electro", "ambient-idm", "breaks", "dnb"]);
export const isMachine = t => stylesOf(t).some(s => MACHINE_STYLES.has(s));
// dance-floor records (machine styles plus disco): two of them always get a proper blend, never under 16 bars
export const isFloor = t => isMachine(t) || stylesOf(t).includes("disco");
export const steadyFor = t => steady(t?.f) || (!t?.f?.steadyHand && isMachine(t));

// ── keys (Camelot wheel) ──
export const KEY_SURE = 0.6;
const CAM = /^(1[0-2]|[1-9])([AB])$/;
export const keyKnown = f => !!f && CAM.test(f.mkey || "") && (f.keyHand || (f.key_conf ?? 0) >= KEY_SURE);
// Spec table: same 1.0, one step round 0.9, minor/major swap 0.85, up a tone (+2) 0.6 (a lift),
// diagonal 0.5, anything else 0; a key that isn't known (or under 0.6 sure) 0.5
export function keyScore(fa, fb) {
  if (!keyKnown(fa) || !keyKnown(fb)) return { s: 0.5, kind: "unknown" };
  const x = CAM.exec(fa.mkey), y = CAM.exec(fb.mkey);
  const up = (+y[1] - +x[1] + 12) % 12, step = Math.min(up, 12 - up);
  if (x[2] === y[2]) {
    if (step === 0) return { s: 1, kind: "same" };
    if (step === 1) return { s: 0.9, kind: "step" };
    if (up === 2) return { s: 0.6, kind: "lift" };
    return { s: 0, kind: "clash" };
  }
  if (step === 0) return { s: 0.85, kind: "swap" };
  if (step === 1) return { s: 0.5, kind: "diag" };
  return { s: 0, kind: "clash" };
}

// ── energy (1-10) ──
// The set's target: climbs from 3 to a first peak of 8, a breather, then a peak of 9 and a wind-down.
export const CURVE = [[0, 3], [15, 4], [30, 6], [45, 7], [55, 8], [65, 6], [80, 8], [90, 9], [100, 7]];
export function targetEnergy(share) {
  // past the end of the planned length the set carries on from the start of the second build
  let p = share * 100;
  if (p > 100) p = 65 + ((p - 100) % 35);
  for (let i = 1; i < CURVE.length; i++) {
    const [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i];
    if (p <= x1) return y0 + (y1 - y0) * (p - x0) / (x1 - x0);
  }
  return CURVE[CURVE.length - 1][1];
}
// a song's energy: its own (scan or hand), else its style's typical energy, else the middle
export const energyOf = t => t?.f?.e10 ?? byId.get(styleOf(t))?.e ?? 5;

// ── the transition between two songs ──
// Returns { type, bars, move, rate, ease, why } where type is
//   "blend"     beat-matched overlap of `bars` bars (32 / 16 / 8), mixer move `move`
//   "echo"      echo-out: a 1-beat echo on the old song as its fader drops, the new one in clean on the 1
//   "sweep"     filter sweep: high-pass up over 8 bars, cut to the new song on the 1
//   "breakdown" fade the old song in its breakdown, new song in on its own
//   (a big jump, tempos over 15% apart or unrelated styles, is an echo-out: no hard cut)
// `opts.lowPower`: phones: 8-bar blends at most
// Where the old record's kick really is, from the page listening to it (deck time, low-band level pairs,
// about every 5 ms) over the last bars before a drop-in: how far the kicks sit from the beat grid that the
// scan worked out from the start of the record (seconds, + = the real beat is later). Live drums drift, so by
// minute 3 or 4 that grid can be part of a beat out (owner, 1 Jan: the quick cuts "a little too late, dropped or
// off the beat"). null when there's no clear, regular kick to go by
// styles whose records are songs (radio and album versions) rather than DJ tracks with beat intros and outros
export const SONG_STYLES = new Set(["disco", "nu-disco", "pop", "funk", "soul"]);
export const songish = t => { const st = stylesOf(t); return st.length > 0 && st.every(x => SONG_STYLES.has(x)); };
// disco on at least one side, and both records in the song styles (disco next to soul, funk, pop or nu-disco)
export const discoSide = (A, B) => (stylesOf(A).includes("disco") || stylesOf(B).includes("disco")) && songish(A) && songish(B);

export function kickShift(pts, at, beat, lag = 0.008) {
  if (!pts || pts.length < 40 || !(beat > 0)) return null;
  const es = pts.map(x => x[1]).sort((x, y) => x - y), hi = es[Math.floor(es.length * 0.97)], lo = es[Math.floor(es.length * 0.5)];
  if (!(hi > 0) || hi < lo * 1.5) return null;
  const thr = lo + (hi - lo) * 0.5, peaks = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [t, e] = pts[i];
    if (e < thr || e < pts[i - 1][1] || e <= pts[i + 1][1]) continue;
    const last = peaks[peaks.length - 1];
    if (last && t - last[0] < beat * 0.6) { if (e > last[1]) peaks[peaks.length - 1] = [t, e]; }
    else peaks.push([t, e]);
  }
  if (peaks.length < 4) return null;
  const ds = peaks.map(([t]) => { const x = (t - lag - at) / beat; return (x - Math.round(x)) * beat; }).sort((x, y) => x - y);
  const med = ds[ds.length >> 1], q1 = ds[Math.floor(ds.length / 4)], q3 = ds[Math.floor(ds.length * 3 / 4)];
  if (q3 - q1 > beat * 0.25) return null;
  if (Math.abs(med) < 0.015) return 0;
  return Math.max(-0.35 * beat, Math.min(0.35 * beat, med));
}

// a DJ's 12-inch, club or remix version, from its title: "(Shep Pettibone Mix)", "(Larry Levan 12" Remix)", "(Extended
// Version)", "(12'' Version)". Not a radio edit or a remaster
export function isMixName(t) {
  const n = String(t?.name || t?.Name || "");
  return /\b(remix|re-?edit|mix|12"|12''|12 ?inch|12-inch|extended|club version|dub)\b|12"|12''/i.test(n) && !/\b(radio|single) (edit|version|mix)\b/i.test(n);
}
export function plan(A, B, opts = {}) {
  const fa = A?.f, fb = B?.f;
  const ks = keyScore(fa, fb);
  const sr = styleRel(stylesOf(A), stylesOf(B));
  const half = halfStyle(A) && halfStyle(B);
  const tg = tempoGap(fa?.bpm, fb?.bpm, half);
  const lift = energyOf(B) - energyOf(A);
  const base = { key: ks, style: sr, gap: tg.gap, m: tg.m, lift };
  const nolap = (why, big = false) => {
    // big jumps: a cut when energy jumps a lot and a jump is allowed; otherwise the safe echo-out
    // (no hard cut any more: owner, 22 Dec, 100 -> 127 BPM cut marked BAD; the echo-out is always used)
    if (big) return { ...base, type: "echo", bars: 0, why, jump: true };
    return { ...base, type: "nolap", options: ["breakdown", "sweep", "echo"], bars: 0, why };
  };
  const unsynced = (f, which) => !f?.bpm ? `${which} song not measured` : `the beat in the ${which} song is too unclear to match`;
  if (!synced(fa) || !synced(fb)) return nolap(!synced(fa) ? unsynced(fa, "old") : unsynced(fb, "new"));
  const drifts = !steadyFor(A) || !steadyFor(B);
  if (tg.gap > 0.15) return nolap(`tempos ${Math.round(tg.gap * 100)}% apart`, true);
  if (sr === 0) return nolap("styles too far apart", true);
  if (tg.gap > 0.08) return nolap(`tempos ${Math.round(tg.gap * 100)}% apart`);
  // disco: a drop-in on the beat. Most disco records are radio or album versions that fade out at the end and
  // start straight on the song, with no beat-only intro to mix over (1 Jan: 69 of 139 fade out, 75 start on the
  // full song, only 16 have a beat intro; 78 drift). Owner, 14:40: "the blends from end to start of tracks seem
  // hard work every time". So, as disco DJs do, the new record drops in on the first beat of a phrase just
  // before the old one fades, the old one going out on a one-beat echo. opts.dropIn (the page works it out from
  // the track pictures): the old record fades out, or the new one has no intro to blend over
  // Tempos within 3% (before, log2(1.03) against a plain ratio: 4.3%). Keys that fit (same, a step, a swap or a lift): a drop-in when the old record fades or the
  // new one starts straight on the song (opts.dropIn). Keys that don't fit: always a drop-in (owner's disco log,
  // 1 Jan 16:45-19:13: 9 of 22 short blends ran two full songs in clashing keys together, "blends could have been
  // better picked"; a drop-in never plays the two at once). Earlier (15:17-15:52) clashing-key drop-ins were 6 of
  // 12 👍, but those landed in the last seconds of the fade, so they say "(keys clash)" in the log for the votes
  // to settle it. Two records on a steady machine beat (I Feel Love, a club remix) blend like house instead
  // Nu-disco, pop, funk and soul records (radio edits mostly) the same way when both are full songs at the join
  // (opts.fullSongs: the old one sings to its end with no outro, the new one starts on the song, no beat-only intro):
  // there's nothing to blend over, so a long blend plays two songs at once (owner's log, 1 Jan 19:54, Junior Senior
  // "Move Your Feet" -> Tensnake "Coma Cat", 16 bars: "didn't blend well"; of 68 nu-disco records 38 end on the
  // full song and 40 start on it). House and the like keep their blends: their records have DJ intros and outros
  // (two steady machine beats: a 4-bar overlap, the new record's drums in 4 bars early while the old one fades, not an
  // instant switch: skills test 2 Jan 00:54, Kylie "Can't Get You Out Of My Head" -> Tensnake "Fiesta Mágica", "switched
  // too fast")
  if (opts.fullSongs && songish(A) && songish(B) && tg.gap <= 0.03 && tg.m === 1 && !(stylesOf(A).includes("disco") && stylesOf(B).includes("disco")) && steadyFor(A) && steadyFor(B) && ks.s > 0)
    return { ...base, type: "blend", bars: 4, move: "short8", rate: (fa.bpm * tg.m) / fb.bpm, ease: false, why: "two full songs on steady beats: a 4-bar overlap" };
  if (opts.fullSongs && songish(A) && songish(B) && tg.gap <= 0.03 && tg.m === 1 && !(stylesOf(A).includes("disco") && stylesOf(B).includes("disco")))
    return { ...base, type: "echo", bars: 0, drop: true, why: `two full songs, nothing to blend over: the new record drops in on the beat${ks.s === 0 ? " (keys clash)" : ""}` };
  
  // Room to blend (owner's log, 1 Jan 20:00-20:10: all 12 mixes were quick cuts, "ALL ECHO OUT SO FAR?"; both 👎
  // were into and out of Dimitri From Paris's 7-minute "Native New Yorker", a club mix with a drum intro and a
  // stripped-down ending): when the keys fit and the new record has a beat-only intro (opts.introB, 46 of 204
  // disco records) or the old one a stripped-down ending (opts.outroA), it's a blend, even if the old one fades
  // (both beats clear: Too Hot Ta Trot, 0.56, got a drum-intro blend that clashed, 1 Jan 23:06)
  // (and the old record on a steady beat: a live drummer drifts against the new record's drums, even started on its
  // kick. Skills test, 2 Jan 00:06, The Boss -> Money Money (Cube Guys remix) over its drum intro, 👎)
  const room = ks.s >= 0.6 && (opts.introB || opts.outroA) && (fa?.bpm_conf ?? 1) >= 0.9 && (fb?.bpm_conf ?? 1) >= 0.9 && steadyFor(A);
  // Disco next to soul, funk, pop or nu-disco counts too (owner's log, 1 Jan 20:29-20:52, both 👎 were such pairs:
  // Bee Gees "Tragedy" -> Stevie Wonder "Another Star", a 16-bar key-lift blend 3.04% apart; Detroit Emeralds ->
  // Dimitri's "Cosmic Girl", a loose blend of a live drummer into a club mix; all 8 drop-ins 👍). A live drummer the
  // scan called steady with a low beat confidence (Another Star, 0.82) is no machine beat
  const side = discoSide(A, B), firm = t => steadyFor(t) && (t?.f?.bpm_conf ?? 1) >= 0.9;
  // the old record's drum break, looped from memory on its real kick, with the new record coming in over it (skill 1
  // of 3, owner 1 Jan 20:57 "GO IN THAT ORDER"): when the old record has a stripped-down stretch near its end
  // (opts.breakA, 2 bars or more of bass with the song thinned out; 19 of 128 disco records) and there's no drum
  // intro on the new one to blend over instead (3 of 3 👍). Not when the keys clash (the loop still has its bass)
  // (the loop before a blend over the old record's stripped ending: that ending is what gets looped. Owner's log, 1 Jan
  // 22:51-23:09: three records with a break to loop, each time a blend won instead, two of them on "drum intros" that
  // weren't)
  if (opts.breakA && side && tg.m === 1 && tg.gap <= 0.06 && ks.s > 0 && !(room && opts.introB))
    // (16 bars, not 8: skills test 2 Jan 00:51, Hung Up -> Funkytown, "could have blended longer with the bass switch earlier")
    return { ...base, type: "blend", bars: 16, move: "loop", rate: fa.bpm / fb.bpm, ease: false,
      why: `disco: the old record's drum break looped (${opts.breakA.lb} bar${opts.breakA.lb > 1 ? "s" : ""}), the new record comes in over it${ks.s < 0.6 ? " (keys not a match)" : ""}` };
  // a DJ's 12-inch or remix on either side (Shep Pettibone, Larry Levan, Dr Packer...): a 16-bar blend, not a drop-in,
  // even on drifting beats, the bass swapped over 2 bars round bar 6 as over a loop. Not when the keys clash. (Owner's
  // set, 2 Jan 12:26-12:49: 6 of 7 👎 were drop-ins into or out of a 12-inch mix, "echo in and out of remixes 12"",
  // "should be more blends on remixes"; the 16-bar blends over a loop that hour were all 👍)
  if ((isMixName(A) || isMixName(B)) && side && tg.m === 1 && tg.gap <= 0.04 && ks.s > 0 && !room)
    return { ...base, type: "blend", bars: 16, move: "short8", keepLen: true, rate: fa.bpm / fb.bpm, ease: false,
      why: `disco: a 16-bar blend ${isMixName(A) ? "out of" : "into"} a 12-inch mix${ks.s < 0.6 ? " (keys not a match)" : ""}` };
  // (no room to blend: a drop-in, where before two drifting records got a loose 8-bar blend of two songs; tempos
  // within 4%: Tragedy -> Another Star was 3.04%)
  // (two firm beats too: they blended like house when within 2%, and those blends of two songs clashed: owner's log,
  // 1 Jan 22:13 The Wanderer -> Funkytown; 22:54 Rock With You -> Love Is Just A Breath Away, a 16-bar key lift;
  // 22:55 Love Is Just A Breath Away -> I Will Survive, drums-led; all 👎. A blend now needs room to blend)
  if (side && tg.gap <= 0.04 && tg.m === 1 && (ks.s < 0.6 || !room))
    return { ...base, type: "echo", bars: 0, drop: true, why: `disco: the new record drops in on the beat before the old one fades${ks.s === 0 ? " (keys clash)" : ks.s < 0.6 ? " (keys not a match)" : ""}` };
  // a drifting beat (live drums): a short, loose 8-bar blend (bass cut, filter) instead of a change with no
  // overlap at the very end of the record (owner, 21 Dec: "most of these were fade out at the very end").
  // The beat lock still pulls it together; if the beats really slide apart it echoes out early
  // (not over 4% apart: Sylvester -> Dimitri's Phyllis Hyman mix, 131.3 -> 123.3, "lost the beat in the blend", 1 Jan 23:15)
  if (drifts && tg.gap > 0.04) return nolap(`a drifting beat ${Math.round(tg.gap * 100)}% apart`);
  if (drifts) return { ...base, type: "blend", bars: 8, move: tg.m !== 1 ? "half8" : "short8", loose: true, rate: (fa.bpm * tg.m) / fb.bpm, ease: tg.gap > 0.04,
    why: side && room ? `disco: a short blend over ${opts.introB ? "the new record's drum intro" : "the old record's stripped-down ending"}` : "a drifting beat (live drums): a short loose blend" };
  // keys that clash (21 Dec, step 3): no longer a change with no overlap. The drums carry the mix: the old
  // record's chords and vocals (mids, then highs) go first while the new one comes in on its hats alone,
  // the basses swap halfway, and only then do the new record's mids come up, so two keys never sound together
  // (retired 2 Jan: drums-led mixes were 👍 about 1 time in 11 in the owner's logs since 31 Dec, "killed the mid range",
  // "sound clashed", and the skills test's Tensnake -> I:Cube 👎. Clashing keys get no overlap now: an echo-out or a filter
  // sweep at the end of the old record, so two keys never sound together)
  if (ks.s === 0) return nolap("the keys clash");
  // (20 Dec review: the old rules sent half of all dance pairs to 8 bars. Now a key that isn't known
  // yet is a normal blend, an energy lift keeps 16 bars, and two dance-floor records never go under 16)
  const floor = isFloor(A) && isFloor(B);
  let bars = 32, why = "a long blend";
  // (a key not known: 16 bars, not 32. Owner's log, 1 Jan: all four 32-bar blends with a key not known
  // had a complaint, two 👎 "keys clashed", "beats didn't match")
  if (ks.kind === "unknown") { bars = 16; why = [fa, fb].some(f => f?.kf === "np" || f?.steady == null) ? "key not checked by the new scan yet" : "key not known"; }
  else if (ks.s < 0.85) { bars = 16; why = "keys a little apart"; }
  if (tg.gap > 0.04) { bars = 16; why = `tempos ${Math.round(tg.gap * 100)}% apart, eased first`; }
  if (lift >= 2) { bars = Math.min(bars, 16); why = "an energy lift"; }
  if (ks.kind === "lift" || ks.kind === "diag" || tg.m !== 1) {
    bars = floor && tg.m === 1 ? 16 : 8;
    why = tg.m !== 1 ? "half/double time" : ks.kind === "lift" ? "a key lift" : "a diagonal key move";
  }
  if (opts.lowPower) bars = Math.min(bars, 8);
  const move = bars >= 16 ? "spec" : tg.m !== 1 ? "half8" : "short8";
  return { ...base, type: "blend", bars, move, rate: (fa.bpm * tg.m) / fb.bpm, ease: tg.gap > 0.04, why };
}

// ── the bass hand-over in a blend (owner, 21 Dec: let the DJ decide when to drop the bass fast and when
// to fade it slowly) ──
// in: bars (blend length), move, keyKind, lift (energy), half (half/double time),
//     dropsB: the new record's drops as shares of the blend (0-1, from its scan sections),
//     aBass(s) / bBass(s): is each record's bass playing at share s of the blend (true/false, null = not known)
// out: { at: share where the basses swap, bars: how long the swap takes (in bars), kind, why }
export function bassMove({ bars = 32, move = "spec", keyKind = "", lift = 0, half = false, dropsB = [], aBass = () => null, bBass = () => null } = {}) {
  // (owner, 22 Dec: "the bass swap on the transitions are still too fast": every swap twice as long as
  // before, and up to half the blend instead of a quarter)
  const res = (at, len, kind, why) => ({ at, bars: Math.max(0.5, Math.min(len, bars / 2)), kind, why });
  // key changes, half time and the drums-led blend: a clean swap over 2 bars
  if (move === "drums" || half || keyKind === "lift" || keyKind === "diag") return res(0.5, 1, "bar", "bass swapped on one bar (key or rhythm change)"); // (2 bars from 22 Dec: 4 good / 6 bad on 31 Dec; owner picked 1 bar again)
  // the new record has a drop inside the blend: its bass slams in on that drop, as the record was made
  const near = dropsB.filter(x => x >= 0.3 && x <= 0.85).sort((x, y) => Math.abs(x - 0.5) - Math.abs(y - 0.5));
  if (near.length) return res(near[0], 1, "drop", "bass drops in on the new record's drop");
  // a big energy lift: a fast drop on the phrase in the middle
  // (only in blends of 32 bars or more: a 16-bar energy lift gets the slow fade below. Skills test 2 Jan 00:57, I:Cube ->
  // Bingo Bango, 16 bars, bass dropped: "could have blended the swaps slower, it was going together")
  if (lift >= 2 && bars >= 32) return res(0.5, 1, "drop", "bass dropped in over a bar for the energy lift");
  // (a 16-bar energy lift: the basses swapped over 2 bars round bar 6, as over the loop: the 8-bar slow fade came in
  // "a bit late, worse" (skills test 2 Jan 11:33, I:Cube -> Bingo Bango); the loop mix's swap there was "great")
  if (lift >= 2) return res(6 / Math.max(bars, 8), 2, "bar", "bass swapped over 2 bars round bar 6 for the energy lift");
  const at = s => [s - 0.05, s, s + 0.05].map(aBass), bt = s => [s - 0.05, s, s + 0.05].map(bBass);
  // "on" / "off" round a point: 2 of the 3 looks agree (one dip, a drum fill, doesn't count; owner's log,
  // 31 Dec: Make It Mine V2.5 got a "late" hand-over from one quiet moment though its bass was rolling)
  const on2 = v => v.filter(x => x === true).length >= 2, off2 = v => v.filter(x => x === false).length >= 2;
  // the old record's bass has already gone (a breakdown or a bass-less outro): the new bass just comes in
  if (off2(at(0.5))) return res(0.5, 2, "gone", "the old record's bass had already stopped");
  // both records rolling on a steady bassline: the classic long, slow bass fade
  // (in a blend of 32 bars or more, round bar 20 instead of 16: owner's log, 31 Dec, two 👍 32-bar slow fades:
  // "bass dropped off too early", "transition was a little fast, as it was mixing perfect")
  if (on2(at(0.5)) && on2(bt(0.5))) return bars >= 32 && on2(at(0.625)) ? res(0.625, 8, "slow", "a slow bass fade over 8 bars round bar 20 (both basslines rolling)")
    : res(0.5, 8, "slow", "a slow bass fade over 8 bars (both basslines rolling)");
  // the new record's bass isn't rolling in the middle of the blend (a thin intro): the old record keeps its
  // bass until the new one's comes in, then a 2-bar swap; if it never does inside the blend, at the very end
  // (owner's log, 30 Dec: all 4 "even" swaps 👎, "the beat fades out"; the slow fades 👍)
  if (off2(bt(0.5))) {
    for (let s = 0.55; s <= 0.9 + 1e-9; s += 0.05) if (on2(bt(s))) return res(+s.toFixed(2), 2, "late", "the old record kept its bass until the new one's came in");
    return res(0.92, 1, "late", "the old record kept its bass to the end: the new one's wasn't in yet");
  }
  return res(0.5, 4, "even", "bass faded over 4 bars");
}

// ── a Riser before the drop (owner said go, 21 Dec) ──
// A noise sweep that builds over the bars before the bass drops in, like djay's Riser. Only when the bass
// move is a "drop" (the new record's drop, or a big energy lift), never two mixes running, and only when
// there's room: 8 bars in a blend of 32 or more, 4 in 16. Out: { from, to } as shares of the blend, or null.
export function riserFor({ bars = 0, bass = null, last = false } = {}) {
  if (last || !bass || bass.kind !== "drop" || bars < 16) return null;
  const rb = bars >= 32 ? 8 : 4, from = bass.at - rb / bars;
  if (from < 0.1) return null;
  return { from, to: bass.at, bars: rb };
}

// ── outro loops (owner said go, 21 Dec) ──
// When the old record's outro is too short for the blend, loop its last clean bars instead of cutting the
// blend short: 8 bars (4 if that's all that fits), ending on the last whole bar before the record ends,
// and only where the music is still at full strength (level(s0, s1) = how loud that stretch is compared
// with the body of the record, 0-1, or null if not known). At most 16 bars of looping.
// in: first (first downbeat, s), barA (bar, s), start (blend start, s), bars, end (record end, s)
// out: { a, b, over } (loop from a to b in seconds; over = seconds of the blend past the record's end), or null
export function outroLoop({ first = 0, barA = 0, start = 0, bars = 0, end = 0, level = () => null } = {}) {
  if (!barA || !bars || !end) return null;
  const over = start + bars * barA - end;
  if (over <= 0 || over > 16 * barA) return null;
  const lastBar = Math.floor((end - first) / barA - 1e-6), b0 = first + lastBar * barA;
  for (const len of [8, 4]) {
    for (let back = 0; back <= 16; back += len) {
      const b = b0 - back * barA, a = b - len * barA;
      if (a < start - 1e-6) break;
      const lv = level(a, b);
      if (lv != null && lv < 0.7) continue;
      // the blend must still run past where the loop ends (otherwise no loop is needed from here)
      return { a, b, len, over: start + bars * barA - b };
    }
  }
  return null;
}

// ── the drum-break loop (disco skill 1 of 3, owner 1 Jan 20:57) ──
// Where in the old record to loop: its last stripped-down stretch (bass at 60%+ of the record's body, mids under
// 75%: the song thinned out to drums and bass) of 2 bars or more, from bar `from` on and ending by bar `to`.
// L, M: each bar's bass and mids against the body (1 = the body's level). Of it, the last 2·lb bars are used: lb
// bars are heard and kept, lb more play on while the loop is made, and the loop starts where the stretch ends.
// Returns { k (first kept bar), lb (loop bars: 2 for a stretch of 4+, else 1), run, at (bar the loop starts) } or null
export function loopSpot({ L = [], M = [], from = 0, to = L.length } = {}) {
  let best = null, s = -1;
  to = Math.min(to, L.length);
  for (let b = Math.max(0, from); b <= to; b++) {
    const ok = b < to && L[b] >= 0.6 && M[b] < 0.75;
    if (ok && s < 0) s = b;
    if (!ok && s >= 0) { const run = b - s; if (run >= 2) { const lb = run >= 4 ? 2 : 1; best = { k: b - 2 * lb, lb, run, at: b }; } s = -1; }
  }
  return best;
}
// Kick drums in a stretch of sound (mono samples x at rate sr): where each kick starts, in samples. Under 120 Hz
// (two one-pole filters), a 1 ms envelope, rises over 5 ms steps; a kick is the biggest rise within `gap` seconds
// either side and at least 30% of the stretch's big rises; it starts where the envelope first passes half its peak.
export function kickOnsets(x, sr, gap = 0.25) {
  const n = x.length, a = Math.exp(-2 * Math.PI * 120 / sr), r = Math.exp(-1 / (0.001 * sr));
  const env = new Float32Array(n);
  let y1 = 0, y2 = 0, e = 0;
  for (let i = 0; i < n; i++) { y1 = a * y1 + (1 - a) * x[i]; y2 = a * y2 + (1 - a) * y1; const v = Math.abs(y2); e = v > e ? v : r * e + (1 - r) * v; env[i] = e; }
  const hop = Math.max(1, Math.round(sr * 0.005)), H = Math.floor(n / hop), E = new Float32Array(H), O = new Float32Array(H);
  for (let h = 0; h < H; h++) { let m = 0; for (let i = h * hop; i < (h + 1) * hop; i++) m = Math.max(m, env[i]); E[h] = m; }
  for (let h = 1; h < H; h++) O[h] = Math.max(0, E[h] - E[h - 1]) + (h > 1 ? Math.max(0, E[h - 1] - E[h - 2]) : 0);
  const sorted = [...O].sort((p, q) => p - q), big = sorted[Math.floor(H * 0.99)] || 0;
  if (!(big > 0)) return [];
  const w = Math.max(1, Math.round(gap / 0.005)), out = [];
  for (let h = 1; h < H; h++) {
    if (O[h] < big * 0.3) continue;
    let top = true;
    for (let j = Math.max(0, h - w); j <= Math.min(H - 1, h + w) && top; j++) if (O[j] > O[h] || (O[j] === O[h] && j < h)) top = false;
    if (!top) continue;
    const i0 = Math.max(0, (h - 3) * hop), i1 = Math.min(n, (h + 8) * hop);
    let pk = 0; for (let i = i0; i < i1; i++) pk = Math.max(pk, env[i]);
    let on = i0; while (on < i1 && env[on] < pk * 0.5) on++;
    out.push(on);
  }
  return out;
}
// How long the record really takes to repeat itself, near `approx` samples (within `span`): the lag at which its kick
// band's rises (1 ms steps, under 150 Hz) match up best with themselves, refined between steps. A live drummer's single
// kicks wander by up to 40 ms (Donna Summer "Oh Billy, Please", bars 76-80: one bar 2.03-2.08 s from kick to kick,
// and in its stripped-down bars the first kick drops out), but the bar as a whole repeats within about 10 ms.
// Returns { len (samples), match (0-1) } or null
export function repeatLen(x, sr, approx, span = 0.05) {
  const hop = Math.max(1, Math.round(sr / 1000)), a = Math.exp(-2 * Math.PI * 150 / sr), H = Math.floor(x.length / hop);
  const rms = new Float32Array(H), o = new Float32Array(H);
  let y1 = 0, y2 = 0;
  for (let h = 0; h < H; h++) { let m = 0; for (let i = h * hop; i < (h + 1) * hop; i++) { y1 = a * y1 + (1 - a) * x[i]; y2 = a * y2 + (1 - a) * y1; m += y2 * y2; } rms[h] = Math.sqrt(m / hop); }
  for (let h = 1; h < H; h++) o[h] = Math.max(0, rms[h] - rms[h - 1]);
  const l0 = Math.max(1, Math.round(approx / hop * (1 - span))), l1 = Math.round(approx / hop * (1 + span));
  if (l1 >= H - 50) return null;
  const v = [];
  for (let L = l0; L <= l1; L++) { let s = 0, e1 = 0, e2 = 0; for (let i = 0; i + L < H; i++) { s += o[i] * o[i + L]; e1 += o[i] * o[i]; e2 += o[i + L] * o[i + L]; } v.push(s / Math.sqrt(e1 * e2 + 1e-20)); }
  let bi = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[bi]) bi = i;
  const d = bi > 0 && bi < v.length - 1 ? (v[bi - 1] - v[bi + 1]) / (2 * (v[bi - 1] - 2 * v[bi] + v[bi + 1]) || 1) : 0;
  return { len: (l0 + bi + Math.max(-0.5, Math.min(0.5, d))) * hop, match: v[bi] };
}
// The loop's two ends on real kicks: the kick nearest `ta` (within half a beat: late in a live record the scan's
// grid can be 175 ms off, and the page's own delay adds its guess) and the one nearest
// `ta + len` (within a quarter of a beat), both in samples; null unless both are found and the length is within 5%
// of the grid's (a drummer running 5% off the scan over a bar or two means the kicks found aren't the ones meant)
export function loopEnds(onsets, ta, len, beat) {
  const near = (t, tol) => { let b = null; for (const o of onsets) if (Math.abs(o - t) <= tol && (b == null || Math.abs(o - t) < Math.abs(b - t))) b = o; return b; };
  const a = near(ta, beat / 2); if (a == null) return null;
  const b = near(a + len, beat / 4); if (b == null || b <= a) return null;
  return Math.abs((b - a) / len - 1) <= 0.05 ? { a, b } : null;
}

// ── leaving a record early (owner picked "Mix mid-track where it suits", 21 Dec) ──
// Where to leave the old record before its outro, like a DJ cutting a long club mix down:
//   mode   "full" never; "club" only long dance records (over 5:30), about two thirds in;
//          "radio" any steady record over 3:30, as soon as it has done its job (about 2:30 in)
// Only ever at the end of a 16-bar phrase, after the record's first drop has played through (16 bars on),
// never in the 8 bars before a drop (a build), only where its bassline is going (so a bass hand-over
// works; bassOn(secs) -> true/false/null), with room for the blend before the natural mix point.
//   first, barA: the grid; n: bars in the record; drops: bars where drops start; from: earliest time (s);
//   natural: the bar the DJ would mix out at otherwise; bars: the blend's length
// Returns { k, why } or null (stay with the natural point).
export const EXIT_MIN = { club: 180, radio: 140 };
export function exitPoint({ mode, first, barA, n, drops = [], from = 0, natural, bars, secs, bassOn = () => null }) {
  if (mode !== "club" && mode !== "radio") return null;
  if (!barA || !n || natural == null) return null;
  if (mode === "club" && secs < 330) return null;
  if (mode === "radio" && secs < 210) return null;
  const at = k => first + k * barA;
  // the record must have shown what it has: its first drop and 16 bars of it
  const d0 = drops.length ? Math.min(...drops) : null;
  const minK = Math.max(Math.ceil((EXIT_MIN[mode] - first) / barA), d0 != null ? d0 + 16 : 0);
  // where it would ideally go: club about two thirds of the way, radio as early as allowed
  const want = mode === "club" ? Math.round(n * 0.62) : minK;
  const ok = [];
  for (let k = Math.ceil(minK / 16) * 16; k + bars <= natural - 16; k += 16) {
    if (at(k) < from) continue;
    if (drops.some(d => d > k && d - k <= 8 + bars)) continue;               // a build or drop just ahead
    const b = [0.25, 0.5, 0.75].map(f => bassOn(at(k) - f * 8 * barA)).filter(v => v != null);
    if (b.length && b.filter(Boolean).length < 2) continue;                 // a breakdown, no bass to hand over
    ok.push(k);
  }
  if (!ok.length) return null;
  const k = ok.reduce((x, y) => Math.abs(y - want) < Math.abs(x - want) ? y : x);
  return { k, why: mode === "club" ? "leaving this long mix early (Club)" : "leaving early (Radio)" };
}

// ── the picker ──
// score = 0.35 K + 0.25 T + 0.25 E + 0.15 S  (K key score, T 1 - tempo gap / 8%, E 1 - energy distance / 2,
// S style: 1 same, 0.7 neighbour, 0.3 bridge needed). Hard rules first: no song twice in 3 hours, no artist
// twice in 30 minutes, no style the listener turned off, no song the owner marked skip, measured songs only.
// When nothing passes, the rules relax in order: style, then energy, then key; repeats never below 1 hour.
export const W = { K: 0.35, T: 0.25, E: 0.25, S: 0.15 };
export function parts(prev, c, ctx) {
  const ks = keyScore(prev?.f, c.f);
  const half = halfStyle(prev) && halfStyle(c);
  // the gap counts from the record it's mixed out of as well as from where the set is heading, whichever is
  // further (owner's log, 30 Dec 19:02-19:04: 124 -> 130 -> 120.5 -> 131.4, each close to the set's tempo
  // but 8% from the record before)
  const tgT = tempoGap(ctx.tempo || prev?.f?.bpm, c.f?.bpm, half), tgP = prev?.f?.bpm ? tempoGap(prev.f.bpm, c.f?.bpm, half) : tgT;
  const tg = tgP.gap > tgT.gap ? tgP : tgT;
  const T = Math.max(0, 1 - tg.gap / 0.08);
  const E = Math.max(0, 1 - Math.abs(energyOf(c) - ctx.energy) / 2);
  const S = prev ? styleRel(stylesOf(prev), stylesOf(c)) : ctx.seedStyles?.length ? styleRel(ctx.seedStyles, stylesOf(c)) : 1;
  // the set's home style (where the mix started): every song must suit it too, so the mix can't drift
  // away one neighbour at a time (owner, 20 Dec: Daft Punk -> A-ha -> David Holmes -> Eric Clapton)
  const Hm = ctx.home?.length ? styleRel(ctx.home, stylesOf(c)) : 1;
  // the same kind of beat: machine-steady with machine-steady, live drums with live drums (owner's log,
  // 22 Dec: most 👎 were a steady house record meeting a live-drummed funk or rock one, or back)
  const B = !prev?.f?.bpm || steadyFor(prev) === steadyFor(c) ? 1 : 0;
  return { K: ks.s, T, E, S, H: Hm, B, gap: tg.gap, gp: tgP.gap, de: Math.abs(energyOf(c) - ctx.energy) };
}
// how much the listener's lessons count against the rules (a liked pairing is worth about a key step)
export const W_LEARN = 0.3;
export const total = p => W.K * p.K + W.T * p.T + W.E * p.E + W.S * p.S;

// a small seeded random (same seed, same set)
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Pick the next song.
// ctx: { at (ms, when it will start), energy (target), tempo (set tempo), played: [{k, a, at}] (songs and
//        artists with start times, newest last), off: Set of styles the listener turned off,
//        lastJump (ms), rand, untagged: "guess" | "play" | "skip", songKey, artistKey, seedStyles }
// Returns { c, p, score, tier, bridge } or null.
const H = 3600e3;
export const MIN_SECS = 120;
// nothing over 15 minutes: extended mixes fit, whole live sets and DJ mixes (an 87-minute Daft Punk live
// track, 21 Dec) don't
export const MAX_SECS = 15 * 60;
// The beat first (owner, 30 Dec: "energy going up and down, album tracks that aren't for dancing, and the
// beat dropping off. the beat is everything"). From the track picture the function sends f.bg, the
// longest stretch without bass as a % of the song, and f.bc, the share with it. In his 367 voted mixes,
// pairs where a record lost its bass for over a fifth of its length were 27% good (53% when the beat ran
// through); a record whose beat drops out for more than BEAT_GAP_MAX only comes when nothing else fits,
// and within a tier records with the beat on through BEAT_ON_MIN of the song come first.
export const BEAT_GAP_MAX = 15, BEAT_ON_MIN = 75;
// energy (1-10) from one record to the next: at most this far apart before the loosest tiers
export const ENERGY_STEP = 2;
// (the first three tiers keep it to 1: owner's log, 31 Dec, "change of mood from soft to hard", "mood change
// again", "change of energy too much" on steps of 2)
// album tracks that aren't for dancing: interludes, intros, skits, outros, reprises (the owner's log,
// 29-30 Dec: "Mj Fm Interlude" picked 5 times, 👎 every time)
export const NOT_FOR_DANCING = /\b(interlude|intro|introduction|skit|outro|reprise|segue|prelude)\b/i;
// The energy step between two records. e10 counts loudness for 40%, so a quietly mastered copy reads
// as low energy (owner's log, 31 Dec 22:13: "Kiss Da Funk", -19.9 LUFS, e10 2 against 8-10 for most house,
// so after it only a handful of records passed and the DJ fell through to "Oh Yeah" at 137 BPM). The decks
// turn quiet records up now (autoGain), so the step also asks the punch-and-brightness energy (loudness a
// quarter of it): the smaller of the two counts.
const e10Of = f => f?.energy != null ? 1 + Math.round(9 * f.energy / 100) : null;
export function energyStep(a, b) {
  const d = Math.abs(energyOf(a) - energyOf(b)), ea = e10Of(a?.f), eb = e10Of(b?.f);
  return ea != null && eb != null ? Math.min(d, Math.abs(ea - eb)) : d;
}
const thinBeat = c => c?.f?.bg != null && c.f.bg > BEAT_GAP_MAX;
const beatOn = c => c?.f?.bc == null || c.f.bc >= BEAT_ON_MIN;
// a set with a speed range (Pick for me): records from outside it, 2% either side, only in the last two tiers
// (owner's log, 31 Dec 22:13: tier 5 let "Oh Yeah" in at 137 BPM in a House set, 118-128)
// (half or double time counts for half-time styles)
export function inBounds(c, b) {
  if (!b) return true;
  const ok = x => x >= b[0] * 0.98 && x <= b[1] * 1.02, bpm = c?.f?.bpm;
  return !bpm || ok(bpm) || (halfStyle(c) && (ok(bpm * 2) || ok(bpm / 2)));
}
export function pick(prev, cands, ctx) {
  const now = ctx.at ?? Date.now();
  // (the same tune under another record's side and a "_repack" tag counts as the same song: owner's disco log,
  // 1 Jan 12:30-12:39, four "Cosmic Girl" mixes by Dimitri From Paris, h1/h2/g1/g2-..._repack, in 9 minutes)
  // (and a version word left at the end of the title, "You Make Me Feel (Mighty Real) 2007 Remix": owner's disco set,
  // 2 Jan 15:14-15:27, three Sylvester "You Make Me Feel"s in 13 minutes, one spelled "Feal")
  const tune = k => String(k).replace(/\|[a-h][1-9](?=[a-z])/, "|").replace(/repack$/, "").replace(/(\d{2,4})?(remix|mix|edit|version|extended|remastered|remaster|radio|single)+$/, "");
  // one letter apart in a title of 8 or more (a misspelt tag)
  const near1 = (p, q) => {
    if (p === q) return true;
    if (Math.min(p.length, q.length) < 8 || Math.abs(p.length - q.length) > 1) return false;
    let i = 0; while (i < p.length && p[i] === q[i]) i++;
    return p.slice(i + 1) === q.slice(i + 1) || p.slice(i + 1) === q.slice(i) || p.slice(i) === q.slice(i + 1);
  };
  // (and the same title by the same artist under a longer credit: "Donna Summer feat. Brooklyn Dreams" and
  // "Donna Summer", both "Heaven Knows", back to back in the owner's disco log, 1 Jan 15:43-15:45)
  const heard = ctx.played.filter(x => now - x.at < 3 * H).map(x => { const t = tune(x.k), i = t.indexOf("|"); return { at: x.at, k: x.k, t, ar: t.slice(0, i), ti: t.slice(i + 1), a: x.a }; });
  const songMemo = new Map();
  const recentSong = (k, win) => {
    const id = k + "@" + win; if (songMemo.has(id)) return songMemo.get(id);
    const t = tune(k), i = t.indexOf("|"), ar = t.slice(0, i), ti = t.slice(i + 1);
    const r = heard.some(x => now - x.at < win && (x.k === k || x.t === t || (!!ti && near1(x.ti, ti) && !!ar && !!x.ar && (x.ar.startsWith(ar) || ar.startsWith(x.ar)))));
    songMemo.set(id, r); return r;
  };
  const recentArtist = (a, win) => a && ctx.played.some(x => x.a === a && now - x.at < win);
  // how many of the artist's records in the last half hour (collaborations counted with the main artist)
  const half = heard.filter(x => now - x.at < 30 * 60e3 && x.a), countMemo = new Map();
  const artistCount = a => { if (!a) return 0; if (!countMemo.has(a)) countMemo.set(a, half.filter(x => x.a === a || x.a.startsWith(a) || a.startsWith(x.a)).length); return countMemo.get(a); };
  const off = ctx.off || new Set();
  // a big jump (tempos over 15% apart, unrelated styles) only when nothing closer is left (owner, 22 Dec:
  // Leftfield 100 -> Hot Chip 127 BPM as the first mix, BAD); it used to be allowed once in 20 minutes
  const pool = [];
  for (const c of cands) {
    if (!c?.f?.bpm || c.f.skip) continue;
    if ((c.secs || 0) > MAX_SECS) continue;
    // the same record under another spelling (owner's log, 22 Dec: "Veridis Quo" straight into "VERDIS QUO"):
    // same artist, same length and tempo as the one before
    if (prev?.f?.bpm && ctx.artistKey(c) === ctx.artistKey(prev) && Math.abs((c.secs || 0) - (prev.secs || 0)) < 3 && Math.abs(c.f.bpm - prev.f.bpm) < 1.5) continue;
    // interludes and skits (under 2 minutes) only when nothing else is left (owner, 20 Dec)
    const short = (c.secs || c.f.len || 999) < MIN_SECS || NOT_FOR_DANCING.test(c.name || "");
    const st = stylesOf(c);
    if (!st.length && ctx.untagged === "skip") continue;
    // styles left out on the Styles list: a song with no known style can't show it's in one that's on
    if (!st.length && off.size) continue;
    if (st.length && st.every(s => off.has(s))) continue;
    const p = parts(prev, c, ctx);
    // what the listener taught the DJ (learn.js): -1 … 1 for this record after the last one
    p.L = ctx.learn ? Math.max(-1, Math.min(1, ctx.learn(prev, c) || 0)) : 0;
    p.pe = prev ? energyStep(prev, c) : 0;
    // a soft live-drum record (ballads and album tracks by disco and funk artists: energy 40-45 against 55-68 for
    // the records that worked; owner's disco log, 1 Jan 12:13-12:47, "all the thumbs down were bad song picks":
    // At Last I Am Free, Don't Wanna Live Inside Myself, Lion in Winter, Dearest). Not for machine-made records:
    // quiet house records as low as 37 were 👍
    // (and a quiet record at the bottom of the library's energy: owner's disco log, 1 Jan 23:11, Chic "Will You Cry",
    // -19 LUFS, energy rank 1 of 10, "too slow for the tempo it was going")
    const soft = (!steadyFor(c) && c.f?.energy != null && c.f.energy < 48) || (c.f?.lufs != null && c.f.lufs < -18 && (c.f?.e10 ?? 5) <= 2);
    // a beat the scan could hardly find (Donna Summer "Sisters Dialogue", 0.38: "bad pick"; Commodores "Too Hot Ta
    // Trot", 0.56, a blend that clashed): only in the last two tiers
    const unclear = (c.f?.bpm_conf ?? 1) < 0.6;
    pool.push({ c, p, score: total(p) + W_LEARN * p.L + (ctx.rand ? ctx.rand() * 0.004 : 0), k: ctx.songKey(c), a: ctx.artistKey(c), tagged: st.length > 0, short, soft, unclear, thin: thinBeat(c), inB: inBounds(c, ctx.bounds) });
  }
  const big = x => x.p.gap > 0.15 || x.p.S === 0;
  // tiers: [song window, artist rule, least style match, energy rule, key rule, untagged allowed].
  // The style is kept longest (owner, 20 Dec): a looser key goes first, then energy, then the artist
  // rule; only then a related style (a bridge is found below), and last of all anything at all.
  // Tiers 0-4 also keep the tempo within 8% (half/double time where the styles allow it; owner's log,
  // 22 Dec: a 12% jump was 👎), tier 5 within 15%; tiers 0-2 the same kind of beat (steady or live
  // drums); songs under 2 minutes and big jumps only in the last two tiers.
  const tiers = [
    [3 * H, true, 0.7, true, true, false, 0.08],
    [3 * H, true, 0.7, true, false, false, 0.08],
    [3 * H, true, 0.7, false, false, false, 0.08],
    [3 * H, false, 0.7, false, false, false, 0.08],
    [3 * H, true, 0.3, false, false, false, 0.08],
    [3 * H, false, 0.3, false, false, false, 0.15],
    [3 * H, false, 0, false, false, true, 9],
    [1 * H, false, 0, false, false, true, 9],
  ];
  // First pass: the first four tiers with the tempo held within 4% (about 5 BPM) of the set and the record
  // before; only if none of them has anything does the full list run (owner's log, 1 Jan 02:18-02:30: 120 ->
  // 127.5, 122 -> 128, 121.9 -> 128.9, all at the first tier, when the tier had nothing nearer; pairs more than
  // 3 BPM apart 7 of 14 👎; "if he had more scope to run the same tempo for longer the mixes could improve")
  // (an artist already heard twice in the last half hour waits for the loosest tiers: owner's disco log, 1 Jan
  // 15:17-15:45, 11 of 23 mixes brought in a Donna Summer record, most at pick 2-3 where the 30-minute artist
  // rule is already off. And a building set doesn't run ahead of its tempo: at most 2% over the set's tempo or
  // 1% over the record before, so it climbs over the set, not in half an hour: 114 -> 131 by 15:43)
  // A disco set builds (owner's disco log, 1 Jan 13:06-13:31: "the tempo is going up/down too much for disco,
  // should start slow and keep building"; all three 👎 mixes went down in tempo, none of the 8 voted mixes that
  // went up was 👎). In a set whose home style builds, the first four tiers look first at records no more
  // than 1.5% under the record before; a record that eases back comes only when nothing else fits. House
  // sets are left as they were.
  const build = !!prev?.f?.bpm && (ctx.home || []).some(s => BUILD_STYLES.has(s));
  // Disco and nu-disco sets (owner, 2 Jan 01:02: "the track choice makes the mix"; both skills tests: mixes with keys
  // that clash 2 of 10 👍, the no-overlap changes from 4-7% tempo gaps 0 of 6): within 3% with keys that don't clash
  // first, then 4%, then 6%, still with keys that don't clash; keys that clash only at the last two tiers. 200 simulated
  // 30-record disco-only sets widened past 3% a median 4 times; with nu-disco on too, 0. House sets as they were.
  // A pass: [tempo cap (null: the tier's own), keys ("all": tiers 0-5 too, true: as tight), up only, last tier]
  const songSet = (ctx.home || []).some(s => s === "disco" || s === "nu-disco");
  const passes = songSet
    ? [...(build ? [[0.03, true, true, 3]] : []), [0.03, true, false, 3], ...(build ? [[0.04, "all", true, 5]] : []), [0.04, "all", false, 5], [0.06, "all", false, 5], [null, "all", false, 99]]
    : build ? [[0.04, true, true, 3], [null, false, true, 3], [0.04, true, false, 3], [null, false, false, 99]] : [[0.04, true, false, 3], [null, false, false, 99]];
  for (const [cap, keys, upOnly, maxTi] of passes) for (let ti = 0; ti < tiers.length; ti++) {
    if (ti > maxTi) break;
    const [win, artistRule, styleMin, energyRule, keyRule0, untaggedOk, gapMax0] = tiers[ti], last = ti >= tiers.length - 2;
    // (and no clashing keys in that pass: drums-led mixes for clashing keys were 4 of 5 👎 the same night)
    const gapMax = cap != null ? Math.min(gapMax0, cap) : gapMax0, keyRule = keyRule0 || keys === true || (keys === "all" && !last);
    const ok = pool.filter(x => !recentSong(x.k, win) && (!artistRule || !recentArtist(x.a, 30 * 60e3))
      && x.p.S >= styleMin && x.p.H >= styleMin && x.p.gap <= gapMax && (ti >= 3 || x.p.B) && (last || !x.short) && (last || !x.thin) && (last || x.p.pe <= (ti <= 2 ? 1 : ENERGY_STEP))
      && (last || x.inB) && (last || !x.soft) && (last || !x.unclear) && (last || !prev || x.a !== ctx.artistKey(prev)) && (last || artistCount(x.a) < 2)
      && (!upOnly || (x.c.f.bpm >= prev.f.bpm * 0.985 && x.c.f.bpm <= Math.max((ctx.tempo || 0) * 1.02, prev.f.bpm * 1.01))) && (!energyRule || x.p.de <= 1) && (!keyRule || x.p.K > 0)
      && (untaggedOk || x.tagged || ctx.untagged === "play") && (!big(x) || last)
      // a pairing you clearly didn't like waits until only the loosest tiers are left
      && (ti >= 4 || x.p.L > -0.6));
    if (!ok.length) continue;
    // within a tier, songs within 6% of the tempo come first (owner's logs, 22 Dec: pairs 7-9% apart were
    // 👎 even eased, 5-6% were 👍); 6-8% only when the tier has nothing closer
    // Before that: within 2.5% (about 3 BPM) of the record before, with keys that fit (same, a step, a swap or
    // a lift). Owner's log, 1 Jan 00:20-01:43: pairs more than 3 BPM apart 7 of 14 👎, closer ones 4 of 29;
    // mixes for clashing keys (drums-led) 4 of 5 👎; "if he had more scope to run the same tempo for longer
    // the mixes could improve". Order: close + keys fit, close + keys not clashing (a key not known or a
    // diagonal move), near + keys fit, near + not clashing, near, the rest.
    const fits = x => x.p.K >= 0.6, noClash = x => x.p.K > 0, close = x => (x.p.gp ?? x.p.gap) <= 0.025;
    const near = ok.filter(x => x.p.gap <= 0.06), cl = ok.filter(close);
    const pick1 = [cl.filter(fits), cl.filter(noClash), near.filter(fits), near.filter(noClash), near].find(l => l.length);
    // and of those, records with the beat on all the way through
    const pool1 = pick1 || ok, strong = pool1.filter(x => beatOn(x.c));
    // (a disco set: 12-inch mixes and remixes next to each other, originals next to originals, when there's the
    // choice. Owner, 2 Jan 12:53: 70s remixes "work well at the right time with other remixes and classic disco")
    const pool2 = strong.length ? strong : pool1, twin = songSet && prev ? pool2.filter(x => isMixName(x.c) === isMixName(prev)) : [];
    let best = (twin.length ? twin : pool2).reduce((b, x) => x.score > b.score ? x : b);
    // two styles that aren't neighbours: a bridge first (a song that neighbours both), if there is one
    let bridge = false;
    if (prev && best.p.S < 0.7) {
      const target = stylesOf(best.c);
      const br = ok.filter(x => x !== best && x.p.S >= 0.7 && styleRel(stylesOf(x.c), target) >= 0.7);
      if (br.length) { best = br.reduce((b, x) => x.score > b.score ? x : b); bridge = true; }
    }
    return { ...best, tier: ti, bridge, jump: big(best) };
  }
  return null;
}
