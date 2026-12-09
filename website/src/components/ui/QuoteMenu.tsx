import { site } from "@/lib/content";

/**
 * "Request a Quote" that asks what kind of job first. Each choice jumps to the form with that need
 * already inked (lib/quotemenu.ts). Without JS the trigger is a plain link to the form.
 * `up` opens the menu above the button (used at the bottom of the hero).
 */
const choices = [
  { label: "Live event", note: "Sound, video and lighting for a show", need: "" },
  { label: "Installation", note: "A permanent system for your room", need: "Installation" },
  { label: "Training", note: "Teach your team to run it", need: "Training" },
  { label: "Just talk", note: "Not sure yet? Tell us about it", need: "", focus: "notes" },
];

export function QuoteMenu({ className, up = false, label = site.cta.quote }: { className: string; up?: boolean; label?: string }) {
  return (
    <div data-qmenu className="relative">
      <a href="#quote" data-qmenu-trigger aria-haspopup="true" aria-expanded="false" className={className}>
        {label}
      </a>
      <div
        data-qmenu-panel
        hidden
        className={
          "qmenu absolute z-50 w-72 border border-rail bg-obsidian text-left text-base font-normal tracking-normal normal-case [font-stretch:100%] " +
          (up ? "bottom-full left-0 mb-2 md:right-0 md:left-auto" : "top-full right-0 mt-2")
        }
      >
        <p className="label-wide border-b border-rail px-4 py-3 text-xs text-fog">What&apos;s the job?</p>
        <ul>
          {choices.map((c) => (
            <li key={c.label}>
              <a
                href="#quote"
                data-need={c.need}
                data-focus={c.focus ?? "name"}
                className="qmenu-item group flex items-baseline justify-between gap-3 border-b border-rail px-4 py-3 last:border-b-0 hover:bg-graphite focus-visible:bg-graphite"
              >
                <span>
                  <span className="block font-semibold tracking-normal text-bone">{c.label}</span>
                  <span className="block text-sm font-normal tracking-normal text-fog">{c.note}</span>
                </span>
                <span aria-hidden className="text-bone/50 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-beam">→</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
