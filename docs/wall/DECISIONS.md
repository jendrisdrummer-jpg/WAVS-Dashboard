# WAVS Wall: decisions

| Date | Decision | Why |
|---|---|---|
| Dec 8 | Electron Mac app; the engine is plain Node (Express + ws) and also runs in a browser (`npm run browser`) | Runs on the Mac Studio, controls displays; the browser mode makes cloud testing possible |
| Dec 8 | Rows (Backgrounds, Camera, Videos, Graphics, Lyrics) instead of free layers; screens are named boxes that cues target | Volunteers found Resolume/ProVideoPlayer layers and slicing too hard |
| Dec 8 | Lyrics as text over the ProPresenter network API (streaming + polling), with a capture card as the cabled alternative; NDI later | Fastest reliable path; no extra hardware |
| Dec 8 | Companion through HTTP GET and OSC (UDP 7000); control on port 7300 | Works with the stock Companion Generic modules |
| Dec 8 | Media: H.264/HEVC/VP9, PNG/JPG/SVG. No ProRes/HAP | Chromium decoders |
| Dec 8 | Agent team: Lead + 7 agents, one owner per file (see CLAUDE.md) | Covers all 18 roles without agents colliding in the same files |
| Dec 8 | Test first on the user's own computer, then the Mac Studio | User's choice; gets Electron-level verification early |
| Dec 8 | Resolume/ProVideoPlayer kept ready as a fallback for Dec 27 | User's choice |
| Dec 8 | Control page redesigned in the ProPresenter layout (toolbar, sidebar, thumbnail rows, preview + clear buttons, media bin). Mockup: `docs/wall/mockups/live.html` | The team knows ProPresenter by heart; ProVideoPlayer feels complicated. Same features, new layout |
| Dec 8 | **Scenes**: one click takes the wall to a saved state (several cues across rows, layers to clear, lyrics on/off). "Save wall as scene" captures what's live. Fired from the app, `/api/scene/:ref`, OSC `/wall/scene`, `fire/NAME`, and ProPresenter cues. Not called "Looks" (ProPresenter uses that word for something else) | Events often need several things to change at once. Backwards compatible: shows without scenes load unchanged |
| Dec 8 | **Numbered layers + service list** (user's choice, over keeping typed rows). Layers are Layer 1 (top) to Layer N, adjustable per show (max 12), renamable, any media on any layer, each 'single' or 'stack' (several at once). The centre of the Live page is the service list: scenes in service order with section headers, Space/arrows and Stream Deck Next/Prev step through it. Contract: `docs/wall/CONTRACT-0.2.md`. 0.1 shows convert to four layers with the old ids | The team pre-programs every song before arriving; ProPresenter's ordered playlist is what they know. Cost: the playback core changes, so Electron-level tests are re-run on 0.2 |

## Dec 9: no Show/Edit lock; Panic hold 0.5 s
The crew are experienced ProPresenter 7 operators, not first-time volunteers. Like ProPresenter 7, there is no operator lock: everything stays available. Design for "easy to figure out for someone who knows ProPresenter 7". Panic stays hold-to-fire at 0.5 s. Removing media from a show keeps its cues and marks them missing (as ProPresenter does with missing media); Check show lists them.

## Dec 9: ProPresenter 7 layout and live outline
The control page follows ProPresenter 7's main window (user's screenshots): icon-over-label toolbar with status dots, Library/Playlist-style left column, continuous playlist with section header bars and slide-style scene tiles, preview with a vertical clear strip and round Clear All, transport under the preview, media bin with a source list. The scene on the wall gets ProPresenter's orange outline; the next scene a subtle marker. Red is for errors, danger, FAILED, Blackout and no output only.
