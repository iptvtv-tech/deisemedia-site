// The Auto DJ's bass hand-over choice (dj.js bassMove): node members/sounds/test/bass-test.mjs
import assert from "node:assert/strict";
import { bassMove } from "../dj.js";
const t = (o, kind, at, bars) => { const r = bassMove(o); assert.equal(r.kind, kind, JSON.stringify(o)); if (at != null) assert.equal(r.at, at); if (bars != null) assert.equal(r.bars, bars); };
t({ bars: 32, dropsB: [0.625] }, "drop", 0.625, 0.25);                       // the new record's drop inside the blend
t({ bars: 32, dropsB: [0.1, 0.95], aBass: () => true, bBass: () => true }, "slow", 0.5, 4); // drops outside: not used
t({ bars: 16, dropsB: [0.4, 0.55] }, "drop", 0.55);                          // the drop nearest the middle
t({ bars: 32, aBass: s => s < 0.4, bBass: () => true }, "gone", 0.5);        // old bass already stopped
t({ bars: 16, lift: 2 }, "drop", 0.5);                                       // energy lift
t({ bars: 16, move: "drums", dropsB: [0.5] }, "bar", 0.5, 1);                // key clash: clean swap on the bar
t({ bars: 8, keyKind: "lift" }, "bar", 0.5, 1);
t({ bars: 16, aBass: () => true, bBass: () => null }, "even", 0.5, 2);       // bass not known for the new record
t({ bars: 8, aBass: () => true, bBass: () => true }, "slow", 0.5, 2);        // never longer than a quarter of the blend
console.log("bass moves: all checks passed");
