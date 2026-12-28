// A wall of pictures: they pop up at different depths over a dark, still scene, keep changing, and at the end the camera flies into the first one.
// Everything follows from two numbers, the time and the camera, so the preview and the film show the same thing.
import type { Shot } from "./types.ts";
import { valueOf, type Fields } from "./settings.ts";

/** What can be set for the whole wall. */
export const WALL: Fields = {
  cards: { name: "Number of cards", hint: "How many cards hang in the air", min: 6, max: 60, step: 1, rest: (s) => 18 + Math.min(26, Math.round(s * 3.4)), unit: "count" },
  pop: { name: "Time between cards", hint: "How quickly the first cards pop up, one after another", min: 0.02, max: 0.4, rest: (s) => Math.min(0.068, (s * 0.2) / 18), unit: "seconds" },
  stay: { name: "Each picture stays", hint: "How long a card keeps a picture before it changes", min: 0.4, max: 6, rest: 1.85, unit: "seconds" },
  size: { name: "Size of the cards", hint: "Smaller or larger cards", min: 0.5, max: 1.8, rest: 1, unit: "percent" },
  depth: { name: "Depth", hint: "How far apart the near and the far cards are", min: 0, max: 1.4, rest: 1, unit: "percent" },
  turn: { name: "Turned inwards", hint: "How much the cards at the sides face the middle", min: 0, max: 2, rest: 1, unit: "percent" },
  dark: { name: "Darkness behind", hint: "How dark the shot behind the cards gets", min: 0, max: 1, rest: 0.78, unit: "percent" },
  rush: { name: "Flies in after", hint: "The part of the shot that passes before the film flies into the first picture", min: 0.5, max: 0.95, rest: 0.87, unit: "percent" },
  mix: { name: "Arrange differently", hint: "Tries another arrangement of the cards", min: 1, max: 9999, step: 1, rest: 7, unit: "count", press: true },
};
/** What somebody changed on one card by hand, on top of the arrangement. x and y are its centre and w its width when it pops up, as parts of the frame; far is its distance, 1 being level with the first card. */
export type Change = { x?: number; y?: number; w?: number; far?: number; turn?: number; at?: number; clip?: string; off?: true };
export const CARD_LIMITS = { x: [0, 1], y: [0, 1], w: [0.03, 0.6], far: [0.35, 2.5], turn: [-80, 80] } as const;
type Own = Pick<Shot, "wall" | "wallSet" | "wallOwn">;

const DEEP = 1.2, CARD = 0.25; // how far the eye is from the screen, and how wide the first card is, in frame widths
const FAR = 0.075, NEAR = 0.2, KNEE = 0.87; // the first picture's width on screen: at the start, and when the rush begins
const pace = (knee: number) => { const drift = Math.log(NEAR / FAR) / knee; return { drift, rush: -(Math.log(FAR) + drift) }; };
const HOLD = 0.12, CLEAR = 0.15; // a new picture is a white card for this long, then clears

/** How wide the first picture looks when the shot is a part `k` of the way through. */
export const reach = (k: number, knee = KNEE) => { const { drift, rush } = pace(knee); return FAR * Math.exp(drift * k + rush * Math.max(0, (k - knee) / (1 - knee)) ** 2.5); };
const away = (k: number, knee: number) => (CARD * DEEP) / reach(k, knee);
/** How far the scene has moved towards the eye. */
export const camera = (k: number, knee = KNEE) => DEEP - away(k, knee);
export const kneeOf = (s: Own) => valueOf(WALL, s.wallSet, "rush", 0);
/** The same movement as a GSAP ease, written out for the film. */
export const cameraEase = (knee = KNEE) => { const a = camera(0, knee), b = camera(1, knee), { drift, rush } = pace(knee); return `(k)=>(${DEEP}-${CARD * DEEP}/(${FAR}*Math.exp(${drift}*k+${rush}*Math.pow(Math.max(0,(k-${knee})/${1 - knee}),2.5)))-(${a}))/${b - a}`; };

/** x, y, z and w place it in the scene. `look` is the same card as a person sees and changes it. */
export type Card = { id: number; x: number; y: number; z: number; w: number; turn: number; shows: { i: number; at: number }[]; look: Required<Pick<Change, "x" | "y" | "w" | "far" | "turn">> & { at: number } };
/** Where a card is on screen: its centre from the middle, and its width, in frame widths. Null once it is behind the eye. */
export const seen = (c: Pick<Card, "x" | "y" | "z" | "w">, k: number, knee = KNEE) => { const d = away(k, knee) - c.z; return d <= 0.02 ? null : { x: (c.x * DEEP) / d, y: (c.y * DEEP) / d, w: (c.w * DEEP) / d, d }; };
/** How far a card moves in its own terms when it is dragged on screen at `k`. */
export const pull = (c: Card, k: number, seconds: number, knee = KNEE) => (away(k, knee) - c.z) / (c.look.far * away(Math.min(1, c.look.at / seconds), knee));

/** Places the cards. The first is the one the camera flies into, so nothing may cover it. Always the same for the same numbers. Changes by hand come last, so they never move another card. */
export function wall(count: number, seconds: number, ratio: number, own: Own = {}): Card[] {
  const set = (k: string) => valueOf(WALL, own.wallSet, k, seconds), knee = set("rush"), tall = 1 / ratio, big = set("size"), depth = set("depth"), stay = set("stay") / 1.85;
  let seed = set("mix"); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const all = set("cards"), quick = Math.min(18, all - 1), rest = all - quick, last = seconds * (knee - 0.11), step = Math.min(set("pop"), last / quick);
  const world = (l: Card["look"]) => { const d = away(Math.min(1, l.at / seconds), knee) * l.far; return { x: ((l.x - 0.5) * d) / DEEP, y: ((l.y - 0.5) * tall * d) / DEEP, z: away(Math.min(1, l.at / seconds), knee) - d, w: (l.w * d) / DEEP }; };
  const cards: Card[] = [{ id: 0, x: 0, y: 0, z: 0, w: CARD, turn: 0, shows: [{ i: 0, at: 0.13 }], look: { x: 0.5, y: 0.5, w: reach(0.13 / seconds, knee), far: 1, turn: 0, at: 0.13 } }];
  for (let n = 1; n < all; n++) {
    const at = 0.13 + (n < quick ? n * step : quick * step + ((n - quick + 1) / rest) * Math.max(0, last - quick * step)), k = Math.min(1, at / seconds), there = cards.map((c) => seen(c, k, knee)), first = there[0]!;
    let best: { x: number; y: number; w: number } | null = null, least = Infinity;
    for (let tries = 0; tries < 40; tries++) {
      const x = (rnd() - 0.5) * 0.94, y = (rnd() - 0.5) * 0.94 * tall, out = Math.hypot(x, y / tall) * 2, w = (0.065 + 0.11 * Math.min(1, out) * rnd() ** 0.7) * Math.max(1, 1.5 * tall ** 0.5) * big;
      if (Math.abs(x) < (w + first.w) / 2 + 0.012 && Math.abs(y) < ((w + first.w) / 2 + 0.012) * tall) continue;
      const over = there.reduce((sum, o) => { if (!o) return sum; const a = Math.min(x + w / 2, o.x + o.w / 2) - Math.max(x - w / 2, o.x - o.w / 2), b = Math.min(y + (w * tall) / 2, o.y + (o.w * tall) / 2) - Math.max(y - (w * tall) / 2, o.y - (o.w * tall) / 2); return sum + (a > 0 && b > 0 ? a * b : 0); }, 0) / (w * w * tall);
      if (over < least) { least = over; best = { x, y, w }; }
    }
    if (!best) continue;
    const far = 0.75 + 0.3 * (1 - depth) + 0.6 * depth * rnd(), look = { x: best.x + 0.5, y: best.y / tall + 0.5, w: best.w, far, turn: -Math.sign(best.x) * (6 + 34 * Math.abs(best.x)) * (0.6 + 0.4 * rnd()) * set("turn"), at };
    cards.push({ id: n, ...world(look), turn: look.turn, shows: [{ i: 0, at }], look });
    for (let next = at + (1.2 + 1.3 * rnd()) * stay; next < seconds * (knee - 0.03); next += (1.2 + 1.3 * rnd()) * stay) cards.at(-1)!.shows.push({ i: 0, at: next });
  }
  // Handed out in the order they appear, so the same picture comes back as late as possible.
  cards.flatMap((c) => c.shows).sort((a, b) => a.at - b.at).forEach((s, n) => { s.i = n === 0 || count < 2 ? 0 : 1 + ((n - 1) % (count - 1)); });
  if (!own.wallOwn) return cards;
  return cards.flatMap((c) => {
    const mine = c.id ? own.wallOwn![c.id] : undefined; if (!mine) return [c]; if (mine.off) return [];
    const { clip, off: _o, ...moved } = mine, look = { ...c.look, ...moved }, by = look.at - c.look.at, i = clip ? own.wall?.findIndex((x) => x.clip === clip) ?? -1 : -1;
    const shows = i >= 0 ? [{ i, at: look.at }] : c.shows.map((s) => ({ i: s.i, at: s.at + by })).filter((s, n) => !n || s.at < seconds * (knee - 0.03));
    return [{ id: c.id, ...world(look), turn: look.turn, shows, look }];
  });
}

export function drawWall(sources: string[], seconds: number, [w, h]: [number, number], own: Own = {}): string {
  const n = (x: number) => +x.toFixed(4), dark = own.wallSet?.dark;
  return `<div class="wall" style="--W:calc(var(--px,1px)*${w});--H:${n(h / w)}${dark === undefined ? "" : `;background:rgba(4,5,6,${n(dark)})`}"><div>${wall(sources.length, seconds, w / h, own).map((c) => `<i style="--w:${n(c.w)};transform:translate3d(calc(var(--W)*${n(c.x)}),calc(var(--W)*${n(c.y)}),calc(var(--W)*${n(c.z)})) rotateY(${n(c.turn)}deg)">${c.shows.map((s) => `<img src="${sources[s.i]}" alt="" style="--a:${n(s.at)}"><b style="--a:${n(s.at)}"></b>`).join("")}</i>`).join("")}</div></div>`;
}
export const WALL_CSS = `.wall{position:absolute;inset:0;overflow:hidden;background:rgba(4,5,6,.78);perspective:calc(var(--W)*${DEEP});--t:0;--cam:${camera(0)}}
.wall>div{position:absolute;inset:0;transform-style:preserve-3d;transform:translateZ(calc(var(--W)*var(--cam)))}
.wall i{position:absolute;left:50%;top:50%;width:calc(var(--W)*var(--w));height:calc(var(--W)*var(--w)*var(--H));margin:calc(var(--W)*var(--w)*var(--H)/-2) 0 0 calc(var(--W)*var(--w)/-2)}
.wall :is(img,b){position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;--on:clamp(0,(var(--t) - var(--a) + .001)*9999,1);opacity:var(--on)}
.wall b{background:#fff;opacity:calc(var(--on)*clamp(0,1 - (var(--t) - var(--a) - ${HOLD})/${CLEAR},1))}
`;
