import { ArrowUUpLeft, ClockCounterClockwise } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import type { Kept } from "../../server/backup.ts";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api, request } from "./api.ts";
import { Act, Confirm } from "./kit.tsx";

const when = (t: number) => { const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000); return `${days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`; };

/** Earlier states of this trip, kept by themselves. */
export function Backups({ slug, busy, onError }: { slug: string; busy: boolean; onError: (m: string) => void }) {
  const [open, setOpen] = useState(false), [all, setAll] = useState<Kept[] | null>(null), [pick, setPick] = useState<Kept | null>(null);
  useEffect(() => { if (open) api<Kept[]>(`/${slug}/backups`).then(setAll, (e) => { setOpen(false); onError(e.message); }); }, [open]);
  const go = async (k: Kept) => { setPick(null); try { await api(`/${slug}/restore`, { time: k.time }); location.reload(); } catch (e) { onError((e as Error).message); } };
  return <><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><Act label="Earlier saves of this trip" className="ml-auto"><ClockCounterClockwise /></Act></PopoverTrigger>
    <PopoverContent align="end" className="w-80 gap-0 p-1.5"><p className="dim small px-2.5 pt-1.5 pb-2">Kept for you as you work, with copies of your files. Going back can be undone the same way.</p>
      <div className="max-h-80 overflow-y-auto">{all?.length === 0 && <p className="small px-2.5 pb-2">Nothing yet. The first one is kept with your next change.</p>}
        {all?.map((k) => <Act key={k.time} className="h-auto w-full justify-between py-1.5" disabled={busy} onClick={() => { setOpen(false); setPick(k); }}><span className="text-foreground">{when(k.time)}</span><span className="small">{k.videos ? `${k.videos} ${k.videos === 1 ? "video" : "videos"}, ${k.shots} shots` : "No videos"}</span></Act>)}</div></PopoverContent></Popover>
    <Confirm open={!!pick} title={pick ? `Go back to ${when(pick.time)}?` : ""} yes="Go back" text="Your videos, colours and plan return to how they were then, and files deleted since come back. How things are now is kept first, so you can return to it. Newer finished videos stay." onYes={() => { if (pick) go(pick); }} onClose={() => setPick(null)} /></>;
}

/** Trips whose folder has gone, which can be brought back whole. */
export function Lost({ onBack }: { onBack: () => void }) {
  const [all, setAll] = useState<{ slug: string; name: string }[]>([]), [note, setNote] = useState("");
  const load = () => request("/api/lost").then((r) => r.json()).then(setAll, () => {}); useEffect(() => { load(); }, []);
  if (!all.length) return null;
  const back = async (slug: string) => { setNote("Bringing it back…"); try { await request(`/api/lost/${slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); setNote(""); load(); onBack(); } catch (e) { setNote((e as Error).message); } };
  return <section className="lost"><h3>No longer in your trips folder</h3><p className="dim small">There is a backup, with the footage and finished videos.</p><ul>{all.map((t) => <li key={t.slug} className="row"><span>{t.name}</span><Act size="sm" variant="secondary" disabled={note === "Bringing it back…"} onClick={() => back(t.slug)}><ArrowUUpLeft aria-hidden />Bring back</Act></li>)}</ul>{note && <p className="small" role="status">{note}</p>}</section>;
}
