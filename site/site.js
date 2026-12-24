// Copy buttons, the comparison, the recording with its chapters, and the timeline that moves the film.
const $ = (q, el = document) => el.querySelector(q), all = (q, el = document) => [...el.querySelectorAll(q)], calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
for (const b of all("[data-copy]")) b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
  setTimeout(() => { b.textContent = "Copy"; }, 1800);
});
for (const r of all(".compare input")) r.addEventListener("input", () => r.closest(".compare").style.setProperty("--at", `${r.value}%`));

/** Plays a silent film only while it is on screen, unless the visitor has paused it. Calls `draw` with every frame shown. */
function film(video, button, draw) {
  let stopped = calm, seen = false, next = 0; video.removeAttribute("autoplay"); video.muted = true;
  const loop = () => { draw(video.currentTime); next = requestAnimationFrame(loop); };
  const sync = () => { if (seen && !stopped) video.play().catch(() => {}); else video.pause(); };
  const say = () => { button.textContent = video.paused ? "Play" : "Pause"; cancelAnimationFrame(next); if (video.paused) draw(video.currentTime); else loop(); };
  button.addEventListener("click", () => { stopped = !video.paused; if (stopped) video.pause(); else video.play(); });
  for (const e of ["play", "pause"]) video.addEventListener(e, say); video.addEventListener("seeked", () => { if (video.paused) draw(video.currentTime); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); }, { threshold: 0.25 }).observe(video); say();
  return { stop: () => { stopped = true; video.pause(); }, go: () => { stopped = false; sync(); } };
}

const demo = $(".window video");
if (demo) {
  const parts = all(".chapters button"), starts = parts.map((b) => Number(b.dataset.at)), bars = parts.map((b) => $("b", b)); let now = -1;
  const play = film(demo, $("[data-hold]"), (t) => {
    const i = Math.max(0, starts.findLastIndex((s) => s <= t + 0.02)), end = starts[i + 1] ?? (demo.duration || 42);
    bars[i].style.transform = `scaleX(${Math.min(1, (t - starts[i]) / (end - starts[i]))})`;
    if (i === now) return; now = i; demo.style.setProperty("--look", `${parts[i].dataset.look}%`);
    parts.forEach((b, k) => { if (k === i) b.setAttribute("aria-current", "true"); else { b.removeAttribute("aria-current"); bars[k].style.transform = `scaleX(${k < i ? 1 : 0})`; } });
  });
  parts.forEach((b, k) => b.addEventListener("click", () => { demo.currentTime = starts[k] + 0.03; if (!calm) play.go(); }));
}

const line = $(".line");
if (line) {
  const video = $(".phone video"), head = $("b", line), slide = $("input", line), track = $(".track"), from = Number(getComputedStyle(line).getPropertyValue("--from")), to = Number(getComputedStyle(line).getPropertyValue("--to")), long = () => video.duration || 14;
  const put = (t) => { head.style.transform = `translateX(${(from + (to - from) * (t / long())) * track.clientWidth}px)`; }; let held = false, want = null;
  const play = film(video, $("[data-play]"), (t) => { if (!held) { put(t); slide.value = (t / long()) * 1000; slide.setAttribute("aria-valuetext", `${t.toFixed(1)} of ${Math.round(long())} seconds`); } });
  const seek = () => { if (want !== null && !video.seeking) { video.currentTime = want; want = null; } }; video.addEventListener("seeked", seek); // one jump at a time, always to the newest place
  const go = (t) => { play.stop(); want = Math.min(long() - 0.05, Math.max(0, t)); put(want); seek(); };
  const at = (e) => { const r = track.getBoundingClientRect(); return (((e.clientX - r.left) / r.width - from) / (to - from)) * long(); };
  slide.addEventListener("pointerdown", (e) => { held = true; slide.setPointerCapture(e.pointerId); go(at(e)); }); slide.addEventListener("pointermove", (e) => { if (held) go(at(e)); });
  for (const e of ["pointerup", "pointercancel"]) slide.addEventListener(e, () => { held = false; });
  slide.addEventListener("input", () => { if (!held) go((slide.value / 1000) * long()); }); addEventListener("resize", () => put(video.currentTime));
}

// Pieces below the fold wait just out of place, and settle when they are reached.
if (!calm) {
  const late = all(".bento img, .stage .phone, .compare figcaption, .part > h2, .beside, .last h2").filter((e) => e.getBoundingClientRect().top > innerHeight);
  const watch = new IntersectionObserver((seen) => { for (const e of seen) if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.dataset.wait = "false"; watch.unobserve(e.target); } }, { rootMargin: "0px 0px -8% 0px" });
  for (const e of late) { e.dataset.wait = "true"; watch.observe(e); } document.documentElement.classList.add("js");
}
