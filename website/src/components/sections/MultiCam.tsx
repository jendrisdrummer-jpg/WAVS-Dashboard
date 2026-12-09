import { VideoGroup } from "@/components/motion/VideoGroup";
import { switcherAngles } from "@/lib/media";

/**
 * "Take the switcher": every angle plays at once, in sync; picking a camera puts it on program
 * (red tally), like the video switcher at a show. Radio buttons + CSS do the cutting, so it works
 * before JavaScript loads and with the keyboard (arrow keys move between cameras).
 * The angles are ~18 MB together, so they don't autoplay: VideoGroup starts them (all at once, in
 * sync) when the section comes into view, and nothing downloads before that.
 */
export function MultiCam() {
  const n = switcherAngles.length;
  return (
    <section className="mc bg-charcoal px-6 py-24 md:px-10 md:py-28" aria-labelledby="mc-title">
      <div className="flex flex-wrap items-end justify-between gap-4 border-t-[3px] border-bone pt-4">
        <h2 id="mc-title" className="font-display-wide text-display-lg">
          Take the
          <br />
          switcher.
        </h2>
        <p className="max-w-xs text-fog">Every camera is rolling. Pick one to put it on program, like the director at a live show.</p>
      </div>

      {/* Program monitor */}
      <div className="relative mt-10 aspect-video overflow-hidden bg-black">
        {switcherAngles.map((c, i) => (
          <video
            key={c.src}
            data-cam={i}
            className="mc-v absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: c.pos }}
            src={c.src}
            poster={c.poster}
            muted
            loop
            playsInline
            preload="none"
            aria-label={c.alt}
          />
        ))}
        <div className="absolute top-4 left-4 flex items-center gap-2 label-wide">
          <span className="bg-tally px-2 py-1 text-white">PGM</span>
          {switcherAngles.map((c, i) => (
            <span key={c.label} data-cam={i} className="mc-name text-bone [text-shadow:0_1px_3px_#000]">
              {c.label}
            </span>
          ))}
        </div>
      </div>

      {/* Multiview: the camera buttons */}
      <fieldset className="mt-3">
        <legend className="sr-only">Camera on program</legend>
        <div className={"grid grid-cols-2 gap-3 " + (n === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
          {switcherAngles.map((c, i) => (
            <label
              key={c.src}
              className="relative block aspect-video cursor-pointer overflow-hidden border-[3px] border-rail bg-black has-[:checked]:border-tally has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-beam"
            >
              <input type="radio" name="cam" id={`cam-${i}`} defaultChecked={i === 0} className="sr-only" />
              {/* eslint-disable-next-line @next/next/no-img-element -- video poster frames from /public */}
              <img src={c.poster} alt="" className="h-full w-full object-cover opacity-80" style={{ objectPosition: c.pos }} />
              <span className="label-wide absolute bottom-2 left-2 text-[0.65rem] text-bone [text-shadow:0_1px_3px_#000] sm:text-xs">{c.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <VideoGroup sync />
    </section>
  );
}
