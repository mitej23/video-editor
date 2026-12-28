// Draws text, transitions and effects. The editor's preview and the finished film both use this file, so they match.
import { COLOURS, type Effect, type Entrance, type Exit, type Transition } from "./catalogue.ts";
import { loops } from "./dive.ts";
import { FPS, lengthOf } from "./plan.ts";
import { SIZES, type Layer, type Text, type Video } from "./types.ts";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export type Tween = { sel: string; from: Record<string, string | number>; to: Record<string, string | number>; at: number; seconds: number; ease: string; stagger?: number };

/** HTML for one text and the motion inside it. Times are from the start of the text. */
export function drawText(t: Text, id: string, v: Pick<Video, "aspect"> & Partial<Pick<Video, "shots">>, face: { title: string; weight: number; spacing: string; caps: string; stretch: string }) {
  if (t.kind === "scramble") face = WIDE; else if (t.kind === "script") face = SCRIPT; else if (t.kind === "bubble") face = ROUND;
  const [w] = SIZES[v.aspect], c = COLOURS[t.colour], dark = t.colour === "ink", on = dark ? "#fff" : "#15171a", tw: Tween[] = [];
  const words = t.words.split(" "), plainly = esc(t.words), sel = (s: string) => `#${id} ${s}`;
  const rise = (s: string, at = 0) => tw.push({ sel: sel(s), from: { opacity: 0, y: "0.35em" }, to: { opacity: 1, y: "0em" }, at, seconds: 0.45, ease: "power3.out" });
  let inner = `<b>${plainly}</b>`;
  if (t.kind === "words" || t.kind === "type") {
    const parts = t.kind === "words" ? words : [...t.words], each = Math.min(t.kind === "words" ? 0.16 : 0.055, (t.seconds * 0.55) / parts.length);
    // Letters sit inside whole words, so a line never breaks in the middle of one.
    inner = `<b>${t.kind === "words" ? words.map((x) => `<i>${esc(x)}</i>`).join(" ") : words.map((x) => `<s>${[...x].map((l) => `<i>${esc(l)}</i>`).join("")}</s>`).join(" ")}</b>`;
    tw.push(t.kind === "words" ? { sel: sel("i"), from: { opacity: 0, y: "0.4em", scale: 0.9 }, to: { opacity: 1, y: "0em", scale: 1 }, at: 0, seconds: 0.3, ease: "power3.out", stagger: each }
      : { sel: sel("i"), from: { opacity: 0 }, to: { opacity: 1 }, at: 0, seconds: 0.01, ease: "none", stagger: each });
  } else if (t.kind === "marker" || t.kind === "underline") {
    inner = `<b><mark>${plainly}</mark></b>`;
    // The highlighter goes down with its dark words, which would be hard to read without it.
    if (t.kind === "underline") rise("b"); else tw.push({ sel: sel("b"), from: { clipPath: "inset(-10% 100% -10% 0%)" }, to: { clipPath: "inset(-10% 0% -10% 0%)" }, at: 0, seconds: Math.min(0.6, t.seconds / 3), ease: "power2.inOut" });
    if (t.kind === "underline") tw.push({ sel: sel("mark"), from: { backgroundSize: "0% 9%" }, to: { backgroundSize: "100% 9%" }, at: 0.3, seconds: Math.min(0.7, t.seconds / 3), ease: "power2.inOut" });
  } else if (t.kind === "circle") {
    inner = `<b>${plainly}</b><svg viewBox="0 0 200 100" preserveAspectRatio="none"><path pathLength="1" vector-effect="non-scaling-stroke" d="M30 22C70 2 150 4 182 30c22 22 4 54-50 61C74 99 14 86 9 54 6 30 52 10 118 9"/></svg>`;
    rise("b");
    tw.push({ sel: sel("path"), from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 }, at: 0.3, seconds: Math.min(0.8, t.seconds / 3), ease: "power2.inOut" });
  } else if (t.kind === "place") {
    inner = `<u></u><span><b>${plainly}</b>${t.detail ? `<small>${esc(t.detail)}</small>` : ""}</span>`;
    tw.push({ sel: sel("u"), from: { scaleY: 0 }, to: { scaleY: 1 }, at: 0, seconds: 0.4, ease: "power3.out" });
    tw.push({ sel: sel("span > *"), from: { opacity: 0, x: "-0.5em" }, to: { opacity: 1, x: "0em" }, at: 0.15, seconds: 0.45, ease: "power3.out", stagger: 0.1 });
  } else if (t.kind === "scramble") {
    // Each letter tries a few wrong ones before it settles. --k counts frames, and every letter knows its own.
    const small = (s: string | undefined, at: string) => (s ? `<small class="${at}">${esc(s)}</small>` : ""), wait = t.above || t.detail ? 10 : 0, letters = [...t.words.toUpperCase()].filter((l) => l !== " ").length;
    const step = Math.max(1, Math.min(4, ((t.seconds * FPS - 20) * 0.6) / letters)); let n = 0;
    const cell = (l: string) => { const a = Math.round(wait + n * step), wrong = [0, 1].map((k) => `<s class="no" style="--a:${a + k * 2};--b:${a + k * 2 + 2}">${WRONG[(n * 7 + k * 11 + l.charCodeAt(0)) % WRONG.length]}</s>`).join(""); n++; return `<i><s style="--a:${a + 4};--b:9999">${esc(l)}</s>${wrong}</i>`; };
    inner = `${small(t.above, "up")}<b aria-label="${esc(t.words)}">${words.map((x) => `<span>${[...x.toUpperCase()].map(cell).join("")}</span>`).join(" ")}</b>${small(t.detail, "down")}`;
    tw.push({ sel: sel(".body"), from: { "--k": 0 }, to: { "--k": t.seconds * FPS }, at: 0, seconds: t.seconds, ease: "none" });
    if (wait) tw.push({ sel: sel("small"), from: { opacity: 0 }, to: { opacity: 1 }, at: 0, seconds: 0.3, ease: "power1.out" });
  } else if (t.kind === "script" || t.kind === "bubble") {
    // Uncovered from left to right: smoothly like a pen, or letter by letter. The room around it is for flourishes.
    const seconds = Math.min(t.kind === "script" ? 0.7 : 0.05 * t.words.length, t.seconds / 2.5);
    tw.push({ sel: sel("b"), from: { clipPath: "inset(-60% 130% -60% -30%)" }, to: { clipPath: "inset(-60% -30% -60% -30%)" }, at: 0, seconds, ease: t.kind === "script" ? "power1.inOut" : `steps(${t.words.length})` });
  } else if (t.kind === "message") tw.push({ sel: sel(".body"), from: { opacity: 0, scale: 0.7 }, to: { opacity: 1, scale: 1 }, at: 0, seconds: 0.35, ease: "power3.out" });
  else rise(".body");
  tw.push({ sel: sel(".leave"), from: { opacity: 1 }, to: { opacity: 0 }, at: Math.max(0, t.seconds - 0.25), seconds: 0.23, ease: "power1.in" });
  const filled = t.kind === "pill" || t.kind === "message", titled = !filled && t.kind !== "place";
  // Words that stay for a whole looping film never come or go, or they would blink each time it starts again.
  const stays = t.kind !== "scramble" && !!v.shots && loops(v.shots) && t.start < 0.05 && t.start + t.seconds > lengthOf(v.shots) - 0.05;
  const px = (n: number) => `calc(var(--px, 1px) * ${n.toFixed(1)})`;
  const style = `left:${(t.x * 100).toFixed(2)}%;top:${(t.y * 100).toFixed(2)}%;max-width:${t.kind === "scramble" ? "none" : px(w * 0.84)};font-size:${px((filled || t.kind === "place" ? 54 : 78) * t.size)};--c:${c};--on:${on};color:${filled ? on : t.kind === "marker" ? on : t.kind === "plain" || t.kind === "words" || t.kind === "type" || t.kind === "scramble" || t.kind === "script" || t.kind === "bubble" ? c : "#fff"};${titled ? `font-family:${face.title.replace(/"/g, "'")};font-weight:${face.weight};font-stretch:${face.stretch};letter-spacing:${face.spacing};text-transform:${face.caps}` : "font-family:Outfit;font-weight:600"}`;
  return { html: `<div id="${id}" class="tx tx-${t.kind}" style="${style}${t.tilt ? `;rotate:${t.tilt.toFixed(1)}deg` : ""}"><div class="leave"><div class="body">${inner}</div></div></div>`, tweens: stays ? [] : tw };
}

/** Curling handwriting (Ballet) and chunky round letters (Comfortaa). */
const SCRIPT = { title: `"Trip Script"`, weight: 400, spacing: "0", caps: "none", stretch: "normal" }, ROUND = { title: `"Trip Round"`, weight: 700, spacing: "-0.075em", caps: "lowercase", stretch: "normal" };
/** Archivo at its widest. */
export const WIDE = { title: `"Trip Wide"`, weight: 800, spacing: "-0.02em", caps: "uppercase", size: 0.78, stretch: "125%" } as const;
const WRONG = "MPRCXLQWKZEHNSVD";
const NOISE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='320' viewBox='0 0 320 320'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 1.6 0 0 0 -.45'/%3E%3C/filter%3E%3Crect width='320' height='320' filter='url(%23n)'/%3E%3C/svg%3E")`;
/** Grain is sized with the picture (--px), so the preview shows what the film will, and is coarse enough to survive compression. */
/** --k runs from 0 to 1 over the shot and --n is its length in frames. */
export const OVERLAY_CSS = `
.tx{position:absolute;translate:-50% -50%;width:max-content;text-align:center;line-height:1.12;text-wrap:balance}
.tx .leave,.tx .body{position:relative}.tx b,.tx i,.tx s{font-weight:inherit;font-style:normal;text-decoration:none}.tx i,.tx s{display:inline-block}
.tx-plain,.tx-words,.tx-type,.tx-underline,.tx-circle,.tx-place{text-shadow:0 .03em .35em rgba(0,0,0,.5)}
.tx-pill .body,.tx-message .body{background:var(--c);padding:.42em .85em;border-radius:1.2em}.tx-message .body{border-radius:.9em .9em .9em .2em;transform-origin:0 100%;text-align:left;font-weight:500}
.tx-marker b{color:var(--on);display:inline-block}.tx mark{color:inherit;background:linear-gradient(var(--c),var(--c)) no-repeat 0 60%/100% 88%;padding:.02em .22em;-webkit-box-decoration-break:clone;box-decoration-break:clone}.tx-underline mark{background-position:0 96%;padding:0 .05em .06em}
.tx-circle .body{padding:.45em .8em}.tx-circle svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.tx-circle path{fill:none;stroke:var(--c);stroke-width:.075em;stroke-linecap:round;stroke-dasharray:1}
.tx-place .body{display:flex;gap:.4em;text-align:left}.tx-place u{width:.12em;background:var(--c);border-radius:.06em;transform-origin:50% 0;flex:none}.tx-place b{display:block}.tx-place small{display:block;font-size:.62em;font-weight:500;margin-top:.12em}
.tx-scramble{line-height:1;white-space:nowrap;width:max-content}.tx-scramble b{display:block}.tx-scramble b span{display:inline-block}.tx-scramble i{position:relative}.tx-scramble s{opacity:clamp(0,min((var(--k) - var(--a) + .5)*99,(var(--b) - var(--k) - .5)*99),1)}.tx-scramble .no{position:absolute;left:0;top:0}
.tx-scramble small{display:block;font:500 .26em/1 Outfit;letter-spacing:.42em;margin-right:-.42em;color:#fff;text-transform:uppercase}.tx-scramble .up{margin-bottom:.9em}.tx-scramble .down{margin-top:.9em}
.tx-script{white-space:nowrap;line-height:1}.tx-script b{display:block;-webkit-text-stroke:.022em currentColor;filter:drop-shadow(.012em 0 0 #43203a) drop-shadow(-.012em 0 0 #43203a) drop-shadow(0 .012em 0 #43203a) drop-shadow(0 -.012em 0 #43203a) drop-shadow(0 .03em .05em rgba(0,0,0,.35))}
.tx-bubble{line-height:.86}.tx-bubble b{display:block;-webkit-text-stroke:.1em #43203a;paint-order:stroke fill}
.tag{position:absolute;left:4%;right:4%;bottom:6.5%;margin:0;text-align:center;font:500 calc(var(--px,1px)*38)/1.2 Outfit;color:#fff;text-shadow:0 0 calc(var(--px,1px)*10) rgba(0,0,0,.55),0 0 calc(var(--px,1px)*2) rgba(0,0,0,.6)}
.fx{position:absolute;inset:0;pointer-events:none}
.fx-vignette::before,.fx-oldfilm::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,transparent 48%,rgba(0,0,0,.62) 108%)}
.fx-grain::after,.fx-oldfilm::after{content:"";position:absolute;inset:0;background:${NOISE};background-size:calc(var(--px,1px)*720) calc(var(--px,1px)*720);background-position:calc(round(down,var(--k)*var(--n)/2,1)*var(--px,1px)*307) calc(round(down,var(--k)*var(--n)/2,1)*var(--px,1px)*199);opacity:.34;mix-blend-mode:overlay}
.fx-oldfilm::after{opacity:.6}.fx-oldfilm{background:rgba(255,226,170,calc(.05 + .035*sin(var(--k)*var(--n)*1.7)))}
.fx-leak{overflow:hidden;mix-blend-mode:screen}.fx-leak::before{content:"";position:absolute;inset:-30%;background:radial-gradient(ellipse 38% 60% at 50% 40%,rgba(255,150,60,.75),rgba(255,70,40,.32) 45%,transparent 72%);transform:translateX(calc(var(--k)*130% - 65%)) rotate(14deg)}
`;
export const drawEffect = (e: Effect, id: string, frames: number) => (e === "none" ? "" : `<div id="${id}" class="fx fx-${e}" style="--k:0;--n:${frames}"></div>`);

type Pose = { opacity: number; scale: number; yPercent: number; clipPath?: string; filter?: string };
const white = (k: number) => `contrast(${+(1 - k).toFixed(4)}) brightness(${+(1 + k).toFixed(4)})`, band = (cut: number) => `inset(${+cut.toFixed(3)}% 0% ${+cut.toFixed(3)}% 0%)`;
/** A layer as it comes in: 0 is the start, 1 is in place. Eased by the caller. */
export function entering(e: Entrance, k: number): Pose {
  return { opacity: e === "fade" || e === "pop" ? k : 1, scale: e === "pop" ? 0.7 + 0.3 * k : 1, yPercent: e === "slide" ? (1 - k) * 100 : 0,
    ...(e === "flash" && { filter: white((1 - k) * 0.85) }), ...(e === "open" && { clipPath: band((1 - k) * 46.5) }) };
}
/** Opening and closing bands move steadily; everything else settles. */
export const settles = (e: Entrance) => e !== "open";
/** The steps of a layer leaving. Each part runs from its first to its second pose. */
export function leaving(e: Exit): { from: Partial<Pose>; to: Partial<Pose>; share: number }[] {
  return e === "fade" ? [{ from: { opacity: 1 }, to: { opacity: 0 }, share: 1 }] : e === "flash" ? [{ from: { filter: white(0) }, to: { filter: white(1) }, share: 0.4 }, { from: { opacity: 1 }, to: { opacity: 0 }, share: 0.6 }]
    : e === "squeeze" ? [{ from: { clipPath: band(0) }, to: { clipPath: band(49.7) }, share: 1 }] : [];
}
const ease = (k: number) => 1 - (1 - k) ** 3, limit = (k: number) => Math.max(0, Math.min(1, k));
/** How a layer looks some seconds after it starts. The film gets the same motion as tweens. */
export function pose(l: Pick<Layer, "enter" | "leave" | "come" | "go" | "seconds">, at: number): Pose {
  const k = limit(at / l.come), p = l.enter === "cut" ? entering("cut", 1) : entering(l.enter, settles(l.enter) ? ease(k) : k), out = limit((at - l.seconds + l.go) / l.go);
  if (out > 0 && l.leave === "fade") p.opacity = Math.min(p.opacity, 1 - out);
  if (out > 0 && l.leave === "flash") { p.filter = white(limit(out / 0.4)); p.opacity = 1 - limit((out - 0.4) / 0.6); }
  if (out > 0 && l.leave === "squeeze") p.clipPath = band(out * 49.7);
  return p;
}

/** The incoming shot at the start (0) and end (1) of its transition. */
export function arriving(t: Transition, k: number): { opacity?: number; clipPath?: string; xPercent?: number; filter?: string } {
  const r = (1 - k) * 100;
  return t === "dissolve" ? { opacity: k } : t === "wipe" ? { clipPath: `inset(0% ${r}% 0% 0%)` } : t === "slide" ? { xPercent: r } : t === "iris" ? { clipPath: `circle(${k * 75}% at 50% 50%)` } : t === "blur" ? { opacity: k, filter: `blur(${(1 - k) * 30}px)` } : {};
}
