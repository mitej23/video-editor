import type { View } from "../../server/projects.ts";
import { useMyRecipes } from "./MyRecipes.tsx";
import { RecipeView, Shelf, readyFor, startWith } from "./Recipes.tsx";
import { ReelShelf, ReelView } from "./Reels.tsx";

/** What a video could look like: reels to copy, and recipes that are ready to use. */
export function Ideas({ p, id, send, onError }: { p: View; id: string; send: (url: string, body?: unknown) => Promise<boolean>; onError: (m: string) => void }) {
  const mine = useMyRecipes(onError), back = () => { location.hash = `/${p.slug}/ideas`; }, reel = p.looks.find((c) => c.id === id), one = [...mine.all, ...readyFor(p.name)].find((r) => r.id === id);
  if (reel) return <ReelView p={p} c={reel} send={send} onBack={back} />;
  if (one) return <RecipeView key={one.id} p={p} r={one} onBack={back} onUse={(r, parts) => startWith(p, r, parts, send, onError)} />;
  return <div className="ideas"><h2>What could your video look like?</h2><p className="lead dim">Copy a reel you love, or start from a recipe. Point at one to see it move with your own pictures.</p>
    <ReelShelf p={p} send={send} /><Shelf p={p} mine={mine} onOpen={(r) => { location.hash = `/${p.slug}/ideas/${r.id}`; }} /></div>;
}
