/**
 * "How a show comes together": the step nearest the middle of the screen is the active one. On wide
 * screens a sticky panel beside the steps shows that step's picture (CSS does the swap, keyed off
 * `data-active` on the section). Phones show each picture under its step, so nothing to do there.
 * No scroll-jacking: the page scrolls normally, this only watches.
 */
export function initSteps(root: HTMLElement): () => void {
  const steps = [...root.querySelectorAll<HTMLElement>("[data-step]")];
  if (!steps.length) return () => {};
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) root.dataset.active = (e.target as HTMLElement).dataset.step;
    },
    { rootMargin: "-45% 0px -45% 0px" }, // a thin band across the middle of the screen
  );
  steps.forEach((s) => seen.observe(s));
  return () => seen.disconnect();
}
