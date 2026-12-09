import { QuoteMenu } from "@/components/ui/QuoteMenu";
import { VideoGroup } from "@/components/motion/VideoGroup";
import { heroClips } from "@/lib/media";
import { proof, site } from "@/lib/content";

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

      <div className="absolute inset-x-0 bottom-0 z-10 px-6 pb-8 md:px-10 md:pb-10">
        <h1 className="font-display-wide text-display-xl">
          Audio.
          <br />
          Video.
          <br />
          <span className="text-beam">Lighting.</span>
        </h1>
        <div className="mt-6 flex flex-col gap-5 border-t-[3px] border-bone pt-5 md:mt-8 md:flex-row md:items-end md:justify-between">
          <p className="max-w-md text-lg leading-snug text-bone/85">
            Live events, permanent installs and operator training, run by a crew out of {site.location}.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <QuoteMenu
              up
              label={site.cta.primary}
              className="label-wide inline-flex min-h-11 items-center bg-beam px-6 py-4 text-obsidian hover:bg-bone"
            />
            <VideoGroup control label="Video" />
          </div>
        </div>
        <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-bone/25 pt-5 md:grid-cols-4">
          {proof.map((x) => (
            <div key={x.small} className="flex flex-col-reverse">
              <dt className="mt-1 text-sm leading-snug text-bone/70">{x.small}</dt>
              <dd className="font-display-wide text-2xl leading-none md:text-4xl">{x.big}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
