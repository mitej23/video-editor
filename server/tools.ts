import { createHash } from "node:crypto";
import { mkdir, readFile, rename } from "node:fs/promises";
import path from "node:path";
import { exists } from "./footage.ts";
import { UserError, run } from "./run.ts";

const ROOT = path.resolve(import.meta.dirname, ".."), built = new Map<string, Promise<string>>();
/** A small Swift program from `native`, compiled on this Mac the first time it is needed. */
export function tool(name: "person" | "frames" | "voices" | "subject"): Promise<string> {
  if (!built.has(name)) built.set(name, (async () => {
    const src = path.join(ROOT, "native", `${name}.swift`), out = path.join(ROOT, ".cache", `${name}-${createHash("sha1").update(await readFile(src)).digest("hex").slice(0, 10)}`);
    if (await exists(out)) return out;
    await mkdir(path.dirname(out), { recursive: true });
    await run("swiftc", ["-O", src, "-o", `${out}.tmp`]).catch((e) => { if (e.code === "ENOENT") throw new UserError("This needs Apple's command line tools. Run xcode-select --install once."); throw e; });
    await rename(`${out}.tmp`, out);
    return out;
  })().catch((e) => { built.delete(name); throw e; }));
  return built.get(name)!;
}
