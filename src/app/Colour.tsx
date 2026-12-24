import { ArrowClockwise, ArrowCounterClockwise, CornersOut, DownloadSimple, Palette, Plus, SquareSplitHorizontal } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import type { View } from "../../server/projects.ts";
import { explain, upToMove } from "../core/explain.ts";
import { NEUTRAL, toCube, type Grade } from "../core/grade.ts";
import { matchLook, samplesToLab } from "../core/match.ts";
import type { Clip, ClipGrade } from "../core/types.ts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nameOf, request } from "./api.ts";
import { Slider, TintPad } from "./controls.tsx";
import { useGradeCanvas } from "./GradeCanvas.tsx";
import { Act, Files, Flip, Nothing, Option, inControl } from "./kit.tsx";
import { Timeline } from "./Timeline.tsx";

type Numeric = "exposure" | "contrast" | "temperature" | "tint" | "saturation" | "protectSkin" | "strength";
type Panel = "match" | "light" | "colour";
type Send = (url: string, body?: unknown) => Promise<boolean>;
const TONES = [
  ["Blacks", "The very darkest points. Raise for a faded film look."],
  ["Shadows", "Dark areas that still hold detail."],
  ["Midtones", "Most of the picture, including faces."],
  ["Highlights", "Bright areas such as skies and lit skin."],
  ["Whites", "The very brightest points."],
] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function Colour({ p, clip, send, onError }: { p: View; clip: Clip | null; send: Send; onError: (m: string) => void }) {
  if (!clip) return <Nothing icon={<Palette aria-hidden />} title="Choose a clip to colour">Pick one from your footage. The colours you set here are used when your videos are made.</Nothing>;
  return <Grader key={clip.id} p={p} clip={clip} send={send} onError={onError} />;
}

function Grader({ p, clip, send, onError }: { p: View; clip: Clip; send: Send; onError: (m: string) => void }) {
  const [own, setOwn] = useState<ClipGrade | null>(p.grades[clip.id] ?? null);
  const [history, setHistory] = useState<{ past: (ClipGrade | null)[]; future: (ClipGrade | null)[] }>({ past: [], future: [] });
  const [panel, setPanel] = useState<Panel>("match");
  const [split, setSplit] = useState(0);
  const [upTo, setUpTo] = useState<number | null>(null); // previewing the first n steps
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const url = (kind: string, id: string) => `/files/${p.slug}/${kind}/${id}`;

  const grade = own?.grade ?? p.tripLook ?? NEUTRAL;
  const moves = useMemo(() => explain(grade), [grade]);
  const shown = useMemo(() => (upTo === null ? grade : upToMove(grade, moves, upTo)), [grade, moves, upTo]);
  const { canvas, draw } = useGradeCanvas(shown, split);
  const from = own?.from ? [...p.looks, ...p.clips].find((c) => c.id === own.from) : undefined;

  // Saves shortly after the last change, and at once when leaving the clip.
  const unsaved = useRef<{ value: ClipGrade | null } | null>(null);
  const flush = useRef(() => {});
  flush.current = () => { const u = unsaved.current; unsaved.current = null; if (u) send("/grade", { id: clip.id, grade: u.value?.grade ?? null, from: u.value?.from }); };
  const put = (value: ClipGrade | null) => { setOwn(value); unsaved.current = { value }; };
  useEffect(() => { const t = setTimeout(() => flush.current(), 350); return () => clearTimeout(t); }, [own]);
  useEffect(() => { const go = () => flush.current(); addEventListener("pagehide", go); return () => { removeEventListener("pagehide", go); go(); }; }, []);

  const remember = () => { setUpTo(null); setHistory((h) => ({ past: [...h.past.slice(-49), own], future: [] })); };
  const set = (patch: Partial<Grade>) => put({ ...own, grade: { ...grade, ...patch } });
  const undo = () => { if (history.past.length) { put(history.past.at(-1)!); setUpTo(null); setHistory({ past: history.past.slice(0, -1), future: [own, ...history.future] }); } };
  const redo = () => { if (history.future.length) { put(history.future[0]); setUpTo(null); setHistory({ past: [...history.past, own], future: history.future.slice(1) }); } };

  // Every new video frame is graded as it is shown.
  useEffect(() => {
    if (!video) return;
    let handle = 0;
    const next = () => { draw(video); setReady(true); handle = video.requestVideoFrameCallback(next); };
    handle = video.requestVideoFrameCallback(next);
    const first = () => { draw(video); setReady(true); };
    // Frame callbacks can be skipped after a seek while paused, which would leave an old frame on screen.
    video.addEventListener("loadeddata", first);
    video.addEventListener("seeked", first);
    if (video.readyState >= 2) first();
    return () => { video.cancelVideoFrameCallback(handle); video.removeEventListener("loadeddata", first); video.removeEventListener("seeked", first); };
  }, [video, draw]);

  const samples = async (id: string) => samplesToLab(new Uint8Array(await (await request(url("sample", id))).arrayBuffer()));
  const attempt = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); } };
  const match = (id: string) => attempt(async () => {
    const [mine, theirs] = await Promise.all([samples(clip.id), samples(id)]);
    const g = matchLook(mine, theirs);
    remember(); put({ grade: { ...g, strength: 0.8 }, from: id }); // full strength rarely flatters a different scene
  });
  const addLook = (f?: File) => { if (f) attempt(async () => {
    const c: Clip = await (await request(`/api/projects/${p.slug}/files?look=1&name=${encodeURIComponent(f.name)}`, { method: "PUT", body: f })).json();
    await send("");
    await match(c.id);
  }); };
  const saveLut = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCube(grade, nameOf(clip.file))], { type: "text/plain" })); a.download = "look.cube"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, mod = e.metaKey || e.ctrlKey;
      if (inControl(e)) return;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod || !video) return;
      else if (e.key === " " && !el.closest("button, a")) { e.preventDefault(); if (video.paused) video.play(); else video.pause(); }
      else if (/^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); video.pause(); video.currentTime = Math.min(clip.seconds - 0.02, Math.max(0, video.currentTime + (e.key === "ArrowLeft" ? -1 : 1) / 30)); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const slider = (key: Numeric, label: string, hint: string, min: number, max: number, track?: string) => (
    <Slider label={label} hint={hint} min={min} max={max} rest={max === 1 && min === 0 ? 0 : NEUTRAL[key]} track={track} value={grade[key]} onStart={remember} onChange={(v) => set({ [key]: v })} />
  );
  const scale = Math.min(1, 1920 / Math.max(clip.width, clip.height)), w = Math.round(clip.width * scale), h = Math.round(clip.height * scale);
  const version = Math.max(0, ...p.finished.filter((m) => m.of === clip.id).map((m) => m.n!)) + 1;
  const others = p.clips.filter((c) => c.id !== clip.id && p.grades[c.id]), changed = !same(grade, NEUTRAL);

  return (
    <div className="grader">
      <div className="viewer">
        <div className="view" style={{ "--ratio": clip.width / clip.height } as CSSProperties}>
          <div className="stage" ref={stage}>
            {clip.kind === "video" ? <video ref={setVideo} src={url("proxy", clip.id)} loop playsInline preload="auto" onError={() => onError("This clip could not be prepared. Check that the file still opens in Finder.")} />
              : <img src={url("proxy", clip.id)} alt="" onLoad={(e) => { draw(e.currentTarget); setReady(true); }} />}
            <canvas ref={canvas} width={w} height={h} aria-label={nameOf(clip.file)} role="img" />
            {!ready && <p className="wait" role="status">Preparing the clip…</p>}
            {split > 0 && <div className="wipe" role="slider" tabIndex={0} aria-label="Before and after divider" aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(split * 100)} style={{ left: `${split * 100}%` }}
              onPointerDown={(e) => { if (e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (!e.isPrimary || !e.buttons || !stage.current) return; const r = stage.current.getBoundingClientRect(); setSplit(Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width))); }}
              onKeyDown={(e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setSplit(Math.min(0.98, Math.max(0.02, split + d))); } }}><b>Before</b><b>After</b></div>}
          </div>
        </div>
        <Timeline clip={clip} strip={url("strip", clip.id)} video={ready ? video : null}
          left={<><Act label="Undo" keys="⌘Z" onClick={undo} disabled={!history.past.length}><ArrowCounterClockwise /></Act>
            <Act label="Redo" keys="⇧⌘Z" onClick={redo} disabled={!history.future.length}><ArrowClockwise /></Act></>}
          right={<><Flip on={split > 0} onChange={(on) => setSplit(on ? 0.5 : 0)} tip="See before and after side by side"><SquareSplitHorizontal aria-hidden />Compare</Flip>
            <Act label="Full screen" onClick={() => stage.current?.requestFullscreen()}><CornersOut /></Act></>} />
      </div>

      <div className="inspector" onDragOver={(e: DragEvent) => e.preventDefault()} onDrop={(e: DragEvent) => { e.preventDefault(); e.stopPropagation(); if (!busy) addLook(e.dataTransfer.files[0]); }}>
        <Tabs value={panel} onValueChange={(x) => setPanel(x as Panel)} className="panels"><TabsList className="mx-4 mt-3.5 w-auto shrink-0" aria-label="Colour tools">{([["match", "Match"], ["light", "Light"], ["colour", "Colour"]] as const).map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}</TabsList>

        <TabsContent value={panel} className="scroll">
          {panel === "match" && <>
            {from && <figure><img src={url("thumb", from.id)} alt="" /><figcaption>Matched to {nameOf(from.file)}</figcaption></figure>}
            <Files className="w-full" accept="video/*,image/*,.heic,.mkv" disabled={busy} onFiles={([f]) => addLook(f)}><Plus aria-hidden />{busy ? "Studying the look…" : "Add a picture whose colours you like"}</Files>
            {p.looks.length > 0 && <><h3>Your references</h3><ul className="clips">{p.looks.map((c) => <li key={c.id}><button disabled={busy} aria-pressed={own?.from === c.id} aria-label={`Match ${nameOf(c.file)}`} title="Match this look" onClick={() => match(c.id)}><img src={url("thumb", c.id)} alt="" /></button></li>)}</ul></>}
            {others.length > 0 && <><h3>Copy from a clip you coloured</h3><ul className="clips">{others.map((c) => <li key={c.id}><button aria-label={`Copy colours from ${nameOf(c.file)}`} title="Copy these colours exactly" onClick={() => { remember(); put(p.grades[c.id]); }}><img src={url("thumb", c.id)} alt="" /></button></li>)}</ul></>}
            {moves.length > 0 && <>
              {slider("strength", "Strength", "How much of the whole grade to use.", 0, 1)}
              <div className="row steps"><h3>What this grade does</h3>{upTo !== null && <Act size="sm" onClick={() => setUpTo(null)}>Show all</Act>}</div>
              <ol className="moves">{moves.map((m, i) => <li key={m.title}><Option title={m.title} text={m.why} aria-pressed={upTo === i + 1} data-later={upTo !== null && i >= upTo} onClick={() => setUpTo(upTo === i + 1 ? null : i + 1)} /></li>)}</ol>
            </>}
            {!moves.length && <p className="dim small">A match works best when both pictures have similar light and subjects.</p>}
          </>}
          {panel === "light" && <>
            {slider("exposure", "Exposure", "Overall brightness, like opening the camera up.", -2, 2)}
            {slider("contrast", "Contrast", "The gap between dark and bright.", -1, 1)}
            <h3>By brightness</h3>
            {TONES.map(([label, hint], i) => <Slider key={label} label={label} hint={hint} min={-0.2} max={0.2} rest={0} value={grade.tone[i]} onStart={remember} onChange={(v) => set({ tone: grade.tone.map((t, j) => (j === i ? v : t)) as Grade["tone"] })} />)}
            <p className="dim small">Double-click a slider to reset it.</p>
          </>}
          {panel === "colour" && <>
            {slider("temperature", "Warmth", "Blue is cool like shade. Orange is warm like sunset.", -1, 1, "linear-gradient(90deg,oklch(.6 .1 250),oklch(.6 0 0),oklch(.7 .12 70))")}
            {slider("tint", "Tint", "Fixes a green or pink cast, often from indoor lights.", -1, 1, "linear-gradient(90deg,oklch(.65 .12 150),oklch(.6 0 0),oklch(.6 .14 340))")}
            {slider("saturation", "Saturation", "How strong the colours are.", 0, 2, "linear-gradient(90deg,oklch(.6 0 20),oklch(.6 .17 20))")}
            {slider("protectSkin", "Protect skin", "Keeps skin closer to its original colour.", 0, 1)}
            <h3>Tint by brightness</h3>
            <div className="tints">{([["shadowTint", "Shadows"], ["midTint", "Midtones"], ["highlightTint", "Highlights"]] as const).map(([k, label]) => <TintPad key={k} label={label} value={grade[k]} onStart={remember} onChange={(z) => set({ [k]: z })} />)}</div>
            <p className="dim small">Drag a dot towards a colour. Double-click to clear it.</p>
          </>}
        </TabsContent></Tabs>

        <div className="apply">
          <p className="dim small">{own ? "This clip has its own colours. Your videos will use them." : p.tripLook ? "Using the look for the whole trip. Any change here affects only this clip." : "Not coloured yet. Your videos will use the look Claude picks."}</p>
          {changed && !(p.tripLook && same(p.tripLook, grade)) && <Act variant="secondary" onClick={() => { flush.current(); send("/triplook", { grade }); }}>Use on the whole trip</Act>}
          {p.tripLook && same(p.tripLook, grade) && <Act variant="secondary" onClick={() => { remember(); if (!own) put(null); send("/triplook", { grade: null }); }}>Stop using on the whole trip</Act>}
          <div className="row">
            <Act onClick={async () => { flush.current(); await send("/saveclip", { id: clip.id }); }} disabled={!changed || !!p.work} tip="Saves a full-size copy of just this clip. Earlier versions are kept."><DownloadSimple aria-hidden />{version > 1 ? `Save version ${version}` : "Save clip"}</Act>
            <Act onClick={saveLut} disabled={!changed} tip="A LUT file that other editors can load">.cube</Act>
            <Act onClick={() => { remember(); put(null); }} disabled={!own}>Reset</Act>
          </div>
        </div>
      </div>
    </div>
  );
}
