/**
 * The bar that drops in once the hero is scrolled past, with a red "on air" tally light beside the
 * section you're reading, like the tally on a camera that's live. Markup in `OnAirBar.tsx`.
 *
 * Hooks: `[data-onair]` (the bar), links with `data-for="services"` etc. matching section ids,
 * `[data-onair-label]` (phones show the current section's name instead of the links).
 */
export function initOnAir(bar: HTMLElement): () => void {
  const hero = document.querySelector<HTMLElement>("[data-hero]");
  const links = [...bar.querySelectorAll<HTMLAnchorElement>("[data-for]")];
  const label = bar.querySelector<HTMLElement>("[data-onair-label]");
  const targets = links
    .map((a) => document.getElementById(a.dataset.for ?? ""))
    .filter((el): el is HTMLElement => !!el);

  const showBar = (on: boolean) => {
    bar.toggleAttribute("data-show", on);
    bar.toggleAttribute("inert", !on); // hidden bar: out of the tab order too
  };

  const heroSeen = new IntersectionObserver(([e]) => showBar(!e.isIntersecting), { threshold: 0 });
  if (hero) heroSeen.observe(hero);
  else showBar(true);

  // A section is "on air" while it crosses the line a third of the way down the screen.
  const live = new Set<string>();
  const paint = () => {
    // Sections can nest (the quote form sits inside Our Team), so the last live one wins.
    const current = targets.map((t) => t.id).filter((id) => live.has(id)).pop() ?? "";
    let name = "";
    for (const a of links) {
      const on = a.dataset.for === current;
      a.toggleAttribute("data-on", on);
      if (on) {
        a.setAttribute("aria-current", "location");
        name = a.textContent ?? "";
      } else a.removeAttribute("aria-current");
    }
    if (label) label.textContent = name;
    bar.toggleAttribute("data-live", !!current);
  };
  const sections = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const id = (e.target as HTMLElement).id;
        if (e.isIntersecting) live.add(id);
        else live.delete(id);
      }
      paint();
    },
    { rootMargin: "-33% 0px -66% 0px" },
  );
  targets.forEach((t) => sections.observe(t));

  return () => {
    heroSeen.disconnect();
    sections.disconnect();
  };
}
