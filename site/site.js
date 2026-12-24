// Copy buttons, the comparison, the hero's pause button, and the timeline that follows the page.
for (const b of document.querySelectorAll("[data-copy]")) b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
  setTimeout(() => { b.textContent = "Copy"; }, 1800);
});
for (const r of document.querySelectorAll(".compare input")) r.addEventListener("input", () => r.closest(".compare").style.setProperty("--at", `${r.value}%`));

const hero = document.querySelector(".behind"), hold = document.querySelector("[data-hold]");
if (hero) {
  const show = () => { hold.textContent = hero.paused ? "Play video" : "Pause video"; };
  hold.addEventListener("click", () => { if (hero.paused) hero.play(); else hero.pause(); });
  hero.addEventListener("play", show); hero.addEventListener("pause", show);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { hero.removeAttribute("autoplay"); hero.pause(); }
  show();
}
const reel = document.querySelector(".reel");
if (reel) {
  const links = [...reel.querySelectorAll("a")], parts = links.map((a) => document.querySelector(a.hash)), needle = reel.querySelector("b"), end = document.querySelector(".last");
  let waiting = false;
  const move = () => {
    waiting = false;
    const eye = scrollY + innerHeight * 0.45, tops = [...parts, end].map((p) => p.getBoundingClientRect().top + scrollY);
    const i = Math.max(0, tops.findLastIndex((t) => t <= eye)), at = eye < tops[0] ? 0 : i >= links.length ? links.length : i + Math.min(1, (eye - tops[i]) / (tops[i + 1] - tops[i]));
    needle.style.transform = `translateX(${(at / links.length) * reel.firstElementChild.clientWidth}px)`;
    reel.dataset.shown = eye >= tops[0] && scrollY + innerHeight < end.offsetTop + end.offsetHeight * 0.6; reel.inert = reel.dataset.shown === "false";
    links.forEach((a, k) => { if (k === i && eye >= tops[0]) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
  };
  const ask = () => { if (!waiting) { waiting = true; requestAnimationFrame(move); } };
  addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask); move();
}
