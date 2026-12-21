// The Auto DJ learns from the listener (owner, 21 Dec: "Learn from me first").
// Lessons come from three places:
//   mix   – a mix you did by hand on the decks: where you left the old record, where the new one came in,
//           how long the two played together, and whether you cut the new record's bass on the way in
//   vote  – a 👍 or 👎 on a mix in Set & log
//   skip  – a record skipped soon after it came on (the pairing didn't work), or skipped during the mix
// From them the DJ gets
//   pair(a, b)   how much you like b after a, -1 … 1 (also from the same two artists, at half weight)
//   song(b)      how often b gets skipped, -1 … 0
//   points(t)    where you like to mix this record out and bring it in (seconds), from your hand mixes
//   style()      your usual blend length in bars and how often you swap the bass by hand
// Pure functions over a list of lessons, so the tests can run them without a page.

// a lesson: { t: "mix"|"vote"|"skip", at: ms, a: songKey, b: songKey, aa: artistKey, ba: artistKey,
//             out?: s (on a), in?: s (on b), bars?: n, secs?: s, bass?: bool, v?: +1|-1, after?: s }
const DAY = 86400e3;
// an old lesson counts less: half after 90 days
const age = (now, at) => Math.pow(0.5, Math.max(0, now - at) / (90 * DAY));
const clamp = (x, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));
const median = xs => { if (!xs.length) return null; const s = [...xs].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// what each kind of lesson is worth for a pairing
const WORTH = { mix: 0.6, good: 0.8, bad: -1, skip: -0.7, skipMix: -0.9 };

export function makeLearner(lessons = [], now = () => Date.now()) {
  let L = lessons.slice();
  let idx = null;
  function build() {
    const t = now();
    const pair = new Map(), art = new Map(), song = new Map(), out = new Map(), inn = new Map();
    const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
    const bars = [], bass = [];
    for (const x of L) {
      const w = age(t, x.at || t);
      let v = 0;
      if (x.t === "mix") {
        v = WORTH.mix;
        if (x.out != null) (out.get(x.a) || out.set(x.a, []).get(x.a)).push(x.out);
        if (x.in != null) (inn.get(x.b) || inn.set(x.b, []).get(x.b)).push(x.in);
        if (x.bars) bars.push(x.bars);
        if (x.bass != null) bass.push(x.bass ? 1 : 0);
      } else if (x.t === "vote") v = x.v > 0 ? WORTH.good : x.v < 0 ? WORTH.bad : 0;
      else if (x.t === "skip") { v = x.during ? WORTH.skipMix : WORTH.skip; add(song, x.b, -0.35 * w); }
      if (!v || !x.a || !x.b) continue;
      add(pair, `${x.a}>${x.b}`, v * w);
      if (x.aa && x.ba) add(art, `${x.aa}>${x.ba}`, v * w);
    }
    idx = { pair, art, song, out, inn, bars, bass };
  }
  const I = () => { if (!idx) build(); return idx; };
  return {
    // (a lesson with the same lid replaces the old one: a vote changed from 👍 to 👎)
    add(x) { if (x.lid) L = L.filter(y => y.lid !== x.lid); L.push({ at: now(), ...x }); idx = null; },
    set(list) { L = list.slice(); idx = null; },
    get lessons() { return L; },
    // how much you like song b after song a (keys), -1 … 1; the two artists count at half weight
    pair(a, b, aa, ba) {
      const i = I();
      // (the artists' score holds this pair's lessons too: only the rest of it counts, at half weight)
      const p = i.pair.get(`${a}>${b}`) || 0, r = aa && ba ? (i.art.get(`${aa}>${ba}`) || 0) - p : 0;
      return clamp(Math.tanh(p) + 0.5 * Math.tanh(r));
    },
    // how often a record gets skipped, -1 … 0
    song(b) { return clamp(Math.tanh(I().song.get(b) || 0), -1, 0); },
    // your mix points for a record (seconds; null when you've never mixed it by hand)
    points(k) { const i = I(); return { out: median(i.out.get(k) || []), in: median(i.inn.get(k) || []) }; },
    // your usual blend: length in bars (null until 3 hand mixes) and how often you swap the bass by hand
    style() { const i = I(); return { n: i.bars.length, bars: i.bars.length >= 3 ? median(i.bars) : null, bass: i.bass.length >= 3 ? i.bass.reduce((s, v) => s + v, 0) / i.bass.length : null }; },
    // a short summary for the "What the DJ learned" panel
    summary() {
      const i = I(), c = k => L.filter(x => x.t === k).length;
      const top = [...i.pair.entries()].sort((x, y) => y[1] - x[1]);
      return { mixes: c("mix"), votes: c("vote"), skips: c("skip"), liked: top.filter(x => x[1] > 0).slice(0, 5), disliked: top.filter(x => x[1] < 0).reverse().slice(0, 5), style: this.style() };
    },
  };
}

// the nearest phrase length (8, 16 or 32 bars) to your usual blend
export const phraseOf = bars => bars == null ? null : bars < 12 ? 8 : bars < 24 ? 16 : 32;

// Watch the decks for a hand mix. Feed it each frame (or every few hundred ms) with what both decks are
// doing; it calls done(lesson) when one record has handed over to the other.
//   s: [{ k, ak, pos, on (playing and audible: weight > 0.05), lo (bass knob dB), bar (s) }, …]
export function makeWatcher(done) {
  let mix = null;   // { a: deck index of the old record, b, start, outPos, inPos, bassCut }
  return {
    tick(s, t) {
      const both = s[0].on && s[1].on && s[0].k && s[1].k && s[0].k !== s[1].k;
      if (both && !mix) {
        // the newer record is the one that came in last: the one further from its end is not enough to
        // tell, so take the one nearer its start
        const b = s[0].pos <= s[1].pos ? 0 : 1, a = 1 - b;
        mix = { a, b, start: t, ka: s[a].k, kb: s[b].k, aa: s[a].ak, ba: s[b].ak, outPos: s[a].pos, inPos: s[b].pos, bassCut: s[b].lo <= -12, bar: s[a].bar || 2 };
        return;
      }
      if (!mix) return;
      // the mix ends when one of the two is no longer heard
      if (!s[mix.a].on || !s[mix.b].on || s[mix.a].k !== mix.ka || s[mix.b].k !== mix.kb) {
        const m = mix; mix = null;
        const secs = (t - m.start) / 1000;
        // the new record won (the old one went quiet): a lesson. Under 2 s together = a cut, still a lesson.
        if (s[m.b].on && s[m.b].k === m.kb && !s[m.a].on) done({ t: "mix", a: m.ka, b: m.kb, aa: m.aa, ba: m.ba, out: Math.round(m.outPos * 10) / 10, in: Math.round(m.inPos * 10) / 10, secs: Math.round(secs), bars: Math.max(0, Math.round(secs / m.bar)), bass: m.bassCut });
      }
    },
    get busy() { return !!mix; },
  };
}
