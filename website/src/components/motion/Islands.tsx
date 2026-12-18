"use client";

import { useEffect } from "react";
import { initIslands } from "@/lib/islands";

/** Starts the homepage's interactive pieces (switcher, steps, call sheet, on-air bar). See lib/islands.ts. */
export function Islands() {
  useEffect(() => initIslands(document), []);
  return null;
}
