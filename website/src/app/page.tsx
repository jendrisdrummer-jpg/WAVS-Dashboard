import { heroBeats, marqueeDisciplines, services, site } from "@/lib/content";

/**
 * Scaffold preview: shows the type, color and motif tokens.
 * The real homepage is built after the sitemap and section plan are approved.
 */
export default function Home() {
  return (
    <main className="relative flex-1 overflow-hidden">
      <div aria-hidden className="bg-stage-grid pointer-events-none absolute inset-0 opacity-60" />
      <div
        aria-hidden
        className="spotlight pointer-events-none absolute inset-0"
        style={{ ["--mx" as string]: "70%", ["--my" as string]: "18%" }}
      />
      <div className="relative mx-auto max-w-7xl px-6 py-20">
        <div className="flex items-center justify-between">
          <p className="font-display-condensed text-3xl">
            WAV<span className="text-beam">|</span>S
          </p>
          <p className="eyebrow flex items-center gap-2 text-fog">
            <span className="h-2 w-2 rounded-full bg-tally" /> Live · {site.location}
          </p>
        </div>
        <h1 className="font-display-condensed text-display-xl mt-14">
          {heroBeats.map((b, i) => (
            <span key={b} className={i === 2 ? "block text-beam" : "block"}>
              {b}
            </span>
          ))}
        </h1>
        <p className="mt-8 max-w-xl text-lg text-fog">{site.description}</p>
        <div className="mt-8 flex flex-wrap gap-4">
          <a href="#" className="rounded-full bg-beam px-6 py-3 font-semibold text-obsidian">
            {site.cta.primary} →
          </a>
          <a href="#" className="rounded-full border border-rail px-6 py-3 font-semibold text-bone">
            {site.cta.quote}
          </a>
        </div>

        <ul className="mt-16 grid gap-4 md:grid-cols-3">
          {services.map((s, i) => (
            <li
              key={s.slug}
              className={
                "relative overflow-hidden rounded-lg border bg-graphite p-6 " +
                (i === 0 ? "border-beam/60" : "border-rail")
              }
            >
              {i === 0 && (
                <div
                  aria-hidden
                  className="spotlight pointer-events-none absolute inset-0"
                  style={{ ["--mx" as string]: "65%", ["--my" as string]: "20%" }}
                />
              )}
              <p className="eyebrow relative text-beam">
                {s.number} / {s.name}
              </p>
              <p className="font-display-condensed relative mt-3 text-[clamp(2rem,3.4vw,3.25rem)] leading-none">
                {s.name}
              </p>
              <p className="relative mt-3 text-sm text-fog">{s.summary}</p>
              <p className={"relative mt-5 font-semibold " + (i === 0 ? "text-beam" : "text-bone")}>
                Learn more {i === 0 ? "→" : "→"}
              </p>
            </li>
          ))}
        </ul>

        <p className="font-display-condensed mt-16 whitespace-nowrap text-4xl text-ash">
          {marqueeDisciplines.map((d, i) => (
            <span key={d} className={i === 2 ? "text-beam" : undefined}>
              {d}
              <span className="mx-4 text-rail">·</span>
            </span>
          ))}
        </p>
      </div>
    </main>
  );
}
