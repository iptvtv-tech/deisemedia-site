// The DJ corner under the Dance stations: a little party drawn in SVG (no picture files).
// The lights come up while a Dance station plays; the crowd bounces to the real beat when the page can
// measure it (--kick, set by the Sounds page) and only sways gently otherwise. Hats and props follow
// the calendar; the owner picks "party days" for a balloon party. Tap the DJ for an air horn and a cheer.

const NS = "http://www.w3.org/2000/svg";
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
// light colours for each Dance station (by station id); anything else gets the Dance key's purple
const COLOURS = { centreforce: "#ff4d6d", capdance: "#4fc3f7", heartdance: "#ff6fb5", capxtra: "#ffd25e", onicrnb: "#c58cff" };

// ── the calendar ──
function easter(y) { // Anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
export function seasonFor(now = new Date()) {
  const m = now.getMonth() + 1, d = now.getDate();
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return "newyear";
  if (m === 12) return "xmas";
  if (m === 3 && d >= 16 && d <= 18) return "paddy";
  if (m === 10 && d >= 24) return "halloween";
  const e = easter(now.getFullYear()), diff = Math.round((new Date(now.getFullYear(), m - 1, d) - e) / 864e5);
  if (diff >= -3 && diff <= 1) return "easter";
  if (m >= 6 && m <= 8) return "summer";
  return "";
}

// ── drawing helpers ──
const el = (tag, attrs = {}, kids = []) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const c of kids) n.append(c);
  return n;
};
const g = (cls, kids = [], attrs = {}) => el("g", { class: cls, ...attrs }, kids);

// a hat (or glasses) for a head of radius r centred on 0,0
function hat(season, r) {
  switch (season) {
    case "xmas": return g("hat", [
      el("path", { d: `M${-r} ${-r * 0.55} Q0 ${-r * 2.6} ${r * 1.5} ${-r * 1.1} L${r} ${-r * 0.55}Z`, fill: "#d62839" }),
      el("rect", { x: -r * 1.1, y: -r * 0.8, width: r * 2.2, height: r * 0.5, rx: r * 0.25, fill: "#fff" }),
      el("circle", { cx: r * 1.5, cy: -r * 1.1, r: r * 0.32, fill: "#fff" })]);
    case "newyear": return g("hat", [
      el("path", { d: `M${-r * 0.75} ${-r * 0.7} L0 ${-r * 2.5} L${r * 0.75} ${-r * 0.7}Z`, fill: "#ffd25e" }),
      el("path", { d: `M${-r * 0.5} ${-r * 1.3} L${r * 0.5} ${-r * 1.3}M${-r * 0.25} ${-r * 1.9} L${r * 0.25} ${-r * 1.9}`, stroke: "#c58cff", "stroke-width": r * 0.22 }),
      el("circle", { cx: 0, cy: -r * 2.5, r: r * 0.3, fill: "#ff4d6d" })]);
    case "paddy": return g("hat", [
      el("rect", { x: -r * 1.3, y: -r * 0.85, width: r * 2.6, height: r * 0.3, rx: r * 0.15, fill: "#1f7a3a" }),
      el("rect", { x: -r * 0.85, y: -r * 2.1, width: r * 1.7, height: r * 1.3, fill: "#2a9d4b" }),
      el("rect", { x: -r * 0.85, y: -r * 1.15, width: r * 1.7, height: r * 0.28, fill: "#ffd25e" })]);
    case "halloween": return g("hat", [
      el("ellipse", { cx: 0, cy: -r * 0.75, rx: r * 1.6, ry: r * 0.3, fill: "#151018" }),
      el("path", { d: `M${-r * 0.8} ${-r * 0.8} L${r * 0.4} ${-r * 2.8} L${r * 0.8} ${-r * 0.8}Z`, fill: "#231a2c" }),
      el("rect", { x: -r * 0.8, y: -r * 1.15, width: r * 1.6, height: r * 0.25, fill: "#ff8a1f" })]);
    case "easter": return g("hat", [
      el("ellipse", { cx: -r * 0.45, cy: -r * 1.7, rx: r * 0.32, ry: r * 0.95, fill: "#fff" }),
      el("ellipse", { cx: r * 0.45, cy: -r * 1.7, rx: r * 0.32, ry: r * 0.95, fill: "#fff" }),
      el("ellipse", { cx: -r * 0.45, cy: -r * 1.7, rx: r * 0.14, ry: r * 0.65, fill: "#ffb3c7" }),
      el("ellipse", { cx: r * 0.45, cy: -r * 1.7, rx: r * 0.14, ry: r * 0.65, fill: "#ffb3c7" })]);
    case "summer": return g("hat", [
      el("rect", { x: -r * 0.9, y: -r * 0.25, width: r * 0.8, height: r * 0.45, rx: r * 0.18, fill: "#111" }),
      el("rect", { x: r * 0.1, y: -r * 0.25, width: r * 0.8, height: r * 0.45, rx: r * 0.18, fill: "#111" }),
      el("path", { d: `M${-r * 0.1} ${-r * 0.1} L${r * 0.1} ${-r * 0.1}`, stroke: "#111", "stroke-width": r * 0.15 })]);
    default: return g("hat");
  }
}

// one dancer: a rounded stick figure, ~46 high, feet at 0,0
function dancer(i, colour, season) {
  const s = { stroke: colour, "stroke-width": 6, "stroke-linecap": "round", fill: "none" };
  const head = g("head", [g("hb", [el("circle", { cx: 0, cy: 0, r: 6.5, fill: colour }), hat(season, 6.5)])], { transform: "translate(0 -40)" });
  return g(`dancer d${i}`, [g("kick", [g(`move m${i}`, [
    el("path", { d: "M0 -31 L0 -16", ...s }),
    g("arm al", [el("path", { d: "M0 -29 L-9 -20 L-12 -30", ...s, "stroke-width": 4.5 })]),
    g("arm ar", [el("path", { d: "M0 -29 L9 -20 L12 -30", ...s, "stroke-width": 4.5 })]),
    g("leg ll", [el("path", { d: "M0 -16 L-6 -7 L-6 0", ...s, "stroke-width": 5 })]),
    g("leg lr", [el("path", { d: "M0 -16 L6 -7 L7 0", ...s, "stroke-width": 5 })]),
    head,
  ])])]);
}

// the DJ's face: eyes that blink behind his glasses, brows and a mouth for each expression
function djFace(season) {
  const ink = { stroke: "#2a1a10", "stroke-width": 1.3, "stroke-linecap": "round", fill: "none" };
  const parts = [
    el("ellipse", { cx: 171.5, cy: 70, rx: 2.2, ry: 1.3, fill: "#f09a8a", opacity: 0.55 }),
    el("ellipse", { cx: 188.5, cy: 70, rx: 2.2, ry: 1.3, fill: "#f09a8a", opacity: 0.55 }),
    g("eyes", [el("circle", { class: "eye", cx: 175, cy: 64.5, r: 1.3, fill: "#1a1a1a" }), el("circle", { class: "eye", cx: 185, cy: 64.5, r: 1.3, fill: "#1a1a1a" })]),
    g("brow bl", [el("path", { d: "M171.5 59.2 Q175 57.6 178 59", ...ink })]),
    g("brow br", [el("path", { d: "M182 59 Q185 57.6 188.5 59.2", ...ink })]),
    el("path", { d: "M180 66 L179.2 69 L180.6 69", ...ink, "stroke-width": 0.9 }),
    el("path", { class: "mo mo-calm", d: "M177 72.6 Q180 73.8 183 72.6", ...ink }),
    el("path", { class: "mo mo-smile", d: "M175.8 71.8 Q180 75.6 184.2 71.8", ...ink }),
    el("path", { class: "mo mo-grin", d: "M175.2 71.4 L184.8 71.4 Q180 78 175.2 71.4 Z", fill: "#6a1b1b", stroke: "#2a1a10", "stroke-width": 0.9 }),
    el("ellipse", { class: "mo mo-ooh", cx: 180, cy: 73, rx: 1.6, ry: 2.1, fill: "#6a1b1b" }),
    el("path", { class: "mo mo-cool", d: "M176.5 72.8 Q180.5 74 183.8 71.2", ...ink }),
  ];
  // in summer his sunglasses come from the hat, so no specs here
  if (season !== "summer") parts.push(g("specs", [
    el("rect", { x: 170.2, y: 61, width: 9.6, height: 7, rx: 2.4, fill: "#bfe6ff", "fill-opacity": 0.25, stroke: "#111", "stroke-width": 1.4 }),
    el("rect", { x: 180.2, y: 61, width: 9.6, height: 7, rx: 2.4, fill: "#bfe6ff", "fill-opacity": 0.25, stroke: "#111", "stroke-width": 1.4 }),
    el("path", { d: "M171.5 62.5 L174 62.5", stroke: "#fff", "stroke-width": 0.8, opacity: 0.7, "stroke-linecap": "round" }),
    el("path", { d: "M181.5 62.5 L184 62.5", stroke: "#fff", "stroke-width": 0.8, opacity: 0.7, "stroke-linecap": "round" }),
    el("path", { d: "M167 63.5 L170.2 63.5 M189.8 63.5 L193 63.5", stroke: "#111", "stroke-width": 1.2 })]));
  return g("face", parts);
}

function speakerStack(x) {
  const box = (y, h, big) => [
    el("rect", { x, y, width: 40, height: h, rx: 4, fill: "#2a1308", stroke: "#8a5a2a", "stroke-width": 1.5 }),
    g("cone", [el("circle", { cx: x + 20, cy: y + h / 2, r: big ? 14 : 9, fill: "#111", stroke: "#d6aa52", "stroke-width": 1.5 }),
      el("circle", { cx: x + 20, cy: y + h / 2, r: big ? 4 : 3, fill: "#444" })]),
  ];
  return g("stack", [...box(96, 28, false), ...box(126, 44, true)]);
}

const STYLE = `
.party{position:relative;margin:16px 0 0;border-radius:14px;overflow:hidden;border:1px solid #5a1c22;background:#0b0306;--pc:#c58cff;--kick:0;max-width:520px}
#rside:not([data-rband=dance]) .party{display:none}
.party svg{display:block;width:100%;height:auto}
.party{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.party svg *{transform-box:fill-box}
.party .room{transition:opacity .8s}
.party:not(.lit) .room{opacity:.45}
.party .lights,.party .lasers,.party .smoke{opacity:0;transition:opacity .8s}
.party.lit .lights,.party.lit .lasers,.party.lit .smoke{opacity:1}
.party .spots{transform-box:view-box;transform-origin:180px 26px;animation:spin 9s linear infinite}
.party .spots circle{fill:var(--pc);opacity:.55}
.party .ball{animation:spin 4s linear infinite;transform-origin:center}
.party .lasers{transform-box:view-box;transform-origin:180px 118px;animation:sweep 3.2s ease-in-out infinite alternate}
.party .lasers path{stroke:currentColor;color:var(--pc);stroke-width:calc(1.4px + var(--kick) * 3.2px);opacity:calc(.5 + var(--kick) * .5);filter:drop-shadow(0 0 calc(2px + var(--kick) * 7px) currentColor)}
.party.lit .lasers path{animation:lcol 7s linear infinite}
.party .lasers path:nth-child(2){animation-delay:-1.75s}.party .lasers path:nth-child(3){animation-delay:-3.5s}.party .lasers path:nth-child(4){animation-delay:-5.25s}
.party .smoke ellipse{fill:#fff;opacity:0;animation:puff 9s ease-in-out infinite}
.party .smoke ellipse:nth-child(2){animation-delay:-3s}.party .smoke ellipse:nth-child(3){animation-delay:-6s}
.party .cone{transform:scale(calc(1 + var(--kick) * .28));transform-origin:center}
.party .djkick{transform:translateY(calc(var(--kick) * 3px))}
.party .dancer .kick{transform:translateY(calc(var(--kick) * -6px))}
.party .slot,.party .dancer{transition:opacity 1.2s,transform 1.2s ease-in-out}
.party[data-crowd="3"] .s3,.party[data-crowd="3"] .s4,.party[data-crowd="4"] .s4{opacity:0;transform:translateY(14px)}
.party .dancer.out{opacity:0;transform:translateX(70px)}
.party .dancer.in{opacity:0;transform:translateX(-70px);transition:none}
.party .rec{animation:groove 1.8s linear infinite}
.party:not(.lit) .rec{animation-duration:6s}
.party .djhit:focus{outline:none}.party .djhit:focus-visible{outline:2px solid var(--pc)}
.party.lit .djnod{animation:nod 1.4s ease-in-out infinite;transform-origin:50% 100%}
.party.lit .scratch{animation:scratch .7s ease-in-out infinite alternate;transform-origin:87% 12%}
.party .fader{transform-origin:75% 0}
.party.lit .fader{animation:fader 5s ease-in-out infinite}
.party:not(.lit) .fader{animation:sip 6s ease-in-out infinite}
.party .cup{opacity:0}.party:not(.lit) .cup{opacity:1}
.party .eye{transform-origin:center;animation:blink 4.6s infinite}
.party .eyes{transition:transform .3s}
.party .brow{transition:transform .3s;transform-origin:center}
.party .mo{opacity:0;transition:opacity .25s}
.party[data-face=calm] .mo-calm,.party[data-face=smile] .mo-smile,.party[data-face=grin] .mo-grin,.party[data-face=ooh] .mo-ooh,.party[data-face=cool] .mo-cool{opacity:1}
.party[data-face=ooh] .brow,.party[data-face=grin] .brow{transform:translateY(-1.6px)}
.party[data-face=cool] .br{transform:translateY(-2px) rotate(-8deg)}.party[data-face=cool] .bl{transform:translateY(.6px)}
.party[data-face=calm] .eyes{transform:translateY(.6px)}
.party.cheer .brow{transform:translateY(-2.2px)}
.party .al{transform-origin:100% 10%}.party .ar{transform-origin:0 10%}
.party .ll{transform-origin:100% 0}.party .lr{transform-origin:0 0}
.party .move{transform-origin:50% 100%}
/* livelier: every head bobs and every dancer steps, at their own speed */
.party .hb{transform-origin:50% 100%}
.party.lit .hb{animation:headbob var(--sp,1s) ease-in-out infinite}
.party.lit .move .ll{animation:stepL var(--sp,1s) ease-in-out infinite}.party.lit .move .lr{animation:stepR var(--sp,1s) ease-in-out infinite}
.party .m0{--sp:.55s}.party .m1{--sp:.85s}.party .m2{--sp:.6s}.party .m3{--sp:.45s}.party .m4{--sp:.8s}.party .m5{--sp:.6s}.party .m6{--sp:.5s}.party .m7{--sp:.7s}.party .m8{--sp:.3s}
/* every dancer has their own dance */
.party.lit .m0{animation:bounce 1.1s ease-in-out infinite}
.party.lit .m0 .ar{animation:armupR 1.5s ease-in-out infinite alternate}
.party.lit .m1{animation:sway 1.7s ease-in-out infinite alternate}
.party .m1 .al{--c:55deg}.party .m1 .ar{--c:-55deg}
.party.lit .m1 .al,.party.lit .m1 .ar{animation:clap .85s ease-in-out infinite}
.party.lit .m2{animation:twist 2.4s ease-in-out infinite}
.party.lit .m2 .al{animation:armupL 1.2s ease-in-out infinite alternate}
.party.lit .m3{animation:jump .9s cubic-bezier(.3,0,.5,1) infinite}
.party.lit .m3 .al{animation:armupL .9s ease-in-out infinite}.party.lit .m3 .ar{animation:armupR .9s ease-in-out infinite}
.party.lit .m4 .al{animation:robotL 1.6s steps(1) infinite}.party.lit .m4 .ar{animation:robotR 1.6s steps(1) infinite}
.party.lit .m4{animation:robot 1.6s steps(1) infinite}
.party.lit .m5{animation:lean 1.2s ease-in-out infinite alternate}
.party.lit .m5 .ar{animation:point 1.2s ease-in-out infinite alternate}
.party.lit .m6{animation:bob .5s ease-in-out infinite}
.party.lit .m6 .ll{animation:runL 1s ease-in-out infinite}.party.lit .m6 .lr{animation:runR 1s ease-in-out infinite}
.party.lit .m6 .al{animation:runR 1s ease-in-out infinite}.party.lit .m6 .ar{animation:runL 1s ease-in-out infinite}
.party.lit .m7 .al{animation:waveL 1.4s ease-in-out infinite}.party.lit .m7 .ar{animation:waveR 1.4s ease-in-out infinite}
.party.lit .m7{animation:bounce 1.4s ease-in-out infinite}
.party.lit .m8{animation:shimmy .3s ease-in-out infinite alternate}
.party.lit .m8 .al{animation:armupL 2s ease-in-out infinite alternate}.party.lit .m8 .ar{animation:armupR 2s ease-in-out infinite alternate}
.party.lit .m8 .ll{animation:knee .6s ease-in-out infinite alternate}.party.lit .m8 .lr{animation:knee .6s ease-in-out infinite alternate-reverse}
/* the routine: everyone does the same moves together, then back to their own */
.party.lit.routine .crowd .move{animation:rtBody 4s ease-in-out 3!important}
.party.lit.routine .crowd .al{animation:rtL 4s ease-in-out 3!important}
.party.lit.routine .crowd .ar{animation:rtR 4s ease-in-out 3!important}
.party.lit.routine .crowd .ll{animation:rtLegL 4s ease-in-out 3!important}
.party.lit.routine .crowd .lr{animation:rtLegR 4s ease-in-out 3!important}
.party.lit.routine .crowd .hb{animation:headbob .5s ease-in-out infinite!important}
.party.party.cheer .crowd .dancer .arm{animation:none!important}
.party.cheer .arm{animation:none!important}
.party.cheer .al{transform:rotate(75deg)}
.party.cheer .ar{transform:rotate(-75deg)}
.party .burst rect{opacity:0}
.party.cheer .burst rect{animation:burst 1.4s ease-out forwards}
.party .fall>*{animation:fall linear infinite}
.party .balloons{display:none}.party.bday .balloons{display:inline}
.party .balloons>g{animation:float 3s ease-in-out infinite alternate}
.party .banner{display:none}.party.bday .banner{display:inline}
.party .djhit{cursor:pointer}
.partyed{margin-top:12px}.partyed summary{cursor:pointer;font-weight:700}
.partyed form{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.partyed input{min-height:40px;padding:0 10px;border-radius:8px;border:1px solid var(--line,#5a1c22);background:#1c0609;color:inherit;font:inherit}
.partyed ul{list-style:none;padding:0;margin:6px 0}.partyed li{padding:4px 0}.partyed li button{background:none;border:0;color:var(--gold2,#ffd25e);text-decoration:underline;cursor:pointer;font:inherit}
.party .tag{position:absolute;left:10px;top:8px;font:800 11px/1 Poppins,sans-serif;letter-spacing:.14em;color:var(--pc);text-shadow:0 0 8px var(--pc)}
@keyframes groove{to{stroke-dashoffset:-46}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes sweep{from{transform:rotate(-24deg)}to{transform:rotate(24deg)}}
@keyframes puff{0%,100%{opacity:0;transform:translateX(0) scale(.8)}40%{opacity:.16}70%{opacity:.08;transform:translateX(18px) scale(1.3)}}
@keyframes nod{50%{transform:translateY(2px) rotate(2deg)}}
@keyframes scratch{from{transform:rotate(-10deg)}to{transform:rotate(10deg)}}
@keyframes fader{0%,60%,100%{transform:rotate(0)}10%,40%{transform:rotate(6deg)}75%,90%{transform:rotate(-190deg)}}
@keyframes sip{0%,55%,100%{transform:rotate(0)}65%,85%{transform:rotate(118deg)}}
@keyframes bounce{50%{transform:translateY(-7px)}}
@keyframes sway{from{transform:rotate(-12deg)}to{transform:rotate(12deg)}}
@keyframes twist{0%,100%{transform:scaleX(1)}50%{transform:scaleX(-1)}}
@keyframes armupL{from{transform:rotate(0)}to{transform:rotate(70deg)}}
@keyframes armupR{from{transform:rotate(0)}to{transform:rotate(-70deg)}}
@keyframes clap{0%,100%{transform:rotate(0)}50%{transform:rotate(var(--c,0deg))}}
@keyframes jump{0%,100%{transform:translateY(0) scaleY(1)}12%{transform:translateY(0) scaleY(.88)}45%{transform:translateY(-9px) scaleY(1.04)}}
@keyframes robot{0%{transform:rotate(0)}25%{transform:rotate(-6deg)}50%{transform:rotate(0)}75%{transform:rotate(6deg)}}
@keyframes robotL{0%,50%{transform:rotate(0)}25%{transform:rotate(90deg)}75%{transform:rotate(45deg)}}
@keyframes robotR{0%,50%{transform:rotate(-90deg)}25%{transform:rotate(0)}75%{transform:rotate(-45deg)}}
@keyframes lean{from{transform:skewX(-8deg)}to{transform:skewX(8deg)}}
@keyframes point{from{transform:rotate(-110deg)}to{transform:rotate(20deg)}}
@keyframes bob{50%{transform:translateY(-4px)}}
@keyframes headbob{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(9deg) translateY(1px)}}
@keyframes stepL{0%,100%{transform:rotate(0)}50%{transform:rotate(16deg)}}
@keyframes stepR{0%,100%{transform:rotate(0)}50%{transform:rotate(-16deg)}}
@keyframes blink{0%,93%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes lcol{0%,100%{color:#ff4d6d}20%{color:#4fc3f7}40%{color:#7fe0a0}60%{color:#ffd25e}80%{color:#c58cff}}
@keyframes rtBody{0%,100%{transform:translate(0,0)}12%{transform:translate(-4px,0)}25%{transform:translate(4px,0)}37%{transform:translate(0,-10px)}45%{transform:translate(0,0) scaleY(.9)}55%{transform:scaleX(-1)}65%{transform:scaleX(1)}80%{transform:translateY(2px) scaleY(.88)}90%{transform:translateY(-5px)}}
@keyframes rtL{0%,100%{transform:rotate(0)}12%,25%{transform:rotate(150deg)}37%{transform:rotate(170deg)}50%{transform:rotate(60deg)}65%{transform:rotate(100deg)}80%{transform:rotate(30deg)}90%{transform:rotate(160deg)}}
@keyframes rtR{0%,100%{transform:rotate(0)}12%{transform:rotate(-30deg)}25%{transform:rotate(-150deg)}37%{transform:rotate(-170deg)}50%{transform:rotate(-60deg)}65%{transform:rotate(-100deg)}80%{transform:rotate(-30deg)}90%{transform:rotate(-160deg)}}
@keyframes rtLegL{0%,100%,30%,70%{transform:rotate(0)}12%{transform:rotate(30deg)}45%{transform:rotate(14deg)}80%{transform:rotate(22deg)}}
@keyframes rtLegR{0%,100%,30%,70%{transform:rotate(0)}25%{transform:rotate(-30deg)}45%{transform:rotate(-14deg)}80%{transform:rotate(-22deg)}}
@keyframes runL{0%,100%{transform:rotate(-30deg)}50%{transform:rotate(30deg)}}
@keyframes runR{0%,100%{transform:rotate(30deg)}50%{transform:rotate(-30deg)}}
@keyframes waveL{0%,100%{transform:rotate(0)}25%{transform:rotate(80deg)}50%{transform:rotate(40deg)}}
@keyframes waveR{0%,25%,100%{transform:rotate(0)}50%{transform:rotate(-80deg)}75%{transform:rotate(-40deg)}}
@keyframes shimmy{from{transform:translateX(-2px)}to{transform:translateX(2px)}}
@keyframes knee{from{transform:rotate(0)}to{transform:rotate(18deg)}}
@keyframes burst{0%{opacity:1;transform:translate(0,0) rotate(0)}100%{opacity:0;transform:translate(var(--bx),var(--by)) rotate(400deg)}}
@keyframes fall{from{transform:translateY(-30px)}to{transform:translateY(250px)}}
@keyframes float{from{transform:translateY(0)}to{transform:translateY(-6px)}}
.party .djshades,.party .djparty,.party .djcans{opacity:0;transition:opacity .3s}
.party[data-look=shades] .djshades,.party[data-look=party] .djparty,.party[data-look=cans] .djcans{opacity:1}
.party[data-look=party] .djhat{opacity:0}
/* tap reactions */
.party.cheer .crowd .al{transform:rotate(110deg)}.party.cheer .crowd .ar{transform:rotate(-110deg)}
.party.drop .room{opacity:.12!important;transition:opacity .15s}
.party.drop .lasers,.party.drop .lights{opacity:0!important}
.party .strobe{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.party.dropped .strobe{animation:flash .6s ease-out forwards}
.party.strobing .strobe{animation:strobe .4s steps(1) 6}
.party.party.dropped .crowd .move,.party.party.strobing .crowd .move{animation:jump .55s cubic-bezier(.3,0,.5,1) infinite!important}
.party.party.dropped .crowd .al,.party.party.strobing .crowd .al{animation:none!important;transform:rotate(110deg)}
.party.party.dropped .crowd .ar,.party.party.strobing .crowd .ar{animation:none!important;transform:rotate(-110deg)}
.party .hype{position:absolute;right:10px;top:8px;display:flex;align-items:center;gap:6px;opacity:0;transition:opacity .4s;pointer-events:none}
.party .hype.on{opacity:1}
.party .hype small{font:800 10px/1 Poppins,sans-serif;letter-spacing:.14em;color:#ffd25e}
.party .hype i{display:block;width:70px;height:7px;border-radius:4px;background:#2a1018;border:1px solid #5a1c22;overflow:hidden}
.party .hype b{display:block;height:100%;width:calc(var(--h,0) * 100%);background:linear-gradient(90deg,#7fe0a0,#ffd25e,#ff4d6d);transition:width .2s}
.party .jellyfish{opacity:0;transition:opacity 1s}
.party.jelly .jellyfish{opacity:1;animation:jdrift 9s ease-in-out infinite alternate}
.party.jelly .jbody{animation:jfloat 1.4s ease-in-out infinite}
.party.jelly .tent{transform-origin:50% 0;animation:jwig .7s ease-in-out infinite alternate}
.party.jelly .t1,.party.jelly .t3{animation-delay:-.35s}
@keyframes flash{0%{opacity:.55}100%{opacity:0}}
@keyframes strobe{0%{opacity:.5}25%{opacity:0}}
@keyframes jdrift{from{transform:translateX(0)}to{transform:translateX(280px)}}
@keyframes jfloat{0%,100%{transform:translateY(0) scaleY(1)}50%{transform:translateY(-8px) scaleY(.9)}}
@keyframes jwig{from{transform:skewX(-14deg)}to{transform:skewX(14deg)}}
@media(prefers-reduced-motion:reduce){.party *{animation:none!important;transition:none!important}}
`;

// The party itself. opts.mount: where to put it; opts.admin: show the party-day editor.
export function startParty(opts) {
  if (!document.getElementById("party-style")) document.head.append(Object.assign(document.createElement("style"), { id: "party-style", textContent: STYLE }));
  const forced = /#party-(\w+)/.exec(location.hash)?.[1] || "";
  const season = forced && forced !== "bday" && forced !== "swap" ? forced : seasonFor();
  const box = Object.assign(document.createElement("div"), { className: "party", id: "party" });
  box.dataset.crowd = "4";
  const tag = Object.assign(document.createElement("span"), { className: "tag", textContent: "THE DJ CORNER" });

  const svg = el("svg", { viewBox: "0 0 360 230", role: "img", "aria-label": "A little DJ party: a DJ at two turntables, speakers and a dancing crowd" });
  // back wall and floor
  svg.append(el("defs", {}, [
    el("radialGradient", { id: "pglow", cx: "50%", cy: "45%", r: "70%" }, [el("stop", { offset: "0", "stop-color": "#3a0f22" }), el("stop", { offset: "1", "stop-color": "#0b0306" })]),
    el("linearGradient", { id: "pfloor", x1: 0, y1: 0, x2: 0, y2: 1 }, [el("stop", { offset: "0", "stop-color": "#1b0a12" }), el("stop", { offset: "1", "stop-color": "#060205" })]),
    el("filter", { id: "pblur" }, [el("feGaussianBlur", { stdDeviation: 6 })]),
  ]));
  const room = g("room");
  room.append(el("rect", { width: 360, height: 230, fill: "url(#pglow)" }), el("rect", { y: 168, width: 360, height: 62, fill: "url(#pfloor)" }));
  // mirror ball and its spots
  const spots = g("spots lights");
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, d = 60 + (i % 3) * 45; spots.append(el("circle", { cx: 180 + Math.cos(a) * d * 1.4, cy: 26 + Math.abs(Math.sin(a)) * d, r: 2.2 + (i % 3) })); }
  const ballFacets = g("ball", [el("circle", { cx: 180, cy: 26, r: 12, fill: "#cfd6e0" }),
    ...[-8, -4, 0, 4, 8].map(y => el("path", { d: `M168 ${26 + y} L192 ${26 + y}`, stroke: "#7d8794", "stroke-width": .7 })),
    ...[-8, -4, 0, 4, 8].map(x => el("path", { d: `M${180 + x} 14 L${180 + x} 38`, stroke: "#7d8794", "stroke-width": .7 }))]);
  room.append(spots, el("path", { d: "M180 0 L180 14", stroke: "#888", "stroke-width": 1 }), ballFacets);
  // lasers from the booth
  const lasers = g("lasers", [-50, -20, 10, 40].map(dx => el("path", { d: `M180 118 L${180 + dx * 4} -40` })));
  room.append(lasers);
  // smoke
  room.append(g("smoke", [el("ellipse", { cx: 90, cy: 172, rx: 60, ry: 12, filter: "url(#pblur)" }), el("ellipse", { cx: 260, cy: 176, rx: 70, ry: 12, filter: "url(#pblur)" }), el("ellipse", { cx: 180, cy: 182, rx: 80, ry: 10, filter: "url(#pblur)" })]));
  // speaker stacks
  room.append(speakerStack(62), speakerStack(258));
  // the DJ (behind the booth)
  const dj = g("djkick", [g("djnod", [
    el("rect", { x: 164, y: 80, width: 32, height: 44, rx: 10, fill: "#2b2440" }),
    g("djhead", [el("circle", { cx: 180, cy: 66, r: 13, fill: "#e8b88f" }),
      el("path", { d: "M167 63 Q180 44 193 63", stroke: "#111", "stroke-width": 3, fill: "none" }),
      el("rect", { x: 163, y: 60, width: 6, height: 11, rx: 3, fill: "#111" }), el("rect", { x: 191, y: 60, width: 6, height: 11, rx: 3, fill: "#111" }),
      djFace(season),
      g("djhat", [hat(season, 13)], { transform: "translate(180 66)" }),
      // other looks a tap can give him
      g("djshades", [el("rect", { x: 169.6, y: 60.6, width: 10.4, height: 7, rx: 2.2, fill: "#0d0d0d" }), el("rect", { x: 180, y: 60.6, width: 10.4, height: 7, rx: 2.2, fill: "#0d0d0d" }),
        el("path", { d: "M171.5 62.3 L175 62.3 M181.8 62.3 L185.3 62.3", stroke: "#8fd3ff", "stroke-width": 0.9, opacity: 0.8, "stroke-linecap": "round" })]),
      g("djparty", [el("path", { d: "M170 55 L180 28 L190 55 Z", fill: "#ff4d6d" }), el("path", { d: "M173.4 46 L186.6 46 M176.6 37.5 L183.4 37.5", stroke: "#ffd25e", "stroke-width": 2.2 }),
        el("circle", { cx: 180, cy: 28, r: 3.4, fill: "#7fe0a0" })]),
      g("djcans", [el("path", { d: "M164 64 Q180 36 196 64", stroke: "#d6aa52", "stroke-width": 4.2, fill: "none" }),
        el("rect", { x: 158.5, y: 56.5, width: 10, height: 17, rx: 4.5, fill: "#d6aa52", stroke: "#7a5520", "stroke-width": 1 }),
        el("rect", { x: 191.5, y: 56.5, width: 10, height: 17, rx: 4.5, fill: "#d6aa52", stroke: "#7a5520", "stroke-width": 1 })]),
    ]),
    g("scratch", [el("path", { d: "M167 88 L150 104 L143 112", stroke: "#2b2440", "stroke-width": 7, "stroke-linecap": "round", fill: "none" }), el("circle", { cx: 143, cy: 112, r: 4, fill: "#e8b88f" })]),
    g("fader", [el("path", { d: "M193 88 L190 104 L185 112", stroke: "#2b2440", "stroke-width": 7, "stroke-linecap": "round", fill: "none" }), el("circle", { cx: 185, cy: 112, r: 4, fill: "#e8b88f" }),
      el("rect", { class: "cup", x: 181, y: 104, width: 8, height: 10, rx: 1.5, fill: "#ff4d6d" })]),
  ])]);
  room.append(dj);
  // the booth with two turntables and a mixer
  // turntables seen from the front: the record's shine runs round the groove (a moving dash)
  const deck = (cx) => [el("ellipse", { cx, cy: 115, rx: 22, ry: 7, fill: "#1a1a1a", stroke: "#d6aa52", "stroke-width": 1 }),
    el("ellipse", { cx, cy: 115, rx: 16, ry: 5, fill: "#0d0d0d" }),
    el("ellipse", { class: "rec", cx, cy: 115, rx: 11, ry: 3.5, fill: "none", stroke: "#888", "stroke-width": 1.2, "stroke-dasharray": "6 40", pathLength: 46 }),
    el("ellipse", { cx, cy: 115, rx: 3.5, ry: 1.3, fill: "var(--pc)" })];
  room.append(
    el("rect", { x: 112, y: 112, width: 136, height: 10, rx: 3, fill: "#6a3a18" }),
    ...deck(140), ...deck(220),
    el("rect", { x: 170, y: 110, width: 20, height: 9, rx: 2, fill: "#222", stroke: "#888", "stroke-width": .8 }),
    el("rect", { x: 112, y: 122, width: 136, height: 48, rx: 4, fill: "#3a1a0a", stroke: "#d6aa52", "stroke-width": 1.5 }),
    el("text", { x: 180, y: 151, "text-anchor": "middle", fill: "#d6aa52", "font-family": "Poppins,sans-serif", "font-weight": 800, "font-size": 13, "letter-spacing": 3 }, ["DÉISE"]));
  // seasonal props on the floor
  const props = g("props");
  if (season === "halloween") for (const x of [124, 236]) props.append(el("ellipse", { cx: x, cy: 172, rx: 9, ry: 7, fill: "#ff8a1f" }), el("rect", { x: x - 1.5, y: 163, width: 3, height: 4, fill: "#2a9d4b" }));
  if (season === "easter") for (const [x, c] of [[120, "#ffd25e"], [132, "#c58cff"], [240, "#7fe0a0"]]) props.append(el("ellipse", { cx: x, cy: 172, rx: 5, ry: 7, fill: c }));
  if (season === "xmas") props.append(el("path", { d: "M34 170 L46 140 L58 170Z", fill: "#1f7a3a" }), el("circle", { cx: 46, cy: 140, r: 2.5, fill: "#ffd25e" }));
  room.append(props);
  // the crowd (5 dancers; the station decides how many are in)
  // nine dancers, each with their own colour and dance; five spots on the floor
  const crowdCols = ["#7fe0a0", "#ffd25e", "#4fc3f7", "#ff6fb5", "#f0e6d2", "#ff9f5a", "#b9f27c", "#c58cff", "#5ee0d6"];
  const crowd = g("crowd");
  const onFloor = [0, 1, 2, 3, 4];
  const slots = [44, 112, 182, 252, 318].map((x, i) => {
    const slot = g(`slot s${i}`, [dancer(onFloor[i], crowdCols[onFloor[i]], season)]);
    crowd.append(g("", [slot], { transform: `translate(${x} 224)` }));
    return slot;
  });
  room.append(crowd);
  // falling bits for the season
  const fall = g("fall");
  const bit = { xmas: (x) => el("circle", { cx: x, cy: 0, r: 1.8, fill: "#fff" }),
    newyear: (x, i) => el("rect", { x, y: 0, width: 3, height: 5, fill: ["#ffd25e", "#ff4d6d", "#4fc3f7", "#7fe0a0"][i % 4] }),
    paddy: (x) => el("text", { x, y: 0, "font-size": 10, fill: "#2a9d4b" }, ["☘"]) }[season];
  if (bit) for (let i = 0; i < 16; i++) { const b = bit(10 + (i * 97) % 340, i); b.style.animationDuration = `${5 + (i % 5)}s`; b.style.animationDelay = `${-i * 0.7}s`; fall.append(b); }
  room.append(fall);
  // balloons and a banner on party days
  const balloons = g("balloons");
  [[30, "#ff4d6d"], [56, "#ffd25e"], [306, "#4fc3f7"], [332, "#c58cff"]].forEach(([x, c], i) => balloons.append(g("", [
    el("path", { d: `M${x} 70 Q${x - 4} 100 ${x} 130`, stroke: "#bbb", "stroke-width": .8, fill: "none" }),
    el("ellipse", { cx: x, cy: 58, rx: 10, ry: 13, fill: c }), el("ellipse", { cx: x - 3, cy: 53, rx: 2.5, ry: 4, fill: "#fff8" })], { style: `animation-delay:${-i * .7}s` })));
  const bannerText = el("text", { x: 180, y: 58, "text-anchor": "middle", fill: "#1c0609", "font-family": "Poppins,sans-serif", "font-weight": 800, "font-size": 11 }, [""]);
  const banner = g("banner", [el("rect", { x: 92, y: 46, width: 176, height: 17, rx: 4, fill: "#ffd25e" }), bannerText]);
  room.append(balloons, banner);
  // confetti burst for the cheer
  const burst = g("burst");
  for (let i = 0; i < 18; i++) { const r = el("rect", { x: 178, y: 110, width: 4, height: 6, fill: ["#ffd25e", "#ff4d6d", "#4fc3f7", "#7fe0a0", "#c58cff"][i % 5] }); const a = -Math.PI * (0.1 + 0.8 * i / 17); r.style.setProperty("--bx", `${Math.cos(a) * 150}px`); r.style.setProperty("--by", `${Math.sin(a) * 110}px`); burst.append(r); }
  room.append(burst);
  // the jellyfish who turns up on every 25th tap
  const tentacles = [-8, -3, 2, 7].map((x, i) => el("path", { class: `tent t${i}`, d: `M${x} 4 q-3 6 0 12 q3 6 0 12`, stroke: "#ff9ad5", "stroke-width": 1.8, fill: "none", "stroke-linecap": "round" }));
  room.append(g("", [g("jellyfish", [g("jbody", [
    ...tentacles,
    el("path", { d: "M-12 5 Q-12 -12 0 -12 Q12 -12 12 5 Q6 2 0 5 Q-6 2 -12 5 Z", fill: "#ff7ac8", stroke: "#ffd1ee", "stroke-width": 1, filter: "drop-shadow(0 0 4px #ff7ac8)" }),
    el("circle", { cx: -4, cy: -3, r: 1.5, fill: "#2a0b1e" }), el("circle", { cx: 4, cy: -3, r: 1.5, fill: "#2a0b1e" }),
    el("path", { d: "M-3 1 Q0 3.5 3 1", stroke: "#2a0b1e", "stroke-width": 1, fill: "none", "stroke-linecap": "round" }),
  ])])], { transform: "translate(40 150)" }));
  // a big invisible tap target over the DJ
  const hit = el("rect", { class: "djhit", x: 150, y: 44, width: 60, height: 70, fill: "transparent", role: "button", tabindex: "0", "aria-label": "Tap the DJ" });
  room.append(hit);
  svg.append(room);
  // hype meter (quick taps fill it), the strobe and the flash for the bass drop
  const hypeEl = Object.assign(document.createElement("div"), { className: "hype", innerHTML: "<small>HYPE</small><i><b></b></i>" });
  const strobeEl = Object.assign(document.createElement("div"), { className: "strobe" });
  box.append(svg, tag, hypeEl, strobeEl);
  opts.mount.append(box);

  // ── tap the DJ: an air horn (made here, no sound files) and a cheer ──
  let actx = null, cheerT = 0;
  function horn() {
    try {
      actx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      let vol = 0.9; try { const v = parseFloat(localStorage.getItem("deise-volume")); if (v >= 0 && v <= 1) vol = v; } catch {}
      const out = actx.createGain(); out.gain.value = 0.16 * vol;
      const lp = actx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2400;
      lp.connect(out).connect(actx.destination);
      const t0 = actx.currentTime;
      [[0, .14], [.2, .14], [.4, .55]].forEach(([at, len]) => {
        for (const f of [466, 470, 587]) {
          const o = actx.createOscillator(), gn = actx.createGain();
          o.type = "sawtooth"; o.frequency.setValueAtTime(f * 0.97, t0 + at); o.frequency.linearRampToValueAtTime(f, t0 + at + 0.05);
          gn.gain.setValueAtTime(0, t0 + at); gn.gain.linearRampToValueAtTime(0.33, t0 + at + 0.02); gn.gain.setValueAtTime(0.33, t0 + at + len - 0.04); gn.gain.linearRampToValueAtTime(0, t0 + at + len);
          o.connect(gn).connect(lp); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
        }
      });
    } catch {}
  }
  function cheer() {
    horn();
    if (calm) return;
    box.classList.remove("cheer"); void box.offsetWidth; box.classList.add("cheer"); box.dataset.face = "grin";
    clearTimeout(cheerT); cheerT = setTimeout(() => box.classList.remove("cheer"), 1600);
  }
  // a deep boom for the bass drop
  function boom() {
    try {
      if (!actx) return;
      let vol = 0.9; try { const v = parseFloat(localStorage.getItem("deise-volume")); if (v >= 0 && v <= 1) vol = v; } catch {}
      const o = actx.createOscillator(), gn = actx.createGain(), t0 = actx.currentTime;
      o.type = "sine"; o.frequency.setValueAtTime(110, t0); o.frequency.exponentialRampToValueAtTime(38, t0 + 0.7);
      gn.gain.setValueAtTime(0.5 * vol, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + 0.9);
      o.connect(gn).connect(actx.destination); o.start(t0); o.stop(t0 + 0.95);
    } catch {}
  }
  const flick = (cls, ms) => { box.classList.remove(cls); void box.offsetWidth; box.classList.add(cls); setTimeout(() => box.classList.remove(cls), ms); };
  // drop the bass: lights out for a second, then a flash, a boom and the whole crowd jumps
  let busy = false;
  function drop() {
    busy = true; box.dataset.face = "ooh";
    flick("drop", 1000);
    setTimeout(() => { if (box.classList.contains("strobing")) return; boom(); flick("dropped", 1400); box.dataset.face = "grin"; }, 1000);
    setTimeout(() => { busy = false; }, 2400);
  }
  // his look: glasses, shades, party hat, big gold headphones
  const LOOKS = ["specs", "shades", "party", "cans"];
  let look = 0;
  box.dataset.look = "specs";
  function nextLook() { look = (look + 1) % LOOKS.length; box.dataset.look = LOOKS[look]; }
  // the hype meter: each tap fills it, it drains when the tapping stops; full sets off the strobe
  let hype = 0, taps = 0, step = 0;
  const drawHype = () => { hypeEl.style.setProperty("--h", hype.toFixed(3)); hypeEl.classList.toggle("on", hype > 0); };
  setInterval(() => { if (hype > 0 && !box.classList.contains("strobing")) { hype = Math.max(0, hype - 0.03); drawHype(); } }, 200);
  // the strobe flashes about 2.5 times a second for 2.4 seconds (well under the 3-a-second safety line), never in calm mode
  function strobe() {
    hype = 1; drawHype();
    box.classList.remove("drop", "dropped");
    flick("strobing", 2400); box.dataset.face = "grin";
    setTimeout(() => { hype = 0; drawHype(); }, 2400);
  }
  let jellyT = 0;
  function jelly() {
    box.classList.add("jelly"); clearTimeout(jellyT);
    jellyT = setTimeout(() => box.classList.remove("jelly"), 20000);
  }
  function tap() {
    taps++;
    horn();
    if (taps % 25 === 0) jelly();
    if (calm) { nextLook(); return; }
    if (box.classList.contains("strobing")) return;
    hype = Math.min(1, hype + 0.25); drawHype();
    if (hype >= 1) { strobe(); return; }
    if (busy) return;
    const r = step++ % 3;
    if (r === 0) cheer();
    else if (r === 1) drop();
    else { nextLook(); cheer(); }
  }
  // fast taps must not select text or open the browser's copy / search pop-up
  box.addEventListener("mousedown", e => { if (e.detail > 1) e.preventDefault(); });
  box.addEventListener("selectstart", e => e.preventDefault());
  box.addEventListener("dblclick", e => { e.preventDefault(); getSelection()?.removeAllRanges(); });
  hit.addEventListener("click", tap);
  hit.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(); } });

  // ── party days ──
  let days = [];
  function drawDays() {
    const now = new Date(), key = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const today = forced === "bday" ? { name: "" } : days.find(d => d.date === key);
    box.classList.toggle("bday", !!today);
    bannerText.textContent = today ? (today.name ? `Happy birthday, ${today.name}!` : "It's a party!") : "";
    if (admin) drawEditor();
  }

  // admin: pick the party days
  let admin = null;
  if (opts.save) {
    admin = Object.assign(document.createElement("details"), { className: "card partyed", hidden: true });
    admin.innerHTML = `<summary>Party days (admins)</summary><p class="muted">On these days the DJ corner gets balloons and a banner. Leave the name blank for "It's a party!".</p>
      <form class="pdform"><input type="date" class="pdd" aria-label="Day" required><input type="text" class="pdn" maxlength="40" placeholder="Name (optional)" aria-label="Name"><button class="b" type="submit">Add</button></form>
      <ul class="pdlist"></ul><p class="msg pdmsg" role="status"></p>`;
    opts.mount.append(admin);
    const msg = admin.querySelector(".pdmsg");
    const push = async next => {
      msg.textContent = "Saving…";
      try { days = (await opts.save(next)) || next; msg.textContent = "Saved."; drawDays(); }
      catch (e) { msg.textContent = e.message || "Couldn't save."; }
    };
    admin.querySelector(".pdform").addEventListener("submit", e => {
      e.preventDefault();
      const v = admin.querySelector(".pdd").value; if (!v) return;
      const date = v.slice(5), name = admin.querySelector(".pdn").value.trim();
      push([...days.filter(d => d.date !== date), { date, name }]);
      admin.querySelector(".pdn").value = "";
    });
    admin.querySelector(".pdlist").addEventListener("click", e => {
      const b = e.target.closest("[data-del]"); if (b) push(days.filter(d => d.date !== b.dataset.del));
    });
  }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function drawEditor() {
    const ul = admin.querySelector(".pdlist");
    ul.replaceChildren(...days.map(d => {
      const li = document.createElement("li");
      li.textContent = `${Number(d.date.slice(3))} ${MONTHS[Number(d.date.slice(0, 2)) - 1]}${d.name ? ` · ${d.name}` : ""} `;
      const del = Object.assign(document.createElement("button"), { type: "button", className: "linkish", textContent: "Remove" });
      del.dataset.del = d.date; li.append(del); return li;
    }));
    if (!days.length) ul.innerHTML = `<li class="muted">No party days yet.</li>`;
  }

  // Every 9 to 18 minutes one dancer on the floor leaves and one who isn't there arrives.
  // #party-swap makes it every 6 to 12 seconds, for trying it out.
  const quick = /party-swap/.test(location.hash);
  // Every 2 to 4 minutes the crowd does a routine together for 12 seconds (#party-swap: every 25 s).
  let inRoutine = false;
  function routine() {
    if (reduced() || !box.classList.contains("lit")) return;
    inRoutine = true; box.classList.add("routine");
    setTimeout(() => { box.classList.remove("routine"); inRoutine = false; }, 12000);
  }
  (function nextRoutine() {
    setTimeout(() => { routine(); nextRoutine(); }, quick ? 25000 : (2 + Math.random() * 2) * 60000);
  })();
  // the DJ's expression changes every few seconds while he plays; calm while he sips
  const FACES = ["smile", "grin", "ooh", "cool", "smile", "grin"];
  box.dataset.face = "calm";
  setInterval(() => {
    if (box.classList.contains("cheer")) return;
    box.dataset.face = box.classList.contains("lit") ? FACES[Math.floor(Math.random() * FACES.length)] : "calm";
  }, 3200);
  function swap() {
    if (inRoutine) { setTimeout(swap, 13000); return; }
    const shown = Number(box.dataset.crowd) || 3;
    const i = Math.floor(Math.random() * shown);
    const away = crowdCols.map((_, id) => id).filter(id => !onFloor.includes(id));
    const next = away[Math.floor(Math.random() * away.length)];
    const old = slots[i].firstChild;
    old.classList.add("out");
    setTimeout(() => {
      const fresh = dancer(next, crowdCols[next], season);
      fresh.classList.add("in");
      old.replaceWith(fresh);
      onFloor[i] = next;
      fresh.getBoundingClientRect();
      requestAnimationFrame(() => requestAnimationFrame(() => fresh.classList.remove("in")));
    }, reduced() ? 0 : 1300);
  }
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  (function later() {
    const ms = quick ? 6000 + Math.random() * 6000 : (9 + Math.random() * 9) * 60000;
    setTimeout(() => { swap(); later(); }, ms);
  })();

  return {
    el: box,
    swap,
    get dancers() { return onFloor.slice(); },
    // lit: a Dance station is playing; station: its id
    update({ lit, station }) {
      box.classList.toggle("lit", !!lit);
      if (!lit) box.dataset.face = "calm"; else if (box.dataset.face === "calm") box.dataset.face = "smile";
      box.style.setProperty("--pc", (lit && COLOURS[station]) || "#c58cff");
      const i = Object.keys(COLOURS).indexOf(station);
      box.dataset.crowd = lit ? String(3 + ((i < 0 ? 1 : i) % 3)) : "3";
    },
    set days(v) { days = Array.isArray(v) ? v : []; drawDays(); },
    set admin(v) { if (admin) admin.hidden = !v; },
  };
}
