import type { View } from "../../server/projects.ts";
import { pictureSize } from "../core/plan.ts";
import type { Layer, Shot, Video } from "../core/types.ts";

type Any = Pick<Shot, "clip" | "zoom" | "seconds" | "run" | "each"> & Partial<Pick<Layer, "person" | "w" | "h">>;
/** What the preview has to load for a shot or layer: a clip's light copy, its cut-out people, or a prepared flash sequence. */
export function needs(p: View, v: Pick<Video, "id" | "look" | "aspect" | "bars">, s: Any, plain = false): string { // plain = as it was shot, for comparing
  if (!s.run) return s.person ? `cut/${s.clip}` : s.clip;
  const [w, h] = pictureSize(v), box = [w * (s.w ?? 1), h * (s.h ?? 1)], k = 960 / Math.max(...box);
  const kept = p.plan?.videos.find((x) => x.id === v.id)?.grades; // as saved, because that is what the server draws with
  const d = { ...(plain && { plain }), film: v.id, clip: s.clip, run: s.run.map((x) => ({ ...x, start: Math.round(x.start * 100) / 100 })), each: s.each, seconds: s.seconds, zoom: s.zoom, ...(!plain && { look: v.look }), w: box[0] * k, h: box[1] * k };
  const colours = plain ? "" : JSON.stringify([p.tripLook, s.run.map((x) => kept?.[x.clip]?.grade)]); let g = 7;
  for (let i = 0; i < colours.length; i++) g = (g * 31 + colours.charCodeAt(i)) | 0;
  return `run?d=${encodeURIComponent(JSON.stringify(d))}&g=${g}`;
}
/** The pictures of a wall, as the film will show them. */
export const wallOf = (p: View, v: Pick<Video, "id" | "look" | "aspect" | "bars">, s: Pick<Shot, "wall">, plain = false) => (s.wall ?? []).map((x, i) => `/files/${p.slug}/wall?d=${encodeURIComponent(JSON.stringify({ ...x, start: Math.round(x.start * 100) / 100, ...(!i && { first: true }), ...(plain ? { plain } : { look: v.look }), film: v.id, aspect: v.aspect, bars: v.bars, g: plain ? 0 : p.plan?.videos.find((k) => k.id === v.id)?.grades?.[x.clip]?.grade ?? p.tripLook }))}`);
export const urlOf = (slug: string, need: string) => `/files/${slug}/${/^(run\?|cut\/)/.test(need) ? need : `proxy/${need}`}`;
