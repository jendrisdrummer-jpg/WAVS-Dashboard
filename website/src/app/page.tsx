import { heroBeats, marqueeDisciplines, services, site } from "@/lib/content";

/**
 * Scaffold preview: shows the type, color and motif tokens.
 * The real homepage is built after the sitemap and section plan are approved.
 */
export default function Home() {
  const swatches = ["obsidian", "charcoal", "graphite", "rail", "bone", "fog", "ash", "beam", "beam-deep", "tally"];
  return (
    <main className="relative flex-1 overflow-hidden">
      <div aria-hidden className="bg-stage-grid pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative mx-auto max-w-7xl px-6 py-24">
        <p className="eyebrow text-beam">Scaffold · Design tokens preview</p>
        <h1 className="font-display-condensed text-display-xl mt-6">
          {heroBeats.map((b) => (
            <span key={b} className="block">
              {b}
            </span>
          ))}
        </h1>
        <p className="mt-8 max-w-xl text-lg text-fog">{site.description}</p>

        <div className="mt-16 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {swatches.map((s) => (
            <div key={s} className="rounded-md border border-rail bg-graphite p-3">
              <div className="h-12 rounded" style={{ background: `var(--color-${s})` }} />
              <p className="eyebrow mt-2 text-fog">{s}</p>
            </div>
          ))}
        </div>

        <ul className="mt-16 grid gap-4 md:grid-cols-3">
          {services.map((s) => (
            <li key={s.slug} className="rounded-lg border border-rail bg-graphite p-6">
              <p className="eyebrow text-beam">
                {s.number} / {s.name}
              </p>
              <p className="font-display-condensed mt-3 text-[clamp(2rem,3.4vw,3.25rem)] leading-none">{s.name}</p>
              <p className="mt-3 text-sm text-fog">{s.summary}</p>
            </li>
          ))}
        </ul>

        <p className="eyebrow mt-16 text-ash">{marqueeDisciplines.join(" · ")}</p>
      </div>
    </main>
  );
}
