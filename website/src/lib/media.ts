/**
 * WAV|S show footage (public/media). The client OK'd using these on the site (Dec 2026).
 * `clips` are vertical phone clips: the hero shows them side by side on desktop, the middle one
 * full-screen on phones. TODO(content): swap in a horizontal reel after the next event.
 */
export type Clip = { src: string; poster: string; alt: string; label: string; pos: string };

export const clips = {
  worship: {
    src: "/media/worship.mp4",
    poster: "/media/worship.jpg",
    alt: "A worship team sings on stage under moving-light beams, lyrics on the center screen",
    label: "CAM 1",
    pos: "50% 48%",
  },
  camp: {
    src: "/media/camp.mp4",
    poster: "/media/camp.jpg",
    alt: "Moving lights throw spinning patterns on the floor in front of a red-lit stage and a Youth Camp screen",
    label: "CAM 2",
    pos: "50% 52%",
  },
  beams: {
    src: "/media/beams.mp4",
    poster: "/media/beams.jpg",
    alt: "Performers on a blue-lit stage, beams sweeping through haze above the LED wall",
    label: "CAM 3",
    pos: "50% 46%",
  },
} satisfies Record<string, Clip>;

/** Hero order on desktop (left to right). The middle one is the one phones see. */
export const heroClips: Clip[] = [clips.worship, clips.camp, clips.beams];

/**
 * Switcher angles: one song, four cameras, recorded in sync (same length, same start), 60s.
 * Sound stripped on purpose: video only. Three sizes of each, all H.264, no audio, +faststart:
 * `src` 960x540 (program, desktop), `sm` 640x360 (program, phones), `tile` 384x216 (multiview).
 */
export type Angle = Clip & { sm: string; tile: string; name: string };
const angle = (n: number, role: string, alt: string): Angle => ({
  src: `/media/multicam/angle-${n}.mp4`,
  sm: `/media/multicam/angle-${n}-sm.mp4`,
  tile: `/media/multicam/angle-${n}-tile.mp4`,
  poster: `/media/multicam/angle-${n}.jpg`,
  alt,
  label: `CAM ${n} · ${role}`,
  name: `CAM ${n} ${role}`,
  pos: "50% 50%",
});

export const switcherAngles: Angle[] = [
  angle(1, "Tight", "Tight shot of two singers at the front of the stage, LED tubes and truss behind them"),
  angle(2, "Wide", "Wide shot of the whole stage: the band and singers in a line under LED tubes, crowd in silhouette"),
  angle(3, "Handheld", "Handheld camera moving between the singers on stage"),
  angle(4, "Roaming", "Roaming camera on the keys and drums, then from behind the singers looking out at the crowd"),
];
