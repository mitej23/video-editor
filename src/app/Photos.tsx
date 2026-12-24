import { ArrowCounterClockwise, Check, DownloadSimple, FolderOpen, ImageSquare, Plus } from "@phosphor-icons/react";
import { useState } from "react";
import type { View } from "../../server/projects.ts";
import type { ClipGrade } from "../core/types.ts";
import { nameOf } from "./api.ts";
import { Ask } from "./Ask.tsx";
import { library } from "./Watch.tsx";
import { Act, Files } from "./kit.tsx";

const chosen = new Map<string, Set<string>>(), undone = new Map<string, Record<string, ClipGrade | null>>(); // kept while the app is open, so coming back finds them
/** Changes whenever a picture's colours do, so the browser fetches it again. */
const mark = (p: View, id: string) => { let n = 7; for (const ch of JSON.stringify(p.grades[id]?.grade ?? p.tripLook)) n = (Math.imul(n, 31) + ch.charCodeAt(0)) | 0; return (n >>> 0).toString(36); };

/** Every photo of the trip: open one to edit it, or colour many together. */
export function Photos({ p, send, onAdd, adding }: { p: View; send: (url: string, body?: unknown) => Promise<boolean>; onAdd: (f: File[]) => void; adding: boolean }) {
  const all = p.clips.filter((c) => c.kind === "photo"), [picked, setPicked] = useState(() => chosen.get(p.slug) ?? new Set<string>()), [, redraw] = useState(0);
  const pick = (next: Set<string>) => { chosen.set(p.slug, next); setPicked(next); };
  const some = all.filter((c) => picked.has(c.id)), which = some.length ? some : all, ids = which.map((c) => c.id), graded = which.filter((c) => p.grades[c.id] || p.tripLook), before = undone.get(p.slug);
  const those = some.length ? `${some.length} chosen photo${some.length === 1 ? "" : "s"}` : all.length === 1 ? "this photo" : `all ${all.length} photos`;
  const loose = library(p).photos, saved = new Set(p.finished.filter((m) => m.kind === "photo").map((m) => m.of));
  if (!all.length && !loose.length) return <section className="first"><h2>Edit your photos too</h2><p className="dim">Add photos from this trip, then set their light and colours one at a time or all together. Your originals are never changed.</p>
    <div className="row wrap"><Files variant="default" multiple accept="image/*,.heic" disabled={!!p.work || adding} onFiles={onAdd}><Plus aria-hidden />{adding ? "Adding…" : "Add photos"}</Files><Act onClick={() => send("/reveal")} tip="Quickest for a whole trip"><FolderOpen aria-hidden />Open the folder</Act></div></section>;
  const keep = () => { undone.set(p.slug, Object.fromEntries(ids.map((id) => [id, p.grades[id] ?? null]))); redraw((n) => n + 1); };
  const source = some.length === 1 && p.grades[some[0].id];
  return <div className="photopage">
    <section><div className="row pagehead"><h2>Photos</h2>
      {some.length > 0 ? <Act onClick={() => pick(new Set())}>Clear {some.length} chosen</Act> : all.length > 1 && <Act onClick={() => pick(new Set(all.map((c) => c.id)))}>Choose all</Act>}
      <Files multiple accept="image/*,.heic" disabled={!!p.work || adding} onFiles={onAdd}><Plus aria-hidden />{adding ? "Adding…" : "Add photos"}</Files></div>
      <ul className="photos">{all.map((c) => { const on = picked.has(c.id), name = nameOf(c.file); return <li key={c.id} data-on={on} style={{ flexGrow: c.width / c.height, flexBasis: `${(c.width / c.height) * 190}px`, aspectRatio: c.width / c.height, maxWidth: `${(c.width / c.height) * 320}px` }}>
        <a href={`#/${p.slug}/photo/${c.id}`} aria-label={`Edit ${name}`} title={p.notes[c.id]?.what ?? name}><img src={p.grades[c.id] || p.tripLook ? `/files/${p.slug}/look/${c.id}?c=${mark(p, c.id)}` : `/files/${p.slug}/proxy/${c.id}`} alt="" loading="lazy" />{saved.has(c.id) && <small>Saved</small>}</a>
        <button type="button" role="checkbox" aria-checked={on} aria-label={`Choose ${name}`} onClick={() => { const next = new Set(picked); if (!next.delete(c.id)) next.add(c.id); pick(next); }}><Check weight="bold" aria-hidden /></button></li>; })}</ul>
      {loose.length > 0 && <div className="removed"><h3>Saved, original no longer in the trip</h3><ul className="photos">{loose.map((s) => { const m = s.items[0], r = m.width / m.height; return <li key={s.key} style={{ flexBasis: `${r * 150}px`, aspectRatio: r }}><a href={`#/${p.slug}/watch/${m.id}`} aria-label={`See ${s.name}`}><img src={`/files/${p.slug}/poster/${m.id}`} alt="" loading="lazy" /></a></li>; })}</ul></div>}</section>
    <aside className="together">
      <Ask p={p} title={`Colour ${those}`} hint="Bright and airy, soft greens, natural skin" follow="Follow the references" draft="photos" to={{ other: "photos" }} ids={p.refs.photos ?? []} about="these photos" send={send}
        note="Claude looks at each one and sets its colours, so they look like one set. Open a photo to fine-tune it." onAsk={async (wish) => { keep(); return send("/askcolour", { ids, wish }); }} />
      <div className="apply">
        {before && <Act disabled={!!p.work} onClick={async () => { if (await send("/grades", { grades: before })) { undone.delete(p.slug); redraw((n) => n + 1); } }}><ArrowCounterClockwise aria-hidden />Undo the last change to {Object.keys(before).length === 1 ? "1 photo" : `${Object.keys(before).length} photos`}</Act>}
        {source && all.length > 1 && <Act variant="secondary" disabled={!!p.work} onClick={async () => { undone.set(p.slug, Object.fromEntries(all.map((c) => [c.id, p.grades[c.id] ?? null]))); await send("/grades", { grades: Object.fromEntries(all.map((c) => [c.id, source])) }); }}>Copy its colours to every photo</Act>}
        <Act variant="default" size="lg" disabled={!!p.work || !graded.length} tip="Saves full-size copies. Your originals are never changed." onClick={() => send("/saveclips", { ids: graded.map((c) => c.id) })}><DownloadSimple aria-hidden />{graded.length ? `Save ${graded.length === 1 ? "1 photo" : `${graded.length} photos`}` : "Nothing coloured yet"}</Act>
      </div>
    </aside>
  </div>;
}
