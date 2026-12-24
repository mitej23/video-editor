import { DownloadSimple, FilmSlate } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import type { View } from "../../server/projects.ts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Act } from "./kit.tsx";

type Send = (url: string, body?: unknown) => Promise<boolean>;
/** Saves a finished file to the browser's downloads. */
export const download = (slug: string, id: string) => { const a = document.createElement("a"); a.href = `/files/${slug}/finished/${id}?save=1`; a.download = ""; a.click(); };
export const newestOf = (p: View, id: string) => p.finished.filter((m) => m.of === `film:${id}`).toSorted((a, b) => b.n! - a.n!)[0];

// A download that is waiting for its video to be made. Kept for this tab, so leaving the editor or reloading does not lose it.
const KEY = "trip.download", waiting = (slug: string): { slug: string; id: string; n: number } | null => { const w = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); return w?.slug === slug ? w : null; };
/** Downloads the waiting video as soon as it is made. If making it failed or was stopped, nothing is downloaded. */
export function useDownloads(p: View | null) {
  useEffect(() => {
    const w = p && !p.work ? waiting(p.slug) : null; if (!w) return;
    sessionStorage.removeItem(KEY); const m = newestOf(p!, w.id); if (m && m.n! > w.n) download(p!.slug, m.id);
  }, [p]);
}

/** Downloads the video being edited, making it first when the finished file is missing or older than the edit. */
export function DownloadVideo({ p, id, changed, save, send }: { p: View; id: string; changed: boolean; save: () => Promise<void>; send: Send }) {
  const [open, setOpen] = useState(false), [asked, setAsked] = useState(false), top = newestOf(p, id), b = p.built[id], pending = !!p.work && waiting(p.slug)?.id === id;
  const make = async () => { setOpen(false); setAsked(true); await save(); if (await send("/build", { id })) sessionStorage.setItem(KEY, JSON.stringify({ slug: p.slug, id, n: top?.n ?? 0 })); setAsked(false); };
  const face = (text: string) => <><DownloadSimple aria-hidden /><span>{text}</span></>;
  if (asked || pending) return <Act size="sm" variant="secondary" className="download" disabled tip="It downloads by itself when it is ready" aria-live="polite">{face(b && (b.state === "cutting" || b.state === "rendering") ? `${b.state === "cutting" ? "Cutting" : "Rendering"} ${Math.round(b.progress * 100)}%` : "Getting ready…")}</Act>;
  if (top && !changed) return <Act size="sm" variant="secondary" className="download" aria-label="Download" tip="Save the finished video to your Downloads" onClick={() => download(p.slug, top.id)}>{face("Download")}</Act>;
  return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Act size="sm" variant="secondary" className="download" aria-label="Download">{face("Download")}</Act></PopoverTrigger>
    <PopoverContent align="end" className="w-72 gap-0 p-1.5 [&>button]:w-full [&>button]:justify-start"><p className="dim small px-2.5 pt-1.5 pb-2">{top ? `Version ${top.n} does not have your latest changes.` : "This video has not been made yet."} Making it takes a few minutes, and it downloads by itself when ready.</p>
      <Act disabled={!!p.work} onClick={make}><FilmSlate aria-hidden />{top ? `Make version ${top.n! + 1} and download` : "Make and download"}</Act>
      {top && <Act onClick={() => { setOpen(false); download(p.slug, top.id); }}><DownloadSimple aria-hidden />Download version {top.n} as it is</Act>}
      {p.work && <p className="dim small px-2.5 pt-1 pb-1.5">Something else is being worked on. You can make this when it is done.</p>}</PopoverContent></Popover>;
}
