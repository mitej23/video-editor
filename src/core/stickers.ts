// Stickers: cut-outs, paper prints, cards and small drawings laid over a film. The preview and the finished film both draw them here, so they match.
import { COLOURS, kindInfo } from "./catalogue.ts";
import { esc, type Tween } from "./overlay.ts";
import { SIZES, type Sticker, type Video } from "./types.ts";

const star = `<svg viewBox="0 0 100 100"><defs><linearGradient id="ID" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#b9bec6"/><stop offset=".48" stop-color="#f6f8fa"/><stop offset=".7" stop-color="#7d848f"/><stop offset="1" stop-color="#e4e8ee"/></linearGradient></defs><path d="M50 6c4 0 9 25 14 29s30 4 31 8-20 18-22 24 9 28 5 31-22-14-28-14-25 17-28 14 7-25 5-31S4 47 5 43s26-4 31-8S46 6 50 6Z" fill="url(#ID)" stroke="#6b727d" stroke-width="1.2" stroke-linejoin="round"/><path d="M50 14c2 5 5 20 8 24M50 50 88 45M50 50 72 88M50 50 28 88M50 50 12 45" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.4" stroke-linecap="round"/></svg>`;
const heart = `<svg viewBox="0 0 100 92"><path d="M50 88C20 66 5 48 5 29 5 12 18 4 29 4c10 0 17 6 21 14C54 10 61 4 71 4c11 0 24 8 24 25 0 19-15 37-45 59Z" fill="var(--c)" stroke="#fff" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/><path d="M18 30c0-9 6-15 13-15" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="6" stroke-linecap="round"/></svg>`;
const arrow = `<svg viewBox="0 0 100 120" style="overflow:visible"><path pathLength="1" d="M72 8C98 44 82 84 34 100" /><path pathLength="1" d="M36 66 30 102 70 112" /></svg>`;

/** HTML for one sticker and its motion. `src` gives the address of its picture. Times are from its start. 1em is its width. */
export function drawSticker(s: Sticker, id: string, v: Pick<Video, "aspect">, src: string): { html: string; tweens: Tween[] } {
  const [w] = SIZES[v.aspect], sel = (x: string) => `#${id} ${x}`, words = esc(s.words), tw: Tween[] = [];
  if (s.kind === "cloth") return { html: `<div id="${id}" class="sk-cloth"></div>`, tweens: tw };
  const img = `<img src="${esc(src)}" alt="">`;
  const inner = s.kind === "cutout" || kindInfo(s.kind).photo ? img
    : s.kind === "print" ? `<div class="paper"><div class="shot">${img}</div><p>${words}</p></div>`
    : s.kind === "postcard" ? `<div class="card"><q>${words}</q><div><h6>POSTCARD</h6><small>THIS SPACE FOR ADDRESS ONLY</small><i></i><i></i><i></i><i></i></div><b>PLACE<br>STAMP<br>HERE</b></div>`
    : s.kind === "ticket" ? `<div class="stub"><em>00417</em><span>${words}</span><em>00417</em></div>`
    : s.kind === "star" ? star.replaceAll("ID", `${id}-g`) : s.kind === "heart" ? heart : arrow;
  if (s.kind === "arrow") tw.push({ sel: sel("path"), from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 }, at: 0, seconds: 0.25, ease: "power2.out", stagger: 0.18 });
  else tw.push({ sel: sel(".in"), from: { scale: 0.3, rotation: -16, opacity: 0 }, to: { scale: 1, rotation: 0, opacity: 1 }, at: 0, seconds: Math.min(0.38, s.seconds / 2), ease: "back.out(1.7)" });
  tw.push({ sel: sel(".sway"), from: { rotation: -1.6 }, to: { rotation: 1.6 }, at: 0, seconds: s.seconds, ease: "sine.inOut" });
  tw.push({ sel: sel(".out"), from: { opacity: 1, scale: 1 }, to: { opacity: 0, scale: 0.8 }, at: Math.max(0, s.seconds - 0.16), seconds: 0.14, ease: "power1.in" });
  const px = `calc(var(--px, 1px) * ${(w * s.size).toFixed(1)})`;
  return { html: `<div id="${id}" class="sk sk-${s.kind}" style="left:${(s.x * 100).toFixed(2)}%;top:${(s.y * 100).toFixed(2)}%;font-size:${px};--c:${COLOURS[s.colour]};rotate:${s.tilt.toFixed(1)}deg"><div class="out"><div class="sway"><div class="in">${inner}</div></div></div></div>`, tweens: tw };
}

const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.045' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .55 0 0 0 0 .47 0 0 0 0 .32 .5 0 0 0 -.1'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23p)'/%3E%3C/svg%3E")`;
const THREAD = `repeating-linear-gradient(45deg,rgba(255,255,255,.07) 0 1.5px,rgba(0,0,0,.09) 1.5px 3px)`;
/** Bands of colour across, then the same bands down, half see-through, as woven tartan is. */
const bands = (dir: string) => `repeating-linear-gradient(${dir},rgba(66,42,104,.62) 0 9%,rgba(122,116,98,.5) 9% 12%,rgba(40,33,40,.62) 12% 21%,rgba(236,226,214,.62) 21% 21.5%,rgba(40,33,40,.62) 21.5% 23%,rgba(236,226,214,.62) 23% 23.5%,rgba(104,98,88,.55) 23.5% 30%,rgba(214,92,104,.6) 30% 31.2%,rgba(66,42,104,.62) 31.2% 33.4%)`;
export const STICKER_CSS = `
.sk{position:absolute;translate:-50% -50%;width:1em;line-height:1;filter:drop-shadow(0 .018em .022em rgba(0,0,0,.42))}.sk img,.sk svg{display:block;width:100%;height:auto}.sk .in,.sk .sway,.sk .out{transform-origin:50% 50%}
.sk-cutout img{max-height:1.7em;object-fit:contain}
.sk-print .paper{--s:.017em;padding:.085em .085em .06em;background:${GRAIN},#f3ecdc;-webkit-mask:linear-gradient(#000 0 0) no-repeat 50%/calc(100% - 2*var(--s)) calc(100% - 2*var(--s)),radial-gradient(farthest-side,#000 96%,#0000) 0 0/calc(2*var(--s)) calc(2*var(--s)) round;mask:linear-gradient(#000 0 0) no-repeat 50%/calc(100% - 2*var(--s)) calc(100% - 2*var(--s)),radial-gradient(farthest-side,#000 96%,#0000) 0 0/calc(2*var(--s)) calc(2*var(--s)) round}
.sk-print .shot{overflow:hidden;aspect-ratio:1/1.04}.sk-print img{width:100%;height:100%;object-fit:cover;object-position:50% 40%;filter:grayscale(1) contrast(1.12) brightness(1.04)}.sk-print p{margin:0;min-height:.14em;font:.1em/1.4 "Trip Script";color:#3d3550;text-align:center;white-space:nowrap}
.sk-postcard .card{position:relative;display:flex;aspect-ratio:1.5;background:${GRAIN},#f6f2e8;color:#2f4fa3;font-family:Outfit;box-sizing:border-box;padding:.06em}.sk-postcard q{quotes:none;flex:1;display:flex;align-items:center;justify-content:center;text-align:center;font:.115em/1.02 "Trip Script";color:#8f78c9;-webkit-text-stroke:.012em #8f78c9;padding:0 .2em}.sk-postcard .card>div{width:.42em;border-left:.004em dotted #2f4fa3;padding:.04em 0 0 .04em;box-sizing:border-box}.sk-postcard h6{margin:0;font-size:.05em;font-weight:500;letter-spacing:.08em}.sk-postcard small{display:block;font-size:.0165em;margin:.5em 0 3.4em;letter-spacing:.06em}.sk-postcard i{display:block;border-bottom:.0035em solid #2f4fa3;height:.062em}.sk-postcard b{position:absolute;right:.05em;top:.045em;font-size:.018em;font-weight:500;line-height:1.5;border:.12em solid;padding:.5em .6em;text-align:center}
.sk-ticket .stub{display:flex;align-items:center;gap:.05em;background:${GRAIN},#f7efe2;border:.022em solid #d5402f;outline:.03em solid #f7efe2;border-radius:.06em;padding:.05em;color:#23191a;font-family:Outfit;font-weight:700}.sk-ticket span{flex:1;font-size:.108em;line-height:1.05;text-align:left}.sk-ticket em{font:600 .055em/1 Outfit;writing-mode:vertical-rl;color:#d5402f;letter-spacing:.04em}.sk-ticket em:first-child{rotate:180deg}
.sk-arrow path{fill:none;stroke:var(--c);stroke-width:13;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1}
.sk-cloth{position:absolute;inset:0;background:${THREAD},radial-gradient(ellipse at 50% 45%,transparent 40%,rgba(0,0,0,.4) 120%),${bands("90deg")},${bands("180deg")},#4b4250}
`;
