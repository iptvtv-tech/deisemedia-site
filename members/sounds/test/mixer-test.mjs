// The mixer with a stand-in Web Audio: the crossfader curve each Auto move uses, and the Riser.  node members/sounds/test/mixer-test.mjs
import { makeMixer } from "../mixer.js";
globalThis.localStorage = { getItem: () => null, setItem() {} };
const P = v => ({ value: v, setTargetAtTime(x) { this.value = x; }, setValueAtTime(x) { this.value = x; } });
const node = extra => ({ connect() {}, disconnect() {}, ...extra });
const ctx = { currentTime: 0, sampleRate: 8000,
  createGain: () => node({ gain: P(1) }), createBiquadFilter: () => node({ type: "", frequency: P(1000), Q: P(1), gain: P(0) }),
  createDynamicsCompressor: () => node({ threshold: P(0), knee: P(0), ratio: P(1), attack: P(0), release: P(0), reduction: 0 }),
  createAnalyser: () => node({ fftSize: 0, getFloatTimeDomainData() {} }), createDelay: () => node({ delayTime: P(0) }),
  createMediaElementSource: () => node({}), createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
  createBufferSource: () => node({ buffer: null, loop: false, start() {} }), createMediaStreamDestination: () => node({ stream: {} }) };
const A = {}, B = {};
const m = makeMixer({ ctx: () => ctx, out: () => node({}), decks: [A, B] });
m.channel?.(A); m.channel?.(B); m.on = true;
const assert = (c, msg) => { if (!c) { console.error("FAIL", msg); process.exit(1); } };
assert(m.curveNow === "smooth", "default");
m.step(A, B, 0.5, { style: "eq3" }); assert(m.curveNow === "club", "eq3 club");
assert(Math.abs(m.weight(0) - 1) < 1e-9 && Math.abs(m.weight(1) - 1) < 1e-9, "club: both full in the middle " + m.weight(0));
m.step(A, B, 0.5, { style: "drop" }); assert(m.curveNow === "sharp", "drop sharp");
m.settle(A, B); assert(m.curveNow === "smooth", "settle back to switch");
// drums-led (keys clash): never a stretch with no mids at all (owner's log, 31 Dec: "killed the mid range")
for (let k = 0; k <= 1.0001; k += 0.05) {
  m.step(A, B, k, { style: "drums", swap: 0.5, bars: 16 });
  const loudest = Math.max(m.knobs(0).mid, m.knobs(1).mid);
  assert(loudest >= -12 || k > 0.95, `drums: some mids at ${k.toFixed(2)} (${m.knobs(0).mid}, ${m.knobs(1).mid})`);
}
m.settle(A, B);
m.riser(0.5); m.riser(1); m.riser(0); console.log("riser ran");
m.step(A, B, 0.3, { style: "filter" }); m.setCurve("linear"); assert(m.curveNow === "linear", "hand switch wins");
m.cueSet(0, true); assert(m.cueOn(0) && !m.cueOn(1), "cue A on"); m.cueMix(1); m.cueVol(0.8); m.cueSet(0, false); assert(!m.cueOn(0), "cue A off");
assert(m.recStream() && m.recStream() === m.recStream(), "one record stream");
console.log("mixer: curve per move + riser + headphone cue + record OK");
