// A local stand-in for deisemedia.com + Jellyfin, for the DJ simulations (sim.mjs).
// Serves the site's files from the repo, and under /jf/ a tiny Jellyfin: the test tracks (click tracks
// made here, with a kick on every beat and a louder one on every bar) with byte ranges, so the decks can
// seek like they do on the real server. Run by sim.mjs; nothing here touches the real servers.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SR = 22050;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };

// a click track: kick on each beat from `first`, louder on the bar, a quiet pad underneath
export function makeWav({ bpm, secs, first = 0.5, pitch = 220 }) {
  const n = Math.floor(secs * SR), pcm = new Int16Array(n), beat = 60 / bpm;
  for (let i = 0; i < n; i++) pcm[i] = Math.round(800 * Math.sin(2 * Math.PI * pitch * i / SR));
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

export function startServer({ port = 8765, tracks }) {
  const wavs = new Map(tracks.map(t => [t.Id, makeWav(t.audio)]));
  const json = (res, o, code = 200) => { res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(o)); };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" }); return res.end(); }
    if (u.pathname.startsWith("/jf/")) {
      const p = u.pathname.slice(3);
      const m = p.match(/^\/Audio\/([^/]+)\/universal/);
      if (m) {
        let buf = wavs.get(decodeURIComponent(m[1])); if (!buf) { res.writeHead(404); return res.end(); }
        // a stream that starts part-way in (as Jellyfin sends when the page asks for StartTimeTicks)
        const st = +(u.searchParams.get("StartTimeTicks") || 0) / 1e7;
        if (st > 0) {
          const off = 44 + 2 * Math.floor(st * SR), body = buf.subarray(Math.min(buf.length, off)), head = Buffer.from(buf.subarray(0, 44));
          head.writeUInt32LE(36 + body.length, 4); head.writeUInt32LE(body.length, 40);
          buf = Buffer.concat([head, body]);
        }
        const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
        const h = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
        if (!r) { res.writeHead(200, { ...h, "Content-Length": buf.length }); return res.end(buf); }
        const a = r[1] ? +r[1] : 0, b = r[2] ? Math.min(+r[2], buf.length - 1) : buf.length - 1;
        res.writeHead(206, { ...h, "Content-Range": `bytes ${a}-${b}/${buf.length}`, "Content-Length": b - a + 1 });
        return res.end(buf.subarray(a, b + 1));
      }
      if (req.method !== "GET") { res.writeHead(204, { "Access-Control-Allow-Origin": "*" }); return res.end(); }
      if (/^\/Items\b/.test(p) || /^\/Users\/[^/]+\/Items/.test(p)) {
        const ids = u.searchParams.get("Ids");
        const list = ids ? tracks.filter(t => ids.split(",").includes(t.Id)) : tracks;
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
