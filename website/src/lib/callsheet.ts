/**
 * The live call sheet beside the quote form (markup in `QuoteSheet.tsx`). As people fill in the
 * form, the sheet fills in with what they've typed and ticked: nothing invented, no prices.
 * Status goes Blank → Draft (dashed, pencil) once anything is filled in. "Received" (solid, ink)
 * and the "On our desk" stamp come from React (`data-sent` on the root) once the portal has it.
 *
 * Hooks: `[data-cs="name"]` etc. (text slots), `[data-cs-need="Audio"]` (department rows),
 * `[data-cs-status]`. Plain DOM, so the static preview runs the same code.
 */
const EMPTY = "—";

const day = (iso: string) => {
  const d = new Date(iso + "T12:00:00Z");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
};

export function datesLine(start: string, end: string) {
  if (!start) return "";
  const a = day(start);
  if (!a) return "";
  if (!end || end <= start) return a;
  const b = day(end);
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
  return `${a} – ${b} · ${days} days`;
}

export function initCallSheet(root: HTMLElement): () => void {
  const slot = (k: string) => root.querySelector<HTMLElement>(`[data-cs="${k}"]`);
  const status = root.querySelector<HTMLElement>("[data-cs-status]");

  function read() {
    const form = root.querySelector("form");
    if (!form) return; // after a successful send the form is gone; the sheet keeps what was sent
    const f = new FormData(form);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    const put = (k: string, text: string) => {
      const el = slot(k);
      if (!el) return;
      el.textContent = text || EMPTY;
      el.toggleAttribute("data-empty", !text);
    };
    put("event", v("event"));
    put("client", [v("organization"), v("name")].filter(Boolean).join(" · "));
    put("dates", datesLine(v("startDate"), v("endDate")));
    put("venue", v("venue"));
    const crowd = v("attendance").replace(/[^\d]/g, "");
    put("crowd", crowd ? Number(crowd).toLocaleString("en-US") : "");

    const needs = new Set(f.getAll("needs").map(String));
    root.querySelectorAll<HTMLElement>("[data-cs-need]").forEach((row) => {
      row.toggleAttribute("data-on", needs.has(row.dataset.csNeed ?? ""));
    });

    const any = ["event", "name", "organization", "startDate", "venue", "attendance", "notes"].some((k) => v(k)) || needs.size > 0;
    if (status && !root.hasAttribute("data-sent")) status.textContent = any ? "Draft" : "Blank";
  }

  root.addEventListener("input", read);
  root.addEventListener("change", read);
  read();
  return () => {
    root.removeEventListener("input", read);
    root.removeEventListener("change", read);
  };
}
