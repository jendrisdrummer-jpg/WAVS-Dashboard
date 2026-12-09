/**
 * The "Request a Quote" menu. The trigger is a real link to #quote; with JS it opens a short list
 * of jobs instead. Picking one closes the menu, inks that need on the form (and tells the call
 * sheet), scrolls to the form and puts the cursor in it. Plain DOM so the static preview runs it.
 */
export function initQuoteMenu(menu: HTMLElement): () => void {
  const trigger = menu.querySelector<HTMLAnchorElement>("[data-qmenu-trigger]");
  const panel = menu.querySelector<HTMLElement>("[data-qmenu-panel]");
  if (!trigger || !panel) return () => {};
  const items = () => Array.from(panel.querySelectorAll<HTMLAnchorElement>("a[data-need]"));

  const open = (focusFirst: boolean) => {
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    if (focusFirst) items()[0]?.focus();
  };
  const close = (refocus: boolean) => {
    if (panel.hidden) return;
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (refocus) trigger.focus();
  };

  const onTrigger = (e: MouseEvent) => {
    e.preventDefault();
    if (panel.hidden) open(e.detail === 0); // keyboard "click" (Enter) moves focus into the menu
    else close(false);
  };

  const onPick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-need]");
    if (!a) return;
    close(false);
    const form = document.querySelector<HTMLFormElement>("#quote form");
    if (!form) return;
    const need = a.dataset.need;
    if (need) {
      const box = form.querySelector<HTMLInputElement>(`input[name="needs"][value="${CSS.escape(need)}"]`);
      if (box && !box.checked) {
        box.checked = true;
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    // Let the link scroll to #quote, then put the cursor in the form without a second jump.
    const field = form.querySelector<HTMLElement>(`[name="${a.dataset.focus || "name"}"]`);
    requestAnimationFrame(() => field?.focus({ preventScroll: true }));
  };

  const onKey = (e: KeyboardEvent) => {
    if (panel.hidden) return;
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      list[(i + step + list.length) % list.length]?.focus();
    }
  };

  const onOutside = (e: Event) => {
    if (!menu.contains(e.target as Node)) close(false);
  };

  trigger.addEventListener("click", onTrigger);
  panel.addEventListener("click", onPick);
  menu.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onOutside);
  document.addEventListener("focusin", onOutside);
  return () => {
    trigger.removeEventListener("click", onTrigger);
    panel.removeEventListener("click", onPick);
    menu.removeEventListener("keydown", onKey);
    document.removeEventListener("pointerdown", onOutside);
    document.removeEventListener("focusin", onOutside);
  };
}
