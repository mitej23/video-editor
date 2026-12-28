// A wall of pictures: they pop up at different depths over a dark, still scene, keep changing, and at the end the camera flies into the first one.
// Everything follows from two numbers, the time and the camera, so the preview and the film show the same thing.
const DEEP = 1.2, CARD = 0.25; // how far the eye is from the screen, and how wide the first card is, in frame widths
const FAR = 0.075, NEAR = 0.2, KNEE = 0.87; // the first picture's width on screen: at the start, and when the rush begins
const DRIFT = Math.log(NEAR / FAR) / KNEE, RUSH = -(Math.log(FAR) + DRIFT);
const HOLD = 0.12, CLEAR = 0.15; // a new picture is a white card for this long, then clears

/** How wide the first picture looks when the shot is a part `k` of the way through. */
export const reach = (k: number) => FAR * Math.exp(DRIFT * k + RUSH * Math.max(0, (k - KNEE) / (1 - KNEE)) ** 2.5);
const away = (k: number) => (CARD * DEEP) / reach(k);
/** How far the scene has moved towards the eye. */
export const camera = (k: number) => DEEP - away(k);
/** The same movement as a GSAP ease, written out for the film. */
export const cameraEase = () => { const a = camera(0), b = camera(1); return `(k)=>(${DEEP}-${CARD * DEEP}/(${FAR}*Math.exp(${DRIFT}*k+${RUSH}*Math.pow(Math.max(0,(k-${KNEE})/${1 - KNEE}),2.5)))-(${a}))/${b - a}`; };

type Card = { x: number; y: number; z: number; w: number; turn: number; shows: { i: number; at: number }[] };
/** Where a card is on screen: its centre from the middle, and its width, in frame widths. Null once it is behind the eye. */
export const seen = (c: Card, k: number) => { const d = away(k) - c.z; return d <= 0.02 ? null : { x: (c.x * DEEP) / d, y: (c.y * DEEP) / d, w: (c.w * DEEP) / d }; };

/** Places the cards. The first is the one the camera flies into, so nothing may cover it. Always the same for the same numbers. */
export function wall(count: number, seconds: number, ratio: number): Card[] {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, tall = 1 / ratio;
  const quick = 18, step = Math.min(0.068, (seconds * 0.2) / quick), rest = Math.min(26, Math.round(seconds * 3.4)), last = seconds * 0.76, cards: Card[] = [{ x: 0, y: 0, z: 0, w: CARD, turn: 0, shows: [{ i: 0, at: 0.13 }] }];
  for (let n = 1; n < quick + rest; n++) {
    const at = 0.13 + (n < quick ? n * step : quick * step + ((n - quick + 1) / rest) * Math.max(0, last - quick * step)), k = Math.min(1, at / seconds), there = cards.map((c) => seen(c, k)), first = there[0]!;
    let best: { x: number; y: number; w: number } | null = null, least = Infinity;
    for (let tries = 0; tries < 40; tries++) {
      const x = (rnd() - 0.5) * 0.94, y = (rnd() - 0.5) * 0.94 * tall, out = Math.hypot(x, y / tall) * 2, w = (0.065 + 0.11 * Math.min(1, out) * rnd() ** 0.7) * Math.max(1, 1.5 * tall ** 0.5);
      if (Math.abs(x) < (w + first.w) / 2 + 0.012 && Math.abs(y) < ((w + first.w) / 2 + 0.012) * tall) continue;
      const over = there.reduce((sum, o) => { if (!o) return sum; const a = Math.min(x + w / 2, o.x + o.w / 2) - Math.max(x - w / 2, o.x - o.w / 2), b = Math.min(y + (w * tall) / 2, o.y + (o.w * tall) / 2) - Math.max(y - (w * tall) / 2, o.y - (o.w * tall) / 2); return sum + (a > 0 && b > 0 ? a * b : 0); }, 0) / (w * w * tall);
      if (over < least) { least = over; best = { x, y, w }; }
    }
    if (!best) continue;
    const d = away(k) * (0.75 + 0.6 * rnd());
    cards.push({ x: (best.x * d) / DEEP, y: (best.y * d) / DEEP, z: away(k) - d, w: (best.w * d) / DEEP, turn: -Math.sign(best.x) * (6 + 34 * Math.abs(best.x)) * (0.6 + 0.4 * rnd()), shows: [{ i: 0, at }] });
    for (let next = at + 1.2 + 1.3 * rnd(); next < seconds * 0.84; next += 1.2 + 1.3 * rnd()) cards.at(-1)!.shows.push({ i: 0, at: next });
  }
  // Handed out in the order they appear, so the same picture comes back as late as possible.
  cards.flatMap((c) => c.shows).sort((a, b) => a.at - b.at).forEach((s, n) => { s.i = n === 0 || count < 2 ? 0 : 1 + ((n - 1) % (count - 1)); });
  return cards;
}

export function drawWall(sources: string[], seconds: number, [w, h]: [number, number]): string {
  const n = (x: number) => +x.toFixed(4);
  return `<div class="wall" style="--W:calc(var(--px,1px)*${w});--H:${n(h / w)}"><div>${wall(sources.length, seconds, w / h).map((c) => `<i style="--w:${n(c.w)};transform:translate3d(calc(var(--W)*${n(c.x)}),calc(var(--W)*${n(c.y)}),calc(var(--W)*${n(c.z)})) rotateY(${n(c.turn)}deg)">${c.shows.map((s) => `<img src="${sources[s.i]}" alt="" style="--a:${n(s.at)}"><b style="--a:${n(s.at)}"></b>`).join("")}</i>`).join("")}</div></div>`;
}
export const WALL_CSS = `.wall{position:absolute;inset:0;overflow:hidden;background:rgba(4,5,6,.78);perspective:calc(var(--W)*${DEEP});--t:0;--cam:${camera(0)}}
.wall>div{position:absolute;inset:0;transform-style:preserve-3d;transform:translateZ(calc(var(--W)*var(--cam)))}
.wall i{position:absolute;left:50%;top:50%;width:calc(var(--W)*var(--w));height:calc(var(--W)*var(--w)*var(--H));margin:calc(var(--W)*var(--w)*var(--H)/-2) 0 0 calc(var(--W)*var(--w)/-2)}
.wall :is(img,b){position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;--on:clamp(0,(var(--t) - var(--a) + .001)*9999,1);opacity:var(--on)}
.wall b{background:#fff;opacity:calc(var(--on)*clamp(0,1 - (var(--t) - var(--a) - ${HOLD})/${CLEAR},1))}
`;
