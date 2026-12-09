import { marqueeDisciplines, services } from "@/lib/content";

function Row({ words, cls, dir }: { words: string[]; cls: string; dir: "band-l" | "band-r" }) {
  return (
    <div className={`flex w-max ${dir}`}>
      {[0, 1].map((copy) => (
        <p key={copy} aria-hidden={copy === 1} className={`m-0 flex shrink-0 items-center whitespace-nowrap ${cls}`}>
          {[...words, ...words].map((w, i) => (
            <span key={i} className="flex items-center">
              {w}
              <span className="mx-[0.35em] text-beam">|</span>
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

/** Two rows of big, solid, readable type running in opposite directions. Pauses on hover. */
export function TypeBand() {
  const row1 = services.map((s) => s.name);
  return (
    <section aria-label="What we do" className="band overflow-hidden border-b border-rail py-8 md:py-12">
      <Row words={row1} dir="band-l" cls="font-display-wide text-[clamp(3.2rem,9vw,9.5rem)] leading-[1.05] text-bone" />
      <Row words={marqueeDisciplines} dir="band-r" cls="font-display-wide mt-2 text-[clamp(1.6rem,3.6vw,3.4rem)] leading-tight text-fog" />
    </section>
  );
}
