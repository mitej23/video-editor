// The voice telling the story: where its lines go and how its words are shown.
import { esc } from "./overlay.ts";
import type { Line } from "./types.ts";

export const GAP = 0.08;
/** Lines may not talk over each other: a late one waits, and if that runs past the end, earlier ones move up where there is room. */
export function queue(lines: Line[], total: number): Line[] {
  const out = lines.toSorted((a, b) => a.at - b.at).map((l) => ({ ...l })), end = total - 0.15;
  out.forEach((l, i) => { if (i) l.at = Math.max(l.at, out[i - 1].at + out[i - 1].seconds + GAP); });
  for (let i = out.length - 1, limit = end; i >= 0; i--) { out[i].at = Math.max(0, Math.min(out[i].at, limit - out[i].seconds)); limit = out[i].at - GAP; }
  out.forEach((l, i) => { if (i) l.at = Math.max(l.at, out[i - 1].at + out[i - 1].seconds + GAP); l.at = Math.round(l.at * 30) / 30; });
  return out;
}
/** One word at a time, exactly when it is spoken. --k counts seconds from the start of the line. */
export function drawLine(l: Line, id: string) {
  const words = l.words.split(" ").filter(Boolean);
  const html = `<div id="${id}" class="say" style="--k:0">${words.map((w, i) => `<i style="--a:${(l.times[i] ?? 0).toFixed(3)};--b:${(l.times[i + 1] ?? l.seconds + 0.12).toFixed(3)}">${esc(w.replace(/^[("“]+|[.,!?;:)"”]+$/g, ""))}</i>`).join("")}</div>`;
  return { html, tweens: [{ sel: `#${id}`, from: { "--k": 0 }, to: { "--k": +(l.seconds + 0.12).toFixed(3) }, at: 0, seconds: +(l.seconds + 0.12).toFixed(3), ease: "none" }] };
}
export const SAY_CSS = `
.say{position:absolute;left:0;right:0;top:79%;height:1.2em;font:600 calc(var(--px,1px)*50)/1.2 Outfit;color:#ffe27a;-webkit-text-stroke:.13em rgba(40,25,10,.75);paint-order:stroke fill;text-align:center}.say i{position:absolute;inset:0;font-style:normal;opacity:clamp(0,min((var(--k) - var(--a) + .001)*999,(var(--b) - var(--k))*999),1)}
`;
