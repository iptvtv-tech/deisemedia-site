// Shared kit for every room of the members' area: sign-in, loader, top bar, room bar,
// the call to the deise-members function, and small helpers.
// A room page holds <div id="app" hidden>…its own sections…</div> and calls startRoom().

export const API = "https://gxtawdtcaouqhptoimbv.supabase.co/functions/v1/deise-members";
const KEY = "deise-members";

// The one list of rooms. The lobby doors and the room bar are drawn from it,
// so a new room is one line here plus its own page.
// open: false shows "Opening soon" and keeps the room out of reach.
export const ROOMS = [
  { id: "lobby",  name: "Lobby",  href: "/members/",        open: true },
  { id: "cinema", name: "Cinema", href: "/members/cinema/", open: true },
  { id: "sounds", name: "Sounds", href: "/members/sounds/", open: true },
  { id: "games",  name: "Games",  href: "/members/games/",  open: true },
  { id: "kids",   name: "Kids",   href: "/members/kids/",   open: false },
];

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const say = (el, text, bad = false) => { el.textContent = text; el.classList.toggle("bad", bad); };
export const fmtDate = d => new Date(d).toLocaleDateString("en-IE", { day: "numeric", month: "short" });

// Shared state: the signed-in member's data from the "home" call, and the Jellyfin address.
export const state = { token: null, data: null, server: "" };
try { state.token = localStorage.getItem(KEY); } catch {}

export const img = (id, kind, size) => `${state.server}/Items/${encodeURIComponent(id)}/Images/${kind}?${size}&quality=85`;
export const watchUrl = id => `${state.server}/web/#/details?id=${encodeURIComponent(id)}`;
export const posterImg = (id, alt) => `<img src="${img(id, "Primary", "fillHeight=300")}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()">`;

// ─ The member's own Jellyfin sign-in, kept in this browser so rooms can play music
// straight from the Picture House (as the Jellyfin app does). Jellyfin applies the
// account's own limits (kids' ratings, libraries); no server key is ever in the page.
const JF_KEY = "deise-jellyfin", DEV_KEY = "deise-device";
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function deviceId() {
  let d = store.get(DEV_KEY);
  if (!d) { d = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, "0")).join(""); store.set(DEV_KEY, d); }
  return d;
}
const jfAuthHeader = token => `MediaBrowser Client="Deise Media", Device="${(navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)/) || ["Browser"])[0]}", DeviceId="${deviceId()}", Version="1.0"${token ? `, Token="${token}"` : ""}`;
export const jf = {
  session: store.get(JF_KEY),   // { server, userId, token, name }
  get ok() { return !!this.session?.token && this.session.server === state.server; },
  deviceId,
  async login(username, password) {
    const res = await fetch(`${state.server}/Users/AuthenticateByName`, {
      method: "POST", headers: { "Content-Type": "application/json", "Authorization": jfAuthHeader() },
      body: JSON.stringify({ Username: username, Pw: password }),
    });
    if (!res.ok) throw new Error(res.status === 401 ? "That password didn't work." : "The Picture House didn't answer. Try again in a minute.");
    const out = await res.json();
    this.session = { server: state.server, userId: out.User.Id, token: out.AccessToken, name: out.User.Name };
    store.set(JF_KEY, this.session);
    dispatchEvent(new Event("jf-ready"));
  },
  forget() {
    const s = this.session;
    if (s?.token) fetch(`${s.server}/Sessions/Logout`, { method: "POST", headers: { "Authorization": jfAuthHeader(s.token) } }).catch(() => {});
    this.session = null; store.set(JF_KEY, null);
  },
  // GET or POST to Jellyfin as the member. A 401 forgets the sign-in so the room can ask again.
  async api(path, init = {}) {
    const res = await fetch(`${this.session.server}${path}`, { ...init, headers: { "Content-Type": "application/json", "Authorization": jfAuthHeader(this.session.token), ...(init.headers ?? {}) } });
    if (res.status === 401) { this.session = null; store.set(JF_KEY, null); throw Object.assign(new Error("Please connect the player again."), { signedOut: true }); }
    if (!res.ok) throw new Error(`The Picture House answered ${res.status}.`);
    return res.status === 204 ? null : res.json().catch(() => null);
  },
};

export async function call(action, extra = {}) {
  const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, token: state.token, ...extra }) });
  return answer(action, res);
}
async function answer(action, res) {
  let out = {};
  try { out = await res.json(); } catch {}
  if (res.status === 401 && action !== "login") { signOut(true); throw new Error(out.error || "Please sign in again."); }
  if (!res.ok) throw new Error(out.error || "Something went wrong. Please try again.");
  return out;
}

const SHELL_TOP = `
<div class="preview" id="previewbar" hidden>Preview copy of the members' area</div>
<main id="signin" hidden>
  <form class="signbox" id="loginf" novalidate>
    <img class="logo" src="/logo.png" alt="">
    <h1>Members' area</h1>
    <p>Sign in with your Picture House username and password, the same ones you use to watch.</p>
    <label class="field"><span>Username</span><input id="u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="field"><span>Password</span><input id="pw" name="password" type="password" autocomplete="current-password" required></label>
    <button class="b" id="loginb" type="submit">Come in</button>
    <p class="msg" id="loginm" role="alert"></p>
    <div class="links"><a href="https://join.deisemedia.com/#forgot">Forgot your password?</a> · <a href="/">Front door</a></div>
  </form>
</main>
<div id="load" class="gone" role="status" aria-live="polite">
  <div>
    <svg class="reel" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#d6aa52"/><circle cx="50" cy="50" r="40" fill="#8e1621"/><g fill="#1c0609"><circle cx="50" cy="24" r="10"/><circle cx="50" cy="76" r="10"/><circle cx="24" cy="50" r="10"/><circle cx="76" cy="50" r="10"/></g><circle cx="50" cy="50" r="7" fill="#d6aa52"/></svg>
    <p id="loadm">Threading the projector…</p>
  </div>
</div>`;

function roomBar(current) {
  return `<nav class="rooms" aria-label="Rooms">${ROOMS.map(r => r.open
    ? `<a href="${r.href}"${r.id === current ? ` aria-current="page"` : ""}>${esc(r.name)}</a>`
    : `<a class="soon" aria-disabled="true" tabindex="-1">${esc(r.name)}<small>soon</small></a>`).join("")}</nav>`;
}

let drawRoom = () => {};
let currentRoom = "";

// Rooms with a switch (Kids): open for everyone once switched on; admins can always go in to check it.
function syncRooms(data) {
  const kids = ROOMS.find(r => r.id === "kids");
  if (kids) { kids.open = !!(data.kids?.open || data.admin); kids.adminOnly = !data.kids?.open && !!data.admin; }
  document.querySelector("nav.rooms")?.replaceWith(Object.assign(document.createElement("div"), { innerHTML: roomBar(currentRoom) }).firstElementChild);
}

function showSignin(msg = "") {
  $("app").hidden = true; $("signin").hidden = false; $("load").classList.add("gone");
  say($("loginm"), msg, !!msg);
}
// The member's last "home" data, kept in this browser so a room can draw at once while
// the fresh copy is fetched (it's redrawn if anything changed). Cleared on sign-out.
const HOME_KEY = "deise-home";
const homeCache = {
  get() { const c = store.get(HOME_KEY); return c && state.token && c.t === state.token.slice(0, 12) ? c.d : null; },
  set(d) { store.set(HOME_KEY, state.token ? { t: state.token.slice(0, 12), d } : null); },
};

// The room page starts the home call from its <head> (window.deiseHome) so it runs while the
// scripts load; use that answer once, otherwise ask now.
function fetchHome() {
  const early = window.deiseHome; window.deiseHome = null;
  return early ? early.then(res => answer("home", res), () => call("home")) : call("home");
}

export function signOut(expired) {
  if (!expired && state.token) fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout", token: state.token }) }).catch(() => {});
  state.token = null;
  try { localStorage.removeItem(KEY); } catch {}
  store.set(HOME_KEY, null);
  if (!expired) jf.forget();
  showSignin(expired ? "Please sign in again." : "");
}

// Fetch the member's data again and redraw this room (after a change).
export async function reload() {
  state.data = await call("home");
  homeCache.set(state.data);
  drawRoom(state.data);
}

function show(data) {
  state.data = data; state.server = data.server;
  $("who").textContent = data.name;
  syncRooms(data);
  $("watch").href = `${state.server}/web/`;
  drawRoom(data);
  $("app").hidden = false;
}

async function load() {
  $("signin").hidden = true;
  const kept = homeCache.get();
  if (kept) { try { show(kept); } catch { $("app").hidden = true; } }
  if ($("app").hidden) $("load").classList.remove("gone");
  let data;
  try { data = await fetchHome(); }
  catch (err) {
    if (!state.token) return;                       // signed out (401): the sign-in box is showing
    if (!$("app").hidden) return;                   // keep showing the copy we had
    $("load").classList.add("gone"); showSignin(err.message); return;
  }
  homeCache.set(data);
  if ($("app").hidden || JSON.stringify(data) !== JSON.stringify(state.data)) show(data);
  setTimeout(() => $("load").classList.add("gone"), 400);
}

// room: the room's id in ROOMS. draw(data): draws the room from the home data.
// loading: the line under the spinning reel while the room loads.
export function startRoom({ room, draw, loading }) {
  drawRoom = draw; currentRoom = room;
  document.body.insertAdjacentHTML("afterbegin", SHELL_TOP);
  if (loading) $("loadm").textContent = loading;
  const app = $("app");
  app.insertAdjacentHTML("afterbegin", `
  <div class="top">
    <img src="/logo.png" alt="Déise Picture House">
    <a href="/">Front door</a>
    <a id="watch" href="#" rel="noopener">Watch</a>
    <span class="who">Signed in as <b id="who"></b> · <button class="linkbtn" id="out" type="button">Sign out</button></span>
  </div>
  ${roomBar(room)}`);
  app.insertAdjacentHTML("beforeend", `<footer>© Déise Media · Private, invite-only<a href="/#help">Help</a></footer>`);

  if (!/(^|\.)deisemedia\.com$/.test(location.hostname)) $("previewbar").hidden = false;
  $("out").addEventListener("click", () => signOut(false));
  $("loginf").addEventListener("submit", async e => {
    e.preventDefault();
    const username = $("u").value.trim(), password = $("pw").value;
    if (!username || !password) return say($("loginm"), "Enter your username and password.", true);
    $("loginb").disabled = true; say($("loginm"), "Checking…");
    try {
      const out = await call("login", { username, password });
      state.token = out.token;
      try { localStorage.setItem(KEY, out.token); } catch {}
      $("pw").value = "";
      await load();
      // Also sign this browser in to Jellyfin for the music player (best effort; the Sounds room can ask later)
      if (state.server && !jf.ok) jf.login(username, password).catch(() => {});
    } catch (err) { say($("loginm"), err.message, true); }
    finally { $("loginb").disabled = false; }
  });

  state.token ? load() : showSignin();
}
