import { Sparkle } from "@phosphor-icons/react";
import { useId } from "react";
import type { View } from "../../server/projects.ts";
import { Textarea } from "@/components/ui/textarea";
import { Act } from "./kit.tsx";
import { useDraft } from "./places.ts";
import { References, type To } from "./References.tsx";

type Send = (url: string, body?: unknown) => Promise<boolean>;

/** Telling Claude what you want, with references beside it. Every editor has this. */
export function Ask({ p, title, hint, follow, note, draft, to, ids, about, disabled, send, onAsk }: { p: View; title: string; hint: string; follow: string; note: string; draft: string; to: To; ids: string[]; about: string; disabled?: boolean; send: Send; onAsk: (wish: string) => Promise<boolean> }) {
  const [wish, setWish] = useDraft(`${p.slug}.${draft}`), id = useId(), ready = !!wish.trim() || ids.length > 0;
  const go = async () => { if (!p.work && !disabled && ready && await onAsk(wish.trim())) setWish(""); };
  return <section className="asking">
    <label htmlFor={id}>{title}</label>
    <Textarea id={id} rows={3} maxLength={1000} value={wish} placeholder={hint} onChange={(e) => setWish(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } }} />
    <Act variant="secondary" disabled={!!p.work || disabled || !ready} onClick={go} tip="Sends what you wrote and your references" keys="⌘↵"><Sparkle aria-hidden />{!wish.trim() && ids.length > 0 ? follow : "Ask Claude"}</Act>
    <p className="dim small">{note}</p>
    <h3>Make it like a reel</h3><References p={p} ids={ids} to={to} version={about} send={send} />
  </section>;
}
