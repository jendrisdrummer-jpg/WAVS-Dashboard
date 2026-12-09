import { VideoGroup } from "@/components/motion/VideoGroup";
import { heroClips } from "@/lib/media";
import { site } from "@/lib/content";

/**
 * Opening: real WAV|S show footage, playing the moment the page loads. The clips are vertical, so
 * desktop shows three side by side (sharp, no crop), phones show the middle one full-screen.
 * When a horizontal reel exists, render one <video> here instead of the grid.
 */
export function HeroReel({ header }: { header: React.ReactNode }) {
  return (
    <section id="top" data-hero className="relative min-h-[560px] overflow-hidden" style={{ height: "100svh" }}>
      <div className="absolute inset-0 grid gap-[3px] bg-obsidian md:grid-cols-3">
        {heroClips.map((c, i) => (
          <video
            key={c.src}
            className={"h-full w-full object-cover " + (i === 1 ? "" : "hidden md:block")}
            style={{ objectPosition: c.pos }}
            src={c.src}
            poster={c.poster}
            autoPlay
            muted
            loop
            playsInline
            preload={i === 1 ? "auto" : "metadata"}
            aria-label={c.alt}
          />
        ))}
      </div>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/30 to-obsidian/50" />

      <div className="relative z-10">{header}</div>

      <div className="absolute inset-x-0 bottom-0 z-10 px-6 pb-10 md:px-10 md:pb-14">
        <h1 className="font-display-wide text-display-xl">
          Audio.
          <br />
          Video.
          <br />
          <span className="text-beam">Lighting.</span>
        </h1>
        <div className="mt-8 flex flex-col gap-6 border-t-[3px] border-bone pt-6 md:flex-row md:items-end md:justify-between">
          <p className="max-w-md text-lg leading-snug text-bone/85">
            Live events, permanent installs and operator training, run by a crew out of {site.location}.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a href="#quote" className="label-wide inline-flex min-h-11 items-center bg-beam px-6 py-4 text-obsidian hover:bg-bone">
              {site.cta.primary}
            </a>
            <VideoGroup control label="Video" />
          </div>
        </div>
      </div>
    </section>
  );
}
