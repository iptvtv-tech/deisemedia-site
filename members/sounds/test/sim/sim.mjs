// DJ simulations: the real Sounds page in headless Chrome, with a stand-in Jellyfin and members
// function (server.mjs), test tracks made of beat clicks, and scenarios that skip, scrub and mix the
// way a listener does. Runs in real time (a scenario takes about a minute).
//   node members/sounds/test/sim/sim.mjs [scenario …]      (no names = all)
// Needs Playwright (preinstalled in the Claude containers; elsewhere: npm i playwright).
import { createRequire } from "node:module";
import { startServer } from "./server.mjs";
import { songKey } from "../../engine.js";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = 8765, JF = `http://localhost:${PORT}/jf`, API = "https://gxtawdtcaouqhptoimbv.supabase.co/functions/v1/deise-members";
const BPM = 128, BAR = 240 / BPM, FIRST = 0.5;

// tracks: secs long, sections in bars (i intro end, o outro start, d drops); all house in 8A
function mk(n, { secs = 150, o = null, i = 16, d = [], key = "8A" } = {}) {
  const bars = Math.floor((secs - FIRST) / BAR);
  return { Id: `t${n}`, Name: `Track ${n}`, Artists: ["Sim Artist"], AlbumArtist: "Sim Artist", Album: "Sim", AlbumId: "alb", ArtistItems: [{ Id: "art" }],
    Genres: ["House"], RunTimeTicks: secs * 1e7, IndexNumber: n, ProductionYear: 2020, UserData: {},
    audio: { bpm: BPM, secs, first: FIRST, pitch: 180 + 30 * n },
    fact: { len: secs, ends: secs - 0.2, bpm: BPM, bpm_conf: 0.9, beat: FIRST, bar: FIRST, mkey: key, key_conf: 0.9, e10: 6, energy: 60, steady: true,
      lufs: -9, lead_in: FIRST, sec: { i, o: o ?? bars - 16, n: bars, d, b: [] } } };
}
const SETS = {
  plain: [mk(1), mk(2), mk(3), mk(4)],
  // the first record's outro is only 4 bars long: the blend needs the outro loop
  loop: [mk(1, { o: Math.floor((150 - FIRST) / BAR) - 4 }), mk(2), mk(3)],
  // the second record drops 8 bars in: bass drop + riser
  drop: [mk(1), mk(2, { i: 8, d: [8] }), mk(3)],
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
// a 3-band waveform for a test track (as scan v8 sends it): bass on every beat, mids steady, hats between
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function w3Of(t) {
  const n = Math.floor(t.audio.secs * 10), beat = 60 / t.audio.bpm;
  let w = "";
  for (let i = 0; i < n; i++) {
    const s = i / 10, ph = ((s - FIRST) % beat + beat) % beat;
    const v = ((ph < 0.1 ? 15 : 3) << 8) | (6 << 4) | (Math.abs(ph - beat / 2) < 0.06 ? 12 : 4);
    w += B64[v >> 6] + B64[v & 63];
  }
  return w;
}
async function page(browser, set, opts = {}) {
  const ctx = await browser.newContext();
  const facts = new Map(set.map(t => [songKey({ artist: t.Artists[0], name: t.Name }), t.fact]));
  await ctx.route(API, async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    const ok = o => route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(o) });
    switch (body.action) {
      case "home": return ok({ name: "Sim", server: JF, admin: false, music: { library: "lib" }, games: {}, kids: { open: false } });
      case "music-facts": return ok({ facts: (body.keys || []).filter(k => facts.has(k)).map(k => ({ k, ...facts.get(k) })), fixes: [] });
      case "music-wave": { const t = set.find(x => songKey({ artist: x.Artists[0], name: x.Name }) === body.k); return ok({ wave: "zz".repeat(200), w3: opts.w3 && t ? w3Of(t) : null }); }
      case "music-styles": return ok({ styles: [{ id: "house", name: "House", near: [], g: "house", bpm: [118, 135], e: 7 }], artists: {}, albums: {}, untagged: "guess" });
      default: return ok({});
    }
  });
  await ctx.addInitScript(([jf]) => {
    localStorage.setItem("deise-members", "simtoken");
    localStorage.setItem("deise-jellyfin", JSON.stringify({ server: jf, userId: "u", token: "x", name: "sim" }));
    localStorage.setItem("deise-mixer", "auto");
  }, [JF]);
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", e => errors.push(String(e)));
  await p.goto(`http://localhost:${PORT}/members/sounds/?djtest`);
  await p.waitForFunction(() => window.deiseTest, null, { timeout: 15000 });
  await p.mouse.click(5, 5);
  await p.evaluate(() => deiseTest.open());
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
  // a mix on its own, nothing touched
  async baseline(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s);
    const i1 = await until(s, i => !i.fading, 80000, "the mix to finish");
    check(i1.at === 1 && i1.onAir !== i0.decks.findIndex(d => d.tid === "t1"), "the new record is on air", i1);
    check(!/fade/.test(i1.lastMove), `a real blend, not a plain fade (${i1.lastMove})`, i1);
    return s;
  },
  // scrub the NEW record during the mix: the mix finishes in about a second, the new record plays on
  async seekNew(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s); await sleep(4000);
    await s.p.evaluate(d => deiseTest.seek(d, 60), i0.onAir);
    const i1 = await until(s, i => !i.fading, 2500, "the mix to finish quickly");
    check(i1.at === 1 && !i1.decks[i1.onAir].paused && Math.abs(i1.decks[i1.onAir].pos - 61) < 3, "new record playing from the new place", i1);
    check(!i1.decks[1 - i1.onAir].tid || i1.decks[1 - i1.onAir].tid === "t3", "old record off the deck", i1);
    return s;
  },
  // scrub the OLD record during the mix: the mix is called off, the old record stays on air
  async seekOld(b) {
    const s = await page(b, SETS.plain);
    const i0 = await toMix(s); await sleep(4000);
    const old = 1 - i0.onAir;
    await s.p.evaluate(d => deiseTest.seek(d, 40), old);
    const i1 = await until(s, i => !i.fading, 1500, "the mix to stop");
    check(i1.at === 0 && i1.onAir === old && !i1.decks[old].paused, "old record back on air", i1);
    check(i1.decks[i0.onAir].paused && i1.decks[i0.onAir].tid === "t2", "new record waiting on the spare deck", i1);
    // and the DJ mixes again later, normally
    const i2 = await toMix(s);
    check(i2.at === 1, "mixes again", i2);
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
    const before = (await s.info()).decks[d].pos;
    await s.p.mouse.move(x, y); await s.p.mouse.down(); await s.p.mouse.move(x - box.width / 4, y, { steps: 5 }); await s.p.mouse.up();
    await sleep(700);
    const i1 = await s.info(), moved = i1.decks[d].pos - before;
    check(moved > 1.5, `moved forward (${moved.toFixed(2)} s)`, i1);
    const beat = 60 / BPM, ph = ((i1.decks[d].pos - FIRST) % beat + beat) % beat;
    // still on the same beat phase as the clock it was playing to (allowing for the 0.7 s that passed)
    const want = (((before + 0.7) - FIRST) % beat + beat) % beat;
    check(Math.min(Math.abs(ph - want), beat - Math.abs(ph - want)) < 0.12, `kept on the beat (${ph.toFixed(3)} vs ${want.toFixed(3)})`, i1);
    // a click on the right half jumps ahead too
    const p0 = (await s.info()).decks[d].pos;
    await s.p.mouse.click(x + box.width / 4, y); await sleep(500);
    const i2 = await s.info();
    check(i2.decks[d].pos - p0 > 1.5, "click jumped ahead", i2);
    return s;
  },
  // scan v8's 3-band waveform: the big display draws bass (blue), mids (amber) and highs (white)
  async wave3(b) {
    const s = await page(b, SETS.plain, { w3: true });
    await sleep(2500);
    const i0 = await s.info();
    const px = await s.p.evaluate(d => {
      const c = document.getElementById("wv" + d), g = c.getContext("2d"), im = g.getImageData(0, 0, c.width, c.height).data;
      const n = { blue: 0, amber: 0, white: 0 };
      for (let i = 0; i < im.length; i += 4) {
        const [r, gg, bb] = [im[i], im[i + 1], im[i + 2]];
        if (r === 0x2b && gg === 0x6c && bb === 0xff) n.blue++;
        else if (r === 0xff && gg === 0xa6 && bb === 0x30) n.amber++;
        else if (r === 255 && gg === 255 && bb === 255) n.white++;
      }
      return n;
    }, i0.onAir);
    check(px.blue > 200 && px.amber > 200 && px.white > 50, `three colours drawn ${JSON.stringify(px)}`, i0);
    await s.p.locator("#mxwv").screenshot({ path: "/tmp/sim-wave3.png" }).catch(() => {});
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
    check(i0.plan.riser && i0.plan.riser.to > i0.plan.riser.from, "a riser in the plan", i0);
    check(/riser/.test(i0.note), "the note says so", i0);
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
