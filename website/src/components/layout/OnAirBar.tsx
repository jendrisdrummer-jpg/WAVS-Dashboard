import { Wordmark } from "@/components/ui/Wordmark";
import { site } from "@/lib/content";

const items = [
  { id: "services", label: "Services" },
  { id: "work", label: "Our Work" },
  { id: "team", label: "Our Team" },
  { id: "quote", label: "Contact" },
];

/**
 * Drops in once the hero is scrolled past. The section you're reading gets a red tally light, like
 * the tally on a camera that's live (lib/onair.ts). Phones show the section's name beside the light.
 * Starts hidden and inert; the script shows it, so without JS it simply never appears.
 */
export function OnAirBar() {
  return (
    <div data-onair inert className="onair fixed inset-x-0 top-0 z-40 border-b border-rail bg-obsidian">
      <div className="flex h-14 items-center justify-between gap-4 px-6 md:px-10">
        <a href="#top" aria-label="WAV|S, back to top">
          <Wordmark className="text-xl" />
        </a>
        <nav aria-label="Sections" className="label-wide hidden items-center gap-7 text-xs text-bone/60 md:flex">
          {items.map((it) => (
            <a key={it.id} href={`#${it.id}`} data-for={it.id} className="onair-link flex items-center gap-2 hover:text-bone">
              <span aria-hidden className="tally-dot" />
              {it.label}
            </a>
          ))}
          <a href="#quote" className="bg-beam px-3.5 py-2 text-obsidian hover:bg-bone">
            {site.cta.quote}
          </a>
        </nav>
        <div className="label-wide flex items-center gap-3 text-xs md:hidden">
          <span aria-hidden className="tally-dot tally-mobile" />
          <span data-onair-label className="text-bone/80" />
          <a href="#quote" className="ml-2 bg-beam px-3 py-2 text-obsidian">
            Quote
          </a>
        </div>
      </div>
    </div>
  );
}
