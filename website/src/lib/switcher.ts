/**
 * The live switcher section, in plain DOM code (no React), so the site and the static preview run the same
 * file. Markup comes from `Switcher.tsx`; this wires it up:
 *
 * - Program: one full-size <video> per angle, stacked; the one on air is visible.
 * - Multiview: a small live <video> per angle (light proxies), red tally = program, green = preview.
 * - Tap a tile = put it on preview. Tap the preview tile again, or CUT = send it live.
 *   AUTO = dissolve to it. Keys while the switcher has focus: 1–4 preview, Enter cut, A auto.
 * - Auto director: until the visitor touches it, it cuts by itself every few seconds.
 * - All angles stay on the same frame (they're synced recordings), pause off-screen, and nothing
 *   autoplays under reduced motion. Nothing loads until the section is near the screen.
 */
export function initSwitcher(root: HTMLElement): () => void {
  const pgmV = [...root.querySelectorAll<HTMLVideoElement>("[data-pgm]")];
  const tileV = [...root.querySelectorAll<HTMLVideoElement>("[data-proxy]")];
  const tiles = [...root.querySelectorAll<HTMLButtonElement>("[data-tile]")];
  const names = [...root.querySelectorAll<HTMLElement>("[data-name]")].map((e) => e.dataset.name ?? "");
  const status = root.querySelector<HTMLElement>("[data-status]");
  const pgmLabel = root.querySelector<HTMLElement>("[data-pgm-label]");
  const pvwLabel = root.querySelector<HTMLElement>("[data-pvw-label]");
  const autoBtn = root.querySelector<HTMLButtonElement>("[data-act=autodir]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-act=play]");
  const n = pgmV.length;
  if (!n) return () => {};

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pgm = 0;
  let pvw = 1 % n;
  let director = !reduce; // auto director runs until the visitor takes over
  let playing = !reduce;
  let visible = false; // set by the observer below
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const all = [...pgmV, ...tileV];
  const master = () => pgmV[pgm];

  function paint() {
    pgmV.forEach((v, i) => v.toggleAttribute("data-on", i === pgm));
    tiles.forEach((t, i) => {
      t.dataset.state = i === pgm ? "pgm" : i === pvw ? "pvw" : "";
      t.setAttribute("aria-pressed", String(i === pvw));
    });
    if (pgmLabel) pgmLabel.textContent = names[pgm];
    if (pvwLabel) pvwLabel.textContent = names[pvw];
    if (status) status.textContent = director ? "Auto director" : "You're directing";
    autoBtn?.setAttribute("aria-pressed", String(director));
    if (playBtn) playBtn.textContent = playing ? "Pause" : "Play";
  }

  function sync() {
    const m = master();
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

  function take(mix: boolean) {
    if (busy || pvw === pgm) return;
    sync();
    const next = pvw;
    if (mix && !reduce) {
      busy = true;
      pgmV[next].style.transition = "opacity .7s linear";
      pgmV[next].setAttribute("data-on", "");
      setTimeout(() => {
        pgmV[next].style.transition = "";
        busy = false;
        pvw = pgm;
        pgm = next;
        paint();
      }, 720);
      return;
    }
    pvw = pgm;
    pgm = next;
    paint();
  }

  function preview(i: number) {
    if (i === pgm) return;
    if (i === pvw) return take(false); // second tap on the green one sends it live
    pvw = i;
    paint();
  }

  // Auto director: preview a different angle, then cut or dissolve to it, at a show-like pace.
  function tick() {
    clearTimeout(timer);
    if (!director) return;
    timer = setTimeout(() => {
      if (director && playing && visible) {
        let next = Math.floor(Math.random() * n);
        if (next === pgm) next = (next + 1) % n;
        pvw = next;
        paint();
        setTimeout(() => director && take(Math.random() < 0.3), 700);
      }
      tick();
    }, 3800 + Math.random() * 2400);
  }

  const takeOver = () => {
    if (!director) return;
    director = false;
    clearTimeout(timer);
    paint();
  };

  const onClick = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tile],[data-act]");
    if (!t || !root.contains(t)) return;
    if (t.dataset.tile !== undefined) {
      takeOver();
      preview(Number(t.dataset.tile));
    } else if (t.dataset.act === "cut") {
      takeOver();
      take(false);
    } else if (t.dataset.act === "auto") {
      takeOver();
      take(true);
    } else if (t.dataset.act === "autodir") {
      director = !director;
      paint();
      tick();
    } else if (t.dataset.act === "play") {
      playing = !playing;
      paint();
      refresh();
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = Number(e.key);
    if (k >= 1 && k <= n) {
      takeOver();
      preview(k - 1);
      e.preventDefault();
    } else if (e.key === "Enter" && !(e.target as HTMLElement).closest("[data-tile],[data-act]")) {
      takeOver();
      take(false);
      e.preventDefault();
    } else if (e.key === "a" || e.key === "A") {
      takeOver();
      take(true);
    }
  };

  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKey);
  const seen = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    refresh();
  }, { threshold: 0.01 }); // only while some of it is on screen (an edge touching the fold doesn't count)
  seen.observe(root);
  const syncTimer = setInterval(sync, 1000);
  for (const v of all) v.addEventListener("playing", sync);

  paint();
  refresh();
  tick();

  return () => {
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKey);
    seen.disconnect();
    clearInterval(syncTimer);
    clearTimeout(timer);
    for (const v of all) v.removeEventListener("playing", sync);
  };
}
