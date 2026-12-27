import { readFileSync } from "node:fs";
import path from "node:path";

const HOME = path.resolve(import.meta.dirname, "..", ".agents", "skills");
/** The know-how in one skill file, without its header. Read each time, so an improved skill works at once, and shared with any coding agent that opens this project. */
export function skill(name: string): string {
  const all = readFileSync(path.join(HOME, name, "SKILL.md"), "utf8"), body = all.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  if (!body || body === all.trim()) throw new Error(`The skill "${name}" is empty or has no header.`);
  return body;
}
