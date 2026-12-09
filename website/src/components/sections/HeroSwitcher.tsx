import { SwitcherInit } from "@/components/motion/SwitcherInit";
import { switcherAngles } from "@/lib/media";
import { site } from "@/lib/content";

/**
 * The opening is a live switcher. Program fills the top; the multiview under it shows every angle
 * playing. Tap an angle to preview it (green), tap again or CUT to put it on air (red), AUTO to
 * dissolve. An auto director cuts on its own until the visitor takes over. Logic: lib/switcher.ts.
 */
export function HeroSwitcher({ header }: { header: React.ReactNode }) {
  const angles = switcherAngles;
  return (
    <section
      data-switcher
      aria-label="Live switcher: pick a camera and send it to program"
      className="relative flex min-h-[100svh] flex-col bg-black"
    >
      {/* Program */}
      <div className="relative min-h-[46svh] flex-1 overflow-hidden md:min-h-0">
        {angles.map((a, i) => (
          <video
            key={a.src}
            data-pgm={i}
            data-on={i === 0 ? "" : undefined}
            className="pgm-v absolute inset-0 h-full w-full object-cover"
            poster={a.poster}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden={i !== 0}
            aria-label={a.alt}
          >
            <source src={a.sm} media="(max-width: 700px)" type="video/mp4" />
            <source src={a.src} type="video/mp4" />
          </video>
        ))}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/55" />

        <div className="relative z-10">{header}</div>

        <div className="label-wide absolute top-20 right-6 z-10 flex flex-col items-end gap-1.5 md:top-24 md:right-10">
          <span className="flex items-center gap-2">
            <span className="bg-tally px-2 py-1 text-white">PGM</span>
            <span data-pgm-label className="text-bone [text-shadow:0_1px_3px_#000]">{angles[0].name}</span>
          </span>
          <span className="flex items-center gap-2 text-bone/70">
            <span className="border-2 border-pvw px-1.5 py-0.5 text-pvw">PVW</span>
            <span data-pvw-label className="[text-shadow:0_1px_3px_#000]">{angles[1].name}</span>
          </span>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 px-6 pb-6 md:px-10 md:pb-8">
          <h1 className="font-display-wide text-[clamp(3rem,8.5vw,9rem)] leading-[0.9]">
            Audio. Video.
            <br />
            <span className="text-beam">Lighting.</span>
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-snug text-bone/85">
            Live events, permanent installs and operator training, run by a crew out of {site.location}.{" "}
            <span className="text-bone">This is one of our shows. You&apos;re on the switcher.</span>
          </p>
        </div>
      </div>

      {/* Multiview + controls */}
      <div className="border-t-[3px] border-bone bg-charcoal px-3 py-3 md:px-10 md:py-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-stretch">
          <div className="grid grid-cols-4 gap-2 md:gap-3">
            {angles.map((a, i) => (
              <button
                key={a.tile}
                type="button"
                data-tile={i}
                data-name={a.name}
                data-state={i === 0 ? "pgm" : i === 1 ? "pvw" : ""}
                aria-pressed={i === 1}
                aria-label={`Preview ${a.label}`}
                className="tile relative aspect-video overflow-hidden border-[3px] border-rail bg-black"
              >
                <video
                  data-proxy={i}
                  className="h-full w-full object-cover"
                  src={a.tile}
                  poster={a.poster}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="auto"
                  aria-hidden
                  tabIndex={-1}
                />
                <span className="label-wide absolute bottom-1 left-1.5 text-[0.6rem] text-bone [text-shadow:0_1px_3px_#000] md:bottom-1.5 md:left-2 md:text-xs">
                  {a.label.split(" · ")[0]}
                  <span className="max-md:hidden"> · {a.label.split(" · ")[1]}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 md:w-56 md:grid-cols-2 md:grid-rows-[1fr_auto]">
            <button type="button" data-act="cut" className="label-wide min-h-12 bg-bone text-obsidian hover:bg-white">
              Cut
            </button>
            <button type="button" data-act="auto" className="label-wide min-h-12 border-2 border-bone/40 text-bone hover:border-bone">
              Auto
            </button>
            <div className="flex items-center gap-2 md:col-span-2 md:justify-between">
              <button type="button" data-act="autodir" aria-pressed="true" className="label-wide min-h-11 px-2 text-[0.65rem] text-fog hover:text-bone aria-pressed:text-beam">
                <span data-status>Auto director</span>
              </button>
              <button type="button" data-act="play" className="label-wide min-h-11 px-2 text-[0.65rem] text-fog hover:text-bone">
                Pause
              </button>
            </div>
          </div>
        </div>
        <p className="mt-2 hidden text-sm text-fog md:block">
          Tap a camera to preview it, tap again or hit Cut to put it on air. Keys: 1–4, Enter, A.
        </p>
      </div>
      <SwitcherInit />
    </section>
  );
}
