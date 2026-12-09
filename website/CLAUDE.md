@AGENTS.md

# WAV|S Marketing Website (wavspro.com)

The new public website for **WAV|S**, a professional AVL (Audio, Video, Lighting) company in
Green Bay, Wisconsin. It replaces the old Squarespace site. **Do not copy the Squarespace layout.**
Only the brand and service content below carries over.

This folder is its own Next.js project. The repository root is a separate product (the WAVS
Dashboard: Express server, its own `package.json`, Docker/Render deploy). Don't import across them.

## Status

Homepage direction partly approved (see "Approved plan" at the bottom). The rest of the sitemap
still awaits approval; record decisions there.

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

**Aesthetic:** high-contrast live-production dark theme built around WAV|S's own photography.
Deep obsidian surfaces, crisp off-white type, square edges, one warm amber accent. The photos
carry the mood (warm, slightly faded film grade, real venues and crew); the layout stays out
of their way.

### Color tokens (defined in `globals.css` `@theme`; use the Tailwind names, never raw hex)

Accent is **Amber** (owner's pick, Dec 2026; partners to confirm). The token keeps the name `beam`
so a color change is a one-line edit in `globals.css`.

| Token | Hex | Use |
|---|---|---|
| `obsidian` | `#07080A` | Page background |
| `charcoal` | `#0E1013` | Section alternation, footer |
| `graphite` | `#16191E` | Panels (sparingly; prefer photos and open space over boxes) |
| `rail` | `#252A31` | Borders, dividers |
| `bone` | `#F2F0EA` | Primary text |
| `fog` | `#A3A3A0` | Secondary text |
| `ash` | `#66665F` | Tertiary/meta text, large sizes only |
| `beam` | `#FF9A1F` | Amber accent: primary buttons, the WAV\|S pipe, one highlighted word, focus rings |
| `beam-deep` | `#E07F05` | Accent hover/pressed |
| `tally` | `#FF3B30` | Only for "LIVE"/"REC"/program (PGM) indicators. Never decorative. |

Rules: one accent moment per screen. Text on `beam` uses `obsidian`. Large surfaces are never
accent-colored. No glows or gradients in the accent; photo scrims are plain obsidian gradients.

### Design lineage: the WAV|S portal

The owners rate the portal (portal.wavspro.com, repo `wavs-ops`, styles in `app/globals.css`) as the
best UI they've had. The website borrows its thinking. The portal's idea is **production
paperwork**: a call sheet and a hold board, pencil vs ink. On the website that means:

- **Paperwork as layout:** sections open with a thick 3px rule and a wide heavy title (portal `.sec`);
  lists read like a call sheet or run of show with big hanging times (portal `.item .t`).
- **Pencil vs ink:** dashed outline = penciled in / not chosen, solid ink fill = confirmed / chosen
  (portal `.chip.pen` / `.chip.ink`, `.slot`). Use it for toggles and choices.
- **White paper on the dark stage:** forms and documents sit on a white `.paper`-style sheet with a
  4px ink rule under the header (portal `.paperhd`), e.g. the quote request.
- **One signal color, only where action is.** The portal uses red; the site uses amber the same way.
- **Calm, dense, exact:** tabular numbers, short labels, no decoration a crew member would find fake.

### Typography

One family, **Archivo** (variable, width axis), the portal's font, at three widths.

| Role | Utility | Notes |
|---|---|---|
| Display | `font-display-wide` + `text-display-xl/lg/md` | `font-stretch: 100%`, weight 800, tracking -0.05em, line-height 0.86–0.95, sentence case. Tight and heavy (owners, Dec 2026, after comparing unveilyourstory.com). Hero, section titles, big times. |
| Wordmark | `font-wordmark` | `font-stretch: 125%`, weight 800, the portal's brand mark. Pipe in `beam`. |
| Body | default (`font-sans`) | Normal width, 16–18px, relaxed leading. Pull quotes: semibold, large, tight tracking. |
| Labels | `label-wide` | `font-stretch: 125%`, bold, small, uppercase. Nav, buttons, sub-titles. Sparingly. |

`font-display-condensed` (75%, uppercase) remains available for a rare poster moment but is no
longer the main display style. Headlines get deliberate line breaks (`<br />`). Titles must fit
their longest word ("Installation") at every breakpoint.

### Shape & components

- Square corners on buttons, photos and sheets. Rounded pills only for pencil/ink chips (as in the portal).
- Primary button: solid `beam`, `label-wide`, obsidian text, hover to `bone`.
- Secondary: underlined `ArrowLink` (bone, arrow shifts on hover/focus).
- The `|` from WAV|S in amber is the one recurring graphic mark (wordmark, band separators).

### Photography

- Real photos live in `src/assets/photos/` and are cataloged with alt text in `src/lib/photos.ts`.
  Import them statically so `next/image` gets sizes and blur placeholders.
- Alt text describes the action, never guesses names. Don't name people unless the owners supply names.
- Current files are 1600px web copies; replace with full-resolution originals before launch
  (especially the hero).
- Still needed: permanent-install photos (finished church/auditorium/school systems), training
  sessions, more audio (FOH console, PA), LED wall shots, a horizontal hero reel.

## Working with the portal (quote requests)

The site works hand in hand with the WAV|S portal (repo `wavs-ops`, portal.wavspro.com).

- The quote form (`src/components/sections/QuoteSheet.tsx`) submits through the server action
  `src/app/actions/quote.ts`, which posts JSON server to server to `${PORTAL_URL}/api/website-request`.
  `PORTAL_URL` (server-only env var) defaults to `portalUrl` in `content.ts`.
- The portal stores it as a website request (owner-only), shows it on its Dashboard and `/requests`,
  and the owners turn it into a lead client + inquiry event in one click. Quotes are then signed
  online at the portal's `/q/<token>` (no client account), which is why "Sign" is a real step on the site.
- Field names the portal reads: `name`, `email` (required), `organization`, `phone`, `event`,
  `startDate`, `endDate` (YYYY-MM-DD), `venue`, `attendance`, `needs[]`, `notes`, and the honeypot
  `website` (must stay empty). Change both sides together.
- The portal caps requests (3/hour per email, 30/hour overall) and returns `{ ok, error }`; the form
  shows the error plus the email address as a fallback, and keeps what the person typed.

Don't publish clock times for how a show runs ("7:00a crew call"): every show is sized differently.
The process section ("How a show comes together": Ask. Plan. Sign. Show.) stays time-free.

## Motion & interactivity rules

1. **Native cursor only.** No custom cursor element, no cursor-follow lag. Pointer effects (glow,
   tilt) react to the native pointer and never hide or replace it.
2. **Pointer effects bypass React renders.** Track the pointer with `useMotionValue` or by writing CSS
   custom properties (`--mx`, `--my`) directly on the element inside a `pointermove` handler
   batched with `requestAnimationFrame`. Never `setState` per pointermove.
3. **Animate only `transform` and `opacity`** (plus CSS vars that feed gradients). No animating
   width/height/top/left. Use `will-change` sparingly and only while active.
4. **Fine-pointer gating.** Hover-only effects (e.g. hover-video previews) only run when
   `(hover: hover) and (pointer: fine)` matches (`useFinePointer()` hook). On touch: no tilt, the
   glow sits at a fixed position, hover videos show their poster and play on tap only if they're
   the main content, and every hover-revealed thing is also visible or reachable without hover.
5. **Reduced motion.** Honor `prefers-reduced-motion` (`useReducedMotion` from motion/react):
   disable tilt, parallax and autoplaying video (show poster + play button), make marquees static
   or very slow, and swap slide/scale reveals for plain opacity fades.
6. **No 3D tilt cards.** Dropped under Rule #1.
7. **No cursor spotlight/glow** on cards or sections. Dropped under Rule #1. (A faint one on the
   hero video may be revisited only if the owners ask.)
8. **Marquee.** Seamless loop (content duplicated, translate by -50%), plain CSS keyframes
   (`.band-l` / `.band-r` in `globals.css`), paused on hover and off under reduced motion.
   Decorative duplicates are `aria-hidden`.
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
    ui/                buttons, arrow links
    motion/            client islands: Marquee, HoverVideo, Reveal, SetupExplorer
  hooks/               useFinePointer, usePointerVars
  assets/photos/       real WAV|S photography (static imports)
  lib/                 content.ts (all copy), photos.ts (photo catalog + alt text), cn.ts
public/media/          video reels and posters (when supplied)
```

## Approved plan

_Partly approved (Dec 2026)._ The owners tried three openings and chose **real footage over
drawn effects**: anything simulated on top of a photo (fake beams, glowing tubes, a fake console)
read as fake and was dropped. Homepage order now:

1. **Hero reel** (`HeroReel`): show video plays on load, no intro delay. Under the headline a
   **proof strip** (`proof` in `content.ts`): 30+ churches & ministries, 20+ installs, one crew,
   quotes signed online. Owners' own counts, rounded down; shows run (32) and people trained (40)
   are held back until they're bigger. TODO(content): owners to confirm. Owners want video
   playing at the top. Today: three vertical phone clips side by side on desktop, the middle one
   full-screen on phones. TODO(content): a horizontal reel after the next event (then one `<video>`).
2. **The switcher** (`Switcher`, logic in `src/lib/switcher.ts`), right
   under the hero: owners wanted it in visitors' hands early, but second, not first. A real show on
   program, full screen, with a live multiview under it. Footage: one song, four synced angles from
   the owners (tight, wide, handheld, roaming), 60s, **no audio** (owners: video only, never push
   the sound). All eight videos play in sync (`sync()` realigns on drift); the tiles are the live
   angles, not stills. Red tally (`tally`) on the tile that's on air.
   - **Simple on purpose** (owners, Dec 2026): no Cut/Auto buttons, no preview step, no
     instructions. It switches itself fast (a cut every ~1.5–2.5s, some quick dissolves) so visitors
     see several cuts before scrolling past. Clicking a tile (or keys 1–4) puts that angle on air
     at once; auto switching resumes ~5s later. Only a small Pause button (needed for a11y).
   - Videos are `preload="none"`: nothing downloads until the section is on screen, and it all pauses
     off-screen. Weight: program 960x540 (~18 MB) on desktop, 640x360 (~9 MB) on phones via
     `<source media>`, tiles 384x216 (~4 MB).
   - Plain DOM, no React state per frame, so the same code runs in the static preview export.
3. **Type band** (`TypeBand`): big solid readable type, CSS marquee. No photos inside letters (hard to read).
4. **What we do**: a tight list, not tall photo rows (owners liked Unveil's). Big name left; the
   summary, "For …" audiences and a link right; the whole row is the link. With a mouse the row's
   photo floats in on hover/focus; touch screens always show it inline.
5. **How a show comes together** (Ask. Plan. Sign. Show., `src/lib/steps.ts`): on wide screens the
   steps scroll past a sticky picture that follows the step in the middle of the screen (others dim);
   phones show each picture under its step. No scroll-jacking. Ask and Sign show the **real portal**
   (`src/assets/portal/`): the request inbox and the client's quote page with a drawn signature.
   Rendered from the portal's own pages with clearly sample data (Sample Church, client@example.com)
   and the prices blurred, since we don't publish prices. Re-shoot them if the portal's look changes.
6. **Selected work** (`work` in `content.ts`): named projects in the clients' own words (WYC /
   Wisconsin Youth Ministries: 2024, 2025, booked for 2026; Meadowbrook Church; both OK'd by the owners); these replace the separate testimonials. No
   invented scope: add what we ran at each when the owners supply it. Meadowbrook is type only until
   there's a photo. Then the behind-the-scenes strip.
7. **The ending**: crew photo, a big "Got a show coming up?", then the quote form with email and
   location beside it. Phone and a reply promise show only once `site.phone` / `site.replyPromise`
   are filled in (TODO(content)). Prices are on hold (owners, Dec 2026). Beside the form (wide
   screens) a **live call sheet** (`src/lib/callsheet.ts`) fills in from what's typed and ticked:
   event, client, dates (with day count), venue, crowd, departments "on the call". Status Blank →
   Draft (dashed, pencil) → Received (solid, ink) with an "On our desk" stamp, only once the portal
   has the request. Nothing invented: no prices, no gear lists.

**Quote menu** (`QuoteMenu`, `src/lib/quotemenu.ts`): every "Request a Quote"/"Contact Us Today"
button except the phone bar's opens Live event / Installation / Training / Just talk. A pick jumps
to the form with that need inked (the call sheet updates too) and the cursor in the form. Arrow
keys, Esc and outside clicks work; without JS it's a plain link to the form.

**On-air bar** (`OnAirBar`, `src/lib/onair.ts`): drops in once the hero is scrolled past; a red
`tally` square marks the section you're reading (Services, Our Work, Our Team, Contact), like the
tally on a live camera. Phones show the section name beside it.

All interactive pieces are plain DOM code started by `initIslands()` (`src/lib/islands.ts`, mounted
once by `<Islands />` at the end of the page), so the static preview export runs exactly the same code.

Videos live in `public/media/` (H.264 MP4, no audio, `+faststart`, with a JPG poster each),
cataloged in `src/lib/media.ts`. The client OK'd using this footage. Sitemap beyond the homepage
still awaits approval.
