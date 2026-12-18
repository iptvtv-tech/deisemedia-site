// Déise Radio: live internet streams of the stations, on a valve-radio dial.
// A web page can't receive DAB, so each station plays its own web stream.
// Every address below was checked playing from Ireland on 18 Dec 2026.
// Bauer's UK stations (Kiss, Kisstory, Absolute, Greatest Hits Radio, Jazz FM)
// refuse listeners outside the UK, and the BBC only allows BBC Sounds, so
// they are not here (Radio 1 Dance gets a link out to BBC Sounds instead).

const STW = m => `https://playerservices.streamtheworld.com/api/livestream-redirect/${m}.mp3`;
const BAUER_IE = m => `https://live-bauerie.sharp-stream.com/${m}`;
const GLOBAL = m => `https://media-ssl.musicradio.com/${m}`;
const VIRGIN = m => `https://virgin.live.stream.broadcasting.news/${m}`;
const ONIC = m => `https://onic.dublin.live.stream.broadcasting.news/stream-${m}`;

export const BANDS = [
  { id: "dance", label: "Dance", stations: [
    { id: "centreforce", name: "Centreforce 883", tag: "House, garage and old skool from London", urls: ["https://listen2.centreforceradio.com:8830/apphigh", "https://listen.centreforceradio.com/96"] },
    { id: "capdance", name: "Capital Dance", tag: "Non-stop dance hits", urls: [GLOBAL("CapitalDanceMP3"), "https://icecast.thisisdax.com/CapitalDanceMP3"] },
    { id: "heartdance", name: "Heart Dance", tag: "Feel-good dance anthems", urls: [GLOBAL("HeartDanceMP3")] },
    { id: "capxtra", name: "Capital XTRA", tag: "Hip-hop, R&B and club", urls: [GLOBAL("CapitalXTRANationalMP3")] },
    { id: "onicrnb", name: "Onic RnB", tag: "R&B, old and new", urls: [ONIC("rnb")] },
  ], links: [
    { name: "BBC Radio 1 Dance", tag: "Opens BBC Sounds (the BBC may only play it in the UK)", href: "https://www.bbc.co.uk/sounds/play/live/bbc_radio_one_dance" },
  ] },
  { id: "irish", label: "Irish", stations: [
    { id: "wlr", name: "WLR FM", tag: "Waterford's own", urls: [STW("WLR_FM")] },
    { id: "beat", name: "Beat 102 103", tag: "The south-east's hits", urls: [BAUER_IE("BEAT"), "https://stream.audioxi.com/BEAT"] },
    { id: "2fm", name: "RTÉ 2FM", tag: "National hits and new music", urls: ["https://icecast.rte.ie/2fm"] },
    { id: "today", name: "Today FM", tag: "National music and chat", urls: ["https://stream.audioxi.com/TD", BAUER_IE("TD")] },
    { id: "radio1", name: "RTÉ Radio 1", tag: "News, talk and sport", urls: ["https://icecast.rte.ie/radio1"] },
    { id: "newstalk", name: "Newstalk", tag: "News and talk", urls: [BAUER_IE("NT"), "https://edge.audioxi.com/NT"] },
    { id: "rnag", name: "RTÉ Raidió na Gaeltachta", tag: "As Gaeilge", urls: ["https://icecast.rte.ie/rnag"] },
    { id: "kclr", name: "KCLR 96FM", tag: "Carlow and Kilkenny", urls: [STW("KCLR")] },
    { id: "ser", name: "South East Radio", tag: "Wexford", urls: [STW("SOUTH_EAST_RADIO")] },
    { id: "tipp", name: "Tipp FM", tag: "Tipperary", urls: [STW("TIPP_FM")] },
    { id: "cork96", name: "Cork's 96FM", tag: "Cork", urls: ["https://wg.cdn.tibus.net/96fm"] },
    { id: "c103", name: "C103", tag: "County Cork", urls: ["https://wg.cdn.tibus.net/C103West"] },
    { id: "red", name: "Red FM", tag: "Cork's hits", urls: ["https://edge.audioxi.com/RED", BAUER_IE("RED")] },
    { id: "98fm", name: "98FM", tag: "Dublin", urls: [BAUER_IE("98"), "https://stream.audioxi.com/98"] },
    { id: "fm104", name: "FM104", tag: "Dublin", urls: ["https://wg.cdn.tibus.net/fm104MP3128", "https://onic.dublin.live.stream.broadcasting.news/stream-fm104"] },
    { id: "q102", name: "Q102", tag: "Dublin", urls: ["https://wg.cdn.tibus.net/q102MP3128", "https://onic.dublin.live.stream.broadcasting.news/stream-q102"] },
    { id: "spin", name: "SPIN 1038", tag: "Dublin's hit music", urls: [BAUER_IE("SP")] },
    { id: "spinsw", name: "SPIN South West", tag: "Limerick, Clare and Kerry", urls: [BAUER_IE("SW")] },
    { id: "onichits", name: "Onic Hits", tag: "Non-stop hits", urls: [ONIC("hits")] },
  ] },
  { id: "variety", label: "Variety", stations: [
    { id: "heart80s", name: "Heart 80s", tag: "Nothing but the 80s", urls: [GLOBAL("Heart80sMP3")] },
    { id: "heart90s", name: "Heart 90s", tag: "Nothing but the 90s", urls: [GLOBAL("Heart90sMP3")] },
    { id: "heart70s", name: "Heart 70s", tag: "Nothing but the 70s", urls: [GLOBAL("Heart70sMP3")] },
    { id: "gold", name: "Gold", tag: "The greatest hits of all time", urls: [GLOBAL("GoldMP3")] },
    { id: "rtegold", name: "RTÉ Gold", tag: "Classic hits from RTÉ", urls: ["https://icecast.rte.ie/gold"] },
    { id: "nova", name: "Radio Nova", tag: "Classic rock", urls: [STW("RADIONOVA")] },
    { id: "sunshine", name: "Sunshine 106.8", tag: "Feel-good classics", urls: [BAUER_IE("SUN")] },
    { id: "smooth", name: "Smooth", tag: "Relaxing music", urls: [GLOBAL("SmoothUKMP3")] },
    { id: "smoothchill", name: "Smooth Chill", tag: "Laid-back and chilled", urls: [GLOBAL("SmoothChillMP3")] },
    { id: "jazz24", name: "Jazz24", tag: "Jazz around the clock", urls: ["https://knkx-live-a.edge.audiocdn.com/6285_128k", "https://knkx-live-a.edge.audiocdn.com/6285_64k"] },
    { id: "lyric", name: "RTÉ lyric fm", tag: "Classical, jazz and more", urls: ["https://icecast.rte.ie/lyric"] },
    { id: "onic80s", name: "Onic 80s", tag: "The 80s, non-stop", urls: [ONIC("80s")] },
    { id: "onic90s", name: "Onic 90s", tag: "The 90s, non-stop", urls: [ONIC("90s")] },
    { id: "onicgold", name: "Onic Gold", tag: "Golden oldies", urls: [ONIC("gold")] },
    { id: "onicrock", name: "Onic Rock", tag: "Rock classics", urls: [ONIC("rock")] },
    { id: "onicalt", name: "Onic Alternative", tag: "Indie and alternative", urls: [ONIC("alternative")] },
    { id: "oniccountry", name: "Onic Country", tag: "Country music", urls: [ONIC("country")] },
    { id: "onicclassical", name: "Onic Classical", tag: "Classical favourites", urls: [ONIC("classical")] },
    { id: "onicmovies", name: "Onic Movies", tag: "Film soundtracks", urls: [ONIC("movies")] },
    { id: "onickids", name: "Onic Kids", tag: "Songs for children", urls: [ONIC("kids")] },
    // Onic's changing slot: Christmas now, other themes (Irish, Pride…) through the year
    { id: "onicseasonal", name: "Onic Seasonal", tag: "Onic's theme of the season", urls: [ONIC("innovation")] },
    { id: "virgin", name: "Virgin Radio UK", tag: "Pop and rock hits", urls: [VIRGIN("stream")] },
    { id: "virginchilled", name: "Virgin Radio Chilled", tag: "Laid-back music", urls: [VIRGIN("stream-chilled")] },
    { id: "virgin80s", name: "Virgin Radio 80s", tag: "The 80s", urls: [VIRGIN("stream-80s")] },
    { id: "virgin90s", name: "Virgin Radio 90s", tag: "The 90s", urls: [VIRGIN("stream-90s")] },
    { id: "virginlegends", name: "Virgin Radio Legends", tag: "Rock and pop legends", urls: [VIRGIN("stream-legends")] },
    { id: "virginpride", name: "Virgin Radio Pride", tag: "Pride anthems", urls: [VIRGIN("stream-pride")] },
    // Virgin's pop-up slot: Christmas now, other themes through the year
    { id: "virginseasonal", name: "Virgin Radio Seasonal", tag: "Virgin's pop-up station of the season", urls: [VIRGIN("stream-popup")] },
  ] },
  { id: "sport", label: "Sport & Talk", stations: [
    { id: "talksport", name: "talkSPORT", tag: "Sport talk and live commentary", urls: ["https://radio.talksport.com/stream"] },
    { id: "talksport2", name: "talkSPORT 2", tag: "More live sport", urls: ["https://radio.talksport.com/stream2"] },
    { id: "timesradio", name: "Times Radio", tag: "News and talk", urls: ["https://times.live.stream.broadcasting.news/stream"] },
    { id: "talkradio", name: "TalkRadio", tag: "Talk", urls: ["https://talk.live.stream.broadcasting.news/stream"] },
  ] },
];

// Stations whose show and presenter we can show: their page on Onic's web player
// (Onic's own stations, the Onic-owned locals, and talkSPORT Ireland).
const ONAIR = {
  onicrnb: "onicrnb", onichits: "onichits", onic80s: "onic80s", onic90s: "onic90s", onicgold: "onicgold",
  onicrock: "onicrock", onicalt: "onicalternative", oniccountry: "oniccountry", onicclassical: "onicclassical",
  onicmovies: "onicmovies", onickids: "onickids", onicseasonal: "onicchristmas",
  q102: "q102", fm104: "fm104", cork96: "96fm", c103: "c103west", talksport: "talksport", talksport2: "talksport2",
};
const NOW_EVERY = 20000;
// Stream hosts that let a web page measure their sound (they send CORS headers; each one was
// checked from Ireland on 18 Dec 2026). Only these can drive the speakers in time with the music;
// RTÉ, audioxi (Today FM, Red FM) and tibus (Cork's 96FM, C103, FM104, Q102) don't.
const MEASURABLE = /^(media-ssl\.musicradio\.com|listen2?\.centreforceradio\.com|icecast\.thisisdax\.com|[a-z]+\.live\.stream\.broadcasting\.news|knkx-live-a\.edge\.audiocdn\.com|live-bauerie\.sharp-stream\.com|radio\.talksport\.com|playerservices\.streamtheworld\.com)$/;
const measurable = url => { try { return MEASURABLE.test(new URL(url).hostname); } catch { return false; } };
const KEEP = "deise-radio";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clock = iso => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The radio lives inside the jukebox cabinet. It draws into these ids:
// rscale, rneedle (the dial), rbandl, rname, rtag, rnextn, rnextt (the strips),
// rpower, rprev, rnext, rbands (the keys) and rpresets (the station list).
// opts.root: the cabinet, which gets the classes r-on, r-tuning and r-locked and data-rband
// opts.jukebox: the jukebox's <audio>, paused when the radio comes on (and the other way round)
// opts.onChange({ on, live }): told whenever the radio turns on or off or locks onto a station
export function startRadio(opts = {}) {
  const $ = id => document.getElementById(id);
  // Two players: "sync" asks for the stream with CORS so the page may measure it (opts.onSyncPlayer
  // gets it once, to wire up the meters); "plain" plays the rest. A player wired into the page's
  // audio graph would play stations without CORS as silence, hence two.
  const root = opts.root, plain = new Audio(), sync = new Audio();
  plain.preload = sync.preload = "none";
  sync.crossOrigin = "anonymous";
  let audio = plain, syncWired = false, plainOnly = false;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEEP) || "{}"); } catch {}
  let band = BANDS.find(b => b.id === saved.band) || BANDS[1];
  let idx = Math.max(0, band.stations.findIndex(s => s.id === saved.station));
  // view: the key whose stations are on the dial and in the list. Pressing a key only changes the
  // view; the station keeps playing until another station is picked (owner's wish, 18 Dec).
  let view = band;
  let urlAt = 0, on = false, live = false, watchdog = 0, actx = null, drops = 0;
  let now = null, nowTimer = 0, nowSeq = 0, nowOff = !opts.nowPlaying;
  const st = () => band.stations[idx];
  const save = () => { try { localStorage.setItem(KEEP, JSON.stringify({ band: band.id, station: st().id })); } catch {} };
  const tell = () => opts.onChange?.({ on, live });
  const cls = (name, yes) => root.classList.toggle(name, yes);

  // ── drawing ──
  const pos = (i, n) => (8 + (i + 0.5) / n * 84).toFixed(2);
  function drawBand() {
    root.dataset.rband = view.id;
    for (const b of document.querySelectorAll("#rbands [data-band]")) b.setAttribute("aria-pressed", String(b.dataset.band === view.id));
    const n = view.stations.length;
    $("rscale").classList.toggle("many", n > 10);
    $("rscale").innerHTML = view.stations.map((s, i) => `<i style="left:${pos(i, n)}%"><b>${i + 1}</b></i>`).join("");
    $("rpresets").innerHTML = view.stations.map((s, i) => `<button class="pre" type="button" data-st="${i}" aria-pressed="false"><span class="num">${i + 1}</span><span class="nm"><b>${esc(s.name)}</b><small>${esc(s.tag)}</small></span><span class="live" aria-hidden="true"><i></i><i></i><i></i></span></button>`).join("")
      + (view.links || []).map(l => `<a class="pre ext" href="${esc(l.href)}" target="_blank" rel="noopener"><span class="num">↗</span><span class="nm"><b>${esc(l.name)}</b><small>${esc(l.tag)}</small></span></a>`).join("");
    drawStation();
  }
  function drawStation(msg) {
    const s = st(), n = band.stations.length, nx = band.stations[(idx + 1) % n];
    const here = view === band;
    $("rneedle").style.left = pos(idx, n) + "%";
    $("rneedle").style.opacity = here ? "" : "0";
    $("rbandl").textContent = `${band.label.toUpperCase()} · ${idx + 1} OF ${n}`;
    $("rname").textContent = s.name;
    $("rtag").textContent = msg || s.tag;
    $("rnextn").textContent = nx.name;
    $("rnextt").textContent = nx.tag;
    drawCard(s, msg);
    for (const b of $("rpresets").querySelectorAll("[data-st]")) {
      const me = here && +b.dataset.st === idx;
      b.setAttribute("aria-pressed", String(me));
      b.classList.toggle("on", me && live);
    }
  }
  // The now-playing card in the dial window: the one place for what's on.
  // Song: its cover, title and artist. Show: its picture, name and end time.
  // Otherwise the station on an enamel badge with its dial number.
  function drawCard(s, msg) {
    const song = on && live && now?.now, show = on && live && now?.show;
    const pic = song?.art || (!song && show?.photo) || "";
    const badge = $("rbadge");
    if (pic) {
      if (badge.dataset.pic !== pic) {
        badge.dataset.pic = pic;
        badge.textContent = "";
        const img = new Image();
        img.alt = ""; img.decoding = "async"; img.referrerPolicy = "no-referrer";
        img.onerror = () => { if (badge.dataset.pic === pic) { badge.dataset.pic = ""; root.classList.remove("r-art"); badge.textContent = String(idx + 1); } };
        img.src = pic;
        badge.append(img);
      }
    } else {
      badge.dataset.pic = "";
      badge.textContent = on ? String(idx + 1) : "D";
    }
    cls("r-art", !!pic);
    badge.classList.toggle("logo", !!pic && !song);
    const name = s.name.toUpperCase();
    const [label, title, sub] = !on ? ["DÉISE RADIO", "Switch me on", "Press ▶ below"]
      : song ? ["NOW PLAYING", song.song, song.artist]
      : show ? ["ON AIR NOW", show.show, show.ends ? `Until ${clock(show.ends)}` : s.tag]
      : [`${band.label.toUpperCase()} · ${idx + 1} OF ${band.stations.length}`, s.name, s.tag];
    $("rclabel").textContent = label;
    $("rwband").textContent = view !== band ? `${view.label.toUpperCase()} · PICK A STATION`
      : on && (song || show) ? `${name} · ${band.label.toUpperCase()}` : band.label.toUpperCase();
    $("rcname").textContent = title;
    $("rcsub").textContent = msg || sub;
  }
  function drawPower() {
    cls("r-on", on);
    $("rpower").textContent = on ? "■" : "▶";
    $("rpower").setAttribute("aria-label", on ? "Turn the radio off" : "Turn the radio on");
    drawStation();
  }
  function setLive(v) { live = v; cls("r-locked", v); if (v) cls("r-tuning", false); drawStation(); tell(); if (v) nowPoll(); }

  // ── what's playing: asked of the members' function every 20 s while a station plays ──
  function nowClear() { clearTimeout(nowTimer); nowSeq++; now = null; }
  async function nowPoll() {
    clearTimeout(nowTimer);
    if (!on || !live || nowOff) return;
    const seq = ++nowSeq, s = st();
    try {
      const d = await opts.nowPlaying(s.urls[urlAt], ONAIR[s.id] ? `onic:${ONAIR[s.id]}` : "");
      if (seq !== nowSeq) return;
      const was = JSON.stringify(now);
      now = d && (d.now || d.show) ? d : null;
      if (JSON.stringify(now) !== was) { drawStation(); meta(); }
    } catch (e) {
      if (seq !== nowSeq) return;
      // an older members' function without this feature: stop asking for this visit
      if (/unknown action/i.test(e?.message || "")) { nowOff = true; return; }
    }
    if (seq === nowSeq) nowTimer = setTimeout(nowPoll, NOW_EVERY);
  }

  // ── a little static between stations (Web Audio noise, made here, no files) ──
  function crackle() {
    if (calm) return;
    try {
      actx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      const len = Math.floor(actx.sampleRate * 0.5), buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 900));
      const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
      src.buffer = buf; f.type = "bandpass"; f.frequency.value = 1800; f.Q.value = 0.7;
      const t = actx.currentTime;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.04); g.gain.linearRampToValueAtTime(0.03, t + 0.3); g.gain.linearRampToValueAtTime(0, t + 0.5);
      src.connect(f).connect(g).connect(actx.destination); src.start();
    } catch {}
  }

  // ── playing ──
  function tune() {
    clearTimeout(watchdog);
    nowClear();
    if (live) setLive(false);
    cls("r-tuning", true);
    drawStation("Tuning in…");
    const url = st().urls[urlAt];
    const want = opts.onSyncPlayer && !plainOnly && measurable(url) ? sync : plain;
    if (want !== audio) stopSound();
    audio = want;
    if (audio === sync && !syncWired) { syncWired = true; opts.onSyncPlayer(sync); }
    audio.src = url;
    audio.play().catch(() => {});
    watchdog = setTimeout(failed, 15000);
  }
  function failed() {
    if (!on) return;
    // a measurable stream that wouldn't play with CORS after all: try it again plainly
    if (audio === sync && !plainOnly) { plainOnly = true; return tune(); }
    if (urlAt + 1 < st().urls.length) { urlAt++; return tune(); }
    clearTimeout(watchdog);
    cls("r-tuning", false); setLive(false);
    stopSound();
    drawStation(`${st().name} isn't answering just now. Try another station.`);
  }
  function stopSound() { audio.pause(); audio.removeAttribute("src"); audio.load(); }
  function power(want) {
    if (want === on) return;
    on = want;
    if (on) {
      if (opts.jukebox && !opts.jukebox.paused) opts.jukebox.pause();
      urlAt = 0; drops = 0; plainOnly = false; crackle(); tune(); keys();
    } else {
      clearTimeout(watchdog); stopSound(); nowClear();
      cls("r-tuning", false); live = false; cls("r-locked", false);
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    }
    drawPower(); tell();
  }
  function pick(i, b = band) {
    const moved = b !== band || view !== b;
    band = view = b; idx = (i + band.stations.length) % band.stations.length;
    save();
    if (moved) drawBand(); else drawStation();
    if (on) { urlAt = 0; drops = 0; plainOnly = false; crackle(); tune(); meta(); }
  }
  const mine = e => e.target === audio;
  const listen = (type, fn) => { for (const a of [plain, sync]) a.addEventListener(type, e => { if (mine(e)) fn(e); }); };
  listen("playing", () => {
    clearTimeout(watchdog);
    setLive(true); meta();
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
  });
  listen("waiting", () => { if (on && live) { setLive(false); cls("r-tuning", true); } });
  // a live stream that drops: reconnect a few times before giving up
  listen("ended", () => { if (on) { if (++drops > 3) failed(); else setTimeout(() => on && tune(), 800); } });
  listen("error", () => { if (on && audio.getAttribute("src")) failed(); });
  // the jukebox and the radio never play over each other
  opts.jukebox?.addEventListener("play", () => power(false));

  // ── phone lock screen and media keys ──
  function meta() {
    if (!("mediaSession" in navigator) || !on) return;
    const s = st(), song = live && now?.now, show = live && now?.show;
    const artwork = song?.art ? [{ src: song.art, sizes: "600x600", type: "image/jpeg" }] : [{ src: "/logo.png", sizes: "512x512", type: "image/png" }];
    navigator.mediaSession.metadata = song
      ? new MediaMetadata({ title: song.song, artist: song.artist, album: `${s.name} · Déise Radio`, artwork })
      : new MediaMetadata({ title: show ? show.show : s.name, artist: show ? s.name : `Déise Radio · ${band.label}`, album: show ? "Déise Radio" : s.tag, artwork });
  }
  function keys() {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => power(true));
    ms.setActionHandler("pause", () => power(false));
    ms.setActionHandler("previoustrack", () => pick(idx - 1));
    ms.setActionHandler("nexttrack", () => pick(idx + 1));
    meta();
  }

  // ── controls ──
  $("rpower").addEventListener("click", () => power(!on));
  $("rprev").addEventListener("click", () => pick(idx - 1));
  $("rnext").addEventListener("click", () => pick(idx + 1));
  $("rbands").addEventListener("click", e => {
    const b = e.target.closest("[data-band]"); if (!b) return;
    const nb = BANDS.find(x => x.id === b.dataset.band);
    if (nb && nb !== view) { view = nb; drawBand(); }
  });
  $("rpresets").addEventListener("click", e => {
    const b = e.target.closest("[data-st]"); if (!b) return;
    const i = +b.dataset.st;
    if (view === band && i === idx && on) return power(false);
    pick(i, view);
    power(true);
  });

  drawBand(); drawPower();
  return { power, get on() { return on; }, get live() { return live; }, get synced() { return live && audio === sync; }, get band() { return band.id; }, get station() { return st().id; }, set volume(v) { plain.volume = sync.volume = v; } };
}
