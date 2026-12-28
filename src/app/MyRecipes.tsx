import { BookmarkSimple, Check } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { JOBS, takeRecipe, tidyRecipe, type Job, type Recipe } from "../core/recipes.ts";
import type { Video } from "../core/types.ts";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { request } from "./api.ts";
import { Slider } from "./controls.tsx";
import { Act, Pick, Words } from "./kit.tsx";

const call = async (url: string, body?: unknown): Promise<Recipe[]> => (await request(`/api/effects${url}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
export function useMyRecipes(onError: (m: string) => void) {
  const [all, setAll] = useState<Recipe[]>([]), run = (work: Promise<Recipe[]>) => work.then((x) => { setAll(x.flatMap((r) => tidyRecipe(r, r.id) ?? [])); return true; }, (e: Error) => { onError(e.message); return false; });
  useEffect(() => { run(call("")); }, []);
  return { all, keep: (r: Recipe) => run(call("", r)), drop: (id: string) => run(call(`/${id}/remove`, {})) };
}
type Mine = ReturnType<typeof useMyRecipes>;

const many = (n: number, one: string, more = `${one}s`) => (n ? [`${n} ${n === 1 ? one : more}`] : []);
const what = (r: Recipe) => [...many(r.shots.length, "shot"), ...(r.shots.some((s) => s.wall) ? ["a wall of pictures"] : []), ...many(r.layers.length, "layer"), ...many(r.texts.length, "text"), ...many(r.stickers.length, "sticker"), ...many(r.sounds.length, "sound")].join(", ");

/** Saves the selected shot, or several from it on, to use again. */
export function KeepRecipe({ v, at, mine }: { v: Video; at: number; mine: Mine }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(""), [count, setCount] = useState(1), [colours, setColours] = useState<"leave" | "keep">("leave"), [job, setJob] = useState<Job>("middle"), [done, setDone] = useState(false), most = v.shots.length - at;
  const made = open ? takeRecipe(v, at, Math.min(count, most), name, colours === "keep", job).recipe : null;
  return <Popover open={open} onOpenChange={(o) => { setOpen(o); setDone(false); if (o) { setName(""); setCount(1); setJob(!at ? "opening" : at === v.shots.length - 1 ? "ending" : "middle"); } }}><PopoverTrigger asChild><Act tip="Keep this and use it again, in any trip"><BookmarkSimple aria-hidden />Save as recipe</Act></PopoverTrigger>
    <PopoverContent align="end" collisionPadding={12} className="w-84 p-4">{done ? <p role="status" className="flex items-center gap-2"><Check aria-hidden />Saved. Find it under Recipes, in every trip.</p> : <form onSubmit={async (e) => { e.preventDefault(); if (made && name.trim() && await mine.keep(made)) setDone(true); }}>
      <PopoverTitle>Save as recipe</PopoverTitle>
      <Words label="Name" value={name} maxLength={40} placeholder="Opening with floating pictures" onChange={(e) => setName(e.target.value)} />
      {most > 1 && <Slider label="Shots to include" hint="Starting with the selected one" min={1} max={most} step={1} value={Math.min(count, most)} show={`${Math.min(count, most)} of ${most}`} onStart={() => {}} onChange={setCount} />}
      <Pick label="Good for" value={job} options={(Object.keys(JOBS) as Job[]).map((k) => [k, JOBS[k].one] as const)} onChange={setJob} />
      <Pick label="Colours" value={colours} options={[["leave", "Leave them out"], ["keep", "Keep them too"]]} onChange={setColours} />
      {made && <p className="dim small">{made.seconds.toFixed(1)} s: {what(made)}. Your pictures, music and voice are not saved. New pictures are chosen each time you use it.</p>}
      <Act type="submit" variant="default" className="mt-2 w-full" disabled={!name.trim()}>Save recipe</Act></form>}</PopoverContent></Popover>;
}
