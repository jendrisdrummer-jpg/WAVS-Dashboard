/**
 * The live switcher section, in plain DOM code (no React), so the site and the static preview run
 * the same file. Markup comes from `Switcher.tsx`; this wires it up:
 *
 * - Program: one full-size <video> per angle, stacked; the one on air is visible.
 * - Multiview: a small live <video> per angle, red tally on the one on air.
 * - It switches itself, fast (every ~1.5–2.5s, sometimes a quick dissolve), so visitors see several
 *   cuts before they scroll past. Click a tile (or press 1–4) and that angle goes on air at once;
 *   the auto switching picks up again after a few seconds.
 * - All angles stay on the same frame (they're synced recordings). Nothing loads until the section
 *   is on screen, it all pauses off-screen, and under reduced motion nothing plays by itself.
 */
const HOLD_AFTER_CLICK = 5000; // ms the visitor's pick stays on air before auto switching resumes
const MIX = 450; // dissolve length, ms

export function initSwitcher(root: HTMLElement): () => void {
  const pgmV = [...root.querySelectorAll<HTMLVideoElement>("[data-pgm]")];
  const tileV = [...root.querySelectorAll<HTMLVideoElement>("[data-proxy]")];
  const tiles = [...root.querySelectorAll<HTMLButtonElement>("[data-tile]")];
  const names = tiles.map((t) => t.dataset.name ?? "");
  const pgmLabel = root.querySelector<HTMLElement>("[data-pgm-label]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-act=play]");
  const n = pgmV.length;
  if (!n) return () => {};

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pgm = 0;
  let playing = !reduce;
  let visible = false; // set by the observer below
  let holdUntil = 0;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const all = [...pgmV, ...tileV];

  function paint() {
    tiles.forEach((t, i) => {
      t.dataset.state = i === pgm ? "pgm" : "";
      t.setAttribute("aria-pressed", String(i === pgm));
    });
    if (pgmLabel) pgmLabel.textContent = names[pgm];
    if (playBtn) {
      playBtn.textContent = playing ? "Pause" : "Play";
      playBtn.setAttribute("aria-label", playing ? "Pause the cameras" : "Play the cameras");
    }
  }

  function sync() {
    const m = pgmV[pgm];
    if (!m || m.readyState < 2) return;
    for (const v of all) if (v !== m && v.readyState >= 1 && Math.abs(v.currentTime - m.currentTime) > 0.12) v.currentTime = m.currentTime;
  }

  function run(on: boolean) {
    for (const v of all) {
      if (on && v.offsetParent !== null) v.play().catch(() => {});
      else v.pause();
    }
  }
  const refresh = () => run(playing && visible);

  let mixTimer: ReturnType<typeof setTimeout> | undefined;
  function settle() {
    // Ends a dissolve right away: only the angle on air stays visible.
    clearTimeout(mixTimer);
    busy = false;
    pgmV.forEach((v, i) => {
      v.style.transition = v.style.zIndex = "";
      v.toggleAttribute("data-on", i === pgm);
    });
  }

  function cut(next: number, mix: boolean) {
    if (busy) {
      if (mix) return; // the auto director waits; a visitor's click cuts through
      settle();
    }
    if (next === pgm) return;
    sync();
    pgm = next;
    if (mix && !reduce) {
      busy = true;
      const v = pgmV[next];
      v.style.zIndex = "1";
      v.style.transition = `opacity ${MIX}ms linear`;
      v.setAttribute("data-on", "");
      mixTimer = setTimeout(settle, MIX + 20);
    } else {
      pgmV.forEach((v, i) => v.toggleAttribute("data-on", i === next));
    }
    paint();
  }

  // Auto switching: a cut every 1.5–2.5s, about one in five a quick dissolve.
  function tick() {
    clearTimeout(timer);
    if (reduce) return;
    timer = setTimeout(() => {
      if (playing && visible && Date.now() >= holdUntil) {
        let next = Math.floor(Math.random() * (n - 1));
        if (next >= pgm) next++; // any angle but the one on air
        cut(next, Math.random() < 0.2);
      }
      tick();
    }, 1500 + Math.random() * 1000);
  }

  const pick = (i: number) => {
    holdUntil = Date.now() + HOLD_AFTER_CLICK;
    cut(i, false);
  };

  const onClick = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tile],[data-act]");
    if (!t || !root.contains(t)) return;
    if (t.dataset.tile !== undefined) pick(Number(t.dataset.tile));
    else if (t.dataset.act === "play") {
      playing = !playing;
      paint();
      refresh();
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = Number(e.key);
    if (k >= 1 && k <= n) {
      pick(k - 1);
      e.preventDefault();
    }
  };

  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  const seen = new IntersectionObserver(([e]) => {
    const was = visible;
    visible = e.isIntersecting;
    refresh();
    if (visible && !was) tick(); // first cut comes quickly once it's on screen
  }, { threshold: 0.01 }); // only while some of it is on screen (an edge touching the fold doesn't count)
  seen.observe(root);
  const syncTimer = setInterval(sync, 1000);
  for (const v of all) v.addEventListener("playing", sync);

  paint();
  refresh();

  return () => {
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKey);
    seen.disconnect();
    clearInterval(syncTimer);
    clearTimeout(timer);
    clearTimeout(mixTimer);
    for (const v of all) v.removeEventListener("playing", sync);
  };
}
