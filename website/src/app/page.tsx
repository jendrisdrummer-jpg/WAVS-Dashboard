import Image from "next/image";
import {
  portalUrl,
  services,
  showSteps,
  site,
  testimonials,
} from "@/lib/content";
import { photos } from "@/lib/photos";
import { QuoteSheet } from "@/components/sections/QuoteSheet";
import { HeroReel } from "@/components/sections/HeroReel";
import { Switcher } from "@/components/sections/Switcher";
import { TypeBand } from "@/components/sections/TypeBand";
import { OnAirBar } from "@/components/layout/OnAirBar";
import { Islands } from "@/components/motion/Islands";
import { Wordmark } from "@/components/ui/Wordmark";
import portalInbox from "@/assets/portal/portal-request-inbox.jpg";
import portalSigning from "@/assets/portal/portal-quote-signing.jpg";

/**
 * Direction preview (not the final homepage). Amber accent, real photography, and the
 * WAV|S portal's design language: production paperwork (call sheet, run of show),
 * wide heavy Archivo titles, thick ink rules, pencil-vs-ink states.
 */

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
  { p: photos.crewDuoOnStage, h: "h-[24rem]" },
  { p: photos.crewRoadcaseSmiling, h: "h-[28rem]" },
  { p: photos.propresenterOperator, h: "h-[20rem] self-start" },
  { p: photos.cameraMonitorCloseup, h: "h-[25rem] self-end" },
];

type Shot = { src: import("next/image").StaticImageData; alt: string; caption: string; paper?: boolean; pos?: string };
const stepShots: Shot[] = [
  { src: portalInbox, alt: "A quote request from the website as it appears in the WAV|S portal", caption: "Your request, as it lands in our portal. (Sample request.)", paper: true, pos: "50% 0%" },
  { src: photos.stageTrussLedEmpty.src, alt: photos.stageTrussLedEmpty.alt, caption: "Built for the room: truss, LED and lights, up before doors." },
  { src: portalSigning, alt: "The online quote page with a drawn signature, ready to sign and accept", caption: "The quote page you sign, on a phone or laptop. (Sample quote, prices blurred.)", paper: true, pos: "50% 0%" },
  { src: photos.switcherMultiview.src, alt: photos.switcherMultiview.alt, caption: "Countdown on the multiview. Show time." },
];

function StepShot({ shot, className = "", ...rest }: { shot: Shot; className?: string; "data-shot"?: number }) {
  return (
    <figure className={className} {...rest}>
      <div className={"relative aspect-[4/3] overflow-hidden " + (shot.paper ? "bg-white ring-1 ring-rail" : "")}>
        <Image src={shot.src} alt={shot.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" placeholder="blur" className="object-cover" style={{ objectPosition: shot.pos }} />
      </div>
      <figcaption className="mt-3 text-sm text-fog">{shot.caption}</figcaption>
    </figure>
  );
}

export default function Home() {
  const [jordan, lee] = testimonials;
  return (
    <main className="flex-1">
      <OnAirBar />
      <HeroReel
        header={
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
        }
      />

      <Switcher />

      <TypeBand />

      {/* Services: editorial rows */}
      <section id="services" className="scroll-mt-14 px-6 py-24 md:px-10 md:py-32">
        <SectionHead title="What we do" note="Event production, permanent systems, and teaching your team to run them." />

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

      {/* How a show comes together: four steps, no clock times (every show runs on its own).
          Wide screens: the steps scroll past a sticky picture that follows along (lib/steps.ts).
          Two of the pictures are the real portal (sample data): the request inbox and the quote page. */}
      <section id="process" data-steps data-active="0" className="bg-charcoal px-6 py-24 md:px-10 md:py-28">
        <SectionHead
          title={<>How a show<br />comes together</>}
          note="No two shows look the same. A breakfast keynote and a three-day conference run on different clocks. The steps don't change."
        />
        <div className="mt-12 lg:grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
          <ol>
            {showSteps.map((s, i) => (
              <li key={s.step} data-step={i} className="step border-t-2 border-bone/80 pt-5 pb-14 lg:min-h-[58svh] lg:pb-0">
                <span className="font-display-wide block text-display-md leading-none">
                  {s.step}
                  <span className="text-beam">.</span>
                </span>
                <h3 className="mt-5 font-semibold">{s.what}</h3>
                <p className="mt-2 max-w-sm leading-relaxed text-fog">{s.note}</p>
                <StepShot shot={stepShots[i]} className="mt-8 lg:hidden" />
              </li>
            ))}
          </ol>
          <div aria-hidden className="hidden lg:block">
            <div className="sticky top-28 aspect-[4/3]">
              {stepShots.map((shot, i) => (
                <StepShot key={i} shot={shot} data-shot={i} className="step-shot absolute inset-0" />
              ))}
            </div>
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
      <section id="work" aria-label="Behind the scenes" className="scroll-mt-14 overflow-x-auto py-20 [scrollbar-width:none]">
        <div className="flex w-max items-start gap-4 px-6 md:px-10">
          {strip.map(({ p, h }) => (
            <div key={p.alt} className={`relative aspect-[4/5] shrink-0 overflow-hidden ${h}`}>
              <Image src={p.src} alt={p.alt} fill sizes="22rem" placeholder="blur" className="object-cover" />
            </div>
          ))}
        </div>
      </section>

      {/* Crew photo, then the quote sheet */}
      <section id="team" className="relative scroll-mt-14">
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
        <div id="quote" className="relative -mt-20 scroll-mt-14 px-6 pb-24 md:-mt-36 md:px-10">
          <QuoteSheet
            intro={
              <>
                <h2 className="font-display-wide text-display-lg">
                  Got a show
                  <br />
                  coming up?
                </h2>
                <p className="mt-6 max-w-sm text-lg text-fog">
                  Send us the basics and we&apos;ll put together a plan and a price.
                </p>
              </>
            }
          />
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
      <Islands />
    </main>
  );
}
