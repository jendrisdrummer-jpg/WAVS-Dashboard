"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Looks after every <video> in the section it sits in:
 * - pauses them while the section is off-screen (battery, CPU), plays them again when it's back
 * - honors reduced motion: nothing autoplays, the play button starts them
 * - `sync`: keeps the angles on the same frame (for multicam), re-aligning on every cut
 * Renders the play/pause button when `control` is set.
 */
export function VideoGroup({ control = false, sync = false, label = "Video" }: { control?: boolean; sync?: boolean; label?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(true);
  const wanted = useRef(true);

  useEffect(() => {
    const section = ref.current?.closest("section");
    if (!section) return;
    const videos = [...section.querySelectorAll("video")];
    const all = (fn: (v: HTMLVideoElement) => void) => videos.forEach(fn);
    // Videos hidden at this screen size (display: none) stay paused.
    const play = () => all((v) => (v.offsetParent ? v.play().catch(() => {}) : v.pause()));
    const pause = () => all((v) => v.pause());

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      wanted.current = false;
      pause();
      queueMicrotask(() => setPlaying(false));
    }

    const seen = new IntersectionObserver(([e]) => (e.isIntersecting && wanted.current ? play() : pause()), {
      threshold: 0.1,
      rootMargin: "200px 0px", // start loading just before it scrolls into view
    });
    seen.observe(section);

    // Keep multicam angles on the same frame: line everything up to the angle on program.
    const align = () => {
      if (!sync) return;
      const on = videos.find((v) => getComputedStyle(v).opacity !== "0") ?? videos[0];
      all((v) => {
        if (v !== on && Math.abs(v.currentTime - on.currentTime) > 0.08) v.currentTime = on.currentTime;
      });
    };
    section.addEventListener("change", align);
    const timer = sync ? setInterval(align, 2000) : undefined;

    const onToggle = (e: Event) => {
      wanted.current = (e as CustomEvent<boolean>).detail;
      if (wanted.current) play();
      else pause();
    };
    section.addEventListener("wavs:play", onToggle);
    return () => {
      seen.disconnect();
      section.removeEventListener("change", align);
      section.removeEventListener("wavs:play", onToggle);
      clearInterval(timer);
    };
  }, [sync]);

  if (!control) return <span ref={ref} hidden />;
  return (
    <span ref={ref}>
      <button
        type="button"
        onClick={() => {
          const next = !playing;
          setPlaying(next);
          ref.current?.closest("section")?.dispatchEvent(new CustomEvent("wavs:play", { detail: next }));
        }}
        aria-pressed={!playing}
        className="label-wide inline-flex min-h-11 items-center gap-2 border-2 border-bone/30 px-4 text-bone hover:border-bone"
      >
        <span aria-hidden className="inline-block w-4 text-center">{playing ? "❚❚" : "▶"}</span>
        {playing ? `Pause ${label.toLowerCase()}` : `Play ${label.toLowerCase()}`}
      </button>
    </span>
  );
}
