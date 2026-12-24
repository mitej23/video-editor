import { EXAMPLES, KEYS, NEWS, SHOTS } from "./content.ts";

type Page = { file: string; title: string; about: string; body: string };
const HOME = "https://mitej23.github.io/video-editor/", REPO = "https://github.com/mitej23/video-editor", esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const NAV = [["guide", "Guide"], ["examples", "Examples"], ["whats-new", "What’s new"]] as const;
const INSTALL = `git clone ${REPO}.git\ncd video-editor\nnpm install\nnpm start`;
const code = (text: string) => `<div class="code"><pre><code>${esc(text)}</code></pre><button type="button" data-copy="${esc(text)}">Copy</button></div>`;
const shot = (name: string, alt: string, w: number, h: number, lazy = true) => `<img src="media/${name}.webp" alt="${esc(alt)}" width="${w}" height="${h}"${lazy ? ' loading="lazy"' : ""}>`;
const film = (e: (typeof EXAMPLES)[number]) => `<video src="media/${e.media}.mp4" poster="media/${e.media}.webp" width="${e.w}" height="${e.h}" controls muted loop playsinline preload="none" aria-label="${esc(e.title)}, a ${e.seconds} second video without sound"></video>`;

export const shell = (p: Page) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title><meta name="description" content="${esc(p.about)}">
<meta property="og:title" content="${p.title}"><meta property="og:description" content="${esc(p.about)}"><meta property="og:type" content="website"><meta property="og:url" content="${HOME}${p.file === "index" ? "" : `${p.file}.html`}"><meta property="og:image" content="${HOME}media/hero.webp"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#121212">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#f0f0f0"/><path d="M7 10h18v4H7zM7 18h11v4H7z" fill="#121212"/></svg>')}">
<link rel="preload" href="fonts/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="style.css"><script src="site.js" defer></script></head>
<body data-page="${p.file}"><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="./">Trip Studio</a><nav aria-label="Main">${NAV.map(([f, n]) => `<a href="${f}.html"${p.file === f ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav><a class="button small" href="guide.html">Get started</a></header>
<main id="main">${p.body}</main>
<footer><p>Trip Studio runs on your Mac.</p><nav aria-label="Footer">${NAV.map(([f, n]) => `<a href="${f}.html">${n}</a>`).join("")}<a href="${REPO}">GitHub</a><a href="${REPO}/blob/main/LICENSE">Licence</a></nav></footer></body></html>`;

const [wide, tall] = EXAMPLES;
const home = `
<section class="hero" id="top"><video class="behind" src="media/hero.mp4" poster="media/hero.webp" autoplay muted loop playsinline aria-hidden="true" tabindex="-1"></video>
  <div class="words"><h1>Make a film from your trip</h1><p>Plan what to shoot before you go. When you are back, Claude edits your clips and you finish the video on a timeline.</p>
  <p class="actions"><a class="button" href="guide.html">Get started</a><a class="button quiet" href="examples.html">See examples</a></p></div>
  <button type="button" class="hold" data-hold aria-pressed="false">Pause video</button></section>

<section class="part" id="plan"><div class="lead"><h2>Know what to film before you leave</h2><p>Paste a reel you wish you had made. Claude studies how it was shot and writes a list for your own trip: what to look for, how to hold the phone, and which light to wait for.</p></div>
  <figure class="screen">${shot("plan", "The Plan page for a trip to Bali: a list of shots to tick off on the left, and one shot with its steps on the right", 2880, 1800)}</figure>
  <ul class="cards">${SHOTS.map((s) => `<li><h3>${s.name}</h3><p class="meta">${s.meta}</p><p>${s.what}</p></li>`).join("")}</ul>
  <p class="note">Three of the shots Claude wrote for a trip to Bali, from one reference reel.</p></section>

<section class="part" id="edit"><div class="lead"><h2>Say what you want. Get a first cut.</h2><p>Drop in everything you shot. Claude looks through every clip, picks the good moments and puts them in order. Both of these came from the same ${wide.clips} phone clips.</p></div>
  <div class="asked"><figure class="wide">${film(wide)}<figcaption><q>${wide.wish}</q></figcaption></figure><figure class="tall">${film(tall)}<figcaption><q>${tall.wish}</q></figcaption></figure></div></section>

<section class="part" id="timeline"><div class="lead"><h2>Then change anything</h2><p>The first cut opens on a real timeline. Trim, reorder, stack clips, add words, or ask Claude for a change and look it over before you keep it.</p></div>
  <figure class="screen full">${shot("editor", "The editor: footage on the left, the video in the middle, settings on the right, and a timeline with several layers below", 2880, 1800)}</figure>
  <dl class="facts"><div><dt>Eight layers</dt><dd>Stack clips for strips, split screens and small pictures over the main shot.</dd></div><div><dt>Flash sequences</dt><dd>Dozens of quick pictures in one block, for the rush in the middle of a reel.</dd></div><div><dt>Every version kept</dt><dd>Making a video again adds a version. Play two side by side, or go back to an old one.</dd></div></dl></section>

<section class="part" id="colour"><div class="lead"><h2>Match the colours you like</h2><p>Give it a picture whose colours you like and it carries them over to your clips and photos.</p></div>
  <figure class="compare" style="--at: 50%"><div>${shot("after", "Jungle and limestone hills in muted evening colours", 1840, 1035)}<span class="before">${shot("before", "The same hills as they were filmed, bluer and greener", 1840, 1035)}</span><i aria-hidden="true"></i><em>As filmed</em><em>Coloured</em><input type="range" min="0" max="100" value="50" aria-label="How much of the original to show"></div><figcaption class="matched">${shot("evening", "Longtail boats on an evening sea", 640, 360)}<span>The jungle clip was matched to this evening picture. Drag across it to compare.</span></figcaption></figure></section>

<section class="part split" id="mac"><div class="lead"><h2>Your videos stay on your Mac</h2><p>There is no Trip Studio account. It uses the Claude Code you are already signed in to, and Claude sees still frames, never the video files.</p></div>
  <div class="where"><div><h3>Stays with you</h3><ul><li>Your video and photo files</li><li>Finished videos and every version</li><li>Backups of each trip, kept in a separate folder</li></ul></div>
  <div><h3>Goes to Claude</h3><ul><li>Still frames from your clips and references</li><li>What you type</li><li>Dates and rough places, to about 1 km</li><li>The names of your trip and songs</li></ul></div></div></section>

<section class="part last"><h2>Start with your next trip</h2><p>You need a Mac, Node 24, ffmpeg and Claude Code.</p>${code(INSTALL)}<p class="actions"><a class="button" href="guide.html">Read the guide</a></p></section>

<nav class="reel" aria-label="On this page"><div>${[["plan", "Before you go"], ["edit", "First cut"], ["timeline", "Timeline"], ["colour", "Colour"], ["mac", "Your Mac"]].map(([id, n], i) => `<a href="#${id}" style="background-image: url(media/strip${i + 1}.webp)"><span>${n}</span></a>`).join("")}<b aria-hidden="true"></b></div></nav>`;

const step = (id: string, title: string, body: string) => `<section id="${id}"><h2>${title}</h2>${body}</section>`;
const GUIDE = [
  ["install", "Install", `<p>Trip Studio runs on macOS. Install these first:</p><ul><li><a href="https://nodejs.org">Node 24</a></li><li><a href="https://ffmpeg.org/download.html">ffmpeg</a>, which reads and writes the video. With <a href="https://brew.sh">Homebrew</a>: <code>brew install ffmpeg</code></li><li><a href="https://claude.com/claude-code">Claude Code</a>, signed in</li><li><a href="https://docs.astral.sh/uv/">uv</a>, only if you want to paste links to reels</li></ul><p>Then, in Terminal:</p>${code(INSTALL)}<p>Open <code>http://localhost:4800</code>. To stop it, press Control and C in Terminal. Next time, run <code>npm start</code> in the same folder.</p>`],
  ["trip", "Make a trip", `<p>Type where you are going. Choose <strong>Plan it</strong> if you have not left, or <strong>Add footage</strong> if you are back.</p><p>Each trip is a folder in <code>Movies/Trip Studio</code>. For a whole trip’s footage, copying files into its <code>Footage</code> folder in Finder is quickest. New files appear when you return to the app.</p>`],
  ["plan", "Plan what to film", `<p>In <strong>Plan</strong>, paste a link to a reel you like or add a video file. Say where you are going, for how long and who with. Claude takes a minute or two.</p><p>You get an idea for the video, settings for your phone, and a page for each shot. Tick shots off as you take them. If plans change, say so under <strong>Change the plan</strong>. Your ticks stay.</p><p>Links work for public posts only. For a private one, save the video yourself and add the file.</p>`],
  ["edit", "Make a video", `<p>Open <strong>Videos</strong>, then <strong>New video</strong>, and describe it. Length, shape, mood and what to leave out all help. From a plan, <strong>Make the video</strong> uses the plan and its reel.</p><p>The edit opens on the timeline before anything is made. Changes save as you go. Press <strong>Make this video</strong> when you are happy, and <strong>Download</strong> to save it to your Downloads folder.</p><p>One trip can hold as many videos as you like. Changing one never changes another.</p>`],
  ["colour", "Colour clips and photos", `<p>In the editor, open <strong>Colour</strong> to match a picture, pick a look or adjust it by hand. Press C to compare with the original.</p><p>In <strong>Photos</strong>, colour one photo or a whole set together, then save full-size copies. Your originals are never changed.</p>`],
  ["keys", "Shortcuts", `<table><tbody>${KEYS.map(([k, n]) => `<tr><th scope="row"><kbd>${k}</kbd></th><td>${n}</td></tr>`).join("")}</tbody></table>`],
  ["backups", "Go back after a mistake", `<p>The clock at the top of a trip lists earlier saves. Going back restores videos, colours, the plan and deleted files, and can itself be undone. If a whole trip folder is deleted, the first page offers to bring it back.</p><p>These backups are on the same Mac. Keep a copy of <code>Movies/Trip Studio</code> on another disk too.</p>`],
] as const;
const guide = `<div class="doc"><nav aria-label="Guide">${GUIDE.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</nav><article><h1>Guide</h1><p class="intro">From installing Trip Studio to your first finished video.</p>${GUIDE.map((g) => step(...(g as unknown as [string, string, string]))).join("")}</article></div>`;

const examples = `<div class="sheet"><h1>Examples</h1><p class="intro">Two videos from the same ${wide.clips} clips, filmed on a phone between Krabi and Phuket. Claude made both edits from the words shown, and nothing was changed by hand. They play here without sound.</p>
${EXAMPLES.map((e) => `<section class="example" data-tall="${e.h > e.w}"><figure>${film(e)}</figure><div><h2>${e.title}</h2><p class="meta">${e.facts}</p><h3>What was asked</h3><blockquote>${e.wish}</blockquote><h3>What Claude aimed for</h3><p>${e.why}</p></div></section>`).join("")}
<section class="part last"><h2>Try it with your own clips</h2><p class="actions"><a class="button" href="guide.html">Get started</a></p></section></div>`;

const news = `<div class="doc plain"><article><h1>What’s new</h1><p class="intro">Changes to Trip Studio, newest first.</p>${NEWS.map((n) => `<section><h2>${n.title}</h2><p class="meta"><time datetime="${n.on}">${n.day}</time></p><ul>${n.items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`).join("")}</article></div>`;

export const pages: Page[] = [
  { file: "index", title: "Trip Studio: make a film from your trip", about: "Plan what to film before a trip, then let Claude edit your clips and finish the video on a timeline. Runs on your Mac.", body: home },
  { file: "guide", title: "Guide · Trip Studio", about: "Install Trip Studio, plan a trip, and make your first video.", body: guide },
  { file: "examples", title: "Examples · Trip Studio", about: "Videos Claude edited in Trip Studio, with the words that were asked for.", body: examples },
  { file: "whats-new", title: "What’s new · Trip Studio", about: "Changes to Trip Studio, newest first.", body: news },
];
