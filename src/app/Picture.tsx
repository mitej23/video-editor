import { ArrowClockwise, ArrowCounterClockwise, ArrowLeft, CaretLeft, CaretRight, CornersOut, DownloadSimple, ImageSquare, SquareSplitHorizontal } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { View } from "../../server/projects.ts";
import { explain, upToMove } from "../core/explain.ts";
import { NEUTRAL, toCube, type Grade } from "../core/grade.ts";
import type { Clip, ClipGrade } from "../core/types.ts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nameOf } from "./api.ts";
import { Ask } from "./Ask.tsx";
import { useGradeCanvas } from "./GradeCanvas.tsx";
import { GradeTools, TOOLS, type ColourPanel } from "./GradeTools.tsx";
import { Act, Choice, Flip, Nothing, inControl } from "./kit.tsx";
import { read } from "./places.ts";

type Panel = "ask" | "colour";
type Send = (url: string, body?: unknown) => Promise<boolean>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The photo editor: Ask and Colour, the same two as in the video editor. */
export function Picture({ p, clip, send, onError }: { p: View; clip: Clip | null; send: Send; onError: (m: string) => void }) {
  if (clip?.kind !== "photo") return <Nothing icon={<ImageSquare aria-hidden />} title="That photo is not in this trip any more"><a href={`#/${p.slug}/photos`}>See your photos</a></Nothing>;
  return <Grader key={clip.id} p={p} clip={clip} send={send} onError={onError} />;
}

function Grader({ p, clip, send, onError }: { p: View; clip: Clip; send: Send; onError: (m: string) => void }) {
  const [own, setOwn] = useState<ClipGrade | null>(p.grades[clip.id] ?? null);
  const [history, setHistory] = useState<{ past: (ClipGrade | null)[]; future: (ClipGrade | null)[] }>({ past: [], future: [] });
  const [panel, setPanel] = useState<Panel>(() => (read<{ panel: string }>("trip.picture", { panel: "ask" }).panel === "ask" ? "ask" : "colour")), [tone, setTone] = useState<ColourPanel>("match");
  const [split, setSplit] = useState(0);
  const [upTo, setUpTo] = useState<number | null>(null); // previewing the first n steps
  const [ready, setReady] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const url = (kind: string, id: string) => `/files/${p.slug}/${kind}/${id}`;

  const grade = own?.grade ?? p.tripLook ?? NEUTRAL;
  const moves = useMemo(() => explain(grade), [grade]);
  const shown = useMemo(() => (upTo === null ? grade : upToMove(grade, moves, upTo)), [grade, moves, upTo]);
  const { canvas, draw } = useGradeCanvas(shown, split);
  useEffect(() => { localStorage.setItem("trip.picture", JSON.stringify({ panel })); }, [panel]);

  // Saves shortly after the last change, and at once when leaving the clip.
  const unsaved = useRef<{ value: ClipGrade | null } | null>(null);
  const flush = useRef(() => {});
  flush.current = () => { const u = unsaved.current; unsaved.current = null; if (u) send("/grade", { id: clip.id, grade: u.value?.grade ?? null, from: u.value?.from }); };
  const put = (value: ClipGrade | null) => { setOwn(value); unsaved.current = { value }; };
  useEffect(() => { const t = setTimeout(() => flush.current(), 350); return () => clearTimeout(t); }, [own]);
  useEffect(() => { const go = () => flush.current(); addEventListener("pagehide", go); return () => { removeEventListener("pagehide", go); go(); }; }, []);

  // Colours that arrive from elsewhere, such as from Claude, can be undone like any other change.
  const theirs = JSON.stringify(p.grades[clip.id] ?? null), known = useRef(theirs);
  useEffect(() => { if (known.current === theirs) return; known.current = theirs; if (unsaved.current || theirs === JSON.stringify(own)) return; setHistory((h) => ({ past: [...h.past.slice(-49), own], future: [] })); setOwn(JSON.parse(theirs)); setUpTo(null); }, [theirs]);

  const remember = () => { setUpTo(null); setHistory((h) => ({ past: [...h.past.slice(-49), own], future: [] })); };
  const undo = () => { if (history.past.length) { put(history.past.at(-1)!); setUpTo(null); setHistory({ past: history.past.slice(0, -1), future: [own, ...history.future] }); } };
  const redo = () => { if (history.future.length) { put(history.future[0]); setUpTo(null); setHistory({ past: [...history.past, own], future: history.future.slice(1) }); } };

  const saveLut = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCube(grade, nameOf(clip.file))], { type: "text/plain" })); a.download = "look.cube"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (inControl(e)) return;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
          };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const scale = Math.min(1, 1920 / Math.max(clip.width, clip.height)), w = Math.round(clip.width * scale), h = Math.round(clip.height * scale);
  const saved = p.finished.filter((m) => m.of === clip.id).toSorted((a, b) => b.n! - a.n!), version = (saved[0]?.n ?? 0) + 1;
  const all = p.clips.filter((c) => c.kind === "photo"), at = all.indexOf(clip), made = p.finished.find((m) => m.of === clip.id && m.grade && same(m.grade, grade));
  const changed = !same(grade, NEUTRAL);

  return (
    <div className="grader">
      <div className="viewer">
        <div className="titlebar"><Act asChild size="sm"><a href={`#/${p.slug}/photos`}><ArrowLeft aria-hidden />Photos</a></Act><strong>{nameOf(clip.file)}</strong>
          {all.length > 1 && <div className="viewzoom"><Act asChild label="Previous photo" size="icon-sm"><a href={`#/${p.slug}/photo/${all.at(at - 1)!.id}`}><CaretLeft /></a></Act><span className="dim small tabular-nums">{at + 1} of {all.length}</span><Act asChild label="Next photo" size="icon-sm"><a href={`#/${p.slug}/photo/${all[(at + 1) % all.length].id}`}><CaretRight /></a></Act></div>}</div>
        <div className="view" style={{ "--ratio": clip.width / clip.height } as CSSProperties}>
          <div className="stage" ref={stage}>
            <img src={url("proxy", clip.id)} alt="" onLoad={(e) => { draw(e.currentTarget); setReady(true); }} onError={() => onError("This photo could not be prepared. Check that the file still opens in Finder.")} />
            <canvas ref={canvas} width={w} height={h} aria-label={nameOf(clip.file)} role="img" />
            {!ready && <p className="wait" role="status">Preparing the picture…</p>}
            {split > 0 && <div className="wipe" role="slider" tabIndex={0} aria-label="Before and after divider" aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(split * 100)} style={{ left: `${split * 100}%` }}
              onPointerDown={(e) => { if (e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (!e.isPrimary || !e.buttons || !stage.current) return; const r = stage.current.getBoundingClientRect(); setSplit(Math.min(0.98, Math.max(0.02, (e.clientX - r.left) / r.width))); }}
              onKeyDown={(e) => { const d = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); setSplit(Math.min(0.98, Math.max(0.02, split + d))); } }}><b>Before</b><b>After</b></div>}
          </div>
        </div>
        <footer><div className="transport"><div><Act label="Undo" keys="⌘Z" onClick={undo} disabled={!history.past.length}><ArrowCounterClockwise /></Act>
          <Act label="Redo" keys="⇧⌘Z" onClick={redo} disabled={!history.future.length}><ArrowClockwise /></Act></div>
          <div><Flip on={split > 0} onChange={(on) => setSplit(on ? 0.5 : 0)} tip="See before and after side by side"><SquareSplitHorizontal aria-hidden />Compare</Flip>
            <Act label="Full screen" onClick={() => stage.current?.requestFullscreen()}><CornersOut /></Act></div></div></footer>
      </div>

      <div className="inspector">
        <Tabs value={panel} onValueChange={(x) => setPanel(x as Panel)} className="panels"><TabsList className="mx-4 mt-3.5 w-auto shrink-0" aria-label="What to edit">{([["ask", "Ask"], ["colour", "Colour"]] as const).map(([id, label]) => <TabsTrigger key={id} value={id}>{label}</TabsTrigger>)}</TabsList>
        <TabsContent value={panel} className="scroll">
          {panel === "ask" ? <Ask p={p} title={"How should this photo look?"} hint="Warm, like the last hour before sunset" follow="Follow the references" draft={`picture.${clip.id}`} to={{ photo: clip.id }} ids={p.refs[`photo:${clip.id}`] ?? []} about="this photo" send={send}
            note="Claude looks at a small copy and sets the colours. Undo brings the old ones back, and you can fine-tune the result under Colour." onAsk={(wish) => { flush.current(); return send("/askcolour", { ids: [clip.id], wish }); }} />
            : <><Choice className="w-full" label="Colour tools" value={tone} options={TOOLS} onChange={setTone} />
              <div className="mt-4"><GradeTools p={p} clip={clip} panel={tone} own={own} base={p.tripLook ?? NEUTRAL} to={{ photo: clip.id }} steps={{ upTo, set: setUpTo }} send={send} onGrab={remember} onChange={put} onError={onError} /></div></>}
        </TabsContent></Tabs>

        <div className="apply">
          <p className="dim small">{made ? `Saved as version ${made.n}.` : own ? "Changes are kept as you go. Save to get a full-size copy." : p.tripLook ? "Using the look for the whole trip." : "As you took it."}{saved.length > 0 && <> <a className="underline" href={`#/${p.slug}/watch/${(made ?? saved[0]).id}`}>{saved.length > 1 ? `Compare ${saved.length} versions` : "Compare with the original"}</a></>}</p>
          {changed && !(p.tripLook && same(p.tripLook, grade)) && <Act variant="secondary" onClick={() => { flush.current(); send("/triplook", { grade }); }}>Use on the whole trip</Act>}
          {p.tripLook && same(p.tripLook, grade) && <Act variant="secondary" onClick={() => { remember(); if (!own) put(null); send("/triplook", { grade: null }); }}>Stop using on the whole trip</Act>}
          <div className="row">
            <Act variant="default" onClick={async () => { flush.current(); await send("/saveclips", { ids: [clip.id] }); }} disabled={!changed || !!p.work || !!made} tip="Saves a full-size copy. Your original and earlier versions are kept."><DownloadSimple aria-hidden />{version > 1 ? `Save version ${version}` : "Save photo"}</Act>
            <Act onClick={saveLut} disabled={!changed} tip="A LUT file that other editors can load">.cube</Act>
            <Act onClick={() => { remember(); put(null); }} disabled={!own}>Reset</Act>
          </div>
        </div>
      </div>
    </div>
  );
}
