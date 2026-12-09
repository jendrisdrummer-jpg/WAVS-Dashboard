"use client";

import { useEffect, useRef } from "react";
import { initSwitcher } from "@/lib/switcher";

/** Wires up the hero switcher (logic lives in lib/switcher.ts, shared with the static preview). */
export function SwitcherInit() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>("[data-switcher]");
    return root ? initSwitcher(root) : undefined;
  }, []);
  return <span ref={ref} hidden />;
}
