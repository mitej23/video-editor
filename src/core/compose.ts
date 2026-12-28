import { dive, diving, growth, hop, hops } from "./dive.ts";
import { FADE, fades, layout, lengthOf, pictureSize } from "./plan.ts";
import { OVERLAY_CSS, WIDE, arriving, entering, leaving, settles, drawEffect, drawText, esc } from "./overlay.ts";
import { photoFile } from "./catalogue.ts";
import { STICKER_CSS, drawSticker } from "./stickers.ts";
import { SIZES, type Video } from "./types.ts";
import { SAY_CSS, drawLine } from "./voices.ts";
import { WALL_CSS, camera, cameraEase, drawWall, kneeOf } from "./wall.ts";

const FONTS = {
  editorial: { title: `"Playfair Display"`, weight: 700, spacing: "-0.02em", caps: "none", size: 1, stretch: "normal" },
  bold: { title: `"Archivo Black"`, weight: 400, spacing: "-0.03em", caps: "uppercase", size: 0.92, stretch: "normal" },
  clean: { title: "Outfit", weight: 700, spacing: "-0.025em", caps: "none", size: 1, stretch: "normal" },
  film: { title: `"EB Garamond"`, weight: 700, spacing: "0", caps: "none", size: 1.08, stretch: "normal" },
  wide: WIDE,
} as const;

export const typeOf = (v: Video) => FONTS[v.style];
/** Title size for a frame whose short side is 1080. */
export function titleSize(v: Video) {
  const [w, h] = SIZES[v.aspect], u = Math.min(w, h) / 1080, longest = Math.max(...v.title.split(" ").map((x) => x.length), 1);
  return Math.round(Math.min(150, (w * (v.aspect === "9:16" ? 0.7 : 0.8)) / u / (longest * 0.64)) * FONTS[v.style].size * u);
}
export type Card = { id: string; kind: "title" | "caption" | "ending"; start: number; seconds: number; shot?: number };
/** When each piece of text is on screen. The editor and the finished film share this. */
export function cards(v: Video): Card[] {
  const places = layout(v.shots), total = lengthOf(v.shots), ending = v.ending ? Math.min(3, total / 3) : 0, opening = v.untitled ? 0 : Math.min(3.2, total / 3);
  const out: Card[] = v.untitled ? [] : [{ id: "opening", kind: "title", start: 0.2, seconds: opening }];
  v.shots.forEach((s, i) => {
    if (diving(v.shots, i)) return; // its caption is a label inside the picture
    const start = Math.max(places[i].start + 0.1, opening && 0.3 + opening), end = Math.min(places[i].start + places[i].seconds, total - ending);
    if (s.caption) out.push({ id: `caption${i + 1}`, kind: "caption", start, seconds: end - start, shot: i });
  });
  if (ending) out.push({ id: "ending", kind: "ending", start: total - ending, seconds: ending - 0.05 });
  return out.filter((c) => c.seconds >= 0.7);
}

/** Extra picture kept after each shot, in seconds. */
export const SPARE = 0.1;

/** How far a shot's sound runs past its picture on each side, so sound blends across cuts. Null is silent. */
export type Tails = { lead: number; tail: number } | null;

/** Writes the HyperFrames composition for one video. Shots are already cut, graded and framed. */
export function compose(v: Video, sound: Tails[], over: Tails[] = [], frozen: boolean[] = []): string {
  const [w, h] = SIZES[v.aspect], f = FONTS[v.style], places = layout(v.shots), total = lengthOf(v.shots), [pw, ph] = pictureSize(v);
  const tall = v.aspect === "9:16"; // apps cover the bottom and right of vertical video with buttons
  const u = Math.min(w, h) / 1080; // text scales with the short side
  const z = (n: number) => `z-index:${n}`;
  const quiet = v.voice ? 0.35 : 1; // everything steps back while somebody is talking
  const tl: string[] = [], pic: string[] = [], body: string[] = [];

  v.shots.forEach((s, i) => {
    const p = places[i], id = `shot${i + 1}`;
    // Each shot runs on beneath the next one, so rounding can never leave a black frame at a cut.
    const last = i === v.shots.length - 1;
    const deep = diving(v.shots, i), film = frozen[i] ? "" : `<video id="${id}" class="clip" src="assets/${id}.mp4" data-start="${p.start.toFixed(4)}" data-duration="${(p.seconds + (last ? 0 : SPARE)).toFixed(4)}" data-track-index="${i % 3 + 10}" playsinline muted></video>`;
    pic.push(`<div class="frame" id="${id}-frame" style="${z(i + 1)}${deep ? ";transform-origin:0 0" : ""}">${deep ? `<img src="assets/${id}.jpg" alt="">` : ""}${film}${s.wall ? drawWall(s.wall.map((_, k) => `assets/${id}-wall${k + 1}.jpg`), p.seconds, [pw, ph], s) : ""}${drawEffect(s.effect, `${id}-fx`, Math.round(p.seconds * 30))}${deep && s.caption ? `<p class="tag">${esc(s.caption)}</p>` : ""}</div>`);
    if (s.wall) tl.push(`tl.fromTo("#${id}-frame .wall",{"--t":0},{"--t":${p.seconds.toFixed(4)},duration:${p.seconds.toFixed(4)},ease:"none"},${p.start.toFixed(4)});`, `tl.fromTo("#${id}-frame .wall",{"--cam":${camera(0)}},{"--cam":${camera(1)},duration:${p.seconds.toFixed(4)},ease:${cameraEase(kneeOf(s))}},${p.start.toFixed(4)});`);
    if (s.effect !== "none") tl.push(`tl.fromTo("#${id}-fx",{"--k":0},{"--k":1,duration:${p.seconds.toFixed(3)},ease:"none"},${p.start.toFixed(4)});`);
    // Hidden outside its own time, or its effect would sit on top of earlier shots.
    if (i) tl.push(`tl.set("#${id}-frame",{visibility:"hidden"},0);`);
    if (i && !deep) tl.push(`tl.set("#${id}-frame",{visibility:"visible"},${(p.start - 0.01).toFixed(4)});`);
    if (!last) tl.push(`tl.set("#${id}-frame",{visibility:"hidden"},${(p.start + p.seconds + SPARE).toFixed(4)});`);
    const a = s.sound > 0 ? sound[i] : null;
    if (a) {
      const from = Math.max(0, p.start - a.lead), to = Math.min(total, p.start + p.seconds + a.tail);
      body.push(`<audio id="${id}-sound" src="assets/${id}.m4a" data-start="${from.toFixed(4)}" data-duration="${(to - from).toFixed(4)}" data-track-index="${5 + (i % 3)}" data-volume="${(s.sound * quiet).toFixed(2)}" data-fade-in="${(a.lead * 2 || 0.08).toFixed(2)}" data-fade-out="${i === v.shots.length - 1 ? "1.20" : (a.tail * 2 || 0.08).toFixed(2)}"></audio>`);
    }
    if (p.overlap) tl.push(`tl.fromTo("#${id}-frame",${JSON.stringify(arriving(s.transition, 0))},{...${JSON.stringify(arriving(s.transition, 1))},duration:${p.overlap.toFixed(3)},ease:"none"},${p.start.toFixed(4)});`);
    if (s.move !== "none" && !deep) {
      const [from, to] = s.move === "push" ? [1, 1.06] : [1.06, 1];
      tl.push(`tl.fromTo("#${id}-frame",{scale:${from}},{scale:${to},duration:${p.seconds.toFixed(3)},ease:"none"},${p.start.toFixed(4)});`);
    }
  });

  // Dives: every picture on screen grows together, around the one it is heading for.
  v.shots.forEach((_s, i) => {
    if (!diving(v.shots, i)) return;
    const p = places[i], r = growth(v.shots, i), n = hops(v.shots, i), k = n ? `(${hop})(k,${n})` : "k", from = dive(v.shots, i, 0), to = dive(v.shots, i, 1), pose = (o: (typeof from)[number]) => JSON.stringify({ x: +(o.x * pw).toFixed(3), y: +(o.y * ph).toFixed(3), scale: +o.s.toFixed(6) });
    from.forEach((o, d) => { const sel = `"#shot${o.i + 1}-frame"`; tl.push(`tl.set(${sel},{visibility:"visible",zIndex:${i + 1 + d}},${p.start.toFixed(4)});`, `tl.fromTo(${sel},${pose(o)},{...${pose(to[d])},duration:${p.seconds.toFixed(4)},ease:${r > 1 ? `(k)=>(Math.pow(${r.toFixed(6)},${k})-1)/${(r - 1).toFixed(6)}` : '"none"'},immediateRender:false},${p.start.toFixed(4)});`); });
  });

  v.layers.forEach((l, i) => {
    const id = `layer${i + 1}`, end = Math.min(total, l.at + l.seconds), box = [l.w * pw, l.h * ph];
    const from = entering(l.enter, 0), to = entering(l.enter, 1);
    // The outer box holds the place and clips a sliding picture; the inner one moves.
    pic.push(`<div class="lay" id="${id}-box" style="${z(200 + l.track)};left:${(l.x * pw - box[0] / 2).toFixed(2)}px;top:${(l.y * ph - box[1] / 2).toFixed(2)}px;width:${box[0].toFixed(2)}px;height:${box[1].toFixed(2)}px;opacity:${l.opacity}"><div class="frame" id="${id}-frame" style="border-radius:${(l.round * Math.min(...box) / 2).toFixed(1)}px"><video id="${id}" class="clip" src="assets/${id}.${l.person ? "webm" : "mp4"}" data-start="${l.at.toFixed(4)}" data-duration="${(end - l.at).toFixed(4)}" data-track-index="${100 + i}" playsinline muted></video></div></div>`);
    tl.push(`tl.set("#${id}-box",{visibility:"hidden"},0);`, `tl.set("#${id}-box",{visibility:"visible"},${Math.max(0, l.at - 0.001).toFixed(4)});`, `tl.set("#${id}-box",{visibility:"hidden"},${(end - 0.001).toFixed(4)});`);
    if (l.enter !== "cut") tl.push(`tl.fromTo("#${id}-frame",${JSON.stringify(from)},${JSON.stringify({ ...to, duration: l.come, ease: settles(l.enter) ? "power2.out" : "none" })},${l.at.toFixed(4)});`);
    let when = end - l.go;
    for (const x of leaving(l.leave)) { const seconds = l.go * x.share; tl.push(`tl.fromTo("#${id}-frame",${JSON.stringify(x.from)},${JSON.stringify({ ...x.to, duration: +seconds.toFixed(4), ease: "none", immediateRender: false })},${when.toFixed(4)});`); when += seconds; }
    const a = l.sound > 0 ? over[i] : null;
    if (a) body.push(`<audio id="${id}-sound" src="assets/${id}.m4a" data-start="${Math.max(0, l.at - a.lead).toFixed(4)}" data-duration="${(Math.min(total, end + a.tail) - Math.max(0, l.at - a.lead)).toFixed(4)}" data-track-index="${200 + i}" data-volume="${(l.sound * quiet).toFixed(2)}" data-fade-in="${(a.lead * 2 || 0.08).toFixed(2)}" data-fade-out="${(a.tail * 2 || 0.08).toFixed(2)}"></audio>`);
  });

  v.sounds.forEach((s, i) => body.push(`<audio id="sound${i + 1}" src="assets/sound${i + 1}.wav" data-start="${s.at.toFixed(4)}" data-duration="${Math.min(s.seconds + 0.02, total - s.at).toFixed(4)}" data-track-index="${300 + i}" data-volume="${(s.volume * (v.voice ? 0.5 : 1)).toFixed(2)}"></audio>`));

  const card = (id: string, cls: string, start: number, seconds: number, html: string) => {
    body.push(`<div id="${id}" class="clip ${cls}" data-start="${start.toFixed(4)}" data-duration="${seconds.toFixed(4)}" data-track-index="3" style="${z(500)}"><div id="${id}-in">${html}</div></div>`);
    tl.push(`tl.fromTo("#${id}-in",{opacity:0,y:${Math.round(18 * u)}},{opacity:1,y:0,duration:0.45,ease:"power3.out"},${(start + 0.05).toFixed(4)});`,
      `tl.to("#${id}-in",{opacity:0,duration:0.25,ease:"power1.in"},${(start + seconds - 0.3).toFixed(4)});`);
  };
  for (const c of cards(v)) card(c.id, c.kind === "ending" ? "title end" : c.kind, c.start, c.seconds,
    c.kind === "title" ? `<h1>${esc(v.title)}</h1>${v.subtitle ? `<p>${esc(v.subtitle)}</p>` : ""}` : c.kind === "ending" ? `<h2>${esc(v.ending)}</h2>` : `<p>${esc(v.shots[c.shot!].caption)}</p>`);
  v.texts.forEach((t, i) => {
    const id = `text${i + 1}`, d = drawText(t, `${id}-in`, v, f);
    body.push(`<div id="${id}" class="clip over" data-start="${t.start.toFixed(4)}" data-duration="${Math.min(t.seconds, total - t.start).toFixed(4)}" data-track-index="${20 + i}" style="${z(510 + i)}">${d.html}</div>`);
    for (const w of d.tweens) tl.push(`tl.fromTo(${JSON.stringify(w.sel)},${JSON.stringify(w.from)},${JSON.stringify({ ...w.to, duration: w.seconds, ease: w.ease, ...(w.stagger && { stagger: w.stagger }) })},${(t.start + w.at).toFixed(4)});`);
  });
  const add = (id: string, start: number, seconds: number, track: number, layer: number, d: ReturnType<typeof drawText>) => {
    body.push(`<div id="${id}" class="clip over" data-start="${start.toFixed(4)}" data-duration="${Math.min(seconds, total - start).toFixed(4)}" data-track-index="${track}" style="${z(layer)}">${d.html}</div>`);
    for (const w of d.tweens) tl.push(`tl.fromTo(${JSON.stringify(w.sel)},${JSON.stringify(w.from)},${JSON.stringify({ ...w.to, duration: w.seconds, ease: w.ease, ...(w.stagger && { stagger: w.stagger }), immediateRender: w.at === 0 })},${(start + w.at).toFixed(4)});`);
  };
  v.stickers?.forEach((s, i) => { const file = photoFile(s.kind); add(`sticker${i + 1}`, s.at, s.seconds, 400 + i, 300 + i, drawSticker(s, `sticker${i + 1}-in`, v, `assets/${file ?? `sticker${i + 1}.png`}`)); });
  v.voice?.lines.forEach((l, i) => {
    if (!l.file) return;
    body.push(`<audio id="line${i + 1}" src="assets/line${i + 1}.wav" data-start="${l.at.toFixed(4)}" data-duration="${Math.min(l.seconds, total - l.at).toFixed(4)}" data-track-index="${500 + i}" data-volume="1"></audio>`);
    if (v.voice!.captions) add(`say${i + 1}`, l.at, l.seconds + 0.12, 700 + i % 2, 560, drawLine(l, `say${i + 1}-in`));
  });
  if (v.music) body.push(`<audio id="music" src="assets/music.m4a" data-start="0" data-duration="${total.toFixed(4)}" data-track-index="4" data-volume="${(0.85 * quiet).toFixed(2)}" data-fade-out="1.5"></audio>`);
  if (fades(v)) tl.push(`tl.fromTo("#black",{opacity:0},{opacity:1,duration:${FADE},ease:"none"},${Math.max(0, total - FADE).toFixed(4)});`);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(v.title)}</title>
<script src="assets/gsap.min.js"></script>
<style>
html,body{margin:0;background:#000}
#root{position:relative;width:${w}px;height:${h}px;overflow:hidden;background:#000;color:#fff}
@font-face{font-family:"Trip Wide";src:url(assets/wide.woff2) format("woff2");font-weight:100 900;font-stretch:62% 125%}
@font-face{font-family:"Trip Script";src:url(assets/script.woff2) format("woff2")}
@font-face{font-family:"Trip Round";src:url(assets/round.woff2) format("woff2");font-weight:700}
#pic{position:absolute;overflow:hidden;z-index:1;left:0;top:${(h - ph) / 2}px;width:${pw}px;height:${ph}px}
.frame,.over{position:absolute;inset:0}.frame{overflow:hidden}.lay{position:absolute;overflow:hidden}
${OVERLAY_CSS}${STICKER_CSS}${SAY_CSS}${WALL_CSS}.frame>:is(video,img){position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}
.title,.caption{position:absolute;inset:0;display:flex;padding:${Math.round(h * 0.12)}px ${Math.round(w * (tall ? 0.15 : 0.1))}px ${Math.round(h * (tall ? 0.23 : 0.12))}px;box-sizing:border-box}
.title{align-items:${v.aspect === "16:9" ? "flex-end" : "center"};justify-content:${v.aspect === "16:9" ? "flex-start" : "center"};text-align:${v.aspect === "16:9" ? "left" : "center"};background:linear-gradient(rgba(0,0,0,.12),rgba(0,0,0,.42))}
.title.end{align-items:center;justify-content:center;text-align:center}
.caption{align-items:flex-end;justify-content:center;text-align:center;background:linear-gradient(transparent ${tall ? 50 : 62}%,rgba(0,0,0,.5))}
h1,h2,p{margin:0;text-wrap:balance;text-shadow:0 ${2 * u}px ${24 * u}px rgba(0,0,0,.45)}
h1,h2{font-family:${f.title};font-stretch:${f.stretch};font-weight:${f.weight};letter-spacing:${f.spacing};text-transform:${f.caps};line-height:1.02}
h1{font-size:${titleSize(v)}px}h2{font-size:${Math.round(84 * u)}px}
.title p{font-family:Outfit;font-weight:500;font-size:${Math.round(42 * u)}px;margin-top:${Math.round(22 * u)}px}
.caption p{font-family:Outfit;font-weight:600;font-size:${Math.round(48 * u)}px;line-height:1.2}
#black{position:absolute;inset:0;background:#000;opacity:0;z-index:600}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total.toFixed(4)}" data-width="${w}" data-height="${h}">
<div id="pic">
${pic.join("\n")}
</div>
${body.join("\n")}
<div id="black" data-layout-ignore></div>
</div>
<script>
const tl = gsap.timeline({ paused: true });
${tl.join("\n")}
window.__timelines = window.__timelines || {};
window.__timelines["main"] = tl;
</script></body></html>
`;
}
