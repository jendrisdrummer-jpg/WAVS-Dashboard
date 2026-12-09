/**
 * All WAV|S site copy lives here. Brand and service text is verbatim from the client.
 * Anything marked `placeholder: true` / TODO(content) is NOT real and must be replaced
 * with facts from WAV|S before launch. Never invent metrics, clients or projects.
 */

export const site = {
  name: "WAV|S",
  plainName: "WAVS",
  email: "contact@wavspro.com",
  location: "Green Bay, Wisconsin",
  url: "https://wavspro.com",
  description:
    "Professional audio, video and lighting for live events, permanent installations and operator training. Based in Green Bay, Wisconsin.",
  cta: {
    primary: "Contact Us Today",
    quote: "Request a Quote",
  },
  // TODO(content): owners to supply. Each shows on the page only once it's filled in.
  phone: null as string | null, // e.g. "(920) 555-0100"
  replyPromise: null as string | null, // e.g. "We reply within one business day."
};

export type NavItem = { label: string; href: string; children?: NavItem[] };

export const nav: NavItem[] = [
  {
    label: "Services",
    href: "/services",
    children: [
      { label: "Live Events", href: "/services/live-events" },
      { label: "Installation", href: "/services/installation" },
      { label: "Training", href: "/services/training" },
    ],
  },
  { label: "Our Work", href: "/work" },
  { label: "Our Team", href: "/team" },
  { label: "Contact", href: "/contact" },
];

export type Service = {
  slug: "live-events" | "installation" | "training";
  number: string;
  name: string;
  title: string;
  summary: string;
  audiences: string[];
  capabilities: string[];
};

export const services: Service[] = [
  {
    slug: "live-events",
    number: "01",
    name: "Live Events",
    title: "Event AVL Services",
    summary:
      "Crystal-clear sound, LED video walls/visuals, and dynamic lighting for corporate events, concerts, youth conferences, and weddings. Let us handle the tech while you create unforgettable moments.",
    audiences: ["Corporate events", "Concerts", "Youth conferences", "Weddings"],
    capabilities: ["Sound", "LED video walls & visuals", "Dynamic lighting"],
  },
  {
    slug: "installation",
    number: "02",
    name: "Installation",
    title: "Permanent AVL Installation",
    summary:
      "Turnkey sound, video, and lighting design and integration for houses of worship, auditoriums, schools, conference rooms, and event spaces.",
    audiences: ["Houses of worship", "Auditoriums", "Schools", "Conference rooms", "Event spaces"],
    capabilities: ["Sound design", "Video design", "Lighting design", "System integration"],
  },
  {
    slug: "training",
    number: "03",
    name: "Training",
    title: "Expert AVL Training",
    summary:
      "Hands-on operator training (audio mixing, lighting control, live streaming) for church tech teams, schools, and event staff so they can run their systems with confidence.",
    audiences: ["Church tech teams", "Schools", "Event staff"],
    capabilities: ["Audio mixing", "Lighting control", "Live streaming"],
  },
];

export const testimonials = [
  {
    quote:
      "WAVS offers more than just a contracted service; they deliver a personalized experience. Their team operates at a high level and contributes to the success of our events.",
    name: "Jordan Herman",
    org: "Wisconsin Youth Ministries",
  },
  {
    quote:
      "WAV|S Helped us go to the next level with both our in-person and online Experience! They went beyond my expectations, I would recommend them to anyone!",
    name: "Lee Endris",
    org: "Meadowbrook Church",
  },
];

/**
 * Selected work: named projects, each with the client's own words. Only facts we have: the event
 * name, the client, the years, and their quote. Owners confirmed (Dec 2026): WYC is Wisconsin Youth
 * Ministries' conference, we ran it in 2024 and 2025 and are booked for 2026, and both clients are
 * happy to be named. TODO(content): what we ran at each, and a Meadowbrook photo.
 */
export const work = [
  {
    project: "WYC",
    client: "Wisconsin Youth Ministries",
    kind: "Youth conference",
    years: "2024 · 2025 · back for 2026",
    testimonial: testimonials[0],
  },
  {
    project: "Meadowbrook Church",
    client: "Meadowbrook Church",
    kind: "In-person & online",
    years: null as string | null,
    testimonial: testimonials[1],
  },
];

export const marqueeDisciplines = [
  "Audio Mixing",
  "LED Walls",
  "Multi-Cam IMAG",
  "Lighting Design",
  "System Integration",
  "Live Streaming",
];

export const heroBeats = ["Audio.", "Video.", "Lighting."];
export const heroBeatsAlt = ["Events.", "Installs.", "Training."];

// TODO(content): replace with real WAV|S numbers. These are layout placeholders only.
export const metrics = [
  { value: "000+", label: "Events produced", placeholder: true },
  { value: "00", label: "Venues installed", placeholder: true },
  { value: "000+", label: "Operators trained", placeholder: true },
  { value: "00", label: "Years in production", placeholder: true },
];

export const portalUrl = "https://portal.wavspro.com";

/**
 * "A show day" run of show, written like a call sheet.
 * TODO(content): a typical day drafted from standard production practice; owners to confirm wording/times.
 */

/**
 * How a show comes together. No times on purpose: a one-room meeting and a three-day conference
 * run on very different clocks, but every show goes through these four steps.
 * "Sign" is real: quotes are signed online through the portal (/q/<token>), no account needed.
 */
export const showSteps = [
  { step: "Ask", what: "Tell us about the show", note: "Date, room, crowd and what you need. The form below goes straight to our desk." },
  { step: "Plan", what: "We size it to the show", note: "Crew, gear and schedule built around your room, your run of show and your budget." },
  { step: "Sign", what: "Review the quote online", note: "You get a link to the quote. Read it, sign it on your phone or laptop. No account to set up." },
  { step: "Show", what: "Our crew runs it", note: "Load-in, the show itself, and load-out. You get to focus on your event." },
];

export const quoteNeeds = ["Audio", "Lighting", "LED wall", "Cameras & IMAG", "Live stream", "Installation", "Training"];

/**
 * Proof strip in the opening. Numbers are the owners' own counts (Dec 2026, "probably 30+" and
 * "probably 20"), rounded down with a +. TODO(content): owners to confirm before launch.
 * Shows run (32+) and people trained (40) are held back until they're bigger.
 */
export const proof = [
  { big: "30+", small: "churches & ministries served" },
  { big: "20+", small: "permanent systems installed" },
  { big: "One crew", small: "audio, video and lighting" },
  { big: "Signed online", small: "quotes, no account needed" },
];
