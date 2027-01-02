// The Auto DJ's bass hand-over choice (dj.js bassMove): node members/sounds/test/bass-test.mjs
import assert from "node:assert/strict";
import { bassMove } from "../dj.js";
const t = (o, kind, at, bars) => { const r = bassMove(o); assert.equal(r.kind, kind, JSON.stringify(o)); if (at != null) assert.equal(r.at, at); if (bars != null) assert.equal(r.bars, bars); };
t({ bars: 32, dropsB: [0.625] }, "drop", 0.625, 1);                       // the new record's drop inside the blend
t({ bars: 32, dropsB: [0.1, 0.95], aBass: () => true, bBass: () => true }, "slow", 0.625, 8); // drops outside: not used; 32 bars: round bar 20
t({ bars: 32, aBass: s => s < 0.58, bBass: () => true }, "slow", 0.5, 8);     // the old bass stops before bar 20: in the middle as before
t({ bars: 16, dropsB: [0.4, 0.55] }, "drop", 0.55);                          // the drop nearest the middle
t({ bars: 32, aBass: s => s < 0.4, bBass: () => true }, "gone", 0.5);        // old bass already stopped
t({ bars: 16, lift: 2 }, "bar", 0.375, 2);
t({ bars: 32, lift: 2 }, "drop", 0.5);                                       // energy lift
t({ bars: 16, move: "drums", dropsB: [0.5] }, "bar", 0.5, 1);                // key clash: quick swap on one bar
t({ bars: 8, keyKind: "lift" }, "bar", 0.5, 1);
t({ bars: 16, aBass: () => true, bBass: () => null }, "even", 0.5, 4);       // bass not known for the new record
// the new record's bass comes in late (a thin intro): the old one keeps its bass until then (owner, 30 Dec)
t({ bars: 16, aBass: () => true, bBass: s => s >= 0.7 }, "late", 0.7, 2);
t({ bars: 16, aBass: () => true, bBass: () => false }, "late", 0.92, 1);
// one quiet moment on the new record isn't "no bass": 2 of 3 looks decide (owner's log, 31 Dec)
t({ bars: 16, aBass: () => true, bBass: s => Math.abs(s - 0.45) > 0.01 }, "slow", 0.5, 8);
t({ bars: 8, aBass: () => true, bBass: () => true }, "slow", 0.5, 4);        // never longer than half the blend
console.log("bass moves: all checks passed");

// Riser and outro loops (21 Dec)
import { riserFor, outroLoop } from "../dj.js";
assert.deepEqual(riserFor({ bars: 32, bass: { kind: "drop", at: 0.5 } }), { from: 0.25, to: 0.5, bars: 8 });
assert.deepEqual(riserFor({ bars: 16, bass: { kind: "drop", at: 0.5 } }), { from: 0.25, to: 0.5, bars: 4 });
assert.equal(riserFor({ bars: 32, bass: { kind: "slow", at: 0.5 } }), null);   // only before a drop
assert.equal(riserFor({ bars: 32, bass: { kind: "drop", at: 0.5 }, last: true }), null); // never twice running
assert.equal(riserFor({ bars: 8, bass: { kind: "drop", at: 0.5 } }), null);    // too short
assert.equal(riserFor({ bars: 32, bass: { kind: "drop", at: 0.3 } }), null);   // no room before the drop
// 2 s bars, record ends at 200.5 s, blend of 32 bars from 160 s (needs 224 s): loop 8 bars 184-200
let L = outroLoop({ first: 0, barA: 2, start: 160, bars: 32, end: 200.5 });
assert.deepEqual([L.a, L.b, L.len, L.over], [184, 200, 8, 24]);
assert.equal(outroLoop({ first: 0, barA: 2, start: 100, bars: 32, end: 200.5 }), null);      // fits: no loop
assert.equal(outroLoop({ first: 0, barA: 2, start: 180, bars: 32, end: 200.5 }), null);      // over 16 bars short
// the last 8 bars fade out (quiet): the loop moves back 8 bars
L = outroLoop({ first: 0, barA: 2, start: 160, bars: 32, end: 200.5, level: (a) => a >= 184 ? 0.4 : 1 });
assert.deepEqual([L.a, L.b], [168, 184]);
// only 4 bars of clean outro after the start: a 4-bar loop
L = outroLoop({ first: 0, barA: 2, start: 190, bars: 8, end: 200.5 });
assert.deepEqual([L.a, L.b, L.len], [192, 200, 4]);
console.log("riser + outro loops: all checks passed");

// ── leaving early (exitPoint) ──
{
  const { exitPoint } = await import("../dj.js");
  let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log("✗", m); } };
  const barA = 240 / 126, first = 0.4;
  const base = { first, barA, n: 200, drops: [32, 96], natural: 184, bars: 32, secs: first + 200 * barA };
  ok(exitPoint({ ...base, mode: "full" }) == null, "Full never leaves early");
  const c = exitPoint({ ...base, mode: "club" });
  ok(c && c.k % 16 === 0 && c.k >= 48 && c.k + 32 <= 168, "Club: a phrase end after the first drop, room before the outro: " + JSON.stringify(c));
  ok(c && !base.drops.some(d => d > c.k && d - c.k <= 40), "Club: not right before a drop");
  const r = exitPoint({ ...base, mode: "radio" });
  ok(r && r.k <= c.k && first + r.k * barA >= 140, "Radio leaves earlier, but not before 2:20: " + JSON.stringify(r));
  ok(exitPoint({ ...base, mode: "club", secs: 300, n: 157 }) == null, "Club leaves short records alone");
  ok(exitPoint({ ...base, mode: "club", bassOn: () => false }) == null, "no exit in a breakdown (no bass)");
  ok(exitPoint({ ...base, mode: "club", from: first + 170 * barA }) == null, "too late: stays with the outro");
  console.log(bad ? `exits: ${bad} failed` : "exits: all checks passed");
  if (bad) process.exitCode = 1;
}
