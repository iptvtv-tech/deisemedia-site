// A local stand-in for deisemedia.com + Jellyfin, for the DJ simulations (sim.mjs).
// Serves the site's files from the repo, and under /jf/ a tiny Jellyfin: the test tracks (click tracks
// made here, with a kick on every beat and a louder one on every bar) with byte ranges, so the decks can
// seek like they do on the real server. Run by sim.mjs; nothing here touches the real servers.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SR = 22050;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };

// a click track: kick on each beat from `first`, louder on the bar, a quiet pad underneath
// (brk: [from, to] in seconds, a drum break: no pad there)
export function makeWav({ bpm, secs, first = 0.5, pitch = 220, brk = null }) {
  const n = Math.floor(secs * SR), pcm = new Int16Array(n), beat = 60 / bpm;
  for (let i = 0; i < n; i++) pcm[i] = brk && i >= brk[0] * SR && i < brk[1] * SR ? 0 : Math.round(800 * Math.sin(2 * Math.PI * pitch * i / SR));
  for (let b = 0, t = first; t < secs; b++, t += beat) {
    const s0 = Math.floor(t * SR), amp = b % 4 === 0 ? 20000 : 9000;
    for (let j = 0; j < SR * 0.08 && s0 + j < n; j++) pcm[s0 + j] += Math.round(amp * Math.exp(-j / (SR * 0.015)) * Math.sin(2 * Math.PI * 60 * j / SR));
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  Buffer.from(pcm.buffer).copy(buf, 44);
  return buf;
}

// faults for the next part-way-in reloads of converted streams (set by a scenario):
//   fault.fail = n: answer the next n with 500; fault.cut = n: cut the next n off after a second;
//   fault.slow = ms: wait that long before answering
//   fault.whole = true: files played as they are come whole, from the start, whatever StartTimeTicks says
//   (as the real Jellyfin does)
//   fault.guess = true: a converted stream claims the whole song's length (a phone guessing it), even part-way in
//   fault.stall = n: the next n converted streams send a second of sound, then nothing more (connection left open)
export const fault = { fail: 0, cut: 0, slow: 0, slowAll: 0, whole: false, guess: false, stall: 0, gone: new Set(), missing: new Set(), rangeHang: 0, stuck: new Set() };
//   fault.stuck = ids: every request for them that the page has asked before (the same address) gets no answer,
//   as a browser keeps a stuck request for an address and hands it to the next load of it (owner's set, 2 Jan 15:30-15:35)
export function startServer({ port = 8765, tracks }) {
  const wavs = new Map(tracks.map(t => [t.Id, makeWav(t.audio)]));
  const live = new Set(tracks.filter(t => t.audio.live).map(t => t.Id)), mp3s = new Map();
  const json = (res, o, code = 200) => { res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(o)); };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" }); return res.end(); }
    if (u.pathname.startsWith("/jf/")) {
      const p = u.pathname.slice(3);
      const m = p.match(/^\/Audio\/([^/]+)\/universal/);
      if (m) {
        let buf = wavs.get(decodeURIComponent(m[1]));
        // fault.gone: ids whose file has gone (a FLAC swapped for its AAC copy, which has a new id)
        if (!buf || fault.gone.has(decodeURIComponent(m[1])) || fault.missing.has(decodeURIComponent(m[1]))) { res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); return res.end(); }
        // a stream that starts part-way in (as Jellyfin sends when the page asks for StartTimeTicks)
        const st = +(u.searchParams.get("StartTimeTicks") || 0) / 1e7;
        if (st > 0 && !(fault.whole && !live.has(decodeURIComponent(m[1])))) {
          const off = 44 + 2 * Math.floor(st * SR), body = buf.subarray(Math.min(buf.length, off)), head = Buffer.from(buf.subarray(0, 44));
          head.writeUInt32LE(36 + body.length, 4); head.writeUInt32LE(body.length, 40);
          buf = Buffer.concat([head, body]);
        }
        // a converted stream (FLAC on the real server): MP3 sent as it is made, no length, no byte ranges,
        // so the browser can't jump about in it and the page reloads it part-way in to move
        if (live.has(decodeURIComponent(m[1]))) {
          const key = `${m[1]}@${st}`;
          if (!mp3s.has(key)) mp3s.set(key, execFileSync("ffmpeg", ["-v", "error", "-f", "wav", "-i", "pipe:0", "-b:a", "128k", "-f", "mp3", "pipe:1"], { input: buf, maxBuffer: 1 << 28 }));
          const mp3 = mp3s.get(key);
          if (st > 0 && fault.fail > 0) { fault.fail--; res.writeHead(500, { "Access-Control-Allow-Origin": "*" }); return res.end(); }
          const cut = st > 0 && fault.cut > 0 ? (fault.cut--, Date.now() + 1000) : 0;
          const stall = fault.stall > 0 ? (fault.stall--, true) : false;
          if (fault.slowAll && !req._slowed) { req._slowed = true; return setTimeout(() => srv.emit("request", req, res), fault.slowAll); }
          if (st > 0 && fault.slow && !req._slowed) { req._slowed = true; return setTimeout(() => srv.emit("request", req, res), fault.slow); }
          res.writeHead(200, { "Content-Type": "audio/mpeg", "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache", ...(fault.guess ? { "Content-Length": mp3s.get(`${m[1]}@0`)?.length || mp3.length * 2 } : {}) });
          // about 4x real time, like the seedbox on a good day
          let i = 0; const step = 16000 * 4 / 4;
          const tick = () => { if (res.destroyed) return; if (cut && Date.now() > cut) return res.destroy(); if (stall && i >= step) return; if (i >= mp3.length) return res.end(); res.write(mp3.subarray(i, i + step)); i += step; setTimeout(tick, 250); };
          return tick();
        }
        if (fault.stuck.has(decodeURIComponent(m[1])) && !u.searchParams.get("Try")) return;
        const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
        const h = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
        if (!r) { res.writeHead(200, { ...h, "Content-Length": buf.length }); return res.end(buf); }
        const a = r[1] ? +r[1] : 0, b = r[2] ? Math.min(+r[2], buf.length - 1) : buf.length - 1;
        // fault.rangeHang = n: the next n requests from part-way in never get an answer (a busy server, or
        // the browser's request waiting behind other streams to the same host)
        if (a > 100000 && fault.rangeHang > 0) { fault.rangeHang--; return; }
        res.writeHead(206, { ...h, "Content-Range": `bytes ${a}-${b}/${buf.length}`, "Content-Length": b - a + 1 });
        return res.end(buf.subarray(a, b + 1));
      }
      if (req.method !== "GET") { res.writeHead(204, { "Access-Control-Allow-Origin": "*" }); return res.end(); }
      if (/^\/Items\b/.test(p) || /^\/Users\/[^/]+\/Items/.test(p)) {
        const ids = u.searchParams.get("Ids");
        const term = (u.searchParams.get("SearchTerm") || "").toLowerCase();
        // (an id whose file has gone isn't on the server any more)
        let list = ids ? tracks.filter(t => ids.split(",").includes(t.Id) && !fault.gone.has(t.Id)) : tracks;
        if (term) list = list.filter(t => t.Name.toLowerCase().includes(term) && !fault.gone.has(t.Id));
        return json(res, { Items: list.map(({ audio, ...t }) => t), TotalRecordCount: list.length });
      }
      if (/Images/.test(p)) { res.writeHead(404); return res.end(); }
      return json(res, { Items: [], TotalRecordCount: 0 });
    }
    // as _redirects does on Cloudflare: the DJ booth is the Sounds page
    if (/^\/members\/sounds\/dj\/?$/.test(u.pathname)) u.pathname = "/members/sounds/";
    let f = path.join(ROOT, decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(port, () => r(srv)));
}
