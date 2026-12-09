import { initCallSheet } from "./callsheet";
import { initOnAir } from "./onair";
import { initQuoteMenu } from "./quotemenu";
import { initSteps } from "./steps";
import { initSwitcher } from "./switcher";

/**
 * Starts every interactive piece of the homepage. Each is plain DOM code keyed off a data
 * attribute, so the site (via `<Islands />`) and the static preview export run the same code.
 */
const pieces: [string, (el: HTMLElement) => () => void][] = [
  ["[data-switcher]", initSwitcher],
  ["[data-steps]", initSteps],
  ["[data-callsheet]", initCallSheet],
  ["[data-onair]", initOnAir],
  ["[data-qmenu]", initQuoteMenu],
];

export function initIslands(doc: Document = document): () => void {
  const stops = pieces.flatMap(([sel, init]) => [...doc.querySelectorAll<HTMLElement>(sel)].map((el) => init(el)));
  return () => stops.forEach((stop) => stop());
}
