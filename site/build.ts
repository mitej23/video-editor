// Builds the website into site/dist: plain pages that can be hosted anywhere, also under a sub-folder.
//   npm run site            build, then show it at http://localhost:4900
//   npm run site -- --only  build and stop
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { pages, shell } from "./pages.ts";

const HERE = import.meta.dirname, OUT = path.join(HERE, "dist"), FONTS = path.join(HERE, "../node_modules/@fontsource-variable");
await rm(OUT, { recursive: true, force: true }); await mkdir(path.join(OUT, "fonts"), { recursive: true });
await Promise.all([
  cp(path.join(HERE, "media"), path.join(OUT, "media"), { recursive: true }),
  cp(path.join(FONTS, "../@fontsource/libre-caslon-condensed/files/libre-caslon-condensed-latin-400-normal.woff2"), path.join(OUT, "fonts/caslon.woff2")),
  cp(path.join(FONTS, "geist/files/geist-latin-wght-normal.woff2"), path.join(OUT, "fonts/geist.woff2")),
  ...["style.css", "site.js"].map(async (f) => writeFile(path.join(OUT, f), await readFile(path.join(HERE, f)))),
  ...pages.map((p) => writeFile(path.join(OUT, `${p.file}.html`), shell(p))),
]);
console.log(`Built ${pages.length} pages in ${OUT}`);
if (!process.argv.includes("--only")) express().use(express.static(OUT, { extensions: ["html"] })).listen(4900, "127.0.0.1", () => console.log("Website: http://localhost:4900"));
