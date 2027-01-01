// The DJ mixer: two channels (deck A = #audio, deck B = #audio2), laid out like a club mixer:
//   deck → GAIN (trim) → TREBLE → MID → BASS → FILTER → channel fader → crossfader side
//        → master → limiter → speakers
// Crossfader: a curve switch (Smooth = equal power for long blends, Linear, Sharp = cuts in at the
// very ends, for quick cuts, Club = each side stays at full volume until the middle, then fades out
// over the far half: no dip when you start moving) and an assign switch per channel (A / THRU / B; THRU leaves that channel
// out of the crossfader, so you mix on the channel faders as most club DJs do).
// FILTER: turn left to cut the highs (low-pass), right to cut the lows (high-pass), the middle is off.
// The meters listen after each channel fader, and the master meter after the limiter.
// With the mixer closed everything is flat and both crossfader sides are open, so it sounds as before
// (the limiter only touches peaks that would clip).
// In Auto mode the jukebox moves the crossfader, EQ and filter on the bar; touching any control
// hands that mix to you.

const KILL = -26;       // EQ knob fully down = that band cut out
const BANDS = [["hi", "highshelf", 4000], ["mid", "peaking", 1000], ["lo", "lowshelf", 200]];
const db = v => v <= KILL ? -40 : v;
const CURVES = ["smooth", "linear", "sharp", "club"];
// the crossfader curve an Auto mix uses for its move (owner said go, 21 Dec: curve chosen per move); the
// switch on the desk is what you get by hand. EQ blends sit in the middle with both sides at full (club),
// the filter and bass-swap blends glide (smooth, no dip in loudness), cuts and drops snap (sharp)
const MOVE_CURVE = { long: "club", eq3: "club", mid: "club", filter: "smooth", short: "smooth", bass: "smooth", cut: "sharp", drop: "sharp" };
// one side's level for a crossfader position (0 = all the way to this side, 1 = all the way away)
function curve(c, away) {
  away = Math.min(1, Math.max(0, away));
  if (c === "linear") return 1 - away;
  if (c === "sharp") return away < 0.94 ? 1 : (1 - away) / 0.06;
  if (c === "club") return away <= 0.5 ? 1 : Math.cos((away - 0.5) / 0.5 * Math.PI / 2);
  return Math.cos(away * Math.PI / 2);
}
// filter knob (-1 … 1) to the two filters' corner frequencies
function filterHz(v) {
  const lp = v < -0.03 ? 20000 * Math.pow(250 / 20000, Math.min(1, (-v - 0.03) / 0.97)) : 22000;
  const hp = v > 0.03 ? 20 * Math.pow(4000 / 20, Math.min(1, (v - 0.03) / 0.97)) : 10;
  return { lp, hp };
}

export function makeMixer({ ctx, out, decks }) {
  const ch = new Map();
  const ui = decks.map(() => ({ gain: 0, lo: 0, mid: 0, hi: 0, filt: 0, fader: 1 }));
  const ov = decks.map(() => ({}));   // what an Auto mix is doing to the knobs right now
  let x = 0, on = false, crv = "smooth";
  let mcrv = null;   // the curve the running Auto mix chose (null = the desk's switch)
  // during the Auto DJ's spec blends both crossfader sides stay open and the channel faders do the
  // fading (equal power), as the spec's bar-by-bar table describes; settle() closes it again
  let open = false;
  let rz = null;     // the Riser's noise source, made the first time it's needed
  const assign = decks.map((_, s) => s === 0 ? "A" : "B");
  try {
    const saved = JSON.parse(localStorage.getItem("deise-mixer-set") || "null");
    if (CURVES.includes(saved?.curve)) crv = saved.curve;
    if (Array.isArray(saved?.assign)) saved.assign.forEach((a, s) => { if (s < assign.length && ["A", "THRU", "B"].includes(a)) assign[s] = a; });
  } catch {}
  const save = () => { try { localStorage.setItem("deise-mixer-set", JSON.stringify({ curve: crv, assign })); } catch {} };
  const side = d => decks.indexOf(d);
  const ramp = (param, v, tc = 0.02) => { const c = ctx(); param.setTargetAtTime(v, c.currentTime, tc); };
  // master: every channel → master gain → limiter → out, with its own meter
  let master = null;
  function bus() {
    if (master) return master;
    const c = ctx();
    master = { gain: c.createGain(), lim: c.createDynamicsCompressor(), meter: c.createAnalyser() };
    const L = master.lim;
    L.threshold.value = -1.5; L.knee.value = 0; L.ratio.value = 20; L.attack.value = 0.002; L.release.value = 0.12;
    master.gain.connect(L); L.connect(out());
    master.meter.fftSize = 512; master.buf = new Float32Array(512);
    L.connect(master.meter);
    return master;
  }

  // the headphone cue bus: the channels you've pressed CUE on, plus as much of the master as the
  // CUE/MASTER knob asks for, sent to a second sound output (headphones) through a hidden audio element
  let cue = null;
  function cueBus() {
    if (cue) return cue;
    const c = ctx(), b = bus();
    cue = { input: c.createGain(), mst: c.createGain(), vol: c.createGain(), dest: c.createMediaStreamDestination(), el: null, on: new Set(), mix: 0, sink: "" };
    cue.mst.gain.value = 0;
    b.lim.connect(cue.mst); cue.input.connect(cue.vol); cue.mst.connect(cue.vol); cue.vol.connect(cue.dest);
    return cue;
  }
  // the master as a stream, for recording a mix
  let rec = null;
  function recStream() {
    if (rec) return rec.stream;
    const c = ctx(), b = bus();
    rec = c.createMediaStreamDestination();
    b.lim.connect(rec);
    return rec.stream;
  }
  // the chain for one deck (made once; a media element can only be wired once)
  function channel(d) {
    if (ch.has(d)) return ch.get(d);
    const c = ctx();
    const src = c.createMediaElementSource(d);
    const o = { src, vol: c.createGain(), trim: c.createGain(), fader: c.createGain(), xf: c.createGain(), lp: c.createBiquadFilter(), hp: c.createBiquadFilter() };
    // vol = the element's own volume, for phones whose audio elements ignore .volume (iPhone)
    // gate = the record itself (shut while a loop made from it plays in its place: loopPlay)
    o.gate = c.createGain();
    src.connect(o.vol); o.vol.connect(o.gate); o.gate.connect(o.trim);
    let last = o.trim;
    for (const [k, type, f] of BANDS) {
      const b = c.createBiquadFilter();
      b.type = type; b.frequency.value = f; if (type === "peaking") b.Q.value = 0.7;
      b.gain.value = 0;
      last.connect(b); last = b; o[k] = b;
    }
    o.lp.type = "lowpass"; o.lp.frequency.value = 22000; o.lp.Q.value = 1.1;
    o.hp.type = "highpass"; o.hp.frequency.value = 10; o.hp.Q.value = 1.1;
    last.connect(o.lp); o.lp.connect(o.hp); o.hp.connect(o.fader);
    o.fader.connect(o.xf); o.xf.connect(bus().gain);
    // headphone cue (PFL): a send from after the EQ and filter, before the fader, into the cue bus
    o.pfl = c.createGain(); o.pfl.gain.value = 0;
    o.hp.connect(o.pfl); o.pfl.connect(cueBus().input);
    // the echo (for the Auto DJ's echo-out): a send from before the fader into a 1-beat delay that feeds
    // back on itself, returned straight to the master so its tail rings on after the fader is down
    o.send = c.createGain(); o.send.gain.value = 0;
    o.delay = c.createDelay(4); o.delay.delayTime.value = 0.5;
    o.fb = c.createGain(); o.fb.gain.value = 0.55;
    o.wet = c.createGain(); o.wet.gain.value = 0.8;
    o.hp.connect(o.send); o.send.connect(o.delay); o.delay.connect(o.fb); o.fb.connect(o.delay);
    o.delay.connect(o.wet); o.wet.connect(bus().gain);
    // the channel's level meter listens after its fader (before the crossfader), like a real mixer
    o.meter = c.createAnalyser(); o.meter.fftSize = 512; o.buf = new Float32Array(512);
    o.fader.connect(o.meter);
    // the kick drum alone (under 120 Hz, before the EQ and fader), for the Auto DJ to find the real beat
    o.kf = c.createBiquadFilter(); o.kf.type = "lowpass"; o.kf.frequency.value = 120;
    o.kan = c.createAnalyser(); o.kan.fftSize = 512; o.kbuf = new Float32Array(512);
    o.trim.connect(o.kf); o.kf.connect(o.kan);
    ch.set(d, o);
    apply(d);
    return o;
  }
  // ── the drum-break loop (disco skill 1, owner 1 Jan 20:57) ──
  // A small recorder on the sound clock keeps what a deck plays (its last 40 s, before the gain knob), so a bar
  // or two of it can be played again from memory as a loop: sample-exact and cut on the record's real kicks. (A jump
  // back in the file itself can't be timed closer than the 50 ms the page checks at, and on live drums the scan's
  // grid is up to 175 ms off late in a record: owner's log, 1 Jan 20:29-20:52.) The loop goes in where the record
  // came in (before the gain knob, EQ and fader), so the mix moves work on it as on the record
  const REC = `class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.port.onmessage=e=>{this.on=e.data};}
process(i){const x=i[0];if(this.on&&x&&x.length){const l=x[0].slice(),r=(x[1]||x[0]).slice();this.port.postMessage({f:currentFrame,l,r},[l.buffer,r.buffer]);}return true;}}
registerProcessor("deise-rec",R);`;
  let recMod = null;
  async function recOf(o) {
    if (o.rec) return o.rec;
    const c = ctx();
    if (!c?.audioWorklet) return null;
    recMod = recMod || c.audioWorklet.addModule(URL.createObjectURL(new Blob([REC], { type: "text/javascript" })));
    await recMod;
    if (o.rec) return o.rec;
    const n = new AudioWorkletNode(c, "deise-rec", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: "explicit" });
    const sink = c.createGain(); sink.gain.value = 0;
    o.vol.connect(n); n.connect(sink); sink.connect(c.destination);
    const r = { n, chunks: [], on: false };
    n.port.onmessage = e => { r.chunks.push(e.data); const keep = 40 * c.sampleRate; while (r.chunks.length && e.data.f - r.chunks[0].f > keep) r.chunks.shift(); };
    return (o.rec = r);
  }
  // the kept sound between two sound-clock times (s): { l, r, f0 (its first frame), sr } or null
  function kept(o, t0, t1) {
    const r = o?.rec, c = ctx(); if (!r?.chunks.length || !c) return null;
    const sr = c.sampleRate, f0 = Math.round(t0 * sr), f1 = Math.round(t1 * sr);
    if (r.chunks[0].f > f0 || r.chunks[r.chunks.length - 1].f + r.chunks[r.chunks.length - 1].l.length < f1) return null;
    const l = new Float32Array(f1 - f0), rr = new Float32Array(f1 - f0);
    for (const ck of r.chunks) {
      const a = Math.max(f0, ck.f), b = Math.min(f1, ck.f + ck.l.length);
      if (b <= a) continue;
      l.set(ck.l.subarray(a - ck.f, b - ck.f), a - f0); rr.set(ck.r.subarray(a - ck.f, b - ck.f), a - f0);
    }
    return { l, r: rr, f0, sr };
  }
  // how open a channel's crossfader side is
  function xGain(s) {
    if (!on || open) return 1;
    const a = assign[s];
    if (a === "THRU") return 1;
    return curve(mcrv || crv, a === "A" ? x : 1 - x);
  }
  // put a deck's knob and fader settings (or flat, with the mixer closed) on its chain
  function apply(d, override = null) {
    const o = ch.get(d); if (!o) return;
    const s = side(d);
    if (override) ov[s] = override;
    const u = { ...ui[s], ...ov[s] };
    ramp(o.trim.gain, on ? Math.pow(10, u.gain / 20) : 1);
    for (const k of ["lo", "mid", "hi"]) ramp(o[k].gain, on ? db(u[k]) : 0, 0.03);
    const f = filterHz(on ? u.filt : 0);
    ramp(o.lp.frequency, f.lp, 0.03); ramp(o.hp.frequency, f.hp, 0.03);
    ramp(o.fader.gain, on ? u.fader : 1);
    ramp(o.xf.gain, xGain(s));
  }
  const all = () => decks.forEach(d => apply(d));
  const peakOf = (an, buf) => { an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) { const a = Math.abs(v); if (a > m) m = a; } return m; };

  return {
    channel, side, CURVES,
    get on() { return on; },
    set on(v) { on = !!v; all(); },
    get x() { return x; },
    setX(v) { x = Math.min(1, Math.max(0, v)); all(); },
    get curve() { return crv; },
    setCurve(c) { if (CURVES.includes(c)) { crv = c; mcrv = null; save(); all(); } },
    // the curve in use right now (an Auto mix's own, else the switch)
    get curveNow() { return mcrv || crv; },
    assign: s => assign[s],
    setAssign(s, a) { if (["A", "THRU", "B"].includes(a)) { assign[s] = a; save(); all(); } },
    // crossfader all the way to this deck (a deck on THRU leaves it where it is)
    toward(d) { const a = assign[side(d)]; if (a !== "THRU") this.setX(a === "A" ? 0 : 1); },
    // how loud a channel reaches the speakers, 0 to 1, from its fader and crossfader side
    weight: s => ({ ...ui[s], ...ov[s] }).fader * xGain(s),
    knob(s, k, v) { ui[s][k] = v; ov[s] = {}; apply(decks[s]); },
    knobs: s => ({ ...ui[s], ...ov[s] }),
    // flat EQ and filter and an open fader for a deck that's about to take a new song (gain stays)
    reset(d) { const s = side(d); if (s < 0) return; Object.assign(ui[s], { lo: 0, mid: 0, hi: 0, filt: 0, fader: 1 }); ov[s] = {}; apply(d); this.echo(d, false); },
    // the echo on a deck: on = send into the 1-beat delay (beat in seconds), off = stop sending (the
    // echoes already in the delay fade away by themselves over about 2 bars)
    echo(d, on, beat = 0.5) {
      const o = ch.get(d); if (!o) return;
      if (on) { const c = ctx(); o.delay.delayTime.setValueAtTime(Math.min(3.9, Math.max(0.05, beat)), c.currentTime); }
      ramp(o.send.gain, on ? 1 : 0, on ? 0.01 : 0.05);
    },
    // a move on the old record only, before the new one starts (the spec's moves without an overlap),
    // k from 0 to 1:  echo – echo on as its fader drops;  sweep – high-pass rises until only the hats are
    // left;  breakdown – a fade in its breakdown
    pre(from, k, kind, beat) {
      const a = side(from); if (a < 0) return;
      const lin = (k0, k1) => Math.min(1, Math.max(0, (k - k0) / (k1 - k0)));
      if (kind === "echo") {
        if (k < 0.9) this.echo(from, true, beat); else this.echo(from, false);
        apply(from, { fader: ui[a].fader * Math.cos(lin(0, 0.9) * Math.PI / 2) });
      } else if (kind === "sweep") apply(from, { filt: 0.95 * lin(0, 1), lo: k > 0.5 ? KILL : 0, fader: ui[a].fader * (k < 0.995 ? 1 : 0) });
      else if (kind === "breakdown") apply(from, { fader: ui[a].fader * Math.cos(lin(0, 1) * Math.PI / 2) });
    },
    // one step of an Auto mix, k from 0 to 1, in the style the jukebox chose:
    //  long  – a club EQ blend: the new record comes in with its bass cut and mids low (its highs first),
    //          the basses swap on a bar, then the old record's mids and highs roll away (and a filter sweep
    //          takes it out if `sweep`)
    //  short – a quicker blend with the bass swap (also "bass": the bass-swap move)
    //  eq3   – three-band blend, treble then mids then bass
    //  filter – the old record thins away under a high-pass filter (keys that clash)
    //  drop  – the old record closes down under a low-pass, the new one slams in on the 1
    //  mid   – the mids swap halfway (vocals never clash), the basses later
    //  cut   – straight over on the 1
    //  spec   – the spec's 32-bar table (16 bars at double speed), both crossfader sides open:
    //           bars 1-8 the new record fades up to 70% with its bass cut and highs -6 dB;
    //           9-16 the new one to full, its highs back, the old one's highs ease to -3 dB;
    //           bar 17 the bass swap (one bass line at a time); 18-32 the old one fades out, mids down from 25
    //  short8 – 8 bars: the new record's bass cut until the swap, a rising filter on the old one
    //  half8  – 8 bars for half/double time: the new record's drums (lows and highs) out until the swap
    //  drums  – keys that clash: the new record comes up on its highs alone (hats, percussion) under the
    //           old one; round the middle the old record's mids (chords, vocals) roll away as the new one's
    //           come up, bass swap halfway, then the old one fades. Two keys never play together for long.
    step(from, to, k, mix) {
      const { style = "short", swap = 0.5, sweep = false, bars = 0, beat = 0, fx = false, bw: bwSet = null } = typeof mix === "number" ? { swap: mix } : (mix || {});
      const a = side(from), b = side(to);
      const lin = (k0, k1) => Math.min(1, Math.max(0, (k - k0) / (k1 - k0)));
      // a knob turned smoothly between two settings (dB) over part of the mix
      const glide = (v0, v1, k0, k1) => v0 + (v1 - v0) * lin(k0, k1);
      // the bass hand-over, spread over a few bars round the swap point instead of a snap (owner, 21 Dec:
      // "the bass switch is too fast"): an equal-power crossfade of the two low bands, 4 bars in a
      // 32-bar blend, 2 in 16, 1 in 8
      // (the Auto DJ's plan can set where and how fast: a one-beat drop on the new record's drop, a slow
      // 4-bar fade when both basslines roll; bw = the swap's length as a share of the blend)
      const bw = bwSet ?? Math.min(0.125, Math.max(0.04, bars ? 4 / bars : 0.08));
      const bt = bw <= 0.02 ? (k >= swap ? 1 : 0) : lin(swap - bw / 2, swap + bw / 2);
      const toDb = g => g <= 0.05 ? KILL : Math.max(KILL, 20 * Math.log10(g));
      const loIn = toDb(Math.sin(bt * Math.PI / 2)), loOut = toDb(Math.cos(bt * Math.PI / 2));
      if (style === "spec" || style === "short8" || style === "half8" || style === "drums") {
        open = k < 1;
        x = b === 0 ? 1 - k : k;
        const up = style === "spec" ? (k < 0.25 ? 0.7 * Math.sin(lin(0, 0.25) * Math.PI / 2) : 0.7 + 0.3 * lin(0.25, 0.5))
          : Math.sin(lin(0, 0.5) * Math.PI / 2);
        // (a late bass hand-over, past the middle: the old record holds its level and mids until just before it)
        const h = style === "spec" && swap > 0.55 && swap < 0.7 && bwSet != null ? swap - 0.55 : 0;
        const down = Math.cos(lin(0.5 + h, 1) * Math.PI / 2);
        const swapped = k >= swap;
        // fx (some long blends on the dance floor, not every one: owner, 21 Dec): a half-beat echo on the
        // old record's last 2 bars (fed until the end, then its tail rings out) and a gentle high-pass sweep
        const echoOut = fx && beat > 0 && bars >= 16 && k >= 1 - 2 / bars && k < 1;
        if (style === "spec") {
          // three bands handed over in turn (owner, 21 Dec: use the mids and treble through the long
          // mixes): the new record's hats first, then its mids, its bass round the middle; the old one
          // gives up its bass there, then its mids, and its treble last, under a gentle high-pass sweep
          apply(to, {
            hi: k < 0.25 ? glide(-18, 0, 0, 0.25) : 0,
            mid: k < 0.25 ? glide(-18, -8, 0, 0.25) : glide(-8, 0, 0.25, 0.5),
            lo: loIn, fader: ui[b].fader * up,
          });
          apply(from, {
            lo: loOut,
            mid: k < 0.8 ? glide(0, -10, 0.5 + h, 0.8) : glide(-10, -18, 0.8, 1),
            hi: k < 0.5 + h ? glide(0, -4, 0.25, 0.5 + h) : k < 0.85 ? glide(-4, -12, 0.5 + h, 0.85) : glide(-12, KILL, 0.85, 1),
            filt: fx ? 0.35 * lin(0.8, 1) : 0,
            fader: ui[a].fader * down,
          });
          this.echo(from, echoOut, beat / 2);
        } else if (style === "drums") {
          // (the mids hand over round the middle, one record's after the other's: the old record's used to go
          // over the first quarter and the new one's only came from halfway, a quarter of the blend with no
          // mids at all; owner's log, 31 Dec: "killed the mid range, volume dropped"). Quickly, over a bar or so
          // each, as the keys clash in a drums-led mix (owner's log, 31 Dec 22:04: "sound clashed together"
          // with both records' mids up over 0.4-0.6, three bars of a 16-bar blend)
          apply(from, { mid: k < 0.5 ? 0 : glide(0, KILL, 0.5, 0.55), lo: loOut, hi: k < 0.5 ? 0 : glide(0, -12, 0.5, 1), fader: ui[a].fader * down });
          apply(to, { mid: k < 0.45 ? KILL : glide(KILL, 0, 0.45, 0.5), hi: glide(-12, 0, 0, 0.5), lo: loIn, fader: ui[b].fader * up });
          this.echo(from, echoOut, beat / 2);
        } else if (style === "short8") {
          apply(to, { lo: loIn, fader: ui[b].fader * up });
          apply(from, { lo: loOut, filt: 0.6 * lin(0, 1), fader: ui[a].fader * down });
        } else {
          apply(to, { lo: loIn, hi: loIn, fader: ui[b].fader * up });
          apply(from, { lo: loOut, hi: loOut, fader: ui[a].fader * down });
        }
        return swapped;
      }
      // the crossfader: the curve for this move (MOVE_CURVE) does the rest
      mcrv = MOVE_CURVE[style] || null;
      // (in the EQ blends the crossfader goes to the middle, so both records play while the knobs
      // hand the bands over, and only moves fully across at the end)
      const mid2 = (a0, a1, b0) => 0.5 * lin(a0, a1) + 0.5 * lin(b0, 1);
      const XX = { cut: k < 0.5 ? 0 : 1, long: mid2(0, 0.35, 0.85), eq3: mid2(0, 0.25, 0.85), mid: mid2(0, 0.3, 0.8), drop: k < 0.97 ? 0 : 1 };
      let xx = XX[style] ?? k;
      x = a === 0 ? xx : 1 - xx;
      if (b === a) x = b;
      // a deck on THRU isn't on the crossfader: the channel faders do the fade for it
      const hard = style === "cut" || style === "drop", at = style === "drop" ? 0.97 : 0.5;
      const fFrom = assign[a] === "THRU" ? (hard ? (k < at ? 1 : 0) : 1 - lin(style === "long" || style === "eq3" ? 0.75 : 0.5, 1)) : 1;
      const fTo = assign[b] === "THRU" ? (hard ? (k < at ? 0 : 1) : lin(0, style === "long" || style === "eq3" ? 0.3 : 0.5)) : 1;
      const swapped = k >= swap;
      const K = KILL;
      if (style === "eq3") {
        // three-band: the new record comes in treble first, then its mids, then its bass on the swap;
        // the old one hands back its bass on the swap, then its mids, then its treble
        apply(to, { hi: K + (0 - K) * lin(0, 0.25), mid: K + (0 - K) * lin(0.25, 0.5), lo: swapped ? 0 : K, fader: ui[b].fader * fTo });
        apply(from, { lo: swapped ? K : 0, mid: K * lin(Math.max(swap, 0.6), 0.85), hi: K * lin(0.8, 1), fader: ui[a].fader * fFrom });
      } else if (style === "filter") {
        // filter fade: the old record thins away under a rising high-pass while the new one rises
        apply(from, { filt: 0.85 * lin(0, 1), lo: swapped ? K : 0, fader: ui[a].fader * fFrom });
        apply(to, { lo: swapped ? 0 : K, fader: ui[b].fader * fTo });
      } else if (style === "drop") {
        // filter drop: the old record closes down under a low-pass, then the new one slams in on the 1
        apply(from, { filt: -0.85 * lin(0, 0.95), fader: ui[a].fader * fFrom });
        apply(to, { fader: ui[b].fader * fTo });
      } else if (style === "mid") {
        // mid swap: the mids (the vocals) change over halfway so two voices never fight, the basses later
        apply(to, { mid: swapped ? 0 : K, lo: k >= 0.75 ? 0 : K, fader: ui[b].fader * fTo });
        apply(from, { mid: swapped ? K : 0, lo: k >= 0.75 ? K : 0, hi: K * lin(0.75, 1), fader: ui[a].fader * fFrom });
      } else if (style === "long") {
        apply(to, { lo: swapped ? 0 : KILL, mid: -12 + 12 * lin(0.15, swap), fader: ui[b].fader * fTo });
        apply(from, {
          lo: swapped ? KILL : 0,
          mid: -14 * lin(Math.max(swap, 0.55), 0.9),
          hi: -16 * lin(0.7, 1),
          filt: sweep ? 0.75 * lin(0.6, 1) : 0,
          fader: ui[a].fader * fFrom,
        });
      } else if (style === "cut") {
        apply(from, { fader: ui[a].fader * fFrom }); apply(to, { fader: ui[b].fader * fTo });
      } else {
        apply(from, { lo: swapped ? KILL : 0, filt: sweep ? 0.6 * lin(0.7, 1) : 0, fader: ui[a].fader * fFrom });
        apply(to, { lo: swapped ? 0 : KILL, fader: ui[b].fader * fTo });
      }
      return swapped;
    },
    // the end of an Auto mix: the new record's knobs as the DJ left them, the old one's put back flat
    settle(from, to) {
      mcrv = null; this.riser(0);
      if (open) { open = false; const t = side(to); if (t >= 0 && assign[t] !== "THRU") x = assign[t] === "A" ? 0 : 1; }
      ov[side(to)] = {}; apply(to); const s = side(from); if (s >= 0) { ov[s] = {}; apply(from); }
      this.echo(from, false);
    },
    // the Riser: a noise sweep on the master that builds up to the drop (p from 0 to 1; 0 = off).
    // White noise through a band-pass that climbs from 300 Hz to about 12 kHz, getting louder as it goes,
    // and cut dead on the drop
    riser(p) {
      if (!p) { if (rz) { ramp(rz.g.gain, 0, 0.01); } return; }
      const c = ctx(); if (!c) return;
      if (!rz) {
        const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), ch0 = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch0[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
        const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
        const g = c.createGain(); g.gain.value = 0;
        src.connect(bp); bp.connect(g); g.connect(bus().gain); src.start();
        rz = { src, bp, g };
      }
      p = Math.min(1, Math.max(0, p));
      ramp(rz.bp.frequency, 300 * Math.pow(40, p), 0.05);
      ramp(rz.g.gain, 0.16 * p * p, 0.05);
    },
    // headphone cue: which channels are cued (PFL), how much master is mixed in (0 = cue only, 1 = master
    // only), the headphone volume, and which output the headphones are (a deviceId; "" = not chosen)
    cueSet(s, on) { const q = cueBus(), o = ch.get(decks[s]); if (on) q.on.add(s); else q.on.delete(s); if (o) ramp(o.pfl.gain, on ? 1 : 0); },
    cueOn: s => !!cue?.on.has(s),
    cueMix(v) { const q = cueBus(); q.mix = Math.min(1, Math.max(0, v)); ramp(q.input.gain, Math.cos(q.mix * Math.PI / 2)); ramp(q.mst.gain, Math.sin(q.mix * Math.PI / 2)); },
    cueVol(v) { ramp(cueBus().vol.gain, Math.max(0, Math.min(1.5, v))); },
    async cueTo(sinkId) {
      const q = cueBus();
      if (!q.el) { q.el = new Audio(); q.el.srcObject = q.dest.stream; }
      if (q.el.setSinkId) await q.el.setSinkId(sinkId || "");
      q.sink = sinkId || "";
      if (sinkId) await q.el.play().catch(() => {}); else q.el.pause();
    },
    get cueSink() { return cue?.sink || ""; },
    // a deck's own volume (0-1) through the sound graph, for iPhones (see index.html phoneBlend)
    elVol(d, v) { const o = ch.get(d); if (o) o.vol.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx().currentTime, 0.01); },
    // split headphones (one pair, no second output): the cue in the left ear and the master in the
    // right, both in mono, on the computer's own output. The speakers get the same, so it's for
    // practising with headphones on, as on a laptop with one headphone socket.
    split(onOff) {
      const q = cueBus(), b = bus(), c = ctx();
      if (!!onOff === !!q.split) return;
      if (onOff) {
        const mono = () => { const g = c.createGain(); g.channelCount = 1; g.channelCountMode = "explicit"; g.channelInterpretation = "speakers"; return g; };
        const sp = { m: c.createChannelMerger(2), l: mono(), r: mono() };
        q.vol.connect(sp.l); b.lim.connect(sp.r);
        sp.l.connect(sp.m, 0, 0); sp.r.connect(sp.m, 0, 1);
        try { b.lim.disconnect(out()); } catch {}
        sp.m.connect(out());
        // a level meter on each ear (the tests read it)
        sp.al = c.createAnalyser(); sp.ar = c.createAnalyser(); sp.l.connect(sp.al); sp.r.connect(sp.ar);
        q.split = sp;
      } else {
        const sp = q.split;
        b.lim.connect(out());
        try { sp.m.disconnect(); q.vol.disconnect(sp.l); b.lim.disconnect(sp.r); } catch {}
        q.split = null;
      }
    },
    get splitOn() { return !!cue?.split; },
    splitLevels() {
      const sp = cue?.split; if (!sp) return null;
      return [sp.al, sp.ar].map(a => { const v = new Float32Array(a.fftSize); a.getFloatTimeDomainData(v); let m = 0; for (const x of v) m = Math.max(m, Math.abs(x)); return m; });
    },
    // recording: the master after the limiter, as a stream for MediaRecorder
    recStream,
    get open() { return open; },
    // a mix taken over by hand: the crossfader counts again
    unopen() { if (open) { open = false; all(); } },
    // the channel's loudest moment just now, 0 to 1 (over 1 = clipping), and the master after the limiter
    level(s) { const o = ch.get(decks[s]); return o?.meter ? peakOf(o.meter, o.buf) : 0; },
    // how far what the analysers hear runs ahead of what's coming out of the speakers (and so of the decks'
    // currentTime), in seconds
    latency() { try { const c = ctx(); return (c.outputLatency || 0) + (c.baseLatency || 0); } catch { return 0; } },
    // the kick band's level right now (RMS of the last ~10 ms), null with the mixer off
    kick(s) { const o = ch.get(decks[s]); if (!on || !o?.kan) return null; o.kan.getFloatTimeDomainData(o.kbuf); let m = 0; for (const v of o.kbuf) m += v * v; return Math.sqrt(m / o.kbuf.length); },
    // the loop: keep what deck s plays (on = true) or stop keeping it
    async capture(s, on) { const o = ch.get(decks[s]); if (!o) return false; const r = await recOf(o).catch(() => null); if (!r) return false; r.on = on; if (!on) r.chunks = []; r.n.port.postMessage(on); return true; },
    // what deck s played between two sound-clock times, in mono (for finding the kicks), with its first frame
    heard(s, t0, t1) { const k = kept(ch.get(decks[s]), t0, t1); if (!k) return null; const m = new Float32Array(k.l.length); for (let i = 0; i < m.length; i++) m[i] = (k.l[i] + k.r[i]) / 2; return { x: m, f0: k.f0, sr: k.sr }; },
    // play frames a-b of what deck s played over and over from sound-clock time `when`, in place of the record
    // (the record carries on underneath, shut off, so it can come back); false if that sound isn't kept
    loopPlay(s, a, b, when) {
      const o = ch.get(decks[s]), c = ctx(); if (!o || !c) return false;
      const k = kept(o, a / c.sampleRate, b / c.sampleRate); if (!k) return false;
      const buf = c.createBuffer(2, k.l.length, c.sampleRate); buf.copyToChannel(k.l, 0); buf.copyToChannel(k.r, 1);
      this.loopStop(s);
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
      src.connect(o.trim); src.start(when);
      o.gate.gain.cancelScheduledValues(0); o.gate.gain.setValueAtTime(o.gate.gain.value, c.currentTime); o.gate.gain.setValueAtTime(0, when);
      o.loop = { src, when, len: k.l.length / c.sampleRate };
      return true;
    },
    looping(s) { return ch.get(decks[s])?.loop || null; },
    // the loop off and the record back (at sound-clock time `at`, else now)
    loopStop(s, at = 0) {
      const o = ch.get(decks[s]), c = ctx(); if (!o || !c) return;
      const t = Math.max(at, c.currentTime);
      if (o.loop) { try { o.loop.src.stop(t); } catch {} o.loop = null; }
      o.gate.gain.cancelScheduledValues(0); o.gate.gain.setValueAtTime(1, t);
    },
    masterLevel() { return master ? peakOf(master.meter, master.buf) : 0; },
    limiting() { return master ? master.lim.reduction < -1 : false; },
    KILL,
  };
}
