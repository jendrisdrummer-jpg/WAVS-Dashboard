"use client";

import { useCallback, useRef } from "react";

/**
 * Writes the pointer position as --mx / --my CSS vars on the element, batched per frame.
 * No React state, so the native cursor and the page stay instant.
 */
export function usePointerVars<T extends HTMLElement>() {
  const frame = useRef(0);

  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const el = e.currentTarget;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${clientX - r.left}px`);
      el.style.setProperty("--my", `${clientY - r.top}px`);
    });
  }, []);

  return { onPointerMove };
}
