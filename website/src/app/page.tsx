import Image from "next/image";
import { marqueeDisciplines, services, site, testimonials } from "@/lib/content";
import { photos } from "@/lib/photos";

/**
 * Direction preview (not the final homepage): amber accent, real photography,
 * editorial layout, no generic AI-site patterns. The real build follows plan approval.
 */

function Wordmark() {
  return (
    <span className="font-display-condensed text-3xl leading-none">
      WAV<span className="text-beam">|</span>S
    </span>
  );
}

function ArrowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="group label-wide inline-flex items-center gap-3 border-b border-bone/30 pb-1 text-bone transition-colors hover:border-beam hover:text-beam"
    >
      {children}
      <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1.5">
        →
      </span>
    </a>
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

export default function Home() {
  const [jordan] = testimonials;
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
            <a href="#contact" className="hover:text-bone">Contact</a>
            <a href="#contact" className="bg-beam px-4 py-2.5 text-obsidian hover:bg-bone">
              {site.cta.quote}
            </a>
          </nav>
        </header>

        <div className="relative z-10 flex min-h-[calc(100svh-5.5rem)] flex-col justify-end px-6 pb-10 md:px-10 md:pb-14">
          <h1 className="font-display-condensed text-display-xl">
            Audio.
            <br />
            Video.
            <br />
            <span className="text-beam">Lighting.</span>
          </h1>
          <div className="mt-8 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <p className="max-w-md text-lg leading-snug text-bone/85">
              Live events, permanent installs and operator training, run by a crew out of{" "}
              {site.location}.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <a href="#contact" className="label-wide bg-beam px-6 py-4 text-obsidian hover:bg-bone">
                {site.cta.primary}
              </a>
              <ArrowLink href="#services">What we do</ArrowLink>
            </div>
          </div>
        </div>
      </section>

      {/* Discipline band */}
      <section aria-label="Disciplines" className="overflow-hidden border-y border-rail py-5">
        <p className="font-display-condensed whitespace-nowrap text-4xl text-bone/90 md:text-5xl">
          {[...marqueeDisciplines, ...marqueeDisciplines].map((d, i) => (
            <span key={i}>
              {d}
              <span className="mx-5 text-beam">|</span>
            </span>
          ))}
        </p>
      </section>

      {/* Services: editorial rows, each its own rhythm */}
      <section id="services" className="px-6 py-24 md:px-10 md:py-32">
        <h2 className="font-display-condensed text-display-lg max-w-5xl">
          Events. Installs. <span className="text-beam">Training.</span>
        </h2>

        <div className="mt-20 space-y-28 md:space-y-40">
          {serviceRows.map(({ service, photo, side, pos }, i) => (
            <article
              key={service.slug}
              className={
                "grid items-end gap-8 md:grid-cols-12 md:gap-10 " +
                (i === 1 ? "md:pl-[8%]" : "")
              }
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
                  side === "left"
                    ? "md:col-span-5 md:pb-4"
                    : "md:order-1 md:col-span-6 md:col-start-1 md:pb-16"
                }
              >
                <h3 className="font-display-condensed text-display-md">{service.name}</h3>
                <p className="label-wide mt-4 text-beam">{service.title}</p>
                <p className="mt-5 max-w-md text-lg leading-relaxed text-fog">{service.summary}</p>
                <div className="mt-8">
                  <ArrowLink href={`/services/${service.slug}`}>{service.name}</ArrowLink>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Testimonial beside the show it's about */}
      <section className="grid border-y border-rail md:grid-cols-2">
        <div className="relative aspect-[4/5] md:aspect-auto md:min-h-[44rem]">
          <Image
            src={photos.fohCrewLaughing.src}
            alt={photos.fohCrewLaughing.alt}
            fill
            sizes="(min-width: 768px) 50vw, 100vw"
            placeholder="blur"
            className="object-cover"
          />
        </div>
        <figure className="flex flex-col justify-center px-6 py-16 md:px-16">
          <blockquote className="text-3xl leading-[1.15] font-semibold tracking-tight md:text-[2.6rem]">
            <span className="text-beam">“</span>
            {jordan.quote}”
          </blockquote>
          <figcaption className="mt-10">
            <span className="block font-semibold">{jordan.name}</span>
            <span className="label-wide mt-1 block text-fog">{jordan.org}</span>
          </figcaption>
        </figure>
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

      {/* Crew + closing CTA */}
      <section id="team" className="relative">
        <div className="relative aspect-[3/2] max-h-[90svh] w-full">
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
        <div id="contact" className="relative -mt-24 px-6 pb-20 md:-mt-40 md:px-10">
          <h2 className="font-display-condensed text-display-lg">
            Got a show
            <br />
            coming up?
          </h2>
          <div className="mt-10 flex flex-wrap items-center gap-8">
            <a href={`mailto:${site.email}`} className="label-wide bg-beam px-6 py-4 text-obsidian hover:bg-bone">
              {site.cta.primary}
            </a>
            <a href={`mailto:${site.email}`} className="text-xl text-bone underline decoration-rail underline-offset-8 hover:decoration-beam">
              {site.email}
            </a>
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-6 border-t border-rail px-6 py-10 md:flex-row md:items-center md:justify-between md:px-10">
        <Wordmark />
        <p className="label-wide text-fog">{site.location}</p>
      </footer>
    </main>
  );
}
