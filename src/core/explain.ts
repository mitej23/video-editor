import { NEUTRAL, type Grade, type Zone } from "./grade.ts";

export type Move = { title: string; why: string; patch: (into: Grade) => Grade };

export function tintName({ a, b }: Zone): string {
  const deg = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const names: [number, string][] = [[20, "pink"], [50, "red"], [80, "orange"], [115, "yellow"], [165, "green"],
    [215, "teal"], [280, "blue"], [325, "purple"], [361, "pink"]];
  return names.find(([max]) => deg < max)![1];
}

/** Breaks a grade into the order an editor would work: light first, then colour. */
export function explain(g: Grade): Move[] {
  const out: Move[] = [];
  const tone = (i: number, up: [string, string], down: [string, string]) => {
    const v = g.tone[i];
    if (Math.abs(v) < 0.015) return;
    const [title, why] = v > 0 ? up : down;
    out.push({ title, why, patch: (x) => ({ ...x, tone: x.tone.map((t, j) => (j === i ? v : t)) as Grade["tone"] }) });
  };
  tone(2, ["Brighten the midtones", "Most of the picture, including faces, sits here. Lifting it makes the scene feel open."],
    ["Darken the midtones", "Most of the picture sits here. Lowering it makes the scene feel moodier."]);
  tone(0, ["Lift the blacks", "The darkest parts become dark grey, which gives a soft, faded film feel."],
    ["Deepen the blacks", "The darkest parts get darker, which adds weight."]);
  tone(1, ["Open the shadows", "Detail in dark areas becomes easier to see."],
    ["Deepen the shadows", "Dark areas fall away, so the eye goes to what is lit."]);
  tone(3, ["Brighten the highlights", "Lit areas stand out more, which adds sparkle."],
    ["Calm the highlights", "Bright areas such as skies stop shouting and show more tone."]);
  tone(4, ["Raise the whites", "The brightest points get brighter."],
    ["Soften the whites", "The brightest points stop short of pure white, which looks gentle and matte."]);
  if (Math.abs(g.saturation - 1) > 0.04) out.push({
    title: g.saturation > 1 ? "Strengthen the colours" : "Mute the colours",
    why: g.saturation > 1 ? "Richer colour feels lively. Too much makes skin look sunburnt." : "Quieter colour feels calmer and more cinematic.",
    patch: (x) => ({ ...x, saturation: g.saturation }),
  });
  if (g.hues) out.push({
    title: `Change single colours: ${Object.keys(g.hues).join(", ")}`,
    why: "Each colour gets its own strength, shade and brightness, the way film looks do it, while the others stay as they are.",
    patch: (x) => ({ ...x, hues: g.hues }),
  });
  for (const [key, area] of [["shadowTint", "shadows"], ["midTint", "midtones"], ["highlightTint", "highlights"]] as const) {
    const z = g[key];
    if (Math.hypot(z.a, z.b) < 0.006) continue;
    const name = tintName(z);
    out.push({
      title: `Push the ${area} towards ${name}`,
      why: area === "shadows" ? "Tinting the dark areas sets the mood without recolouring the whole picture."
        : area === "midtones" ? "This shifts the overall colour of the scene, so small amounts go far."
        : "Tinting the bright areas changes how the light itself feels, like a different time of day.",
      patch: (x) => ({ ...x, [key]: z }),
    });
  }
  return out;
}

export const upToMove = (g: Grade, moves: Move[], n: number): Grade =>
  moves.slice(0, n).reduce((x, m) => m.patch(x), { ...NEUTRAL, protectSkin: g.protectSkin, strength: g.strength });
