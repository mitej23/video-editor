import { Plus } from "@phosphor-icons/react";
import { useState } from "react";
import type { View } from "../../server/projects.ts";
import { explain } from "../core/explain.ts";
import { NEUTRAL, type Grade } from "../core/grade.ts";
import { matchLook, samplesToLab } from "../core/match.ts";
import type { Clip, ClipGrade } from "../core/types.ts";
import { nameOf, request } from "./api.ts";
import { Slider, TintPad } from "./controls.tsx";
import { Act, Files, Option } from "./kit.tsx";
import type { To } from "./References.tsx";

type Numeric = "exposure" | "contrast" | "temperature" | "tint" | "saturation" | "protectSkin" | "strength";
export type ColourPanel = "match" | "light" | "colour";
const TONES = [
  ["Blacks", "The very darkest points. Raise for a faded film look."],
  ["Shadows", "Dark areas that still hold detail."],
  ["Midtones", "Most of the picture, including faces."],
  ["Highlights", "Bright areas such as skies and lit skin."],
  ["Whites", "The very brightest points."],
] as const;

/** The colour controls for one picture. The photo editor and the video editor both use these. */
export function GradeTools({ p, made = p.grades, clip, panel, own, base, to, steps, send, onGrab, onChange, onError }: {
  p: View; made?: Record<string, ClipGrade>; clip: Clip; panel: ColourPanel; own: ClipGrade | null; base: Grade; // base = the colours it has until it gets its own
  to: To; steps?: { upTo: number | null; set: (n: number | null) => void }; // looking at the grade one step at a time
  send: (url: string, body?: unknown) => Promise<boolean>; onGrab: () => void; onChange: (g: ClipGrade | null) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false), grade = own?.grade ?? base, moves = explain(grade), upTo = steps?.upTo ?? null;
  const url = (kind: string, id: string) => `/files/${p.slug}/${kind}/${id}`, from = own?.from ? [...p.looks, ...p.clips].find((c) => c.id === own.from) : undefined;
  const others = p.clips.filter((c) => c.id !== clip.id && made[c.id]);
  const set = (patch: Partial<Grade>) => onChange({ ...own, grade: { ...grade, ...patch } });
  const samples = async (id: string) => samplesToLab(new Uint8Array(await (await request(url("sample", id))).arrayBuffer()));
  const attempt = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); } };
  const match = (id: string) => attempt(async () => {
    const [mine, theirs] = await Promise.all([samples(clip.id), samples(id)]);
    onGrab(); onChange({ grade: { ...matchLook(mine, theirs), strength: 0.8 }, from: id }); // full strength rarely flatters a different scene
  });
  const addLook = (f?: File) => { if (f) attempt(async () => {
    const c: Clip = await (await request(`/api/projects/${p.slug}/files?look=1&name=${encodeURIComponent(f.name)}`, { method: "PUT", body: f })).json();
    await send("/refs", { ...to, add: c.id });
    await match(c.id);
  }); };
  const slider = (key: Numeric, label: string, hint: string, min: number, max: number, track?: string) => (
    <Slider label={label} hint={hint} min={min} max={max} rest={max === 1 && min === 0 ? 0 : NEUTRAL[key]} track={track} value={grade[key]} onStart={onGrab} onChange={(v) => set({ [key]: v })} />
  );
  if (panel === "light") return <>
    {slider("exposure", "Exposure", "Overall brightness, like opening the camera up.", -2, 2)}
    {slider("contrast", "Contrast", "The gap between dark and bright.", -1, 1)}
    <h3>By brightness</h3>
    {TONES.map(([label, hint], i) => <Slider key={label} label={label} hint={hint} min={-0.2} max={0.2} rest={0} value={grade.tone[i]} onStart={onGrab} onChange={(v) => set({ tone: grade.tone.map((t, j) => (j === i ? v : t)) as Grade["tone"] })} />)}
    <p className="dim small">Double-click a slider to reset it.</p>
  </>;
  if (panel === "colour") return <>
    {slider("temperature", "Warmth", "Blue is cool like shade. Orange is warm like sunset.", -1, 1, "linear-gradient(90deg,oklch(.6 .1 250),oklch(.6 0 0),oklch(.7 .12 70))")}
    {slider("tint", "Tint", "Fixes a green or pink cast, often from indoor lights.", -1, 1, "linear-gradient(90deg,oklch(.65 .12 150),oklch(.6 0 0),oklch(.6 .14 340))")}
    {slider("saturation", "Saturation", "How strong the colours are.", 0, 2, "linear-gradient(90deg,oklch(.6 0 20),oklch(.6 .17 20))")}
    {slider("protectSkin", "Protect skin", "Keeps skin closer to its original colour.", 0, 1)}
    <h3>Tint by brightness</h3>
    <div className="tints">{([["shadowTint", "Shadows"], ["midTint", "Midtones"], ["highlightTint", "Highlights"]] as const).map(([k, label]) => <TintPad key={k} label={label} value={grade[k]} onStart={onGrab} onChange={(z) => set({ [k]: z })} />)}</div>
    <p className="dim small">Drag a dot towards a colour. Double-click to clear it.</p>
  </>;
  return <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (!busy) addLook(e.dataTransfer.files[0]); }}>
    {from && <figure><img src={url("thumb", from.id)} alt="" /><figcaption>Matched to {nameOf(from.file)}</figcaption></figure>}
    <Files className="w-full" accept="video/*,image/*,.heic,.mkv" disabled={busy} onFiles={([f]) => addLook(f)}><Plus aria-hidden />{busy ? "Studying the look…" : "Add a picture whose colours you like"}</Files>
    {p.looks.length > 0 && <><h3>Match a reference</h3><ul className="clips">{p.looks.map((c) => <li key={c.id}><button disabled={busy} aria-pressed={own?.from === c.id} aria-label={`Match ${nameOf(c.file)}`} title="Match this look" onClick={() => match(c.id)}><img src={url("thumb", c.id)} alt="" /></button></li>)}</ul></>}
    {others.length > 0 && <><h3>Copy colours you made</h3><ul className="clips">{others.map((c) => <li key={c.id}><button aria-label={`Copy colours from ${nameOf(c.file)}`} title="Copy these colours exactly" onClick={() => { onGrab(); onChange(made[c.id]); }}><img src={url("thumb", c.id)} alt="" /></button></li>)}</ul></>}
    {moves.length > 0 && <>
      {slider("strength", "Strength", "How much of the whole grade to use.", 0, 1)}
      <div className="row steps"><h3>What these colours do</h3>{upTo !== null && <Act size="sm" onClick={() => steps!.set(null)}>Show all</Act>}</div>
      <ol className="moves">{moves.map((m, i) => <li key={m.title}>{steps ? <Option title={m.title} text={m.why} aria-pressed={upTo === i + 1} data-later={upTo !== null && i >= upTo} onClick={() => steps.set(upTo === i + 1 ? null : i + 1)} />
        : <p className="px-2.5 py-1.5"><strong className="block font-medium">{m.title}</strong><span className="dim small">{m.why}</span></p>}</li>)}</ol>
    </>}
    {!moves.length && <p className="dim small">A match works best when both pictures have similar light and subjects.</p>}
  </div>;
}

/** The three sets of colour tools, the same in every editor. */
export const TOOLS: [ColourPanel, string][] = [["match", "Match"], ["light", "Light"], ["colour", "Colour"]];
