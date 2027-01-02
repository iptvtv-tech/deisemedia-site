// DJ simulations: the real Sounds page in headless Chrome, with a stand-in Jellyfin and members
// function (server.mjs), test tracks made of beat clicks, and scenarios that skip, scrub and mix the
// way a listener does. Runs in real time (a scenario takes about a minute).
//   node members/sounds/test/sim/sim.mjs [scenario …]      (no names = all)
// Needs Playwright (preinstalled in the Claude containers; elsewhere: npm i playwright).
import { createRequire } from "node:module";
import { startServer, fault } from "./server.mjs";
import { songKey } from "../../engine.js";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = 8765, JF = `http://localhost:${PORT}/jf`, API = "https://gxtawdtcaouqhptoimbv.supabase.co/functions/v1/deise-members";
const BPM = 128, BAR = 240 / BPM, FIRST = 0.5;

// tracks: secs long, sections in bars (i intro end, o outro start, d drops); all house in 8A
// (brk: [first bar, bars] of a drum break: the pad stops, the kick goes on; drift: the real drummer's tempo against the scan's)
function mk(n, { secs = 150, o = null, i = 16, d = [], key = "8A", live = false, bassFrom = 0, thin = false, genre = "House", fade = 0, kick = 0, steady = true, drift = 1, brk = null, bpm = BPM, name = null } = {}) {
  const bars = Math.floor((secs - FIRST) / (240 / bpm)), rb = 240 / (bpm * drift);
  return { brk: brk && [FIRST + kick + brk[0] * rb, FIRST + kick + (brk[0] + brk[1]) * rb], Id: `t${n}`, Name: name || `Track ${n}`, Artists: ["Sim Artist"], AlbumArtist: "Sim Artist", Album: "Sim", AlbumId: "alb", ArtistItems: [{ Id: "art" }],
    Genres: [genre], RunTimeTicks: secs * 1e7, IndexNumber: n, ProductionYear: 2020, UserData: {},
    audio: { bpm: bpm * drift, secs, first: FIRST + kick, pitch: 180 + 30 * n, live, brk: brk && [FIRST + kick + brk[0] * rb, FIRST + kick + (brk[0] + brk[1]) * rb] }, bassFrom, thin, fade,
    fact: { len: secs, ends: secs - 0.2, bpm, bpm_conf: 0.9, beat: FIRST, bar: FIRST, mkey: key, key_conf: 0.9, e10: 6, energy: 60, steady,
      lufs: -9, lead_in: FIRST, sec: { i, o: o ?? bars - 16, n: bars, d, b: [] } } };
}
const LOOP_DRIFT = 0.99911;
const SETS = {
  plain: [mk(1), mk(2), mk(3), mk(4)],
  // a drum break at bars 60-64 of a live-drum disco record (disco skill 1: the loop)
  // (the old record on a steady beat: from a live drummer it's a drop-in since 2 Jan)
  discoBlend: [mk(54, { secs: 200, genre: "Disco" }), mk(55, { secs: 200, genre: "Disco", steady: false, brk: [0, 8] }), mk(56, { genre: "Disco" })],
  // a 5-minute disco record with a drum break at bars 70-74 (about 2:12 in, 44% of the way): skill 2 leaves there
  discoLeave: [mk(57, { secs: 300, genre: "Disco", steady: false, brk: [70, 4] }), mk(58, { secs: 150, genre: "Disco", steady: false, key: "9A" }), mk(59, { genre: "Disco" })],
  discoTwelve: [mk(71, { secs: 200, genre: "Disco", steady: false, bpm: 118 }), mk(72, { secs: 240, genre: "Disco", steady: false, key: "9A", bpm: 118, i: 8, name: "Handsome Man (Larry Levan Remix)" }), mk(73, { genre: "Disco", bpm: 118 })],
  discoLoopEnd: [mk(61, { secs: 140, genre: "Disco", steady: false, drift: LOOP_DRIFT, brk: [60, 4] }), mk(62, { secs: 150, genre: "Disco", steady: false, key: "9A" }), mk(63, { genre: "Disco" })],
  discoLoop: [mk(51, { secs: 150, genre: "Disco", steady: false, drift: LOOP_DRIFT, brk: [60, 4] }), mk(52, { secs: 150, genre: "Disco", steady: false, key: "9A" }), mk(53, { genre: "Disco" })],
  // a live drummer a touch slower than the scan's tempo (own ids: the server makes each id's audio once)
  discoKick: [mk(41, { secs: 150, genre: "Disco", fade: 24, steady: false, drift: 127.9 / 128 }), mk(42, { secs: 150, genre: "Disco", steady: false }), mk(43, { genre: "Disco" })],
  // the old record runs its beat to the end (no outro), the new one has a 24-bar intro (owner's log, 30 Dec:
  // Dreamin' -> Stop 4 Love, "the beat fades out")
  // the next record's file has gone; the server has it again as a new copy (new id)
  gone: [mk(1), mk(2), mk(3)],
  // a quiet master next to loud ones (owner's log, 31 Dec: Gass "Darkside" -18.7 LUFS, "last rhythm" -24.4)
  quiet: [mk(1), Object.assign(mk(2), { fact: { ...mk(2).fact, lufs: -19.6 } }), Object.assign(mk(3), { fact: { ...mk(3).fact, lufs: -26 } })],
  goneCopy: [Object.assign(mk(2), { Id: "t2new" })],
  lateIn: [mk(1, { o: 0 }), mk(2, { secs: 200, i: 24, bassFrom: 24 }), mk(3)],
  // the first record's outro is only 4 bars long: the blend needs the outro loop
  loop: [mk(1, { o: Math.floor((150 - FIRST) / BAR) - 4 }), mk(2), mk(3)],
  // the second record drops 8 bars in: bass drop + riser
  drop: [mk(1), mk(2, { i: 8, d: [8] }), mk(3)],
  // a 7-minute club mix (drop at bar 32) then normal records: for leaving early
  long: [mk(1, { secs: 420, d: [32] }), mk(2), mk(3)],
  // the owner's real pair from 21 Dec 17:47 (Hear next mix gave a plain 15 s fade): Billie Jean (Daft Punk
  // Remix), an unsteady grid (steady false), then Fresh measured by the old scan (no sections)
  real1: [
    Object.assign(mk(8, { secs: 399 }), { Name: "Billie Jean (Daft Punk Remix)" }, { fact: { len: 399, bpm: 127.08, bpm_conf: 1, beat: 0.554, bar: 1.026, lufs: -14.1, lead_in: 0, outro: 397.45, ends: 397.85, mkey: "11A", key_conf: 0.78, energy: 49, e10: 6, steady: false, sec: { b: [144], d: [152, 200], i: 8, n: 210 }, kf: "ess" } }),
    Object.assign(mk(9, { secs: 244 }), { Name: "Fresh" }, { fact: { len: 244, bpm: 126.36, bpm_conf: 1, beat: 0.979, bar: 2.403, lufs: -9.5, lead_in: 1, outro: 224.8, ends: 240.35, mkey: "7B", key_conf: 0.29, energy: 41, e10: 7, steady: null, sec: null, kf: null } }),
    mk(10)],
  // live drums (the scan says the beat drifts) on funk records
  drift: [1, 2, 3].map(n => { const t = mk(10 + n); t.Genres = ["Funk"]; t.fact = { ...t.fact, steady: false }; return t; }),
  // tempos 9% apart: a change with no overlap
  gap9: [mk(14), (() => { const t = mk(15); t.audio = { ...t.audio, bpm: 140 }; t.fact = { ...t.fact, bpm: 140 }; return t; })(), mk(16)],
  // converted streams (FLAC on the real server): no length, no jumping about, reloaded part-way in
  live: [mk(5, { live: true, secs: 240 }), mk(6, { live: true }), mk(7, { live: true })],
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
// a 3-band waveform for a test track (as scan v8 sends it): bass on every beat, mids steady, hats between
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function w3Of(t) {
  const n = Math.floor(t.audio.secs * 10), beat = 60 / t.audio.bpm;
  let w = "";
  for (let i = 0; i < n; i++) {
    const s = i / 10, ph = ((s - FIRST) % beat + beat) % beat;
    const v = ((ph < 0.1 ? 15 : 3) << 8) | ((t.brk && s >= t.brk[0] && s < t.brk[1] ? 1 : 6) << 4) | (Math.abs(ph - beat / 2) < 0.06 ? 12 : 4);
    w += B64[v >> 6] + B64[v & 63];
  }
  return w;
}
async function page(browser, set, opts = {}) {
  const jfAsks = [];
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const ctx = await browser.newContext(opts.phone ? { userAgent: IPHONE, hasTouch: true } : {});
  const facts = new Map(set.map(t => [songKey({ artist: t.Artists[0], name: t.Name }), t.fact]));
  await ctx.route(API, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const ok = o => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(o) });
    switch (body.action) {
      case "track-fix": (opts.fixes || []).push(body); return ok({ ok: true, saved: 1 });
      case "home": return ok({ name: "Sim", server: JF, admin: !!opts.admin, music: { library: "lib" }, games: {}, kids: { open: false } });
      case "music-facts": return ok({ facts: (body.keys || []).filter(k => facts.has(k)).map(k => ({ k, ...facts.get(k) })), fixes: [] });
      case "facts-all": return ok({ rows: [...facts].map(([k, f]) => [k, f.len, f.bpm, f.bpm_conf]), more: false, fixes: [] });
      case "music-wave": { const t = set.find(x => songKey({ artist: x.Artists[0], name: x.Name }) === body.k); return ok({ wave: t?.bassFrom || t?.fade ? [...Array(200)].map((_, k) => { const at = (k + 0.5) * t.audio.secs / 200; return at > t.audio.secs - (t.fade || 0) ? "88" : at < FIRST + (t.bassFrom || 0) * BAR ? (t.thin ? "zn" : "z0") : "zz"; }).join("") : "zz".repeat(200), w3: opts.w3 && t ? w3Of(t) : null }); }
      case "music-styles": return ok({ styles: [{ id: "house", name: "House", near: [], g: "house", bpm: [118, 135], e: 7 }, { id: "funk", name: "Funk", near: [], g: "funk", bpm: [90, 130], e: 6 }, { id: "disco", name: "Disco", near: ["house", "funk"], g: "disco", bpm: [110, 130], e: 6 }], artists: {}, albums: {}, untagged: "guess" });
      default: return ok({});
    }
  });
  if (opts.ls) await ctx.addInitScript(ls => { window.__ls = ls; }, opts.ls);
  await ctx.addInitScript(([jf]) => {
    localStorage.setItem("deise-members", "simtoken");
    localStorage.setItem("deise-jellyfin", JSON.stringify({ server: jf, userId: "u", token: "x", name: "sim" }));
    localStorage.setItem("deise-mixer", "auto");
    for (const [k, v] of Object.entries(window.__ls || {})) localStorage.setItem(k, v);
    // a stand-in USB controller: window.__midi([status, number, value]) sends a message from it
    const input = { name: "Sim DJ Controller", onmidimessage: null };
    const access = { inputs: new Map([["sim", input]]), outputs: new Map(), onstatechange: null };
    navigator.requestMIDIAccess = async () => access;
    window.__midi = bytes => input.onmidimessage?.({ data: new Uint8Array(bytes) });
  }, [JF]);
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", e => errors.push(String(e)));
  p.on("request", r => { if (r.url().includes("/jf/Items") || r.url().includes("/jf/Artists")) jfAsks.push(r.url()); });
  await p.goto(`http://localhost:${PORT}${opts.path || "/members/sounds/"}?djtest`);
  if (opts.bare) return { p, ctx, errors, jfAsks, info: () => p.evaluate(() => deiseTest.info()) };
  await p.waitForFunction(() => window.deiseTest, null, { timeout: 15000 });
  await p.mouse.click(5, 5);
  if (!opts.phone && !opts.jukebox) await p.evaluate(() => deiseTest.open());
  await p.evaluate(items => deiseTest.play(items), set.map(({ audio, fact, ...t }) => t));
  await p.waitForFunction(() => { const i = deiseTest.info(); return i.at === 0 && !i.decks[i.onAir].paused && i.decks[i.onAir].pos > 0.5; }, null, { timeout: 15000 });
  return { p, ctx, errors, info: () => p.evaluate(() => deiseTest.info()) };
}
// wait until fn(info) is true (checks every 250 ms), or fail after ms
async function until(s, fn, ms, what) {
  const t0 = Date.now();
  for (;;) { const i = await s.info(); if (fn(i)) return i; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}\n${JSON.stringify(i)}`); await sleep(250); }
}
const check = (c, msg, i) => { if (!c) throw new Error(`${msg}\n${JSON.stringify(i)}`); };
// put the playing record `lead` seconds before the planned mix
async function toMix(s, lead = 6) {
  const i = await until(s, i => i.plan?.ok, 15000, "a plan");
  await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i.onAir, i.plan.at - lead]);
  return until(s, i => i.fading, (lead + 6) * 1000, "the mix to start");
}

const SCENARIOS = {
  // the incoming record's start is refused (play() rejects): the log says so and the record still comes in
  // (owner, 31 Dec: after Hear next mix the second record was never heard, with nothing in the log)
  // owner's log, 31 Dec 22:23 (and 21:58): Hear next mix, then the next record "wouldn't start (NotSupportedError;
  // ... error 4, converted stream)" and it stayed silent: its id was from before the night's AAC swap. Its
  // current copy comes in instead, and the music never stops
  async mixGone(b) {
    // (as it most likely went: the record failed as it was got ready, and its current copy wasn't found then,
    // the server being slow; by the mix the server answers again)
    fault.gone = new Set(["t2", "t2new"]);
    try {
      const s = await page(b, SETS.gone);
      await until(s, i => i.plan?.ok || i.decks.some(d => d.tid === "t2"), 20000, "the next record asked for");
      await s.p.evaluate(() => deiseTest.hear()); await sleep(3000);
      fault.gone = new Set(["t2"]);
      const i1 = await until(s, i => i.at >= 1 && !i.decks[i.onAir].paused && i.decks[i.onAir].pos > 1 && i.decks[i.onAir].tid !== "t1", 40000, "a record playing after the mix");
      const log = await s.p.evaluate(() => deiseTest.log().map(e => e.why).join(" | "));
      console.log("   log:", log.slice(0, 400), "| on air:", i1.decks[i1.onAir].tid, "at", i1.at);
      check(["t2new", "t3"].includes(i1.decks[i1.onAir].tid), `the current copy (or the record after) plays (${i1.decks[i1.onAir].tid})`, i1);
      return s;
    } finally { fault.gone = new Set(); }
  },
  // each channel shows the record's measured loudness, the DJ's trim and the level now (owner, 1 Jan)
  async levels(b) {
    const s = await page(b, SETS.quiet);
    await sleep(2500);
    const t0 = await s.p.evaluate(() => [document.getElementById("ld0").textContent, document.getElementById("ld1").textContent]);
    check(/LUFS/.test(t0.join(" ")) && /dB now/.test(t0.join(" ")), `loudness and level shown (${t0.join(" | ")})`, {});
    if (process.env.SHOT) await s.p.locator("#mixer").screenshot({ path: process.env.SHOT });
    return s;
  },
  async mixRefused(b) {
    const s = await page(b, SETS.plain);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    await s.p.evaluate(i => deiseTest.failNextPlay(1 - i), i0.onAir);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 6]);
    const i1 = await until(s, i => i.at === 1 && !i.decks[i.onAir].paused && i.decks[i.onAir].pos > 1, 20000, "the new record playing");
    const log = await s.p.evaluate(() => deiseTest.log().map(e => e.why).join(" | "));
    check(/wouldn't start \(AbortError; ready/.test(log), `said in the log (${log.slice(0, 300)})`, i1);
    return s;
  },

  // two dance records: the blend is as long as the longer of the old record's outro (16 bars) and the new
  // one's intro (32), starting before the outro (owner's logs, 31 Dec: 32-bar blends 8 of 10 👍)
  // the same with hand mixes of about 16 bars learnt (owner's log, 31 Dec 22:45-22:54: every blend "16 bars as
  // you usually mix", none at 32): two dance records still go by their own intro and outro
  async longFitLearnt(b) {
    const now = Date.now(), mix = n => ({ lid: "mix-" + n, t: "mix", a: "x|a" + n, b: "x|b" + n, aa: "x", ba: "x", at: now - n * 60e3, bars: [14, 16, 18][n], bass: false, secs: 50 });
    const s = await page(b, [mk(1), mk(2, { i: 32 }), mk(3)], { ls: { "deise-lessons": JSON.stringify([mix(0), mix(1), mix(2)]) } });
    const i0 = await toMix(s);
    check(i0.plan.bars === 32, `32 bars, the new record's intro, whatever the hand mixes say (${i0.plan.bars}: ${i0.plan.why})`, i0);
    return s;
  },
  // a new record whose beat drifts comes in on its first beat, not 16 bars into its intro (owner's log, 31 Dec
  // 22:52: H Foundation "Hear Dis Sound", steady false, "beats clashed at the start")
  async lateInDrift(b) {
    const s = await page(b, [mk(1, { o: 0 }), Object.assign(mk(2, { secs: 200, i: 24, bassFrom: 24 }), { fact: { ...mk(2, { secs: 200, i: 24 }).fact, steady: false, bpm_conf: 0.9 } }), mk(3)]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    // (at most 8 bars in on a drifting beat: 16 clashed on 31 Dec, none left the whole intro playing on 1 Jan)
    check(/comes in 8 bars into its intro/.test(i0.plan.why), `a drifting beat comes in 8 bars in, not 16 or none (${i0.plan.why})`, i0);
    return s;
  },
  // an intro with a kick but no bassline (Undercover Agency "Dem Can't Find Us": intro bass about two thirds of
  // the body's for the first minute; the scan said no intro): it still comes in later, so its full bass is in
  // (owner's log, 1 Jan 03:02: "lost the beat and the mix")
  // disco (owner, 1 Jan 14:40: "the blends from end to start of tracks seem hard work every time"): an old
  // record that fades out: the new one drops in on the beat, on the last phrase before the fade
  async discoDrop(b) {
    const s = await page(b, [mk(1, { secs: 150, genre: "Disco", fade: 24, steady: false }), mk(2, { secs: 150, genre: "Disco", steady: false }), mk(3, { genre: "Disco" })]);
    // (the plan moves once the old record's track picture has come: wait for it to settle)
    await until(s, i => i.plan?.ok, 20000, "a plan"); await sleep(2500);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    // (on the last 8-bar phrase at least 8 bars before the fade: owner, 1 Jan 19:20, the cuts were "a little too late")
    // (on the outro's first bar when it starts 4+ bars before the fade, else an 8-bar phrase 8+ bars before it)
    const fadeAt = 150 - 24, o = Math.floor((150 - FIRST) / BAR) - 16, k8 = Math.floor((fadeAt - 8 * BAR - FIRST) / BAR / 8) * 8;
    const ok = [o, k8].map(k => FIRST + k * BAR).some(x => Math.abs(i0.plan.at - x) < 0.05) && i0.plan.at <= fadeAt - 3.5 * BAR;
    check(i0.plan.bars === 0 && /drops in on the beat/.test(i0.plan.why) && ok, `a disco drop-in well before the fade, on the outro or an 8-bar phrase (at ${i0.plan.at?.toFixed(1)}, fade ${fadeAt}: ${i0.plan.why})`, i0);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 8]);   // (8 s: a seek works the plan out again, and it must still reach this bar)
    const i1 = await until(s, i => i.onAir !== i0.onAir && i.lastMove, 20000, "the mix");
    check(i1.lastMove === "echo", `it plays as the echo drop-in (${i1.lastMove})`, i1);
    return s;
  },
  // live drums: the scan's grid is 0.1 s early by the end of the old record (its real kick is later): the drop
  // moves onto the kick the page hears (owner, 1 Jan 19:20: "a little too late, dropped or off the beat")
  async discoKick(b) {
    // the real drummer is a touch slower than the scan's tempo: 0.03 s behind its grid by bar 19, 0.09 s by the drop
    const s = await page(b, SETS.discoKick);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    const at0 = i0.plan.at;
    // the record's opening bars first (where the page learns its own delay), then on to the drop
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, FIRST + 15.5 * BAR]);
    await sleep(14000);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, at0 - 8 * BAR]);
    const i1 = await until(s, i => /kick/.test(i.plan?.why || ""), 30000, "the kick lock");
    const k = await s.p.evaluate(() => window.__kick);
    const want = (at0 - FIRST) / (240 / (127.9)) * (240 / 127.9 - BAR) - 0.03;
    check(/on the old record's kick/.test(i1.plan.why) && i1.plan.at - at0 > 0.035 && i1.plan.at - at0 < 0.085, `the drop moved onto the real kick (${(i1.plan.at - at0).toFixed(3)} s, about ${want.toFixed(3)} expected: ${i1.plan.why}; ${JSON.stringify(k)})`, i1);
    return s;
  },
  // disco skill 1 (owner 1 Jan 20:57): the old record's drum break looped on its real kick. A live drummer a touch
  // slower than the scan (its 2 bars 3.4 ms longer than the grid's, 0.1 s behind it by then): the loop is cut on the
  // kicks the page hears, plays from memory, keeps every beat even across the jump back, and the new record comes
  // in over it on the loop's tempo
  async discoLoop(b) {
    const beat = 60 / (BPM * LOOP_DRIFT);
    const s = await page(b, SETS.discoLoop, { w3: true });
    const i0 = await until(s, i => i.plan?.ok && /drum break looped/.test(i.plan.why || ""), 20000, "a loop plan");
    check(Math.abs(i0.plan.at - (FIRST + 64 * BAR)) < 0.01 && i0.plan.bars === 16, `the loop starts where the break ends, a 16-bar mix over it (at ${i0.plan.at.toFixed(2)}: ${i0.plan.why})`, i0);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, FIRST + 57 * BAR]);
    const i1 = await until(s, i => /on its kick|no loop/.test(i.plan?.why || ""), 30000, "the loop made");
    const lp = await s.p.evaluate(() => window.__loop);
    check(/on its kick/.test(i1.plan.why) && lp && Math.abs(lp.L - 8 * beat) < 0.0015, `cut on the real kicks: ${lp?.L?.toFixed(4)} s, the drummer's 2 bars ${(8 * beat).toFixed(4)}, the grid's ${(2 * BAR).toFixed(4)} (${i1.plan.why})`, i1);
    const i2 = await until(s, i => i.fading, 20000, "the mix over the loop");
    const on = await s.p.evaluate(s0 => deiseTest.looping(s0), i0.onAir);
    check(!!on, "the loop is playing in place of the record", i2);
    // every beat in the loop, across two jumps back: the kick band's peaks
    const pts = await s.p.evaluate(s0 => deiseTest.kickTrace(s0, 9000), i0.onAir);
    const mx = Math.max(...pts.map(p => p[1] || 0)), peaks = [];
    for (let j = 2; j < pts.length - 2; j++) { const v = pts[j][1]; if (v > mx * 0.35 && v >= pts[j - 1][1] && v >= pts[j + 1][1] && v >= pts[j - 2][1] && v >= pts[j + 2][1] && (!peaks.length || pts[j][0] - peaks[peaks.length - 1] > beat * 0.6)) peaks.push(pts[j][0]); }
    const gaps = peaks.slice(1).map((t, j) => t - peaks[j]).filter(g => g < beat * 1.5), worst = Math.max(...gaps.map(g => Math.abs(g - beat)));
    console.log(`  loop ${lp.L.toFixed(4)} s (drummer ${(8 * beat).toFixed(4)}, grid ${(2 * BAR).toFixed(4)}); ${gaps.length} beats, worst ${Math.round(worst * 1000)} ms off`);
    check(gaps.length >= 10 && worst < 0.015, `the loop keeps the beat: ${gaps.length} beats, worst ${Math.round(worst * 1000)} ms off ${Math.round(beat * 1000)} ms (the kick band sampled every 5 ms)`, i2);
    const i3 = await until(s, i => !i.fading && i.lastMove, 30000, "the mix done");
    check(!/drifted apart/.test(i3.lastWhy || "") && !(await s.p.evaluate(s0 => deiseTest.looping(s0), i0.onAir)), `the mix finishes on the beat and the loop stops (${i3.lastWhy})`, i3);
    return s;
  },
  // a break too near the end for 16 bars (skills test 2 Jan 10:55, Money Money faded out, "the plan ran past the end of
  // this copy"): an 8-bar mix over the loop, not a fade
  async discoLoopEnd(b) {
    const s = await page(b, SETS.discoLoopEnd, { w3: true });
    const i0 = await until(s, i => i.plan?.ok && /drum break looped/.test(i.plan.why || ""), 20000, "a loop plan");
    check(i0.plan.bars === 8 && i0.plan.at + i0.plan.len <= 140 + 1, `8 bars over the loop, ending by the record's end (at ${i0.plan.at.toFixed(2)}, ${i0.plan.bars} bars)`, i0);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, FIRST + 57 * BAR]);
    const i2 = await until(s, i => i.fading, 30000, "the mix over the loop");
    check(i2.lastMove !== "fade" && !/ran past the end/.test(i2.lastWhy || ""), `a mix over the loop, not a fade (${i2.lastMove}: ${i2.plan?.why || i2.lastWhy})`, i2);
    return s;
  },
  // disco skill 2 (owner 1 Jan 22:19, "more scope on creating a loop"): a break partway through a long record, 2 minutes
  // in and past 40%, is where the DJ leaves, looping it; the log says where
  async discoLeave(b) {
    const s = await page(b, SETS.discoLeave, { w3: true });
    const i0 = await until(s, i => i.plan?.ok && /break/.test(i.plan.why || ""), 20000, "a plan at the break");
    check(Math.abs(i0.plan.at - (FIRST + 74 * BAR)) < 0.01 && /leaving at the old record's break \(2:19 of 4:5\d\), looped \(2 bars\)/.test(i0.plan.why), `leaves at the break, looped (${i0.plan.at.toFixed(1)}: ${i0.plan.why})`, i0);
    // a jump to 3 s before the mix lands after the bars the loop needs: a plain short blend there, and the log says so in
    // one clear line (owner's log, 1 Jan 21:34 said "looped" and "no loop" together)
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 3]);
    const i1 = await until(s, i => i.fading, 15000, "the mix");
    const why = (await s.p.evaluate(() => deiseTest.log()))[0]?.why || "";
    check(/a short blend at the old record's drum break, with no loop \(the record was moved past its break\)/.test(why) && !/looped/.test(why), `one clear line in the log (${why})`, i1);
    return s;
  },
  // Hear next mix (8 s before the mix) still leaves the page the break's bars to keep: the loop is made
  async discoLeaveHear(b) {
    const s = await page(b, SETS.discoLeave, { w3: true });
    await until(s, i => i.plan?.ok && /break/.test(i.plan.why || ""), 20000, "a plan at the break");
    await s.p.evaluate(() => deiseTest.hear());
    const i1 = await until(s, i => i.fading, 20000, "the mix");
    const why = (await s.p.evaluate(() => deiseTest.log()))[0]?.why || "";
    check(/looped \(2 bars\).*on its kick/.test(why), `the loop is made after Hear next mix (${why})`, i1);
    return s;
  },
  // the same at 112 BPM, where the bars to keep start more than 8 s before the mix (owner's set, 2 Jan 11:48-11:53:
  // "the record was moved past its break" after Hear next mix)
  async discoLeaveHearSlow(b) {
    const s = await page(b, [mk(57, { secs: 340, genre: "Disco", steady: false, brk: [70, 4], bpm: 112 }), mk(58, { secs: 170, genre: "Disco", steady: false, key: "9A", bpm: 112 }), mk(59, { genre: "Disco", bpm: 112 })], { w3: true });
    await until(s, i => i.plan?.ok && /break/.test(i.plan.why || ""), 20000, "a plan at the break");
    await s.p.evaluate(() => deiseTest.hear());
    const i1 = await until(s, i => i.fading, 30000, "the mix");
    const why = (await s.p.evaluate(() => deiseTest.log()))[0]?.why || "";
    check(/looped \(2 bars\).*on its kick/.test(why), `the loop is made after Hear next mix at 112 BPM (${why})`, i1);
    return s;
  },
  // into a disco 12-inch on drifting beats: a 16-bar blend that plays through, not a drop-in (owner's set 2 Jan 12:49)
  async discoTwelve(b) {
    const s = await page(b, SETS.discoTwelve);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(i0.plan.bars === 16 && /into a 12-inch/.test(i0.plan.why), `a 16-bar blend into the 12-inch (${i0.plan.bars}: ${i0.plan.why})`, i0);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 4]);
    await until(s, i => i.fading, 20000, "the blend");
    const i2 = await until(s, i => !i.fading && i.lastMove, 45000, "the blend done");
    check(i2.lastMove !== "fade" && !/drifted apart/.test(i2.lastWhy || ""), `the blend plays through (${i2.lastMove}: ${i2.lastWhy})`, i2);
    return s;
  },
  // keys that clash on two drifting disco records: a drop-in, marked in the log
  async discoClash(b) {
    const s = await page(b, [mk(1, { secs: 200, genre: "Disco", key: "8A", steady: false }), mk(2, { secs: 200, genre: "Disco", key: "2A", bassFrom: 16, steady: false }), mk(3, { genre: "Disco" })]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(i0.plan.bars === 0 && /\(keys clash\)/.test(i0.plan.why), `clashing keys: a drop-in that says so (${i0.plan.bars}: ${i0.plan.why})`, i0);
    // (the new record's bass comes in 16 bars in: the drop-in lands there, not on its thin intro; owner's log 1 Jan 21:36)
    check(Math.abs(i0.plan.startB - (FIRST + 16 * BAR)) < 0.05 && /full beat \(bar 16\)/.test(i0.plan.why), `the drop-in comes in at the new record's full beat (${i0.plan.startB?.toFixed(2)}: ${i0.plan.why})`, i0);
    return s;
  },
  // the new record's bass in at bar 4 (Car Wash: 3 bars of claps first; owner's set 2 Jan 11:13, "a bit far apart"):
  // the drop-in lands on bar 4, not on the claps
  async discoDrop4(b) {
    const s = await page(b, [mk(1, { secs: 200, genre: "Disco", key: "8A", steady: false }), mk(2, { secs: 200, genre: "Disco", key: "2A", bassFrom: 4, steady: false }), mk(3, { genre: "Disco" })]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(Math.abs(i0.plan.startB - (FIRST + 4 * BAR)) < 0.05 && /full beat \(bar 4\)/.test(i0.plan.why), `the drop-in comes in at bar 4, where the bass starts (${i0.plan.startB?.toFixed(2)}: ${i0.plan.why})`, i0);
    return s;
  },
  // two funk/pop-style records that are full songs at the join (no outro, no beat intro): a drop-in, not a long
  // blend of two songs (owner's log, 1 Jan 19:54, Move Your Feet -> Coma Cat, "didn't blend well")
  async fullSongs(b) {
    const bars = Math.floor((150 - FIRST) / BAR);
    // (on live drums: a drop-in; on two steady beats a 4-bar overlap since 2 Jan, skills test, Kylie -> Fiesta Mágica
    // "switched too fast")
    const s = await page(b, [mk(1, { secs: 150, genre: "Funk", o: bars, i: 0, steady: false }), mk(2, { secs: 150, genre: "Funk", i: 0, steady: false }), mk(3, { genre: "Funk" })]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(i0.plan.bars === 0 && /two full songs/.test(i0.plan.why), `two full songs on live drums: a drop-in (${i0.plan.bars}: ${i0.plan.why})`, i0);
    await s.p.close();
    const s2 = await page(b, [mk(4, { secs: 150, genre: "Funk", o: bars, i: 0 }), mk(5, { secs: 150, genre: "Funk", i: 0 }), mk(6, { genre: "Funk" })]);
    const j0 = await until(s2, i => i.plan?.ok, 20000, "a plan");
    check(j0.plan.bars === 4 && /4-bar overlap/.test(j0.plan.why), `two full songs on steady beats: a 4-bar overlap (${j0.plan.bars}: ${j0.plan.why})`, j0);
    await s2.p.evaluate(([d, x]) => deiseTest.seek(d, x), [j0.onAir, j0.plan.at - 4]);
    const j1 = await until(s2, i => !i.fading && i.at === 1, 40000, "the overlap to finish");
    check(j1.at === 1, "the new record plays on after the overlap", j1);
    return s2;
  },
  // two disco records with no fade and a beat intro on the new one: still the short blend
  async discoBlend(b) {
    // (a drum intro: its first 8 bars are kick and bass only in its 3-band picture. Since 1 Jan 21:30 no room to blend
    // means a drop-in, where before two drifting disco records got a loose blend of two songs)
    const s = await page(b, SETS.discoBlend, { w3: true });
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(!i0.plan.nolap && i0.plan.bars > 0, `a beat intro and no fade: a blend (${i0.plan.nolap || i0.plan.style} ${i0.plan.bars}: ${i0.plan.why})`, i0);
    return s;
  },
  async lateInThin(b) {
    const s = await page(b, [mk(1, { o: 0 }), mk(2, { secs: 200, i: 0, bassFrom: 24, thin: true }), mk(3)]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(/comes in \d+ bars into its intro/.test(i0.plan.why), `a thin-bass intro: comes in later (${i0.plan.why})`, i0);
    return s;
  },
  // the new record's bassline comes in 32 bars into its intro (a long thin one): the late start alone can't bring
  // it to the middle of a 16-bar blend, so 32 bars, the old record's end looped (owner, 1 Jan: "yes" to the loop)
  async loopLateBass(b) {
    const s = await page(b, [mk(1), mk(2, { secs: 200, i: 16, bassFrom: 32, thin: true }), mk(3)]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    check(i0.plan.bars === 32 && i0.plan.loop && /basses swap when the new record's bassline comes in/.test(i0.plan.why), `32 bars with the old record's end looped (${i0.plan.bars}, loop ${JSON.stringify(i0.plan.loop)}: ${i0.plan.why})`, i0);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 4]);
    const i1 = await until(s, i => !i.fading && i.at === 1, 120000, "the mix to finish");
    check(!/fade/.test(i1.lastMove) && !i1.decks[i1.onAir].paused, `a real blend, the new record playing (${i1.lastMove})`, i1);
    return s;
  },
  async longFit(b) {
    const s = await page(b, [mk(1), mk(2, { i: 32 }), mk(3)]);
    const i0 = await toMix(s);
    const outStart = FIRST + (Math.floor((150 - FIRST) / BAR) - 16) * BAR;
    check(i0.plan.bars === 32, `32 bars, the new record's intro (${i0.plan.bars}: ${i0.plan.why})`, i0);
    check(i0.plan.at < outStart - 1 && i0.plan.at + 32 * BAR <= 150, `starts before the old record's outro and ends with it (at ${i0.plan.at.toFixed(1)}, outro ${outStart.toFixed(1)})`, i0);
    const i1 = await until(s, i => !i.fading, 90000, "the mix to finish");
    check(i1.at === 1 && !/fade/.test(i1.lastMove), `a real blend (${i1.lastMove})`, i1);
    return s;
  },
  // 🚫 in the mix log keeps a record out of DJ sets: saved on the server, gone from the queue
  async keepOut(b) {
    const fixes = [];
    const s = await page(b, [mk(1), mk(2), mk(3), mk(4)], { admin: true, fixes });
    await toMix(s);
    await until(s, i => !i.fading && i.at === 1, 80000, "the first mix to finish");
    await s.p.evaluate(() => deiseTest.openLog()); await sleep(300);
    const btn = s.p.locator('#mxll [data-out="0"]');
    check(await btn.count() === 1, "a 🚫 button on the mix", {});
    await btn.click(); await sleep(500);
    check(fixes.length === 1 && fixes[0].fix?.skip === true && fixes[0].k === "simartist|track2", `saved as "never plays" for Track 2 (${JSON.stringify(fixes)})`, fixes);
    check(await s.p.locator('#mxll [data-out="0"]').getAttribute("aria-pressed") === "true", "the button shows it's kept out", {});
    // a record further down the queue goes from it straight away
    await s.p.evaluate(() => deiseTest.keepOut("simartist|track4", "Sim Artist – Track 4", true)); await sleep(300);
    const q = await s.p.evaluate(() => deiseTest.queueIds());
    check(!q.includes("t4") && q.includes("t3"), `Track 4 left the queue, Track 3 stays (${q})`, q);
    await btn.click(); await sleep(500);
    check(fixes.length === 3 && fixes[2].fix?.skip === false, "pressed again: let back in", fixes);
    return s;
  },
  // the skills test run: a fixed list, its mixes marked TEST, its votes and plays teach the DJ nothing
  async skillTest(b) {
    const s = await page(b, [mk(1), mk(2), mk(3), mk(4)], { admin: true });
    await s.p.evaluate(() => deiseTest.openLog()); await sleep(300);
    check(await s.p.locator("#mxltest").isVisible(), "a Skills test button in Set & log for admins", {});
    await s.p.evaluate(() => deiseTest.skillTest(["t2", "t3", "t4"])); await sleep(1500);
    const q = await s.p.evaluate(() => deiseTest.queueIds());
    check(q.join() === "t2,t3,t4", `the queue is the test list (${q})`, q);
    check(!(await s.p.evaluate(() => document.getElementById("keepon").checked)), "keep going is off for the test", {});
    const l0 = await s.p.evaluate(() => deiseTest.learnt());
    await toMix(s);
    await until(s, i => !i.fading && i.at === 1, 80000, "the first test mix to finish");
    const log = await s.p.evaluate(() => deiseTest.log());
    check(log[0]?.test === true && /^TEST 1 of 2, skill 1: /.test(log[0].why), `the mix is marked TEST with its skill (${log[0]?.why})`, log[0]);
    // (what the DJ did stays hidden until the mix is voted on: owner, 2 Jan 00:18, "make it loop this time and see do I notice")
    const shown = () => s.p.evaluate(() => document.querySelector("#mxll li small")?.textContent || "");
    const before = await shown();
    check(/vote first/.test(before) && !/BPM/.test(before), `before the vote only the test's skill shows (${before})`, {});
    await s.p.evaluate(() => deiseTest.vote(0, -1)); await sleep(300);
    const after = await shown();
    check(/BPM/.test(after), `after the vote, what the DJ did (${after})`, {});
    const l1 = await s.p.evaluate(() => deiseTest.learnt()), pk = await s.p.evaluate(() => deiseTest.playedKeys());
    check(l1 === l0, `its 👎 teaches the DJ nothing (${l0} -> ${l1} lessons)`, {});
    check(!pk.includes("simartist|track2") && !pk.includes("simartist|track3"), `the test records don't count as played (${pk})`, pk);
    return s;
  },
  // loudness evened out both ways on the decks: loud records down (at most 6 dB), quiet ones up (at most 8)
  async quietGain(b) {
    const s = await page(b, SETS.quiet);
    const i0 = await toMix(s);
    const g = await s.p.evaluate(() => deiseDJ.state().decks.map(d => d.knobs.gain));
    const on = i0.decks.findIndex(d => d.tid === "t1"), nx = 1 - on;
    check(g[on] === -5, `the loud record (-9 LUFS) comes down 5 dB (${g[on]})`, i0);
    check(g[nx] === 6, `the quiet one (-19.6 LUFS) goes up 6 dB (${g[nx]})`, i0);
    const caps = await s.p.evaluate(() => [deiseTest.gainFor(-26), deiseTest.gainFor(-3), deiseTest.gainFor(null)]);
    check(caps[0] === 8 && caps[1] === -6 && caps[2] === 0, `at most +8 / -6, none when not measured (${caps})`, i0);
    return s;
  },
  // a mix on its own, nothing touched
  async baseline(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s);
    const i1 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i1.at === 1 && i1.onAir !== i0.decks.findIndex(d => d.tid === "t1"), "the new record is on air", i1);
    check(!/fade/.test(i1.lastMove), `a real blend, not a plain fade (${i1.lastMove})`, i1);
    return s;
  },
  // a new record whose intro is longer than the blend comes in later: its beat is in when the old one leaves
  async lateIn(b) {
    const s = await page(b, SETS.lateIn);
    const i0 = await toMix(s);
    // its bass comes in 24 bars in: skip whole 8-bar phrases so it arrives by the middle of the blend
    const p = i0.plan, skip = Math.min(16, Math.ceil((24 - p.bars / 2) / 8) * 8), want = FIRST + skip * BAR;
    check(Math.abs(p.startB - want) < 0.05, `comes in ${skip} bars into its intro (startB ${p.startB?.toFixed(2)}, want ${want.toFixed(2)})`, i0);
    check(/comes in \d+ bars into its intro/.test(p.why), "the log says why", i0);
    const i1 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i1.at === 1 && !/fade/.test(i1.lastMove), `a real blend (${i1.lastMove})`, i1);
    return s;
  },
  // scrub the NEW record during the mix (owner, 21 Dec: "skipped in the middle of a good mix"): it moves by
  // whole bars, the mix carries on as planned and finishes as a real blend, not an echo-out
  async seekNew(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s); await sleep(4000);
    const p0 = i0.decks[i0.onAir].pos;
    await s.p.evaluate(d => deiseTest.seek(d, 60), i0.onAir);
    await sleep(1500);
    const i1 = await s.info();
    check(i1.fading && i1.at === 1 && i1.onAir === i0.onAir, "the mix carries on", i1);
    const moved = i1.decks[i1.onAir].pos - p0;
    check(Math.abs(((moved - 5.5) / BAR) - Math.round((moved - 5.5) / BAR)) < 0.15 && i1.decks[i1.onAir].pos > 55, `the new record moved by whole bars (${moved.toFixed(2)} s)`, i1);
    const i2 = await until(s, i => !i.fading, 60000, "the mix to finish");
    check(i2.at === 1 && !/drifted/.test(i2.lastWhy) && i2.lastMove !== "echo", `finished as a blend (${i2.lastMove}: ${i2.lastWhy})`, i2);
    return s;
  },
  // scrub the OLD record during the mix: it moves by whole bars, the mix carries on and finishes
  async seekOld(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s); await sleep(4000);
    const old = 1 - i0.onAir;
    await s.p.evaluate(d => deiseTest.seek(d, 40), old);
    await sleep(1500);
    const i1 = await s.info();
    check(i1.fading && i1.at === 1 && i1.decks[old].tid === "t1" && !i1.decks[old].paused && Math.abs(i1.decks[old].pos - 42) < 2, "the old record moved and the mix carries on", i1);
    const i2 = await until(s, i => !i.fading, 60000, "the mix to finish");
    check(i2.at === 1 && i2.decks[i2.onAir].tid === "t2" && !/drifted/.test(i2.lastWhy), `finished as a blend (${i2.lastWhy})`, i2);
    return s;
  },
  // skip ahead in the playing record, past where the mix was planned: a new plan, a real mix
  async seekPast(b) {
    const s = await page(b, SETS.plain);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at + 4 * BAR]);
    await sleep(1500);
    const i1 = await until(s, i => i.fading, 40000, "a mix");
    const i2 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i2.at === 1, "next record on", i2);
    check(!/fade/.test(i2.lastMove), `still a blend (${i2.lastMove}: ${i2.lastWhy})`, i2);
    return s;
  },
  // skip back to the start of the record: the mix happens at the planned place again
  async seekBack(b) {
    const s = await page(b, SETS.plain);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - 8]);
    await sleep(3000);
    await s.p.evaluate(d => deiseTest.seek(d, 5), i0.onAir);
    await sleep(3000);
    const i1 = await s.info();
    check(!i1.fading && i1.at === 0 && i1.decks[i1.onAir].pos < 12, "back at the start, no mix", i1);
    return s;
  },
  // drag the playing record's big waveform to the left: it jumps forward by whole beats
  async waveScrub(b) {
    const s = await page(b, SETS.plain);
    await sleep(2000);
    const i0 = await s.info(), d = i0.onAir;
    const box = await s.p.locator(`#wv${d}`).boundingBox();
    check(box && box.width > 50, "waveform on screen", i0);
    const y = box.y + box.height / 2, x = box.x + box.width / 2;
    // (the deck's own clock before and after, read in the page, so a busy test machine doesn't matter)
    const clk = () => s.p.evaluate(d => [document.querySelectorAll("audio")[d].currentTime + (+document.querySelectorAll("audio")[d].dataset.off || 0), performance.now()], d);
    const [before, t0] = await clk();
    await s.p.mouse.move(x, y); await s.p.mouse.down(); await s.p.mouse.move(x - box.width / 4, y, { steps: 5 }); await s.p.mouse.up();
    await sleep(700);
    const [after, t1] = await clk();
    const i1 = await s.info(), moved = i1.decks[d].pos - before;
    check(moved > 1.5, `moved forward (${moved.toFixed(2)} s)`, i1);
    const beat = 60 / BPM, ph = ((after - FIRST) % beat + beat) % beat;
    // still on the same beat phase as the clock it was playing to (allowing for the time that passed)
    const want = (((before + (t1 - t0) / 1000) - FIRST) % beat + beat) % beat;
    check(Math.min(Math.abs(ph - want), beat - Math.abs(ph - want)) < 0.12, `kept on the beat (${ph.toFixed(3)} vs ${want.toFixed(3)})`, i1);
    // a click on the right half jumps ahead too
    const p0 = (await s.info()).decks[d].pos;
    await s.p.mouse.click(x + box.width / 4, y); await sleep(500);
    const i2 = await s.info();
    check(i2.decks[d].pos - p0 > 1.5, "click jumped ahead", i2);
    return s;
  },
  // scan v8's 3-band waveform: the big display draws bass (blue), mids (amber) and highs (cream)
  async wave3(b) {
    const s = await page(b, SETS.plain, { w3: true });
    await sleep(2500);
    const i0 = await s.info();
    const px = await s.p.evaluate(d => {
      const c = document.getElementById("wv" + d), g = c.getContext("2d"), im = g.getImageData(0, 0, c.width, c.height).data;
      const n = { blue: 0, amber: 0, white: 0 };
      for (let i = 0; i < im.length; i += 4) {
        const [r, gg, bb] = [im[i], im[i + 1], im[i + 2]];
        if (r === 0x2d && gg === 0x6b && bb === 0xff) n.blue++;
        else if (r === 0xff && gg === 0x9f && bb === 0x2e) n.amber++;
        else if (r === 0xf3 && gg === 0xe6 && bb === 0xd3) n.white++;
      }
      return n;
    }, i0.onAir);
    check(px.blue > 200 && px.amber > 200 && px.white > 50, `three colours drawn ${JSON.stringify(px)}`, i0);
    await s.p.locator("#mxwv").screenshot({ path: "/tmp/sim-wave3.png" }).catch(() => {});
    return s;
  },
  // hot cues: set one, play on, jump back to it: lands on it, still on the beat
  async hotCue(b) {
    const s = await page(b, SETS.plain);
    await sleep(1500);
    const d = (await s.info()).onAir;
    await s.p.evaluate(d => deiseTest.hot(d, 1), d);
    const cue = (await s.p.evaluate(d => deiseTest.hotcues(d), d))[1];
    const beat = 60 / BPM;
    check(cue != null && Math.abs(((cue - FIRST) / beat) - Math.round((cue - FIRST) / beat)) < 0.01, `cue on a beat (${cue})`, await s.info());
    await sleep(3000);
    await s.p.evaluate(d => deiseTest.hot(d, 1), d); await sleep(300);
    const i1 = await s.info(), p = i1.decks[d].pos;
    check(p - cue >= 0 && p - cue < beat + 0.5, `jumped back to the cue (${p.toFixed(2)} vs ${cue})`, i1);
    check(i1.at === 0 && !i1.fading, "no mix started", i1);
    return s;
  },
  // a 1-bar loop holds the record in place, and the decks go to Manual (the Auto plan can't run on a loop)
  async loop(b) {
    const s = await page(b, SETS.plain);
    await sleep(1500);
    const d = (await s.info()).onAir;
    await s.p.evaluate(d => deiseTest.loop(d, 1), d);
    const L = await s.p.evaluate(d => deiseTest.loopOf(d), d);
    let lo = 1e9, hi = 0;
    for (let i = 0; i < 25; i++) { const p = (await s.info()).decks[d].pos; lo = Math.min(lo, p); hi = Math.max(hi, p); await sleep(200); }
    check(lo >= L.a - 0.05 && hi <= L.b + 0.1, `stayed in the loop ${lo.toFixed(2)}-${hi.toFixed(2)} (${L.a.toFixed(2)}-${L.b.toFixed(2)})`, await s.info());
    check(await s.p.evaluate(() => deiseTest.mode()) === "manual", "decks went to Manual", await s.info());
    await s.p.evaluate(d => deiseTest.loop(d, 1), d); await sleep(3000);
    check((await s.info()).decks[d].pos > L.b + 0.5, "runs on after the loop is let go", await s.info());
    return s;
  },
  // beat jump: one bar on, the beat kept
  async beatJump(b) {
    const s = await page(b, SETS.plain);
    await sleep(1500);
    const d = (await s.info()).onAir, p0 = (await s.info()).decks[d].pos;
    await s.p.evaluate(d => deiseTest.jump(d, 1), d); await sleep(150);
    const p1 = (await s.info()).decks[d].pos;
    check(Math.abs(p1 - p0 - BAR) < 0.35, `jumped a bar (${(p1 - p0).toFixed(2)} s)`, await s.info());
    return s;
  },
  // "Hear next mix": the record jumps to 8 s before the planned mix, and the mix happens
  async hearNext(b) {
    const s = await page(b, SETS.plain);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    await s.p.evaluate(() => deiseTest.hear()); await sleep(400);
    const i1 = await s.info();
    check(Math.abs(i1.decks[i1.onAir].pos - (i0.plan.at - 8)) < 1, `jumped to 8 s before (${i1.decks[i1.onAir].pos.toFixed(1)} vs ${i0.plan.at})`, i1);
    await until(s, i => i.fading, 12000, "the mix to start");
    return s;
  },
  // owner, 31 Dec: Hear next mix on converted streams (each jump is a new request) with a slow
  // server gave a plain fade, "the songs are too short to blend"
  async hearLive(b) {
    const s = await page(b, [mk(1, { live: true, secs: 200 }), mk(2, { live: true }), mk(3, { live: true })]);
    const i0 = await until(s, i => i.plan?.ok, 20000, "a plan");
    await s.p.evaluate(() => deiseTest.hear()); await sleep(3000);
    let i = await s.info();
    const jumped = Math.abs(i.decks[i.onAir].pos - (i0.plan.at - 8)) < 4;
    check(i.at === 0 && (jumped || /can't jump/.test(i.msg)), `no skip: jumped, or said it can't yet (at ${i.at}, pos ${i.decks[i.onAir].pos.toFixed(1)}, msg "${i.msg}")`, i);
    // (not played through: the stand-in's 200 s converted stream reports 150 s in headless Chrome)
    return s;
  },
  // owner's log, 31 Dec: records "wouldn't play (error 4 at 0 s)" all day: the night's song list had ids of
  // FLACs since swapped for AAC copies with new ids. The next record is found again as its new copy, and
  // the mix still happens
  // the next record's id gone: found as soon as it's next, minutes before the mix (owner's log, 31 Dec 22:59:
  // "Not Enough" found a second before the mix, an echo-out instead of a blend)
  // the next record still listed but its file gone, no other copy (owner's log, 31 Dec 23:43: "The Funk
  // Phenomena", the mix "didn't start"): found as soon as it's next, and the one after it lined up instead
  async missingEarly(b) {
    fault.missing = new Set(["t2"]);
    try {
      const s = await page(b, SETS.plain);
      await sleep(4000);
      const q = await s.p.evaluate(() => deiseTest.queue());
      const log = await s.p.evaluate(() => deiseTest.log().map(e => e.why).join(" | "));
      check(["t2new", "t3"].includes(q[1]?.id) && /\(found early\)/.test(log), `its current copy (here one with the same name) or the record after it, lined up early (${JSON.stringify(q)}; ${log.slice(0, 200)})`, await s.info());
      const i1 = await toMix(s);
      check(i1.plan?.ok, "a planned mix into it", i1);
      return s;
    } finally { fault.missing = new Set(); }
  },
  async goneEarly(b) {
    fault.gone = new Set(["t2"]);
    try {
      const s = await page(b, SETS.gone);
      await sleep(4000);
      const q = await s.p.evaluate(() => deiseTest.queue());
      const log = await s.p.evaluate(() => deiseTest.log().map(e => e.why).join(" | "));
      check(q[1]?.id === "t2new" && /found early/.test(log), `swapped for its current copy early (${JSON.stringify(q)}; ${log.slice(0, 200)})`, await s.info());
      return s;
    } finally { fault.gone = new Set(); }
  },
  async goneNext(b) {
    fault.gone = new Set(["t2"]);
    try {
      const s = await page(b, SETS.gone);
      const i1 = await until(s, i => i.at === 1, 120000, "the next record");
      const q = await s.p.evaluate(() => deiseTest.queue());
      check(q[1]?.id === "t2new", `the next record is its new copy (${JSON.stringify(q)})`, i1);
      check(i1.decks[i1.onAir].tid === "t2new" && !/fade/.test(i1.lastMove || ""), `mixed into the new copy (${i1.lastMove}: ${i1.lastWhy})`, i1);
      return s;
    } finally { fault.gone = new Set(); }
  },
  // owner, 31 Dec 19:05: Hear next mix "stalled it at the end", then a plain fade. The scan measured a
  // longer copy of the song than the one playing: the planned mix point is past this copy's end, so the
  // jump landed on the last half second and the record ended
  async hearLonger(b) {
    const t1 = mk(1, { secs: 150 }), bars = Math.floor((200 - FIRST) / BAR);
    t1.fact = { ...t1.fact, len: 200, ends: 199.8, sec: { ...t1.fact.sec, n: bars, o: bars - 16 } };
    const s = await page(b, [t1, mk(2), mk(3)]);
    await sleep(3000);
    await s.p.evaluate(() => deiseTest.hear()); await sleep(1500);
    const i = await s.info();
    check(i.at === 0 && i.decks[i.onAir].pos < 140, `no jump to the end of the record (at ${i.at}, pos ${i.decks[i.onAir].pos.toFixed(1)}, msg "${i.msg}")`, i);
    return s;
  },
  // owner, 31 Dec 19:36: "stalling is when I use hear next mix or skip forward halfway through the track".
  // The jump's request gets no answer: the record must be asked for again within a few seconds, not 10
  async hearHang(b) {
    const s = await page(b, SETS.plain);
    await until(s, i => i.plan?.ok, 15000, "a plan");
    await sleep(2000);
    fault.rangeHang = 1;
    try {
      const t0 = Date.now();
      await s.p.evaluate(() => deiseTest.hear());
      const i0 = await s.info(), p0 = i0.decks[i0.onAir].pos;
      const i1 = await until(s, i => i.decks[i.onAir].pos > p0 + 1, 15000, "playing again after the jump");
      const secs = (Date.now() - t0) / 1000;
      check(secs < 7, `going again ${secs.toFixed(1)} s after the jump (want under 7)`, i1);
    } finally { fault.rangeHang = 0; }
    return s;
  },
  // owner's set, 2 Jan 15:30-15:35: the next record sat at 0 s ("ready 0, net 2, nothing loaded yet") and was asked for
  // again 4 times in 20 s without ever starting. Asked again at the same address, it stays stuck
  async nextStuck(b) {
    fault.stuck = new Set(["t2"]);
    try {
      const s = await page(b, SETS.plain);
      await until(s, i => i.plan?.ok || i.decks.some(d => d.tid === "t2"), 15000, "the next record on a deck");
      await sleep(2000);
      await s.p.evaluate(() => deiseTest.hear());
      const i1 = await until(s, i => i.at === 1 && i.decks[i.onAir].tid === "t2" && i.decks[i.onAir].pos > 2, 30000, "the stuck next record playing");
      check(!!i1, "the stuck next record got going when asked for again", i1);
      return s;
    } finally { fault.stuck = new Set(); }
  },
  // the owner's real pair: Hear next mix must give the planned move, not a plain fade
  async hearReal(b) {
    const s = await page(b, SETS.real1);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    await s.p.evaluate(() => deiseTest.hear()); await sleep(400);
    const log = [];
    for (let k = 0; k < 60; k++) { const i = await s.info(); log.push(`${k / 4}s at=${i.at} fading=${i.fading} A=${i.decks[0].tid}@${i.decks[0].pos.toFixed(1)} B=${i.decks[1].tid}@${i.decks[1].pos.toFixed(1)} plan=${JSON.stringify(i.plan)} ${i.lastMove}/${i.lastWhy}`); if (i.at === 1 && !i.fading) break; await sleep(250); }
    const i1 = await until(s, i => i.at === 1, 20000, "the next record");
    if (process.env.LOG) console.log(JSON.stringify(i0.plan) + "\n" + log.join("\n"));
    check(i1.lastMove !== "fade", `the planned move, not a plain fade (${i1.lastMove}: ${i1.lastWhy})\n${log.slice(0, 8).join("\n")}`, i1);
    return s;
  },
  // owner, 21 Dec: "most of these were fade out at the very end". Live drums get a short loose blend
  // (not a change at the very end); a change with no overlap starts where the outro starts
  async notAtEnd(b) {
    let s = await page(b, SETS.drift);
    let i = await until(s, i => i.plan?.ok, 15000, "a plan (drift)");
    check(i.plan.style === "short8" && i.plan.bars === 8 && /loose/.test(i.plan.why), `live drums: a short loose blend (${JSON.stringify(i.plan)})`, i);
    const i1 = await toMix(s);
    const i2 = await until(s, i => !i.fading, 40000, "the loose blend to finish");
    check(i2.at === 1 && i2.lastMove !== "fade", `blended (${i2.lastMove}: ${i2.lastWhy})`, i2);
    await s.ctx.close();
    s = await page(b, SETS.gap9);
    i = await until(s, i => i.plan?.ok, 15000, "a plan (gap)");
    const n = Math.floor((150 - FIRST) / BAR), o = n - 16;
    check(Math.abs(i.plan.at - (FIRST + o * BAR)) < 0.05, `a no-overlap change starts at the outro (${i.plan.at.toFixed(1)} vs ${(FIRST + o * BAR).toFixed(1)} of 150)`, i);
    return s;
  },
  // the Auto DJ uses hot cue 4 on the old record (mix out) and hot cue 1 on the new one (mix in)
  async autoCues(b) {
    const s = await page(b, SETS.plain);
    await sleep(1500);
    const d = (await s.info()).onAir;
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [d, FIRST + 40 * BAR]); await sleep(300);
    await s.p.evaluate(d => deiseTest.hot(d, 3), d);
    await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [d, 20]); await sleep(1500);
    const i1 = await until(s, i => i.plan?.ok, 15000, "a plan");
    check(Math.abs(i1.plan.at - (FIRST + 40 * BAR)) < 0.1, `mixes out at hot cue 4 (${i1.plan.at} vs ${FIRST + 40 * BAR})`, i1);
    return s;
  },
  // the set panel: a mix lands in the log with its details, a thumb sticks, the timeline draws
  async mixLog(b) {
    const s = await page(b, SETS.plain);
    await toMix(s);
    await until(s, i => !i.fading, 80000, "the mix to finish");
    await s.p.evaluate(() => deiseTest.openLog()); await sleep(300);
    const log = await s.p.evaluate(() => deiseTest.log());
    check(log.length === 1 && /Track 1/.test(log[0].a) && /Track 2/.test(log[0].b) && log[0].bars >= 16, "the mix is in the log", log);
    await s.p.evaluate(() => deiseTest.vote(0, 1)); await sleep(100);
    check((await s.p.evaluate(() => deiseTest.log()))[0].vote === 1, "thumbs up kept", log);
    const inked = await s.p.evaluate(() => { const c = document.getElementById("mxtl"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
    check(inked > 500, `timeline drawn (${inked} px)`, log);
    await s.p.locator("#mxlog").screenshot({ path: "/tmp/sim-log.png" }).catch(() => {});
    return s;
  },
  // record the mix: a file with sound in it, and a tracklist that follows the records
  async record(b) {
    const s = await page(b, SETS.plain);
    await sleep(1000);
    await s.p.evaluate(() => deiseTest.rec()); await sleep(3000);
    await s.p.evaluate(() => deiseTest.next()); await sleep(3000);
    await s.p.evaluate(() => deiseTest.rec()); await sleep(800);
    const out = await s.p.evaluate(() => deiseTest.recOut()), list = await s.p.evaluate(() => deiseTest.recList());
    check(/save the mix/.test(out) && /tracklist/.test(out), "download links shown", out);
    check(list.length === 2 && /Track 1/.test(list[0][1]) && /Track 2/.test(list[1][1]) && list[1][0] > 2.5, `tracklist ${JSON.stringify(list)}`, list);
    const size = await s.p.evaluate(async () => { const a = document.querySelector("#mxrecout a"); return (await (await fetch(a.href)).blob()).size; });
    check(size > 20000, `the mix file has sound in it (${size} bytes)`, out);
    return s;
  },
  // headphone cue: CUE A turns on and off; with no second output the page says so
  async phones(b) {
    const s = await page(b, SETS.plain);
    await s.p.evaluate(() => deiseTest.cue(0)); await sleep(200);
    check(await s.p.evaluate(() => deiseTest.cueOn(0)), "cue A on", {});
    await s.p.click("#phout"); await sleep(800);
    const note = (await s.info()).msg;
    check(/second sound output|second output|Headphones/.test(note), `told what happened: ${note}`, {});
    await s.p.evaluate(() => deiseTest.cue(0)); await sleep(200);
    check(!(await s.p.evaluate(() => deiseTest.cueOn(0))), "cue A off", {});
    return s;
  },
  // one pair of headphones: split puts the cue (deck A, before its fader) in the left ear and the mix in
  // the right; with deck A's fader down the right ear goes quiet and the left keeps playing
  async split(b) {
    const s = await page(b, SETS.plain);
    await sleep(3000);
    await s.p.evaluate(() => deiseTest.split()); await sleep(300);
    check(await s.p.evaluate(() => deiseTest.splitOn()), "split on", {});
    check(await s.p.evaluate(() => deiseTest.cueOn(0)), "cue A turned on with it", {});
    await s.p.evaluate(() => deiseTest.mode && deiseTest.mode("manual"));
    const peak = async () => { let m = [0, 0]; for (let i = 0; i < 12; i++) { const l = await s.p.evaluate(() => deiseTest.splitLevels()); m = [Math.max(m[0], l[0]), Math.max(m[1], l[1])]; await sleep(80); } return m; };
    const both = await peak();
    check(both[0] > 0.05 && both[1] > 0.05, `both ears hear deck A (${both.map(x => x.toFixed(2))})`, {});
    check(await s.p.evaluate(() => deiseTest.fader(0, 0)), "found deck A's fader", {});
    await sleep(400);
    const lr = await peak();
    check(lr[0] > 0.05 && lr[1] < 0.02, `fader down: left still hears the cue, right is quiet (${lr.map(x => x.toFixed(3))})`, {});
    await s.p.evaluate(() => deiseTest.split()); await sleep(200);
    check(!(await s.p.evaluate(() => deiseTest.splitOn())), "split off", {});
    return s;
  },
  // full screen: the button fills the screen with the decks, and again leaves
  async fullScreen(b) {
    const s = await page(b, SETS.plain);
    if (process.env.SHOT) { await s.p.setViewportSize({ width: 1366, height: 768 }); await sleep(800); await s.p.screenshot({ path: process.env.SHOT.replace(".png", "-page.png"), fullPage: true }); }
    await s.p.setViewportSize({ width: +process.env.FSW || 1366, height: +process.env.FSH || 768 }); await sleep(300);
    await s.p.click("#mxfull"); await sleep(500);
    check((await s.p.evaluate(() => deiseTest.full())) === "mixer", "decks fill the screen", {});
    check(await s.p.evaluate(() => document.getElementById("pfm").parentElement.id === "mixer"), "speed menu carried in", {});
    await sleep(600);
    const fit = await s.p.evaluate(() => { const m = document.getElementById("mixer"); return { sh: m.scrollHeight, ch: m.clientHeight, fz: m.style.getPropertyValue("--fz") }; });
    if (process.env.SHOT) await s.p.screenshot({ path: process.env.SHOT });
    check(fit.sh <= fit.ch + 2, `everything fits a 1366x768 screen with no scrolling (${JSON.stringify(fit)})`, fit);
    // a track list under each deck, filling down to the bottom; the decks across the whole width
    for (const n of [0, 1]) {
      const br = await s.p.evaluate(n => { const r = document.getElementById("mxbr" + n).getBoundingClientRect(), d = document.getElementById("mxd" + n).getBoundingClientRect(), l = document.getElementById("mxbrl" + n).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight, left: r.left, dl: d.left, dr: d.right, right: r.right, lh: l.height, rows: document.querySelectorAll(`#mxbrl${n} button[data-ld="${n}"]`).length }; }, n);
      check(br.top < br.h && br.bottom <= br.h + 1 && br.bottom > br.h - 70, `deck ${n}'s track list in view down to the bottom (${JSON.stringify(br)})`, br);
      check(br.left >= br.dl - 1 && br.right <= br.dr + 1, `under its own deck (${JSON.stringify(br)})`, br);
      check(br.lh > 100 && br.rows >= 2, `with songs to load (${JSON.stringify(br)})`, br);
    }
    const wide = await s.p.evaluate(() => { const g = document.querySelector("#mixer .mx-grid").getBoundingClientRect(); return { w: g.width, iw: innerWidth }; });
    check(wide.w > wide.iw * 0.9, `stretched across the screen (${JSON.stringify(wide)})`, wide);
    // LOAD on deck B's list puts that song on deck B (Auto: it goes next, on that deck)
    const before = await s.info();
    const free = 1 - before.onAir;
    await s.p.click(`#mxbrl${free} button[data-ld="${free}"] >> nth=1`); await sleep(1500);
    const after = await s.info();
    check(after.decks[free].tid === "t3", `LOAD put the song on its deck (${after.decks[free].tid})`, after);
    await s.p.click("#mxoptb"); await sleep(200);
    check(await s.p.evaluate(() => !document.getElementById("mxoptm").hidden), "Options menu opens", {});
    await s.p.click("#mxsty"); await sleep(300);
    check(await s.p.evaluate(() => document.getElementById("mxoptm").hidden && !document.getElementById("mxstyles").hidden), "a choice closes the menu and opens Styles", {});
    await s.p.click("#mxfull"); await sleep(500);
    check((await s.p.evaluate(() => deiseTest.full())) === "", "left full screen", {});
    return s;
  },
  // the other deck's waveform (Auto, the next record waiting): dragging it picks where the next record
  // comes in, on a bar, and the mix uses it
  async waveNext(b) {
    const s = await page(b, SETS.plain);
    await until(s, i => i.plan?.ok, 15000, "a plan");
    const i0 = await s.info(), w = 1 - i0.onAir;
    check(await s.p.evaluate(x => deiseTest.waiting(x), w), "the other deck counts as waiting", i0);
    const box = await s.p.locator(`#wv${w}`).boundingBox();
    const y = box.y + box.height / 2, x = box.x + box.width / 2;
    await s.p.mouse.move(x, y); await s.p.mouse.down(); await s.p.mouse.move(x - box.width / 2, y, { steps: 6 }); await s.p.mouse.up();
    await sleep(500);
    const pick = await s.p.evaluate(() => deiseTest.inPick());
    check(pick && pick.at > 2, `picked a way in (${JSON.stringify(pick)})`, {});
    const onBar = ((pick.at - FIRST) / BAR) % 1;
    check(Math.min(onBar, 1 - onBar) < 0.01, `on a bar (${pick.at})`, {});
    const i1 = await until(s, i => i.plan?.ok, 5000, "a new plan");
    check(Math.abs(i1.plan.startB - pick.at) < 0.05, `the plan uses it (${i1.plan.startB})`, i1);
    await toMix(s); await sleep(2000);
    const i2 = await s.info(), nb = i2.decks[i2.onAir];
    check(i2.fading && Math.abs(nb.pos - (pick.at + 2)) < 1.5, `the next record came in there (${nb.pos.toFixed(1)} vs ${pick.at}+2)`, i2);
    return s;
  },
  // learning (part 1): a hand mix on the decks becomes a lesson with your mix-out and mix-in points
  async learnHand(b) {
    const s = await page(b, SETS.plain);
    await sleep(1500);
    const i0 = await s.info(), A = i0.onAir, B = 1 - A;
    await s.p.evaluate(x => deiseTest.start(x), B);   // START on the other deck: Manual (it holds the next record)
    await sleep(300);
    let i1 = await s.info();
    if (!i1.decks[B].tid) { await s.p.evaluate(() => deiseTest.next()); await sleep(800); }
    i1 = await s.info();
    if (i1.decks[B].paused) await s.p.evaluate(x => deiseTest.start(x), B);
    await sleep(2500);
    await s.p.evaluate(() => deiseDJ.crossfader(0.5)); await sleep(3000);
    await s.p.evaluate(x => deiseDJ.crossfader(x), B === 0 ? 0 : 1); await sleep(1500);
    await s.p.evaluate(x => deiseTest.start(x), A);   // stop the old record
    await sleep(1200);
    const ls = await s.p.evaluate(() => deiseTest.lessons());
    const m = ls.find(x => x.t === "mix");
    check(m && m.a === songKey({ artist: "Sim Artist", name: "Track 1" }) && m.b === songKey({ artist: "Sim Artist", name: "Track 2" }), `hand mix learned (${JSON.stringify(m)})`, ls);
    check(m && m.out > 1 && m.secs >= 3, "with where you left the old record and how long", m || {});
    return s;
  },
  // what was learned steers the Auto DJ: your usual 8-bar blends, your mix-out point on track 1 and
  // mix-in point on track 2
  async learnPlan(b) {
    const k1 = songKey({ artist: "Sim Artist", name: "Track 1" }), k2 = songKey({ artist: "Sim Artist", name: "Track 2" });
    const out = FIRST + 40 * BAR, inn = FIRST + 4 * BAR + 0.2;
    const lessons = [1, 2, 3].map(n => ({ lid: `m${n}`, t: "mix", at: Date.now(), a: k1, b: k2, aa: "simartist", ba: "simartist", out, in: inn, bars: 8, secs: 15, bass: true }));
    const s = await page(b, SETS.plain, { ls: { "deise-lessons": JSON.stringify(lessons) } });
    const i = await until(s, i => i.plan?.ok, 15000, "a plan");
    // (two dance records on a steady grid go by their own intro and outro, not your usual length: owner's log,
    // 31 Dec 22:45-22:54, every blend held to 16 bars by 5 hand mixes)
    check(i.plan.bars >= 16, `two dance records: their own length, not your usual 8 bars (${i.plan.bars})`, i);
    check(Math.abs(i.plan.at - out) < 0.05, `mixes out where you do (${i.plan.at} vs ${out})`, i);
    check(Math.abs(i.plan.startB - (FIRST + 4 * BAR)) < 0.05, `brings the next one in where you do, on its bar (${i.plan.startB})`, i);
    check(await s.p.evaluate(() => deiseTest.learnFit(0, 1)) > 0.5, "the pairing scores as liked", {});
    return s;
  },
  // leaving records: Full plays the long mix to its outro, Club leaves it about two thirds in (end of a
  // 16-bar phrase, after its drop), Radio as soon as allowed; a 2:30 record is never cut short
  async exits(b) {
    const n = Math.floor((420 - FIRST) / BAR), out = n - 16;
    const planFor = async (mode, set = SETS.long) => {
      const s = await page(b, set, { ls: { "deise-djset": JSON.stringify({ exits: mode }) } });
      const i = await until(s, i => i.plan?.ok, 15000, `a plan (${mode})`);
      check(!s.errors.length, "no page errors", { errors: s.errors });
      await s.ctx.close();
      return { k: Math.round((i.plan.at - FIRST) / BAR), why: i.plan.why, bars: i.plan.bars, i };
    };
    const full = await planFor("full");
    check(full.k >= out - full.bars && !/early/.test(full.why), `Full keeps the whole record (bar ${full.k} of ${n})`, full.i);
    const club = await planFor("club");
    check(club.k % 16 === 0 && club.k >= 48 && club.k < out - 16 && Math.abs(club.k - n * 0.62) <= 16, `Club leaves about two thirds in on a phrase (bar ${club.k} of ${n})`, club.i);
    check(/Club/.test(club.why), `and says why (${club.why})`, club.i);
    const radio = await planFor("radio");
    check(radio.k % 16 === 0 && radio.k < club.k && FIRST + radio.k * BAR >= 140, `Radio leaves earlier (bar ${radio.k}, ${(FIRST + radio.k * BAR).toFixed(0)} s)`, radio.i);
    const short = await planFor("club", SETS.plain);
    check(!/early/.test(short.why), `a 2:30 record is never cut short (${short.why})`, short.i);
    // and the early mix really plays: the new record takes over from bar ~144 of the long one
    const s = await page(b, SETS.long, { ls: { "deise-djset": JSON.stringify({ exits: "club" }) } });
    await toMix(s);
    const done = await until(s, i => !i.fading, 60000, "the early mix to finish");
    check(done.at === 1 && done.decks[done.onAir].tid === "t2", "track 2 carries on", done);
    return s;
  },
  // scrubbing forward through a converted stream (owner, 21 Dec: it skipped to the next record and to the
  // other deck): the deck slider, the waveform and quick repeated moves all stay on the same record
  async liveScrub(b) {
    const s = await page(b, SETS.live);
    await sleep(1500);
    let i = await s.info(); const d = i.onAir;
    check(i.decks[d].tid === "t5", "first record on", i);
    check(await s.p.evaluate(d => !isFinite(document.querySelectorAll("audio")[d]?.duration ?? 0) || document.querySelectorAll("audio").length < 2, d), "a stream with no length", {});
    const same = (i, what) => check(i.at === 0 && i.onAir === d && i.decks[d].tid === "t5" && !i.decks[d].paused, `still on the same record and deck after ${what}`, i);
    // the deck's position slider, forward to 40%, then 60%
    for (const v of [400, 600]) {
      await s.p.evaluate(([d, v]) => { const sk = document.querySelector(`#mixer [data-sk="${d}"]`); sk.value = v; sk.dispatchEvent(new Event("change")); }, [d, v]);
      await sleep(2500); i = await s.info(); same(i, `slider ${v / 10}%`);
      check(Math.abs(i.decks[d].pos - 240 * v / 1000) < 4, `at ${v / 10}% (${i.decks[d].pos.toFixed(1)} of 240)`, i);
    }
    // the waveform, three quick drags forward
    const box = await s.p.locator(`#wv${d}`).boundingBox(), y = box.y + box.height / 2, x = box.x + box.width / 2;
    const before = i.decks[d].pos;
    for (let n = 0; n < 3; n++) { await s.p.mouse.move(x, y); await s.p.mouse.down(); await s.p.mouse.move(x - box.width / 5, y, { steps: 4 }); await s.p.mouse.up(); await sleep(300); }
    await sleep(3000); i = await s.info(); same(i, "three quick waveform drags");
    check(i.decks[d].pos > before + 2, `moved forward (${before.toFixed(1)} -> ${i.decks[d].pos.toFixed(1)})`, i);
    // and the slider back to 10% then on to 50%: plays on there
    for (const v of [100, 500]) {
      await s.p.evaluate(([d, v]) => { const sk = document.querySelector(`#mixer [data-sk="${d}"]`); sk.value = v; sk.dispatchEvent(new Event("change")); }, [d, v]);
      await sleep(2500); i = await s.info(); same(i, `slider ${v / 10}%`);
    }
    await sleep(4000); i = await s.info(); same(i, "playing on");
    check(Math.abs(i.decks[d].pos - 126) < 6, `playing on from 50% (${i.decks[d].pos.toFixed(1)})`, i);
    return s;
  },
  // the server stumbling on a part-way-in reload (busy seedbox): a refused stream, one cut off, a slow
  // start. The record must stay on its deck (it used to count as a broken record and skip to the next)
  async liveFault(b) {
    const s = await page(b, SETS.live);
    await sleep(1500);
    let i = await s.info(); const d = i.onAir;
    const same = (i, what) => check(i.at === 0 && i.onAir === d && i.decks[d].tid === "t5", `still on the same record and deck after ${what}`, i);
    const slide = v => s.p.evaluate(([d, v]) => { const sk = document.querySelector(`#mixer [data-sk="${d}"]`); sk.value = v; sk.dispatchEvent(new Event("change")); }, [d, v]);
    fault.fail = 1; await slide(300); await sleep(5000); i = await s.info(); same(i, "a refused stream");
    check(!i.decks[d].paused && Math.abs(i.decks[d].pos - 76) < 6, `playing from 30% (${i.decks[d].pos.toFixed(1)})`, i);
    fault.cut = 1; await slide(500); await sleep(6000); i = await s.info(); same(i, "a stream cut off");
    check(!i.decks[d].paused && i.decks[d].pos > 118, `playing on from 50% (${i.decks[d].pos.toFixed(1)})`, i);
    fault.slow = 6000; await slide(650); await sleep(9000); fault.slow = 0; i = await s.info(); same(i, "a slow start");
    check(!i.decks[d].paused && Math.abs(i.decks[d].pos - 159) < 6, `playing from 65% (${i.decks[d].pos.toFixed(1)})`, i);
    return s;
  },
  // the same during a mix: the new record is moved and the server refuses once; it stays on and plays
  async liveMixFault(b) {
    const s = await page(b, SETS.live);
    const i0 = await toMix(s); await sleep(3000);
    fault.fail = 1;
    await s.p.evaluate(d => deiseTest.seek(d, 40), i0.onAir);
    await sleep(6000);
    const i1 = await until(s, i => !i.fading, 4000, "the mix to finish");
    check(i1.at === 1 && i1.decks[i1.onAir].tid === "t6" && !i1.decks[i1.onAir].paused && Math.abs(i1.decks[i1.onAir].pos - 46) < 6, "the new record plays on from the new place", i1);
    return s;
  },
  // move the playing record to just before where the mix starts (owner, 21 Dec: "I moved it close to where
  // the mix would start, then it skipped"): a converted stream and a normal one, 3 and 10 s before
  async seekNearMix(b) {
    // (the last: the busy server takes 6 s to start each converted stream, so the next record isn't
    // ready when the mix should start)
    for (const [set, lead, slow] of [[SETS.live, 3], [SETS.live, 10], [SETS.plain, 3], [SETS.live, 3, 6000]]) {
      const s = await page(b, set);
      const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
      fault.slowAll = slow || 0;
      const first = i0.decks[i0.onAir].tid;
      await s.p.evaluate(([d, x]) => deiseTest.seek(d, x), [i0.onAir, i0.plan.at - lead]);
      const log = [];
      for (let k = 0; k < 24; k++) { const i = await s.info(); log.push(`${(k / 4).toFixed(2)}s at=${i.at} fading=${i.fading} A=${i.decks[0].tid}@${i.decks[0].pos.toFixed(1)}${i.decks[0].paused ? "p" : ""} B=${i.decks[1].tid}@${i.decks[1].pos.toFixed(1)}${i.decks[1].paused ? "p" : ""} plan=${i.plan?.at?.toFixed(1)} ${i.lastMove}/${i.lastWhy}`); await sleep(250); }
      const i1 = await until(s, i => i.fading || i.at === 1, 30000, "a mix");
      const done = await until(s, i => !i.fading, 80000, "the mix to finish");
      if (process.env.LOG) console.log(log.join("\n"));
      check(done.at === 1 && !/fade/.test(done.lastMove) && !/drifted|missed/.test(done.lastWhy), `a real mix after moving ${lead} s before it (${set === SETS.live ? "converted" : "normal"}; ${done.lastMove}: ${done.lastWhy})\n${log.join("\n")}`, done);
      fault.slowAll = 0;
      await s.ctx.close();
    }
    return { ctx: { close: async () => {} }, errors: [] };
  },
  // a record skipped soon after the Auto DJ mixed it in: a skip lesson; a 👎 on a mix: a vote lesson
  async learnSkip(b) {
    const s = await page(b, SETS.plain);
    await toMix(s);
    await until(s, i => !i.fading, 80000, "the mix to finish");
    await s.p.evaluate(() => deiseTest.next()); await sleep(800);
    let ls = await s.p.evaluate(() => deiseTest.lessons());
    check(ls.some(x => x.t === "skip" && x.b === songKey({ artist: "Sim Artist", name: "Track 2" })), `skip learned (${JSON.stringify(ls)})`, ls);
    await s.p.evaluate(() => deiseTest.openLog()); await sleep(300);
    await s.p.evaluate(() => deiseTest.vote(0, -1)); await sleep(300);
    ls = await s.p.evaluate(() => deiseTest.lessons());
    check(ls.some(x => x.t === "vote" && x.v === -1), "👎 learned", ls);
    check(await s.p.evaluate(() => /learned from you/.test(document.getElementById("mxlearnt").textContent)), "the panel shows it", {});
    return s;
  },
  // iPhone jukebox: a seek reloads the song part-way in; a second seek must land where asked (it used to
  // add the first seek's offset again and jump far on, or to the next song)
  async phoneSeek(b) {
    const s = await page(b, SETS.plain, { phone: true });
    check(!(await s.p.evaluate(() => deiseTest.canFade())), "no blend on an iPhone by default", {});
    await s.p.evaluate(() => deiseTest.reloadAt(60)); await sleep(2500);
    const p1 = await s.p.evaluate(() => deiseTest.pos());
    check(Math.abs(p1 - 61.5) < 2, `reloaded part-way in (${p1.toFixed(1)})`, await s.info());
    const d1 = await s.p.evaluate(() => deiseTest.dur());
    check(Math.abs(d1 - 150) < 2, `the bar still shows the whole song (${d1.toFixed(1)})`, {});
    await s.p.evaluate(() => deiseTest.seekTo(100)); await sleep(1500);
    const p2 = await s.p.evaluate(() => deiseTest.pos()), i2 = await s.info();
    check(i2.at === 0 && Math.abs(p2 - 101) < 2, `second seek lands at 1:40 on the same song (${p2.toFixed(1)}, song ${i2.at})`, i2);
    await s.p.evaluate(() => deiseTest.seekTo(20)); await sleep(2500);
    const p3 = await s.p.evaluate(() => deiseTest.pos()), i3 = await s.info();
    check(i3.at === 0 && Math.abs(p3 - 21.5) < 2.5, `seek back before the copy's start reloads (${p3.toFixed(1)})`, i3);
    return s;
  },
  // iPhone, screen locked (owner, 21 Dec: "when phone locked the track restarts itself"): the lock cuts the
  // stream, the page asks for it again from where it was, and the server sends a file it plays as it is
  // whole, from the start. The record must carry on from where it was, not start over.
  async phoneLock(b) {
    fault.whole = true;
    try {
      const s = await page(b, SETS.plain, { phone: true });
      await s.p.evaluate(() => deiseTest.seekTo(70)); await sleep(2000);
      const p0 = await s.p.evaluate(() => deiseTest.pos());
      await s.p.evaluate(() => deiseTest.retry()); await sleep(3000);
      const p1 = await s.p.evaluate(() => deiseTest.pos()), i = await s.info(), d = i.decks[i.onAir];
      check(i.at === 0 && !d.paused && Math.abs(p1 - (p0 + 3)) < 3 && d.ct > 60, `same record carries on from ${p0.toFixed(1)} (now ${p1.toFixed(1)}, file at ${d.ct?.toFixed(1)})`, i);
      return s;
    } finally { fault.whole = false; }
  },
  // the other side of phoneLock: a converted stream reloaded part-way in whose length the phone guesses as
  // the whole song's must stay where it was asked to start (not jump on by the same again)
  async phoneGuess(b) {
    fault.guess = true;
    try {
      const s = await page(b, SETS.live, { phone: true });
      await sleep(1500);
      await s.p.evaluate(() => deiseTest.reloadAt(60)); await sleep(3000);
      const p1 = await s.p.evaluate(() => deiseTest.pos()), i = await s.info(), d = i.decks[i.onAir];
      check(i.at === 0 && Math.abs(p1 - 62.5) < 3 && d.ct < 10, `converted stream stays at 1:00 (${p1.toFixed(1)}, file at ${d.ct?.toFixed(1)})`, i);
      return s;
    } finally { fault.guess = false; }
  },
  // owner, 22 Dec: on a phone with blending on, the Auto DJ "is skipping and didn't do the first mix".
  // Converted records with a guessed length, moved on near the end: the next record must come in as a mix
  async phoneAutoLive(b) {
    fault.guess = true;
    try {
      const s = await page(b, SETS.live, { phone: true, ls: { "deise-phoneblend": "on", "deise-xfade-auto": "1" } });
      await s.p.tap("body").catch(() => s.p.mouse.click(5, 5)); await sleep(1500);
      const L = await s.p.evaluate(() => deiseTest.dur());
      await s.p.evaluate(L => deiseTest.seekTo(L - 75), L); await sleep(2000);
      const i0 = await s.info();
      check(Math.abs(i0.decks[i0.onAir].pos - (L - 73)) < 4, `moved near the end (${i0.decks[i0.onAir].pos.toFixed(1)} of ${L.toFixed(0)})`, i0);
      const i1 = await until(s, i => i.at === 1, 90000, "the next record");
      const done = await until(s, i => !i.fading, 60000, "the mix to finish");
      check(done.at === 1 && !/fade/.test(done.lastMove), `the next record came in as a mix (${done.lastMove}: ${done.lastWhy})`, done);
      return s;
    } finally { fault.guess = false; }
  },
  // owner, 22 Dec: "I can't see the Set & log from my mobile". The log opens from the Queue panel, and on a
  // phone it tells what happened between records (straight on, streams asked again)
  async phoneLog(b) {
    const s = await page(b, SETS.plain, { phone: true });
    check(await s.p.evaluate(() => document.getElementById("kmix").hidden), "no DJ button on a phone", {});
    await s.p.evaluate(() => deiseTest.retry()); await sleep(2500);
    await s.p.evaluate(() => deiseTest.seekTo(150 - 3)); await sleep(6000);
    const i = await s.info();
    check(i.at === 1, `next record on (${i.at})`, i);
    await s.p.evaluate(() => { document.getElementById("bq").click(); document.getElementById("qlogb").click(); }); await sleep(500);
    const st = await s.p.evaluate(() => { const box = document.getElementById("mxlog"), r = box.getBoundingClientRect(); return { inQ: box.parentNode.id, shown: !box.hidden && r.height > 50, items: [...document.querySelectorAll("#mxll li")].map(li => li.textContent.replace(/\s+/g, " ").trim()) }; });
    check(st.inQ === "qlog" && st.shown, `log open in the queue panel (${st.inQ}, ${st.shown})`, st);
    check(st.items.some(x => /straight on/.test(x)) && st.items.some(x => /asked again/.test(x)), `log tells what happened (${st.items.join(" | ")})`, st);
    return s;
  },
  // a converted stream that stops arriving with no error (owner, 22 Dec: phone stuck at 0:01 on the next
  // record, pause button showing): it is asked for again and plays on, and the log says so
  async stall(b) {
    const s = await page(b, SETS.live, { phone: true });
    await sleep(1500);
    fault.stall = 1;
    await s.p.evaluate(() => deiseTest.reloadAt(60)); await sleep(4000);
    const i0 = await s.info();
    await sleep(14000);
    fault.stall = 0;
    const i = await s.info(), d = i.decks[i.onAir], log = await s.p.evaluate(() => deiseTest.log().map(e => e.why));
    check(i.at === 0 && !d.paused && d.pos > 64, `stalled stream asked again and playing on (was ${i0.decks[i0.onAir].pos.toFixed(1)}, now ${d.pos.toFixed(1)})`, i);
    check(log.some(w => /stalled/.test(w)), `logged (${log.join(" | ")})`, log);
    return s;
  },
  // a record that never gets going (owner's log, 22 Dec: Bee Gees stuck at 0 s, asked again and again):
  // after two tries it is skipped and the next record plays
  async stallStart(b) {
    const s = await page(b, SETS.live, { phone: true });
    await sleep(1500);
    fault.stall = 20;
    try {
      await s.p.evaluate(() => deiseTest.reloadAt(0)); await sleep(1000);
      const i = await until(s, i => i.at === 1, 60000, "the next record");
      fault.stall = 0;
      await sleep(4000);
      const j = await s.info(), log = await s.p.evaluate(() => deiseTest.log().map(e => `${e.move}: ${e.why}`));
      check(j.at >= 1 && !j.decks[j.onAir].paused, `skipped to the next record and playing (${j.at})`, j);
      check(log.some(w => /wouldn't start/.test(w)) && !log.some(w => /stopped \(error/.test(w)), `logged once per try (${log.join(" | ")})`, log);
      return s;
    } finally { fault.stall = 0; }
  },
  // Blend on this iPhone: both decks go through the sound graph and the jukebox blends
  async phoneBlend(b) {
    const s = await page(b, SETS.plain, { phone: true, ls: { "deise-phoneblend": "on", "deise-xfade": "8", "deise-xfade-auto": "1" } });
    check(await s.p.evaluate(() => deiseTest.canFade()), "blending on", {});
    await s.p.tap("body").catch(() => s.p.mouse.click(5, 5)); await sleep(300);
    check((await s.p.evaluate(() => deiseTest.hooked())).every(Boolean), "both decks in the sound graph", {});
    await s.p.evaluate(() => deiseTest.seekTo(150 - 14)); await sleep(9000);
    const i = await s.info();
    const both = i.decks.filter(d => !d.paused).length;
    const v = await s.p.evaluate(() => [deiseTest.vol(0), deiseTest.vol(1)]);
    check(i.fading && both === 2, `two songs playing at once in the blend (${both}, fading ${i.fading})`, i);
    check(v.every(x => x > 0.02 && x < 0.98), `both part-way in volume (${v.map(x => x.toFixed(2))})`, i);
    await sleep(8000);
    const j = await s.info();
    check(j.at === 1 && !j.fading, `blend done, song 2 on (${j.at})`, j);
    return s;
  },
  // the jukebox on Auto DJ (the slider's default): the decks stay out of sight, but the mix is the
  // Auto DJ's own (planned, beat-matched, a real move, not a fade)
  async jbAuto(b) {
    const s = await page(b, SETS.plain, { jukebox: true, ls: { "deise-mixer": "off" } });
    await s.p.mouse.click(5, 5); await sleep(300);
    const st = await s.p.evaluate(() => ({ shown: !document.getElementById("mixer").hidden, slider: document.getElementById("xfadev").textContent, on: deiseTest.mixerOn() }));
    check(!st.shown && st.slider === "Auto DJ" && st.on, `decks hidden, slider on Auto DJ, mixer running (${JSON.stringify(st)})`, st);
    const i0 = await toMix(s);
    check(i0.plan?.bars >= 8, `an Auto DJ length (${i0.plan?.bars} bars, ${i0.plan?.style})`, i0);
    const i1 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i1.at === 1 && !/fade/.test(i1.lastMove), `jukebox mixed like the decks (${i1.lastMove})`, i1);
    check(!(await s.p.evaluate(() => !document.getElementById("mixer").hidden)), "decks still hidden", {});
    return s;
  },
  // a song played from search results with the Auto DJ on starts a DJ set from it, not the rest of the
  // results (owner, 31 Dec: a Tom Petty bootleg from search, then Tom Petty at 158 BPM)
  async searchDj(b) {
    const s = await page(b, SETS.plain, { jukebox: true, ls: { "deise-mixer": "off" } });
    await s.p.mouse.click(5, 5); await sleep(300);
    const found = [SETS.plain[2], SETS.plain[0], SETS.plain[3], SETS.plain[1]];
    await s.p.evaluate(items => deiseTest.found(items), found);
    await s.p.click('#simfound [data-l="found"][data-i="0"]');
    const q = await (async () => { for (let k = 0; k < 40; k++) { const q = await s.p.evaluate(() => deiseTest.queue()); if (q.length > 1) return q; await sleep(250); } return s.p.evaluate(() => deiseTest.queue()); })();
    check(q[0]?.id === "t3", `the song you played comes first (${JSON.stringify(q)})`, {});
    // (the stand-in library is tiny, so the DJ may find nothing to add: the old way queued the other results)
    check(q.slice(1).every(x => x.tier != null), `what follows is the DJ's picks, not the rest of the results (${JSON.stringify(q)})`, {});
    return s;
  },
  // close the decks during an Auto mix: the mix carries on in the jukebox, out of sight
  async closeMid(b) {
    const s = await page(b, SETS.plain);
    await toMix(s); await sleep(3000);
    await s.p.click("#mxback"); await sleep(500);
    const i = await s.info();
    check(i.fading && await s.p.evaluate(() => document.getElementById("mixer").hidden && deiseTest.mixerOn()), "decks closed, mix still running", i);
    const i1 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i1.at === 1 && !i1.decks[i1.onAir].paused, "new record playing in the jukebox", i1);
    await s.p.click("#kmix"); await sleep(400);
    check(await s.p.evaluate(() => !document.getElementById("mixer").hidden), "decks open again", {});
    return s;
  },
  // a number on the slider: the old jukebox blend, mixer off
  async jbFixed(b) {
    const s = await page(b, SETS.plain, { jukebox: true, ls: { "deise-mixer": "off", "deise-xfade": "8", "deise-xfade-auto": "1" } });
    await s.p.mouse.click(5, 5); await sleep(300);
    check(!(await s.p.evaluate(() => deiseTest.mixerOn())), "mixer off with a fixed blend", {});
    const i = await until(s, i => i.plan?.ok, 15000, "a plan");
    check(i.plan.len <= 9, `blend within the slider's 8 s (${i.plan.len})`, i);
    return s;
  },
  // MIDI learn: map a controller knob to deck A's HI, a pad to hot cue 1, then use them
  async midi(b) {
    const s = await page(b, SETS.plain);
    await sleep(1000);
    await s.p.evaluate(() => deiseTest.openMidi()); await sleep(300);
    await s.p.evaluate(() => deiseTest.learn()); await sleep(200);
    await s.p.locator('#mixer label.kn:has(input[data-s="0"][data-k="hi"])').dispatchEvent("pointerdown");
    await s.p.evaluate(() => window.__midi([0xb0, 21, 64])); await sleep(100);
    await s.p.locator('#mixer [data-hot="0"][data-n="0"]').dispatchEvent("pointerdown");
    await s.p.evaluate(() => window.__midi([0x90, 36, 127])); await sleep(100);
    await s.p.evaluate(() => deiseTest.learn()); await sleep(100);
    const map = await s.p.evaluate(() => deiseTest.midiMap());
    check(Object.keys(map).length === 2, `two controls learned ${JSON.stringify(map)}`, map);
    check(!(await s.p.evaluate(() => deiseTest.hotcues(0)))[0], "learning didn't set the cue", map);
    // knob fully down -> HI at -26 (kill)
    await s.p.evaluate(() => window.__midi([0xb0, 21, 0])); await sleep(200);
    const k = await s.p.evaluate(() => deiseDJ.state().decks[0].knobs.hi);
    check(k <= -25, `HI knob turned down by the controller (${k})`, map);
    // pad: press + release sets hot cue 1
    await s.p.evaluate(() => { window.__midi([0x90, 36, 127]); }); await sleep(50);
    await s.p.evaluate(() => { window.__midi([0x80, 36, 0]); }); await sleep(200);
    check((await s.p.evaluate(() => deiseTest.hotcues(0)))[0] != null, "pad set hot cue 1", map);
    return s;
  },
  // the DJ booth page: the decks open by themselves, the jukebox shelves never load, a mix plays
  async djPage(b) {
    const s = await page(b, SETS.plain, { path: "/members/sounds/dj/", bare: true });
    await s.p.waitForFunction(() => window.deiseTest && !document.getElementById("mixer").hidden, null, { timeout: 15000 });
    await sleep(1500);
    check(!(await s.p.isVisible("#browse")), "no jukebox shelves", {});
    check(s.jfAsks.length === 0, `no shelf queries to Jellyfin (${s.jfAsks.length})`, s.jfAsks.slice(0, 3));
    check(/Jukebox/.test(await s.p.textContent("#mxback")), "Close decks goes to the jukebox", {});
    await s.p.mouse.click(5, 5);
    await s.p.evaluate(items => deiseTest.play(items), SETS.plain.map(({ audio, fact, ...t }) => t));
    await s.p.waitForFunction(() => { const i = deiseTest.info(); return i.at === 0 && !i.decks[i.onAir].paused && i.decks[i.onAir].pos > 0.5; }, null, { timeout: 15000 });
    return s;
  },
  // the skip button during a mix
  async skipDuringMix(b) {
    const s = await page(b, SETS.plain);
    await toMix(s); await sleep(3000);
    await s.p.evaluate(() => deiseTest.next());
    const i1 = await until(s, i => i.at === 2 && !i.fading, 8000, "the skip");
    await sleep(2000);
    const i2 = await s.info();
    check(!i2.decks[i2.onAir].paused && i2.decks[i2.onAir].tid === "t3", "third record playing", i2);
    check(i2.decks.filter(d => !d.paused).length === 1, "only one deck playing", i2);
    return s;
  },
  // an outro too short for the blend: the old record loops its last bars, the blend runs to the end
  async outroLoop(b) {
    const s = await page(b, SETS.loop);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    check(i0.plan.loop && i0.plan.bars >= 16, "a loop in the plan", i0);
    const old = i0.onAir;
    await toMix(s);
    let jumped = false, last = 0;
    const t0 = Date.now();
    for (;;) {
      const i = await s.info();
      if (!i.fading) { check(jumped, "the old record looped", i); check(!/drifted/.test(i.lastWhy), "beats held together", i); break; }
      const p = i.decks[old].pos; if (p < last - 1) jumped = true; last = p;
      if (Date.now() - t0 > 80000) throw new Error("mix never finished");
      await sleep(200);
    }
    return s;
  },
  // a drop in the new record: the bass drops there, with a riser before it
  async riser(b) {
    const s = await page(b, SETS.drop);
    const i0 = await until(s, i => i.plan?.ok, 15000, "a plan");
    // (the riser is off since 22 Dec, owner: "drop the riser"; the energy-lift mix still comes, without it)
    check(!i0.plan.riser, `no riser in the plan (${i0.plan.why})`, i0);
    check(!/riser/.test(i0.note), "the note doesn't mention a riser", i0);
    await toMix(s);
    await until(s, i => !i.fading, 80000, "the mix to finish");
    return s;
  },
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENARIOS);
const srv = await startServer({ port: PORT, tracks: Object.values(SETS).flat().filter((t, i, a) => a.findIndex(x => x.Id === t.Id) === i) });
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
let bad = 0;
for (const n of names) {
  const t0 = Date.now();
  let s = null;
  try { s = await SCENARIOS[n](browser); if (s.errors.length) throw new Error("page errors: " + s.errors.join("; ")); console.log(`✓ ${n} (${Math.round((Date.now() - t0) / 1000)} s)`); }
  catch (e) { bad++; console.log(`✗ ${n}: ${e.message}`); }
  finally { await s?.ctx.close().catch(() => {}); }
}
await browser.close(); srv.close();
process.exit(bad ? 1 : 0);
