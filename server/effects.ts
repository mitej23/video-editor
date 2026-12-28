import path from "node:path";
import { tidyRecipe, type Recipe } from "../src/core/recipes.ts";
import { saveJson } from "./footage.ts";
import { readJson } from "./make.ts";
import { HOME } from "./projects.ts";
import { UserError } from "./run.ts";

// Effects somebody kept, for every trip. They hold no pictures and no names of clips. Removed ones stay in the file.
type Kept = { effects: Recipe[]; removed: Recipe[] };
const FILE = path.join(HOME, "my-effects.json"), read = () => readJson<Kept>(FILE, { effects: [], removed: [] });
let queue: Promise<unknown> = Promise.resolve();
const change = (work: (k: Kept) => void) => { const next = queue.then(async () => { const k = await read(); work(k); await saveJson(FILE, k); return k.effects; }); queue = next.catch(() => {}); return next; };

export const myEffects = async () => (await read()).effects;
export function keepEffect(raw: unknown) {
  const r = tidyRecipe(raw as Partial<Recipe>, crypto.randomUUID()); if (!r) throw new UserError("Give the effect a name first.");
  return change((k) => { k.effects.unshift(r); });
}
export const dropEffect = (id: string) => change((k) => { const x = k.effects.find((e) => e.id === id); if (!x) return; k.effects = k.effects.filter((e) => e !== x); k.removed.unshift(x); });
