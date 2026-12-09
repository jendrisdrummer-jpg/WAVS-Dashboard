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
} as const;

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
