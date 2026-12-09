import Image from "next/image";
import {
  marqueeDisciplines,
  portalUrl,
  quoteNeeds,
  services,
  showDay,
  site,
  testimonials,
} from "@/lib/content";
import { photos } from "@/lib/photos";

/**
 * Direction preview (not the final homepage). Amber accent, real photography, and the
 * WAV|S portal's design language: production paperwork (call sheet, run of show),
 * wide heavy Archivo titles, thick ink rules, pencil-vs-ink states.
 */

function Wordmark({ className = "text-[1.65rem]" }: { className?: string }) {
  return (
    <span className={`font-wordmark leading-none ${className}`}>
      WAV<span className="text-beam">|</span>S
    </span>
  );
}

function ArrowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="group inline-flex items-center gap-3 border-b-2 border-bone/30 pb-1 font-semibold text-bone transition-colors hover:border-beam hover:text-beam"
    >
      {children}
      <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1.5">
        →
      </span>
    </a>
  );
}

/** Section head in the portal's style: a thick rule, the title, and an optional note to the right. */
function SectionHead({ title, note, id }: { title: React.ReactNode; note?: string; id?: string }) {
  return (
    <div id={id} className="flex flex-wrap items-end justify-between gap-4 border-t-[3px] border-bone pt-4">
      <h2 className="font-display-wide text-display-lg">{title}</h2>
      {note && <p className="max-w-xs text-fog">{note}</p>}
    </div>
  );
}

const serviceRows = [
  { service: services[0], photo: photos.switcherOperatorOnAir, side: "left", pos: "50% 60%" },
  { service: services[1], photo: photos.hangingParOnTruss, side: "right", pos: "50% 40%" },
  { service: services[2], photo: photos.lightingConsole, side: "left", pos: "40% 40%" },
] as const;

const strip = [
  { p: photos.crewCoilingCable, h: "h-[26rem]" },
  { p: photos.gimbalCameraOperator, h: "h-[20rem] self-end" },
  { p: photos.switcherMultiview, h: "h-[24rem]" },
  { p: photos.crewRoadcaseSmiling, h: "h-[28rem]" },
  { p: photos.propresenterOperator, h: "h-[20rem] self-start" },
  { p: photos.cameraMonitorCloseup, h: "h-[25rem] self-end" },
];

function RunRow({ t, what, note }: { t: string; what: string; note: string }) {
  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-4 border-b border-rail py-3 md:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)]">
      <span className="font-display-wide text-xl tabular-nums whitespace-nowrap md:text-2xl">{t}</span>
      <span className="font-semibold">{what}</span>
      <span className="col-start-2 text-fog md:col-start-3">{note}</span>
    </li>
  );
}

/** A request form drawn as a call sheet on white paper. Not wired up in the preview. */
function QuoteSheet() {
  const field =
    "w-full border-0 border-b-2 border-[#cfcfcf] bg-transparent px-0 py-2 text-lg text-[#111] placeholder:text-[#9a9a9a] focus:border-[#111] focus:outline-none";
  return (
    <form
      aria-label="Request a quote"
      className="bg-white p-6 text-[#111] shadow-[0_30px_80px_rgba(0,0,0,.45)] md:p-10"
    >
      <div className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-[#111] pb-4">
        <div>
          <Wordmark className="text-2xl text-[#111]" />
          <h3 className="font-display-wide mt-3 text-3xl md:text-4xl">Quote request</h3>
          <p className="mt-1 text-[#666]">Tell us about the show. We&apos;ll come back with a plan and a price.</p>
        </div>
        <div className="grid min-w-[9rem] justify-items-center border-[3px] border-[#111] px-4 py-2 text-center">
          <span className="text-xs font-semibold tracking-wider text-[#666] uppercase">Call time</span>
          <b className="font-display-wide text-3xl">TBD</b>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <label className="grid gap-1 text-sm font-semibold text-[#666]">
          Event
          <input className={field} name="event" placeholder="Spring youth conference" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-[#666]">
          Date(s)
          <input className={field} name="date" placeholder="March 14–16" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-[#666]">
          Venue / city
          <input className={field} name="venue" placeholder="Convention center, Green Bay" />
        </label>
        <label className="grid gap-1 text-sm font-semibold text-[#666]">
          Expected crowd
          <input className={field} name="crowd" inputMode="numeric" placeholder="800" />
        </label>
      </div>

      <fieldset className="mt-8">
        <legend className="text-sm font-semibold text-[#666]">What you need</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {quoteNeeds.map((n) => (
            <label
              key={n}
              className="cursor-pointer rounded-full border-[1.5px] border-dashed border-[#9a9a9a] px-4 py-2 font-semibold text-[#6a6a6a] select-none has-[:checked]:border-solid has-[:checked]:border-[#111] has-[:checked]:bg-[#111] has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#e07f05]"
            >
              <input type="checkbox" name="needs" value={n} className="sr-only" />
              {n}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-[#666]">Dashed is penciled in. Tap to ink it.</p>
      </fieldset>

      <label className="mt-8 grid gap-1 text-sm font-semibold text-[#666]">
        Anything else
        <textarea className={field + " min-h-24 resize-y"} name="notes" placeholder="Run of show, band, stream, budget…" />
      </label>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t-2 border-[#111] pt-6">
        <p className="text-[#666]">
          Or email <span className="font-semibold text-[#111]">{site.email}</span>
        </p>
        <button type="button" className="label-wide bg-[#111] px-6 py-4 text-white hover:bg-beam-deep">
          {site.cta.quote}
        </button>
      </div>
    </form>
  );
}

export default function Home() {
  const [jordan, lee] = testimonials;
  return (
    <main className="flex-1">
      {/* Hero */}
      <section className="relative min-h-[100svh] overflow-hidden">
        <Image
          src={photos.stageTrussLedEmpty.src}
          alt={photos.stageTrussLedEmpty.alt}
          fill
          priority
          sizes="100vw"
          placeholder="blur"
          className="object-cover"
          style={{ objectPosition: "50% 42%" }}
        />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/40 to-obsidian/60" />

        <header className="relative z-10 flex items-center justify-between px-6 py-6 md:px-10">
          <Wordmark />
          <nav className="label-wide hidden items-center gap-8 text-bone/80 md:flex">
            <a href="#services" className="hover:text-bone">Services</a>
            <a href="#work" className="hover:text-bone">Our Work</a>
            <a href="#team" className="hover:text-bone">Our Team</a>
            <a href="#quote" className="hover:text-bone">Contact</a>
            <a href="#quote" className="bg-beam px-4 py-2.5 text-obsidian hover:bg-bone">
              {site.cta.quote}
            </a>
          </nav>
        </header>

        <div className="relative z-10 flex min-h-[calc(100svh-5.5rem)] flex-col justify-end px-6 pb-10 md:px-10 md:pb-14">
          <h1 className="font-display-wide text-display-xl">
            Audio.
            <br />
            Video.
            <br />
            <span className="text-beam">Lighting.</span>
          </h1>
          <div className="mt-8 flex flex-col gap-8 border-t-[3px] border-bone pt-6 md:flex-row md:items-end md:justify-between">
            <p className="max-w-md text-lg leading-snug text-bone/85">
              Live events, permanent installs and operator training, run by a crew out of{" "}
              {site.location}.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <a href="#quote" className="label-wide bg-beam px-6 py-4 text-obsidian hover:bg-bone">
                {site.cta.primary}
              </a>
              <ArrowLink href="#services">What we do</ArrowLink>
            </div>
          </div>
        </div>
      </section>

      {/* Discipline band */}
      <section aria-label="Disciplines" className="overflow-hidden border-b border-rail py-5">
        <p className="font-display-wide whitespace-nowrap text-3xl text-bone/90 md:text-4xl">
          {[...marqueeDisciplines, ...marqueeDisciplines].map((d, i) => (
            <span key={i}>
              {d}
              <span className="mx-5 text-beam">|</span>
            </span>
          ))}
        </p>
      </section>

      {/* Services: editorial rows */}
      <section className="px-6 py-24 md:px-10 md:py-32">
        <SectionHead id="services" title="What we do" note="Event production, permanent systems, and teaching your team to run them." />

        <div className="mt-16 space-y-28 md:space-y-36">
          {serviceRows.map(({ service, photo, side, pos }, i) => (
            <article
              key={service.slug}
              className={"grid items-end gap-8 md:grid-cols-12 md:gap-10 " + (i === 1 ? "md:pl-[8%]" : "")}
            >
              <div
                className={
                  "relative overflow-hidden " +
                  (side === "left"
                    ? "aspect-[4/3] md:col-span-7"
                    : "aspect-[4/5] md:order-2 md:col-span-5 md:col-start-8")
                }
              >
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  fill
                  sizes="(min-width: 768px) 58vw, 100vw"
                  placeholder="blur"
                  className="object-cover"
                  style={{ objectPosition: pos }}
                />
              </div>
              <div
                className={
                  side === "left" ? "md:col-span-5 md:pb-4" : "md:order-1 md:col-span-6 md:col-start-1 md:pb-16"
                }
              >
                <h3 className="font-display-wide text-display-md">{service.name}</h3>
                <p className="label-wide mt-3 text-beam">{service.title}</p>
                <p className="mt-5 max-w-md text-lg leading-relaxed text-fog">{service.summary}</p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {service.audiences.map((a) => (
                    <li key={a} className="rounded-full border-[1.5px] border-rail px-3 py-1 text-sm text-bone/80">
                      {a}
                    </li>
                  ))}
                </ul>
                <div className="mt-8">
                  <ArrowLink href={`/services/${service.slug}`}>More on {service.name}</ArrowLink>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* A show day, written like a call sheet */}
      <section className="bg-charcoal px-6 py-24 md:px-10 md:py-28">
        <SectionHead title="A show day with us" note="Every show is different. This is how a typical one runs." />
        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <h3 className="border-b-2 border-bone pb-2 font-semibold">Before the show</h3>
            <ol>
              {showDay.before.map((r) => (
                <RunRow key={r.t} {...r} />
              ))}
            </ol>
          </div>
          <div>
            <div className="flex items-end justify-between gap-4 border-b-2 border-bone pb-2">
              <h3 className="font-semibold">Show day</h3>
              <span className="label-wide text-beam">Crew call 7:00a</span>
            </div>
            <ol>
              {showDay.day.map((r) => (
                <RunRow key={r.t} {...r} />
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Testimonials beside the show they're about */}
      <section className="grid md:grid-cols-2">
        <div className="relative aspect-[4/5] md:aspect-auto md:min-h-[46rem]">
          <Image
            src={photos.fohCrewLaughing.src}
            alt={photos.fohCrewLaughing.alt}
            fill
            sizes="(min-width: 768px) 50vw, 100vw"
            placeholder="blur"
            className="object-cover"
          />
        </div>
        <div className="flex flex-col justify-center gap-14 px-6 py-16 md:px-16">
          <figure className="border-t-[3px] border-bone pt-6">
            <blockquote className="text-3xl leading-[1.15] font-semibold tracking-tight md:text-[2.4rem]">
              “{jordan.quote}”
            </blockquote>
            <figcaption className="mt-6">
              <span className="block font-semibold">{jordan.name}</span>
              <span className="text-fog">{jordan.org}</span>
            </figcaption>
          </figure>
          <figure className="border-t border-rail pt-6">
            <blockquote className="text-xl leading-snug font-semibold text-bone/90">“{lee.quote}”</blockquote>
            <figcaption className="mt-4">
              <span className="block font-semibold">{lee.name}</span>
              <span className="text-fog">{lee.org}</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Behind-the-scenes strip */}
      <section id="work" aria-label="Behind the scenes" className="overflow-x-auto py-20 [scrollbar-width:none]">
        <div className="flex w-max items-start gap-4 px-6 md:px-10">
          {strip.map(({ p, h }) => (
            <div key={p.alt} className={`relative aspect-[4/5] shrink-0 overflow-hidden ${h}`}>
              <Image src={p.src} alt={p.alt} fill sizes="22rem" placeholder="blur" className="object-cover" />
            </div>
          ))}
        </div>
      </section>

      {/* Crew photo, then the quote sheet */}
      <section id="team" className="relative">
        <div className="relative aspect-[3/2] max-h-[85svh] w-full">
          <Image
            src={photos.crewGroupOnStage.src}
            alt={photos.crewGroupOnStage.alt}
            fill
            sizes="100vw"
            placeholder="blur"
            className="object-cover"
            style={{ objectPosition: "50% 35%" }}
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-obsidian via-transparent to-transparent" />
        </div>
        <div id="quote" className="relative -mt-20 grid gap-12 px-6 pb-24 md:-mt-36 md:px-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start">
          <div className="lg:pt-40">
            <h2 className="font-display-wide text-display-lg">
              Got a show
              <br />
              coming up?
            </h2>
            <p className="mt-6 max-w-sm text-lg text-fog">
              Send us the basics and we&apos;ll put together a plan and a price.
            </p>
          </div>
          <QuoteSheet />
        </div>
      </section>

      <footer className="grid gap-8 border-t-[3px] border-bone px-6 py-10 md:grid-cols-3 md:items-end md:px-10">
        <div>
          <Wordmark />
          <p className="mt-2 text-fog">Wisconsin Audio &amp; Video Services</p>
        </div>
        <p className="text-fog">
          {site.location}
          <br />
          <span className="text-bone">{site.email}</span>
        </p>
        <p className="md:text-right">
          <a href={portalUrl} className="label-wide text-fog hover:text-bone">
            Crew login →
          </a>
        </p>
      </footer>
    </main>
  );
}
