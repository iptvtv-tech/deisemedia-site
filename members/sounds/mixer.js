// The DJ mixer: two channels (deck A = #audio, deck B = #audio2), each with bass, mid and treble
// and a channel fader, and a crossfader between them. Every deck already plays through the page's
// sound graph on computers (for the meters), so the mixer just sits in that path:
//   deck → bass → mid → treble → channel fader → crossfader side → meters → speakers
// With the mixer closed everything is flat and both crossfader sides are open, so it sounds as before.
// In Auto mode the jukebox moves the crossfader and swaps the basses on a bar; touching any
// control hands that mix to you.

const KILL = -26;       // knob fully down = that band cut out
const BANDS = [["hi", "highshelf", 4000], ["mid", "peaking", 1000], ["lo", "lowshelf", 200]];
const db = v => v <= KILL ? -40 : v;

export function makeMixer({ ctx, out, decks }) {
  const ch = new Map();
  const ui = decks.map(() => ({ lo: 0, mid: 0, hi: 0, fader: 1 }));
  const ov = decks.map(() => ({}));   // what an Auto mix is doing to the knobs right now
  let x = 0, on = false;
  const side = d => decks.indexOf(d);
  const ramp = (param, v) => { const c = ctx(); param.setTargetAtTime(v, c.currentTime, 0.02); };

  // the chain for one deck (made once; a media element can only be wired once)
  function channel(d) {
    if (ch.has(d)) return ch.get(d);
    const c = ctx();
    const src = c.createMediaElementSource(d);
    const o = { src, fader: c.createGain(), xf: c.createGain() };
    let last = src;
    for (const [k, type, f] of BANDS) {
      const b = c.createBiquadFilter();
      b.type = type; b.frequency.value = f; if (type === "peaking") b.Q.value = 0.7;
      b.gain.value = 0;
      last.connect(b); last = b; o[k] = b;
    }
    last.connect(o.fader); o.fader.connect(o.xf); o.xf.connect(out());
    // the channel's level meter listens after its fader (before the crossfader), like a real mixer
    o.meter = c.createAnalyser(); o.meter.fftSize = 512; o.buf = new Float32Array(512);
    o.fader.connect(o.meter);
    ch.set(d, o);
    apply(d);
    return o;
  }
  // put a deck's knob and fader settings (or flat, with the mixer closed) on its chain
  function apply(d, override = {}) {
    const o = ch.get(d); if (!o) return;
    ov[side(d)] = override;
    const u = { ...ui[side(d)], ...override };
    for (const k of ["lo", "mid", "hi"]) ramp(o[k].gain, on ? db(u[k]) : 0);
    ramp(o.fader.gain, on ? u.fader : 1);
    const s = side(d);
    ramp(o.xf.gain, !on ? 1 : s === 0 ? Math.cos(x * Math.PI / 2) : Math.sin(x * Math.PI / 2));
  }
  const all = () => decks.forEach(d => apply(d));

  return {
    channel, side,
    get on() { return on; },
    set on(v) { on = !!v; all(); },
    get x() { return x; },
    setX(v) { x = Math.min(1, Math.max(0, v)); decks.forEach(d => apply(d)); },
    // crossfader all the way to this deck
    toward(d) { this.setX(side(d) === 0 ? 0 : 1); },
    knob(s, k, v) { ui[s][k] = v; apply(decks[s]); },
    knobs: s => ({ ...ui[s], ...ov[s] }),
    // flat EQ and an open fader for a deck that's about to take a new song
    reset(d) { const s = side(d); if (s < 0) return; Object.assign(ui[s], { lo: 0, mid: 0, hi: 0, fader: 1 }); apply(d); },
    // one step of an Auto mix, k from 0 to 1: the crossfader glides over, and the basses swap at `swap`
    step(from, to, k, swap) {
      const a = side(from), b = side(to);
      x = a === 0 ? k : 1 - k;
      if (b === a) x = b;
      apply(from, k >= swap ? { lo: KILL } : {});
      apply(to, k < swap ? { lo: KILL } : {});
      return k >= swap;
    },
    // the channel's loudest moment just now, 0 to 1
    level(s) {
      const o = ch.get(decks[s]); if (!o?.meter) return 0;
      o.meter.getFloatTimeDomainData(o.buf);
      let m = 0; for (const v of o.buf) { const a = Math.abs(v); if (a > m) m = a; }
      return m;
    },
    KILL,
  };
}
