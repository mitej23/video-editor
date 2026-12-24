import { CHAPTERS, CROPS, EXAMPLES, KEYS, LINE, NEWS, QUESTIONS } from "./content.ts";

type Page = { file: string; title: string; about: string; body: string };
const HOME = "https://mitej23.github.io/video-editor/", REPO = "https://github.com/mitej23/video-editor", esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 21a13 13 0 0 1 26 0z"/><path d="M3 25h26v3H3z"/></svg>';
const NAV = [["guide", "Guide"], ["examples", "Examples"], ["whats-new", "What’s new"]] as const;
const INSTALL = `git clone ${REPO}.git\ncd video-editor\nnpm install\nnpm start`;
const code = (text: string) => `<div class="code"><pre><code>${esc(text)}</code></pre><button type="button" data-copy="${esc(text)}">Copy</button></div>`;
const shot = (name: string, alt: string, w: number, h: number, lazy = true) => `<img src="media/${name}.webp" alt="${esc(alt)}" width="${w}" height="${h}"${lazy ? ' loading="lazy"' : ""}>`;
const film = (e: (typeof EXAMPLES)[number]) => `<video src="media/${e.media}.mp4" poster="media/${e.media}.webp" width="${e.w}" height="${e.h}" controls muted loop playsinline preload="none" aria-label="${esc(e.title)}, a ${e.seconds} second video without sound"></video>`;

export const shell = (p: Page) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${p.title}</title><meta name="description" content="${esc(p.about)}">
<meta property="og:title" content="${p.title}"><meta property="og:description" content="${esc(p.about)}"><meta property="og:type" content="website"><meta property="og:url" content="${HOME}${p.file === "index" ? "" : `${p.file}.html`}"><meta property="og:image" content="${HOME}media/demo.webp"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#fbfcfc">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#12404b"/><path d="M7 19a9 9 0 0 1 18 0z" fill="#ffc79a"/><path d="M7 22h18v2.5H7z" fill="#ffc79a"/></svg>')}">
<link rel="preload" href="fonts/caslon.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="style.css"><script src="site.js" defer></script></head>
<body data-page="${p.file}"><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="brand" href="./">${MARK}Trip Studio</a><nav aria-label="Main">${NAV.map(([f, n]) => `<a href="${f}.html"${p.file === f ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav><a class="button small" href="guide.html">Get started</a></header>
<main id="main">${p.body}</main>
<footer><p>Trip Studio runs on your Mac.</p><nav aria-label="Footer">${NAV.map(([f, n]) => `<a href="${f}.html">${n}</a>`).join("")}<a href="${REPO}">GitHub</a><a href="${REPO}/blob/main/LICENSE">Licence</a></nav></footer></body></html>`;

const [wide, tall] = EXAMPLES;
const two = (soft: string, firm: string) => `<span class="soft">${soft}</span> <span class="firm">${firm}</span>`;
const home = `
<section class="hero" id="top"><h1>${two("You took the trip.", "Now make the film.")}</h1>
  <div class="open"><p>Trip Studio plans what to shoot, makes the first cut from your phone clips, and hands you a real editor to finish it.</p>
  <p class="actions"><a class="button" href="guide.html">Get started</a><a class="button quiet" href="examples.html">See examples</a></p></div>
  <div class="demo" id="demo"><div class="window"><video src="media/demo.mp4" poster="media/demo-start.webp" width="1920" height="1200" autoplay muted loop playsinline aria-label="A recording of Trip Studio in use: a shot list, a request to Claude, the timeline, layers and colour. No sound."></video>
    <button type="button" class="hold" data-hold>Pause</button></div>
    <ol class="chapters">${CHAPTERS.map((c, i) => `<li><button type="button" data-at="${c.at}" data-look="${c.look}"${i ? "" : ' aria-current="true"'}><i aria-hidden="true"><b></b></i><strong>${c.name}</strong><span>${c.what}</span></button></li>`).join("")}</ol></div></section>

<section class="words part" id="words"><h2>${two("Say what you want.", "Get a first cut.")}</h2>
  <div class="stage"><div class="quote"><p class="who">What was asked</p><blockquote>${tall.wish}</blockquote><p class="who">Claude picked from ${tall.clips} phone clips and laid out the edit below.</p></div>
    <figure class="phone"><video src="media/scrub.mp4" poster="media/film-tall.webp" width="540" height="960" muted loop playsinline preload="metadata" aria-label="Islands at Full Speed, the finished 14 second video. No sound."></video></figure>
    <div class="line" style="--from: ${LINE.from}; --to: ${LINE.to}"><div class="track">${shot("timeline", "The editor’s timeline for this video: a title, six rows of layers, the main row and its sounds", LINE.w, LINE.h)}<b aria-hidden="true"></b><input type="range" min="0" max="1000" value="0" aria-label="Move through the video"></div></div>
    <p class="hint"><button type="button" class="play" data-play>Play</button><span>Or drag along the timeline. This is the real edit.</span></p></div></section>

<section class="part" id="make"><h2>${two("Then change", "anything you like.")}</h2>
  <div class="bento">
    <article class="sand wide"><div><h3>A shot list for your next trip</h3><p>Paste a reel you love. Claude studies how it was shot and writes what to film, how to hold the phone and which light to wait for. Tick shots off as you go.</p></div>${shot("plan-crop", "One shot from a plan for Bali, called Boat under the cliffs, with four steps and advice on the light", CROPS.plan[0], CROPS.plan[1])}</article>
    <article class="dusk"><div><h3>Layers that move</h3><p>Stack up to eight clips as strips, split screens or small pictures, each with its own way in and out.</p></div>${shot("layers-crop", "Settings for one layer: its place, width, corners and how it comes in", CROPS.layers[0], CROPS.layers[1])}</article>
    <article class="lagoon"><div><h3>Ask instead of hunting</h3><p>Say what should change. You look the new edit over before you keep it, and the old one is always there.</p></div>${shot("ask-crop", "The Ask panel with a request typed in: shorter, and start with the boat", CROPS.ask[0], CROPS.ask[1])}</article>
  </div></section>

<section class="part" id="colour"><div class="beside"><h2>${two("Borrow the colours", "of a picture you love.")}</h2><p>Give it a photo or a frame from a film. Your clips and photos take on its light and colour, and your originals are never touched.</p></div>
  <figure class="compare" style="--at: 50%"><div class="wipe">${shot("after", "Jungle and limestone hills in muted evening colours", 1840, 1035)}<span class="before">${shot("before", "The same hills as they were filmed, bluer and greener", 1840, 1035)}</span><i aria-hidden="true"></i><em>As filmed</em><em>Matched</em><input type="range" min="0" max="100" value="50" aria-label="How much of the original to show"></div>
  <figcaption>${shot("evening", "Longtail boats on an evening sea", 640, 360)}<span>Matched to this evening</span></figcaption></figure></section>

<section class="part home-mac" id="mac"><h2>${two("Your videos", "stay on your Mac.")}</h2>
  <div class="where"><div><h3>Stays with you</h3><ul><li>Every video and photo file</li><li>Finished videos, and each earlier version</li><li>Automatic backups of every trip</li></ul></div>
  <div><h3>Goes to Claude</h3><ul><li>Small still frames, never the videos</li><li>What you type</li><li>Dates, rough places and names</li></ul></div></div></section>

<section class="part" id="questions"><h2>Questions</h2><dl class="questions">${QUESTIONS.map(([q, a]) => `<div><dt>${q}</dt><dd>${a}</dd></div>`).join("")}</dl></section>

<section class="last" id="start"><h2>${two("Your next trip", "deserves a film.")}</h2><div><p>Paste this into Terminal. You need a Mac, Node 24, ffmpeg and Claude Code.</p>${code(INSTALL)}<p class="actions"><a class="button light" href="guide.html">Read the guide</a></p></div></section>`;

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
