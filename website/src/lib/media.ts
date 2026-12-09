/**
 * WAV|S show footage (public/media). The client OK'd using these on the site (Dec 2026).
 * All three are vertical phone clips, so the hero shows them side by side on desktop and one
 * full-screen on phones. TODO(content): swap in a horizontal reel after the next event, and real
 * synced multicam angles for the switcher (same moment, 2–4 cameras, horizontal 1080p).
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

/** Switcher angles. Placeholder: three different shows until real multicam angles arrive. */
export const switcherAngles: Clip[] = [clips.worship, clips.camp, clips.beams];
