import { SwitcherInit } from "@/components/motion/SwitcherInit";
import { switcherAngles } from "@/lib/media";

/**
 * Second section, right under the hero reel: a live switcher. Program fills the screen; the
 * multiview under it shows every angle playing. It switches itself, fast, to catch the eye; clicking
 * a tile puts that angle on air. No instructions, no switcher buttons: it should just feel live.
 * Logic: lib/switcher.ts. Videos are preload="none" with no autoplay attribute: switcher.ts starts
 * them once the section is on screen, so the ~20 MB of angles never slows the opening.
 */
export function Switcher() {
  const angles = switcherAngles;
  return (
    <section
      data-switcher
      aria-label="Live switcher: four camera angles from one of our shows"
      id="switcher"
      className="relative flex flex-col border-t-[3px] border-bone bg-black md:min-h-[100svh]"
    >
      {/* Program */}
      <div className="relative aspect-[4/5] overflow-hidden md:aspect-auto md:flex-1">
        {angles.map((a, i) => (
          <video
            key={a.src}
            data-pgm={i}
            data-on={i === 0 ? "" : undefined}
            className="pgm-v absolute inset-0 h-full w-full object-cover"
            poster={a.poster}
            muted
            loop
            playsInline
            preload="none"
            aria-hidden={i !== 0}
            aria-label={a.alt}
          >
            <source src={a.sm} media="(max-width: 700px)" type="video/mp4" />
            <source src={a.src} type="video/mp4" />
          </video>
        ))}
        <div aria-hidden className="absolute inset-0 z-[2] bg-gradient-to-t from-black/85 via-black/10 to-black/40" />

        <div className="label-wide absolute top-6 right-6 z-10 flex items-center gap-2 md:top-8 md:right-10">
          <span className="bg-tally px-2 py-1 text-white">PGM</span>
          <span data-pgm-label className="text-bone [text-shadow:0_1px_3px_#000]">{angles[0].name}</span>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-6 px-6 pb-6 md:px-10 md:pb-8">
          <div>
            <h2 className="font-display-wide text-display-lg">
              You&apos;re on
              <br />
              the switcher.
            </h2>
            <p className="mt-4 max-w-xl text-lg leading-snug text-bone/85">
              One song from one of our shows. Four cameras, all rolling.
            </p>
          </div>
          <button
            type="button"
            data-act="play"
            className="label-wide min-h-11 shrink-0 px-1 text-[0.65rem] text-bone/60 hover:text-bone"
          >
            Pause
          </button>
        </div>
      </div>

      {/* Multiview: every angle live; red tally on the one on air. Click one to take it. */}
      <div className="grid grid-cols-4 gap-1.5 border-t-[3px] border-bone bg-charcoal p-1.5 md:gap-2 md:p-2">
        {angles.map((a, i) => (
          <button
            key={a.tile}
            type="button"
            data-tile={i}
            data-name={a.name}
            data-state={i === 0 ? "pgm" : ""}
            aria-pressed={i === 0}
            aria-label={`Put ${a.name} on air`}
            className="tile relative aspect-video cursor-pointer overflow-hidden border-[3px] border-transparent bg-black"
          >
            <video
              data-proxy={i}
              className="h-full w-full object-cover"
              src={a.tile}
              poster={a.poster}
              muted
              loop
              playsInline
              preload="none"
              aria-hidden
              tabIndex={-1}
            />
            <span className="label-wide absolute bottom-1 left-1.5 text-[0.55rem] text-bone/80 [text-shadow:0_1px_3px_#000] md:bottom-1.5 md:left-2 md:text-[0.65rem]">
              Cam {i + 1}
            </span>
          </button>
        ))}
      </div>
      <SwitcherInit />
    </section>
  );
}
