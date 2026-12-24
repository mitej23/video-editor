import { ArrowSquareOut, LinkSimple, Plus, X } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import type { View } from "../../server/projects.ts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import type { Clip } from "../core/types.ts";
import { nameOf, request } from "./api.ts";
import { Act, Files, Menu } from "./kit.tsx";

/** What the references belong to: a film's next version, a finished one, a picture, something not started yet, or the plan for a trip. */
export type To = { film: string } | { made: string } | { photo: string } | { other: "new" | "photos" | "plan" };
type Send = (url: string, body?: unknown) => Promise<boolean>;

/** The reels, videos and pictures something is modelled on. */
export function References({ p, ids, to, version, send }: { p: View; ids: string[]; to: To; version: string; send: Send }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const mine = ids.flatMap((id) => p.looks.find((c) => c.id === id) ?? []), others = p.looks.filter((c) => !ids.includes(c.id));
  const attempt = async (what: string, work: () => Promise<void>) => { setError(""); setBusy(what); try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); } };
  const post = async (name: string, body: object) => { await request(`/api/projects/${p.slug}/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...to, ...body }) }); await send(""); };
  const byLink = (e: FormEvent) => { e.preventDefault(); if (link.trim() && !busy) attempt("Fetching the video…", async () => { await post("reflink", { link }); setLink(""); }); };
  const byFile = (files: File[]) => attempt("", async () => {
    for (const [i, f] of files.entries()) {
      setBusy(files.length > 1 ? `Adding ${i + 1} of ${files.length}…` : "Adding…");
      const c: Clip = await (await request(`/api/projects/${p.slug}/files?look=1&name=${encodeURIComponent(f.name)}`, { method: "PUT", body: f })).json();
      await post("refs", { add: c.id });
    }
  });
  return <div className="refs">
    <p className="dim small">{mine.length ? `What ${version} is modelled on.` : `Add a reel, video or picture you like, to model ${version} on.`} References are only looked at, never used in your work.</p>
    <form onSubmit={byLink}><Input aria-label="Link to a reel or video" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a reel or video link" autoComplete="off" disabled={!!busy} /><Act type="submit" label="Add this link" variant="secondary" disabled={!!busy || !link.trim()}><LinkSimple /></Act></form>
    <div className="flex flex-wrap gap-2"><Files multiple accept="video/*,image/*,.heic,.mkv" disabled={!!busy} onFiles={byFile}><Plus aria-hidden />Add files</Files>
      {others.length > 0 && <Menu value="" label="Use one already in this project" disabled={!!busy} options={[["", "Use an earlier one"], ...others.map((c) => [c.id, nameOf(c.file)] as const)]} onChange={(id) => { if (id) attempt("Adding…", () => post("refs", { add: id })); }} />}</div>
    {busy && <p className="dim small" role="status">{busy}</p>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {mine.length > 0 && <ul>{mine.map((c) => { const s = p.sources[c.id]; return <li key={c.id}>
      {c.kind === "video" ? <video src={`/files/${p.slug}/proxy/${c.id}`} poster={`/files/${p.slug}/thumb/${c.id}`} controls loop playsInline preload="none" style={{ aspectRatio: c.width / c.height }} aria-label={nameOf(c.file)} /> : <img src={`/files/${p.slug}/proxy/${c.id}`} alt={nameOf(c.file)} />}
      <div><span title={nameOf(c.file)}>{s?.by || nameOf(c.file)}</span>{s && <Act asChild size="icon-sm" label="Open the original"><a href={s.link} target="_blank" rel="noreferrer"><ArrowSquareOut /></a></Act>}
        <Act size="icon-sm" label={`Remove from ${version}`} disabled={!!busy} onClick={() => attempt("", () => post("refs", { remove: c.id }))}><X /></Act></div></li>; })}</ul>}
  </div>;
}
