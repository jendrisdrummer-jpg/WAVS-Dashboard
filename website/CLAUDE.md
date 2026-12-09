@AGENTS.md

# WAV|S Marketing Website (wavspro.com)

The new public website for **WAV|S**, a professional AVL (Audio, Video, Lighting) company in
Green Bay, Wisconsin. It replaces the old Squarespace site. **Do not copy the Squarespace layout.**
Only the brand and service content below carries over.

This folder is its own Next.js project. The repository root is a separate product (the WAVS
Dashboard: Express server, its own `package.json`, Docker/Render deploy). Don't import across them.

## Status

Scaffold only. The sitemap, homepage section order and interaction plan are **awaiting approval**.
Don't build full page components until the user approves them. When approved, record the final
plan in the "Approved plan" section at the bottom of this file.

## Commands (run inside `website/`)

- `npm run dev`: dev server (Turbopack) at http://localhost:3000
- `npm run build`: production build. Run it before every commit; it type-checks.
- `npm run lint`

## Stack

- Next.js 16 (App Router, `src/` dir, TypeScript). This Next version differs from older training
  data: read `node_modules/next/dist/docs/` before using an API you're unsure about.
- Tailwind CSS v4: CSS-first config. Tokens live in `@theme` in `src/app/globals.css`.
  There is no `tailwind.config.js`; don't add one.
- Motion v15: import from `"motion/react"` (not `framer-motion`).
- `clsx` for class composition (`cn()` in `src/lib/cn.ts`).
- Fonts via `next/font/google` in `src/app/layout.tsx` (self-hosted at build, no layout shift).

## Brand content (use verbatim; single source of truth is `src/lib/content.ts`)

- **Brand name:** WAV|S. Always with the vertical bar in display contexts. "WAVS" only where a bar
  can't render (email subject lines, URLs, alt text is fine either way).
- **Email:** contact@wavspro.com
- **Location:** Green Bay, Wisconsin
- **Primary CTAs:** "Contact Us Today" and "Request a Quote"
- **Navigation:** Services (Live Events, Installation, Training) · Our Work · Our Team · Contact

### Service pillars

1. **Live Events** (Event AVL Services): Crystal-clear sound, LED video walls/visuals, and dynamic
   lighting for corporate events, concerts, youth conferences, and weddings. Let us handle the tech
   while you create unforgettable moments.
2. **Installation** (Permanent AVL Installation): Turnkey sound, video, and lighting design and
   integration for houses of worship, auditoriums, schools, conference rooms, and event spaces.
3. **Training** (Expert AVL Training): Hands-on operator training (audio mixing, lighting control,
   live streaming) for church tech teams, schools, and event staff so they can run their systems
   with confidence.

### Testimonials (quote exactly, including original capitalization and punctuation)

- "WAVS offers more than just a contracted service; they deliver a personalized experience. Their
  team operates at a high level and contributes to the success of our events." (Jordan Herman,
  Wisconsin Youth Ministries)
- "WAV|S Helped us go to the next level with both our in-person and online Experience! They went
  beyond my expectations, I would recommend them to anyone!" (Lee Endris, Meadowbrook Church)

### Content rules

- **Never invent facts.** No made-up metrics, client names, project names, years in business or
  team bios. Any number or project not given by the user is a placeholder: mark it in
  `content.ts` with `placeholder: true` and a `// TODO(content)` comment, and list open
  placeholders in the PR description.
- Tone: confident, warm, production-crew plain speech. Short sentences. No buzzword soup.

## Rule #1: it must not look AI-made or "vibe coded"

The owners' top requirement. This rule wins over anything below it. If a pattern below
(including requested interactions) reads as generic AI output, flag it to the user instead of
shipping it.

**Avoid (the common tells):**
- Soft radial glows / cursor spotlights on everything; neon gradient blobs; glassmorphism.
- The faint grid background that fades out at the edges.
- Three identical cards with an eyebrow, title, paragraph and "Learn more →". Bento grids.
- Mono "01 / SECTION" eyebrow labels above every heading.
- Every section fading up on scroll at the same speed; 3D tilt cards; counting-up numbers.
- Pill buttons everywhere, uniform `rounded-lg` on every box, identical section padding.
- Inter / system-default body type; gradient text.
- Filler copy ("elevate", "seamless", "cutting-edge", "unforgettable experiences", "we're
  passionate about"). Invented stats. Stock photos. Icons standing in for photos.

**Do instead:**
- **Real WAV|S photography and video lead every section.** Their crew, their rigs, their venues,
  front-of-house, load-ins, cable. This is what makes it feel human more than anything else.
  If real media isn't available yet, use honest gray placeholders and say what shot goes there.
- **Specifics over adjectives:** real venue and client names (with permission), real gear, real
  numbers the owners supply, real show details.
- **Editorial, asymmetric layout:** varied column widths, images that bleed off the edge, type
  that overlaps photos, sections with different rhythms. Not a stack of centered blocks.
- **Mostly square corners and hard edges**, like road cases and truss. Rounding is the exception.
- **One or two signature interactions done well**, not an effect on every element. Most of the
  page should simply be still, well-set type and great photos.
- Details from the trade, used sparingly and accurately (a stage plot, an input list, a cue
  number), never as decoration that a production person would find fake.
- Type with character, set by hand: deliberate line breaks, tight headlines, real hierarchy.

## Visual direction (synthesized from three reference sites; borrow patterns, not layouts)

| Reference | Patterns we use |
|---|---|
| unveilyourstory.com | Bold editorial agency typography; high-impact proof metrics; distinct service cards with arrow links; continuous horizontal marquee strips; structured geographic/event reach section. |
| thewayhouston.church | Punchy three-beat hero rhythm ("Audio. Video. Lighting." / "Events. Installs. Training."); full-bleed repeating typographic banner bands; split feature sections with authentic behind-the-scenes photos; horizontal crew/event photo strip above the footer. |
| movethemission.com | Full-bleed hero video showcase with oversized display numbers/metrics; clean, scannable multi-card capability grid. |

**Aesthetic:** high-contrast live-production dark theme. Deep obsidian/charcoal surfaces, crisp
off-white type, subtle stage-grid and waveform motifs, one sharp electric accent. It should feel
like a dark venue a second before the lights hit: restrained, with the accent used like a beam,
not a wash.

### Color tokens (defined in `globals.css` `@theme`; use the Tailwind names, never raw hex)

| Token | Hex | Use |
|---|---|---|
| `obsidian` | `#07080A` | Page background |
| `charcoal` | `#0E1013` | Section alternation, footer |
| `graphite` | `#16191E` | Cards, panels |
| `rail` | `#252A31` | Borders, dividers, stage grid lines |
| `bone` | `#F2F0EA` | Primary text |
| `fog` | `#9AA0A9` | Secondary text (passes 4.5:1 on obsidian/graphite) |
| `ash` | `#5E646D` | Tertiary/meta text, large sizes only |
| `beam` | `#2BE4FF` | The electric accent: CTAs, focus rings, active states, spotlight tint |
| `beam-deep` | `#0AA9C4` | Accent hover/pressed, accent on light |
| `tally` | `#FF3B30` | Only for "LIVE"/"REC"-style indicators. Never decorative. |

Rules: one accent per view region. Text on `beam` uses `obsidian`. Large surfaces are never
accent-colored; the accent appears as lines, glows, type highlights and buttons.

### Typography

| Role | Font | Notes |
|---|---|---|
| Display | **Archivo** (variable, width axis) as `font-display` | Uppercase, condensed width (`font-stretch` ~75%), weight 800–900, tight tracking (`-0.02em`), line-height 0.85–0.95. Hero words, banner bands, big metrics. |
| Body/UI | **Inter** as `font-sans` | 16–18px body, 1.5–1.6 line-height. |
| Mono/meta | **JetBrains Mono** as `font-mono` | Spec labels, eyebrow tags, counters, "timecode" details. Uppercase, `tracking-[0.14em]`, small sizes. |

Card titles must fit their longest word ("INSTALLATION") at every breakpoint: size them to the
card, not the viewport alone. Type scale uses fluid `clamp()` utilities defined in `globals.css` (`text-display-xl`,
`text-display-lg`, `text-display-md`, `text-metric`). The hero display line should reach roughly
12–16vw on desktop.

### Motifs

- **Stage grid:** faint 1px `rail` grid (CSS background), masked to fade at edges. Class `bg-stage-grid`.
- **Waveform:** thin SVG audio waveform lines as section dividers / accents. Static by default; may
  subtly animate when in view.
- **Spec labels:** mono eyebrow tags like `01 / LIVE EVENTS` or `CH 01 · AUDIO`.
- **Pipe glyph:** the `|` from WAV|S may be used as a graphic separator in accent color.

## Motion & interactivity rules

1. **Native cursor only.** No custom cursor element, no cursor-follow lag. Pointer effects (glow,
   tilt) react to the native pointer and never hide or replace it.
2. **Pointer effects bypass React renders.** Track the pointer with `useMotionValue` or by writing CSS
   custom properties (`--mx`, `--my`) directly on the element inside a `pointermove` handler
   batched with `requestAnimationFrame`. Never `setState` per pointermove.
3. **Animate only `transform` and `opacity`** (plus CSS vars that feed gradients). No animating
   width/height/top/left. Use `will-change` sparingly and only while active.
4. **Fine-pointer gating.** Spotlight glow, 3D tilt and hover-video previews only run when
   `(hover: hover) and (pointer: fine)` matches (`useFinePointer()` hook). On touch: no tilt, the
   glow sits at a fixed position, hover videos show their poster and play on tap only if they're
   the main content, and every hover-revealed thing is also visible or reachable without hover.
5. **Reduced motion.** Honor `prefers-reduced-motion` (`useReducedMotion` from motion/react):
   disable tilt, parallax and autoplaying video (show poster + play button), make marquees static
   or very slow, and swap slide/scale reveals for plain opacity fades.
6. **Tilt limits.** Max ±6° rotation, spring `{ stiffness: 300, damping: 30 }`, slight
   `translateZ`/scale (≤1.02). Reset smoothly on pointer leave.
7. **Spotlight.** Radial gradient `radial-gradient(600px circle at var(--mx) var(--my), beam/10–15%, transparent 60%)`
   layered over dark surfaces; a sharper border highlight uses the same vars on a masked border layer.
8. **Marquee.** Seamless loop (content duplicated, translate by -50%). Driven by
   `useAnimationFrame` with a velocity value; on hover velocity eases toward ~20% (decelerate) and
   the hovered item highlights in `beam`. Pauses when off-screen (`useInView`). Decorative
   duplicates are `aria-hidden`.
9. **Arrows.** Arrow links shift 4–6px on hover/focus and may swap to a diagonal ↗ for external or
   "view project" links. Same feedback on `:focus-visible` as on hover.
10. **Reveals.** Scroll reveals use `whileInView` with `viewport={{ once: true, amount: 0.3 }}`,
    duration 0.5–0.8s, ease `[0.22, 1, 0.36, 1]` (token `--ease-out-expo`), stagger 0.06–0.1s.
    No scroll-jacking, no smooth-scroll libraries hijacking the wheel.
11. **Video.** Hero reel: `muted playsInline loop autoPlay` (unless reduced motion), poster image,
    compressed MP4/WebM, visible play/pause control (keyboard reachable, labeled). Card previews use
    `preload="none"` and load on first hover/intent. Never autoplay with sound.
12. **Keyboard & a11y parity.** Every pointer interaction has a keyboard equivalent. The Setup
    Explorer is an ARIA `tablist` (arrow keys move, Enter/Space selects). Visible `beam` focus ring
    on everything focusable. Semantic landmarks, one `h1` per page, alt text on every image.
13. **Performance.** Interactive bits are small `"use client"` islands; sections and pages stay
    Server Components. `next/image` for all images, `next/font` for fonts. Target Lighthouse ≥ 90
    performance on mobile and no CLS from fonts, media or reveals.

## Project structure

```
src/
  app/                 routes (App Router); layout.tsx, globals.css
  components/
    layout/            Header, Footer, MobileNav
    sections/          homepage & page sections (server components by default)
    ui/                buttons, arrow links, eyebrow tags, cards
    motion/            client islands: Spotlight, TiltCard, Marquee, HoverVideo, Reveal, SetupExplorer
  hooks/               useFinePointer, usePointerVars
  lib/                 content.ts (all copy), cn.ts
public/media/          video reels, posters, photos (real WAV|S media; placeholders clearly named)
```

## Approved plan

_Pending user approval._
