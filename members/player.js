// The film player for the members' rooms (Cinema, Kids): plays a film or episode from the Picture House
// right here in the page, signed in as the member themself (the same sign-in the jukebox uses), so
// Jellyfin applies their own limits (kids' ratings, libraries) and remembers where they stopped.
//
// Light on the shared seedbox (owner's choice, 17 Dec 2026): the film plays as it is, or is repackaged
// (MKV to HLS) with only the sound converted. If the picture itself would have to be converted, the
// player doesn't start it and offers the Picture House app instead.

import { state, $, esc, jf, watchUrl } from "/members/members.js";

const TICKS = 10000000;
const v = document.createElement("video");
const can = t => !!v.canPlayType(t).replace("no", "");
const mse = t => !!globalThis.MediaSource?.isTypeSupported?.(t);
const HEVC = 'video/mp4; codecs="hvc1.1.6.L120.90"';
const nativeHls = can("application/vnd.apple.mpegurl");

// What this browser can play, told to Jellyfin so it picks direct play when it can
function deviceProfile() {
  const hevcDirect = can(HEVC), hevcHls = nativeHls ? hevcDirect : mse(HEVC);
  const audio = ["aac", "mp3"];
  if (can('audio/mp4; codecs="ac-3"')) audio.push("ac3");
  if (can('audio/mp4; codecs="ec-3"')) audio.push("eac3");
  if (can('audio/mp4; codecs="flac"')) audio.push("flac");
  if (can('audio/mp4; codecs="opus"')) audio.push("opus");
  return {
    MaxStreamingBitrate: 40000000,
    MaxStaticBitrate: 100000000,
    MusicStreamingTranscodingBitrate: 320000,
    DirectPlayProfiles: [
      { Container: "mp4,m4v", Type: "Video", VideoCodec: hevcDirect ? "h264,hevc" : "h264", AudioCodec: audio.join(",") },
      { Container: "webm", Type: "Video", VideoCodec: "vp8,vp9,av1", AudioCodec: "vorbis,opus" },
    ],
    TranscodingProfiles: [
      { Container: "mp4", Type: "Video", Protocol: "hls", Context: "Streaming", VideoCodec: hevcHls ? "hevc,h264" : "h264",
        AudioCodec: audio.filter(a => a !== "flac").join(","), MaxAudioChannels: "6", MinSegments: "1", BreakOnNonKeyFrames: true },
    ],
    ContainerProfiles: [], CodecProfiles: [],
    // Text subtitles only, as separate files: they cost the server nothing. Picture subtitles would mean converting the picture.
    SubtitleProfiles: [{ Format: "vtt", Method: "External" }],
  };
}

// Reasons that only touch the container or the sound: cheap for the server
const LIGHT = /^(ContainerNotSupported|Audio|SecondaryAudio|DirectPlayError)/;

let P = null; // the open player
const fmtT = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`; };
const withKey = url => /[?&]api_?key=/i.test(url) ? url.replace(/([?&])api_key=/i, "$1ApiKey=") : `${url}${url.includes("?") ? "&" : "?"}ApiKey=${encodeURIComponent(jf.session.token)}`;

// Two looks: on the page's own screen (opts.mount: the cinema screen or the kids' stage, opts.bar: where the
// controls go under it), or a full-page player when there's no screen on the page.
function shell(opts) {
  const kids = opts.theme === "kids" ? "kids" : "";
  const bar = `<div class="pl-bar" id="plbar"><b id="plt">Loading…</b><span id="pls"></span>
    <label hidden id="plsubl">Subtitles <select id="plsub"></select></label>
    <button type="button" class="pl-b alt sm" id="plbig" hidden>⛶ Big screen</button>
    <button type="button" class="pl-b sm" id="plnext" hidden>Next episode ▶</button>
    <a class="pl-link" id="plapp" href="#" rel="noopener">Open in the Picture House</a>
    <button type="button" class="pl-x" id="plx" aria-label="Stop and close the player">✕</button></div>`;
  const stage = `<div class="pl-stage" id="plstage"><div class="pl-msg" id="plmsg"><div class="pl-spin" aria-hidden="true"></div><p>Threading the projector…</p></div></div>`;
  if (opts.mount) {
    opts.mount.insertAdjacentHTML("beforeend", `<div class="pl pl-in ${kids}" id="pl">${stage}</div>`);
    (opts.bar ?? opts.mount).insertAdjacentHTML(opts.bar ? "beforeend" : "afterend", `<div class="pl-under ${kids}" id="plunder">${bar}</div>`);
    opts.mount.classList.add("pl-on");
    opts.mount.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  } else {
    document.body.insertAdjacentHTML("beforeend", `<div class="pl pl-full ${kids}" id="pl" role="dialog" aria-modal="true" aria-labelledby="plt">${stage}${bar}</div>`);
    $("pl").prepend($("plbar"));
    document.documentElement.classList.add("pl-open");
  }
  $("plx").addEventListener("click", closePlayer);
  $("plbig").addEventListener("click", () => { const el = $("pl"); (el.requestFullscreen ? el.requestFullscreen() : P?.video?.webkitEnterFullscreen?.())?.catch?.(() => {}); });
  addEventListener("keydown", escKey);
  setTimeout(() => $("plx").focus({ preventScroll: true }), 50);
}
function escKey(e) { if (e.key === "Escape" && P && !document.fullscreenElement && !P.mount) closePlayer(); }
const msg = html => { const m = $("plmsg"); if (m) { m.hidden = false; m.innerHTML = html; } };

async function report(path, extra = {}) {
  if (!P?.info) return;
  const body = { ItemId: P.item.Id, MediaSourceId: P.info.source.Id, PlaySessionId: P.info.session, PlayMethod: P.info.method,
    PositionTicks: Math.floor((P.video?.currentTime || 0) * TICKS), IsPaused: !!P.video?.paused, CanSeek: true,
    AudioStreamIndex: P.info.audio, SubtitleStreamIndex: P.sub ?? -1, ...extra };
  try { await jf.api(path, { method: "POST", body: JSON.stringify(body), keepalive: path.endsWith("Stopped") }); } catch {}
}

export async function closePlayer() {
  if (!P) return;
  const p = P; P = null;
  clearInterval(p.tick);
  if (p.info) {
    const body = { ItemId: p.item.Id, MediaSourceId: p.info.source.Id, PlaySessionId: p.info.session, PositionTicks: Math.floor((p.video?.currentTime || 0) * TICKS) };
    jf.api("/Sessions/Playing/Stopped", { method: "POST", body: JSON.stringify(body), keepalive: true }).catch(() => {});
    // Stop any repackaging job straight away, so nothing keeps running on the seedbox
    if (p.info.method !== "DirectPlay") jf.api(`/Videos/ActiveEncodings?deviceId=${encodeURIComponent(jf.deviceId())}&playSessionId=${encodeURIComponent(p.info.session)}`, { method: "DELETE" }).catch(() => {});
  }
  p.hls?.destroy();
  if (p.video) { p.video.pause(); p.video.removeAttribute("src"); p.video.load(); }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $("pl")?.remove(); $("plunder")?.remove();
  p.mount?.classList.remove("pl-on");
  removeEventListener("keydown", escKey);
  document.documentElement.classList.remove("pl-open");
  p.back?.focus?.();
  p.onclose?.();
}

// Ask for the member's Picture House password once, to connect the player (same as the jukebox)
function connect() {
  return new Promise(resolve => {
    msg(`<form class="pl-con" id="plcon"><h3>Connect the player</h3><p>Enter your Picture House password once to play films here. It stays signed in on this device.</p>
      <input type="password" id="plpw" autocomplete="current-password" aria-label="Password" required><button class="pl-b" type="submit">Connect</button><p class="pl-err" id="plerr" role="alert"></p></form>`);
    $("plpw").focus();
    $("plcon").addEventListener("submit", async e => {
      e.preventDefault();
      $("plerr").textContent = "Connecting…";
      try { await jf.login(state.data.name, $("plpw").value); resolve(true); }
      catch (err) { $("plerr").textContent = err.message; }
    });
  });
}

// A series plays the member's next episode (or the first one)
async function resolveItem(id) {
  const u = jf.session.userId;
  const item = await jf.api(`/Users/${u}/Items/${encodeURIComponent(id)}`);
  if (item.Type !== "Series" && item.Type !== "Season") return item;
  const seriesId = item.Type === "Series" ? item.Id : item.SeriesId;
  const next = await jf.api(`/Shows/NextUp?UserId=${u}&SeriesId=${seriesId}&Limit=1&Fields=MediaSources`);
  if (next?.Items?.[0]) return jf.api(`/Users/${u}/Items/${next.Items[0].Id}`);
  const eps = await jf.api(`/Shows/${seriesId}/Episodes?UserId=${u}&Limit=1${item.Type === "Season" ? `&SeasonId=${item.Id}` : ""}`);
  if (!eps?.Items?.[0]) throw new Error("There are no episodes to play yet.");
  return jf.api(`/Users/${u}/Items/${eps.Items[0].Id}`);
}
const label = i => i.Type === "Episode" ? `${i.SeriesName} · S${i.ParentIndexNumber ?? "?"}E${i.IndexNumber ?? "?"} ${i.Name}` : `${i.Name}${i.ProductionYear ? ` (${i.ProductionYear})` : ""}`;

async function playbackInfo(item, { direct = true } = {}) {
  const out = await jf.api(`/Items/${item.Id}/PlaybackInfo`, { method: "POST", body: JSON.stringify({
    UserId: jf.session.userId, DeviceProfile: deviceProfile(), MaxStreamingBitrate: 40000000, IsPlayback: true, AutoOpenLiveStream: true,
    SubtitleStreamIndex: -1, EnableDirectPlay: direct, EnableDirectStream: true, EnableTranscoding: true, AllowVideoStreamCopy: true, AllowAudioStreamCopy: true,
  }) });
  const source = out?.MediaSources?.[0];
  if (!source) throw new Error(out?.ErrorCode ? "The Picture House can't play this one right now." : "Nothing to play.");
  const session = out.PlaySessionId;
  if (direct && source.SupportsDirectPlay) {
    const ext = (source.Container || "mp4").split(",")[0];
    return { source, session, method: "DirectPlay", audio: source.DefaultAudioStreamIndex,
      url: withKey(`${state.server}/Videos/${item.Id}/stream.${ext}?Static=true&MediaSourceId=${encodeURIComponent(source.Id)}&DeviceId=${encodeURIComponent(jf.deviceId())}&PlaySessionId=${encodeURIComponent(session)}`) };
  }
  if (!source.TranscodingUrl) throw new Error("This film can't be played in this browser.");
  const url = new URL(source.TranscodingUrl, state.server + "/");
  const reasons = (url.searchParams.get("TranscodeReasons") || "").split(",").filter(Boolean);
  const heavy = reasons.filter(r => !LIGHT.test(r));
  return { source, session, method: "Transcode", heavy, audio: source.DefaultAudioStreamIndex,
    url: withKey(state.server + source.TranscodingUrl), hls: true };
}

// A film this browser can't play without converting the picture: send the member to the Picture House
// website (owner's choice, 17 Dec 2026), after a short note, with a way to stay.
function tooHeavy(item, why) {
  const ff = /Firefox\//.test(navigator.userAgent), edge = /Edg\//.test(navigator.userAgent);
  let n = 4;
  msg(`<div class="pl-heavy"><h3>Opening ${esc(item.Type === "Episode" ? "this episode" : "this film")} in the Picture House…</h3>
    <p>This browser can't play this film's picture format here. <span id="plcount">${n}</span></p>
    <p><a class="pl-b" id="plgo" href="${watchUrl(item.Id)}" rel="noopener">Go now</a> <button class="pl-b alt" type="button" id="plstay">Stay here</button></p>
    ${ff ? `<p class="pl-tip">Tip: Chrome or Safari play almost every film right here.</p>` : edge ? `<p class="pl-tip">Tip: install Microsoft's free "HEVC Video Extensions from Device Manufacturer" (or the paid "HEVC Video Extensions") from the Microsoft Store and Edge plays these films here too.</p>` : ""}
    <p class="pl-why">${esc(why.join(", "))}</p></div>`);
  const p = P;
  const t = setInterval(() => {
    if (P !== p) return clearInterval(t);
    if (--n <= 0) { clearInterval(t); location.href = watchUrl(item.Id); return; }
    const c = $("plcount"); if (c) c.textContent = n;
  }, 1000);
  $("plstay").onclick = () => { clearInterval(t); closePlayer(); };
}

function subtitleMenu() {
  const subs = P.info.source.MediaStreams.filter(s => s.Type === "Subtitle");
  const sel = $("plsub");
  sel.innerHTML = `<option value="-1">Off</option>` + subs.map(s => `<option value="${s.Index}" ${s.IsTextSubtitleStream ? "" : "disabled"}>${esc(s.DisplayTitle || s.Language || `Track ${s.Index}`)}${s.IsTextSubtitleStream ? "" : " (app only)"}</option>`).join("");
  // English first, as the Picture House's "Smart" mode: forced English subtitles, or English ones when the sound isn't English
  const streams = P.info.source.MediaStreams;
  const audio = streams.find(s => s.Index === P.info.audio) ?? streams.find(s => s.Type === "Audio");
  const eng = s => s.IsTextSubtitleStream && /^(en|eng)$/i.test(s.Language || "");
  const foreign = audio && audio.Language && !/^(en|eng|und)$/i.test(audio.Language);
  const def = subs.find(s => eng(s) && s.IsForced) ?? (foreign ? subs.find(s => eng(s) && !/sdh|hearing/i.test(s.DisplayTitle || "")) ?? subs.find(eng) : null);
  sel.value = String(def ? def.Index : -1);
  sel.onchange = () => setSub(+sel.value);
  $("plsubl").hidden = !subs.length;
  if (def) setSub(def.Index);
}
async function setSub(index) {
  P.sub = index;
  for (const t of [...P.video.querySelectorAll("track")]) { URL.revokeObjectURL(t.src); t.remove(); }
  if (index < 0) return;
  const s = P.info.source.MediaStreams.find(x => x.Index === index);
  const path = s?.DeliveryUrl || `/Videos/${P.item.Id}/${P.info.source.Id}/Subtitles/${index}/0/Stream.vtt`;
  try {
    const res = await fetch(withKey(state.server + path));
    if (!res.ok) throw new Error(res.status);
    const blob = new Blob([await res.text()], { type: "text/vtt" });
    const t = Object.assign(document.createElement("track"), { kind: "subtitles", label: s?.DisplayTitle || "Subtitles", srclang: s?.Language || "en", src: URL.createObjectURL(blob), default: true });
    P.video.append(t);
    t.track.mode = "showing";
  } catch { $("pls").textContent = "Subtitles didn't load"; }
}

async function start(item, opts) {
  const p = P;
  $("plt").textContent = label(item);
  $("plapp").href = watchUrl(item.Id);
  let info = await playbackInfo(item);
  if (p !== P) return;
  if (info.heavy?.length) return tooHeavy(item, info.heavy);
  p.item = item; p.info = info;

  // Pick up where they left off?
  const pos = item.UserData?.PlaybackPositionTicks / TICKS || 0;
  let from = 0;
  if (pos > 60 && (item.UserData?.PlayedPercentage ?? 0) < 95) {
    from = await new Promise(res => {
      msg(`<div class="pl-resume"><h3>Pick up where you left off?</h3><p><button class="pl-b" id="plres" type="button">▶ Carry on from ${fmtT(pos)}</button> <button class="pl-b alt" id="plbeg" type="button">Start again</button></p></div>`);
      $("plres").onclick = () => res(pos); $("plbeg").onclick = () => res(0); $("plres").focus();
    });
    if (p !== P) return;
  }

  msg(`<div class="pl-spin" aria-hidden="true"></div><p>Threading the projector…</p>`);
  const video = Object.assign(document.createElement("video"), { controls: true, autoplay: true, playsInline: true });
  video.setAttribute("playsinline", "");
  p.video = video;
  $("plstage").append(video);

  const go = () => { if (from) try { video.currentTime = from; } catch {} };
  if (info.hls && !nativeHls) {
    const { default: Hls } = await import("/members/vendor/hls.light.min.mjs");
    if (!Hls.isSupported()) return tooHeavy(item, ["NoMediaSource"]);
    p.hls = new Hls({ startPosition: from || -1, maxBufferLength: 30, backBufferLength: 60 });
    p.hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) failed(item, `stream: ${d.details}`); });
    p.hls.loadSource(info.url);
    p.hls.attachMedia(video);
  } else {
    video.src = info.url;
    video.addEventListener("loadedmetadata", go, { once: true });
  }
  video.addEventListener("playing", () => { $("plmsg").hidden = true; }, { once: true });
  video.addEventListener("error", async () => {
    // A file the browser said it could play but couldn't: try once more, repackaged
    if (P === p && info.method === "DirectPlay" && !p.retried) {
      p.retried = true;
      const at = video.currentTime || from;
      try { info = await playbackInfo(item, { direct: false }); } catch (err) { return failed(item, err.message); }
      if (info.heavy?.length) { video.remove(); return tooHeavy(item, info.heavy); }
      p.info = info; from = at; video.remove(); p.video = null; $("plmsg").hidden = false;
      return startVideo(p, item, info, at);
    }
    if (P === p && !p.hls) failed(item, `media error ${video.error?.code ?? ""}`);
  });
  wire(p, item, opts);
}
// Restart with a new stream (after a failed direct play)
function startVideo(p, item, info, from) {
  const video = Object.assign(document.createElement("video"), { controls: true, autoplay: true, playsInline: true });
  p.video = video; $("plstage").append(video);
  import("/members/vendor/hls.light.min.mjs").then(({ default: Hls }) => {
    if (nativeHls) { video.src = info.url; video.addEventListener("loadedmetadata", () => { try { video.currentTime = from; } catch {} }, { once: true }); }
    else { p.hls = new Hls({ startPosition: from || -1 }); p.hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) failed(item, `stream: ${d.details}`); }); p.hls.loadSource(info.url); p.hls.attachMedia(video); }
  });
  video.addEventListener("playing", () => { $("plmsg").hidden = true; }, { once: true });
  subtitleMenu();
}
function wire(p, item, opts) {
  const video = p.video;
  $("plsubl").hidden = false; $("plbig").hidden = false;
  subtitleMenu();
  report("/Sessions/Playing");
  p.tick = setInterval(() => { if (P === p && !p.video?.paused) report("/Sessions/Playing/Progress", { EventName: "TimeUpdate" }); }, 10000);
  for (const ev of ["pause", "play"]) video.addEventListener(ev, () => P === p && report("/Sessions/Playing/Progress", { EventName: ev === "pause" ? "Pause" : "Unpause" }));
  video.addEventListener("ended", async () => {
    if (P !== p) return;
    await report("/Sessions/Playing/Stopped");
    if (item.Type === "Episode") {
      try {
        const next = await jf.api(`/Shows/NextUp?UserId=${jf.session.userId}&SeriesId=${item.SeriesId}&Limit=1`);
        const n = next?.Items?.[0];
        if (n && n.Id !== item.Id) { $("plnext").hidden = false; $("plnext").onclick = () => openPlayer(n.Id, opts); return; }
      } catch {}
    }
    msg(`<div class="pl-resume"><h3>The end</h3><p><button class="pl-b" type="button" id="plend">Close</button></p></div>`);
    $("plend").onclick = closePlayer;
  });
  // Big screen on phones held sideways
  video.addEventListener("playing", () => { if (matchMedia("(pointer: coarse)").matches && innerWidth > innerHeight && !document.fullscreenElement) video.requestFullscreen?.().catch(() => {}); }, { once: true });
}
function failed(item, why) {
  if (!P) return;
  P.video?.remove();
  msg(`<div class="pl-heavy"><h3>That didn't play</h3><p>Try again in a minute, or watch it in the Picture House.</p><p><a class="pl-b" href="${watchUrl(item.Id)}" rel="noopener">Watch in the Picture House</a></p><p class="pl-why">${esc(why)}</p></div>`);
}

// Open the player for a film, episode or series. opts.theme: "kids" for the Kids room look.
export async function openPlayer(id, opts = {}) {
  if (P) await closePlayer();
  P = { back: document.activeElement, onclose: opts.onclose, mount: opts.mount };
  shell(opts);
  const p = P;
  try {
    if (!jf.ok) { await connect(); if (p !== P) return; }
    const item = await resolveItem(id);
    if (p !== P) return;
    await start(item, opts);
  } catch (err) {
    if (p !== P) return;
    if (err.signedOut) { await connect(); if (p === P) return openPlayer(id, opts); }
    msg(`<div class="pl-heavy"><h3>That didn't play</h3><p>${esc(err.message)}</p><p><a class="pl-b" href="${watchUrl(id)}" rel="noopener">Watch in the Picture House</a></p></div>`);
  }
}

// Any link with data-play="<id>" inside root opens the player (Ctrl/⌘-click still opens the Picture House)
export function bindPlayLinks(root = document, opts = {}) {
  root.addEventListener("click", e => {
    const a = e.target.closest("[data-play]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    openPlayer(a.dataset.play, opts);
  });
}

addEventListener("pagehide", () => { if (P) closePlayer(); });
