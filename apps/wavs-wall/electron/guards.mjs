/**
 * Pure helpers for the Mac menu's safety checks (no Electron, no fs), so they can be tested with plain Node.
 */

/**
 * True when something is moving on the wall: any layer holds a video or audio clip, or a camera.
 * Same rule as the control page's "Clear everything?" question (ui/control.js wallIsMoving).
 * Unknown or missing data counts as not moving; this function never throws.
 */
export function wallIsMoving(show, live) {
  try {
    const cues = new Map((show?.cues || []).map((c) => [c?.id, c]));
    const media = new Map((show?.media || []).map((m) => [m?.id, m]));
    const layers = live?.layers && typeof live.layers === 'object' ? live.layers : {};
    for (const v of Object.values(layers)) {
      for (const e of Array.isArray(v) ? v : v ? [v] : []) {
        const c = cues.get(e?.cueId);
        if (!c) continue;
        if (c.kind === 'camera') return true;
        const m = c.kind === 'media' ? media.get(c.mediaId) : null;
        if (m && (m.kind === 'video' || m.kind === 'audio')) return true;
      }
    }
  } catch { /* odd data: treat as still */ }
  return false;
}
