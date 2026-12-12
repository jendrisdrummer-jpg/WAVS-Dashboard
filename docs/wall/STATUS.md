# WAVS Wall: verification status

Levels: **browser** = Chromium against the real engine (automated or by hand) · **electron** = the Mac app on a dev Mac · **hardware** = Mac Studio + VX400 + real capture + real ProPresenter, confirmed by the person at the wall.
Only the Lead edits this file; owners send it updates.

| # | Area | Browser | Electron | Hardware | Notes |
|---|---|---|---|---|---|
| 1 | App launches from .dmg / launcher | n/a | ✅ user's Mac, first build and 0.1.0 release dmg (Dec 8): Open Anyway needed | ❌ | .dmg builds in CI ✅; quit/⌘W/display fixes (#26, #28, #29) code-only so far |
| 2 | Output fullscreen on chosen display, 1:1 pixels | ✅ canvas only | ❌ | ❌ | Retina compensation untested on a real display |
| 2b | Test pattern / mapping to VX400 | ✅ | ✅ windowed (Dec 8) | ❌ | |
| 3 | ProPresenter lyrics: streaming | ✅ fake PP | ❌ | ❌ | 0.2.2: retry on failed song read, one-shot feed falls back to polling, slide feed reopens, clear 401/403/404 messages (automated) |
| 3b | ProPresenter lyrics: polling fallback, reconnect | ✅ fake PP | ❌ | ❌ | |
| 3c | ProPresenter triggers (group/song/text) | ✅ fake PP | ❌ | ❌ | |
| 4 | Capture device (ATEM through USB) | ✅ fake device, incl. unplug/replug | ✅ built-in webcam (Dec 8) | ❌ | Reconnects by itself (#27) |
| 4b | Lyrics from a capture card | ❌ | ❌ | ❌ | |
| 5 | Screens: wall + 2 banners, targets all/one/canvas | ✅ | ❌ | ❌ | |
| 6 | Video loop, clip with sound, end actions, crossfade | ✅ VP9 | ✅ background loop, clip with sound (Dec 8, 0.1.0); end actions/crossfade not individually checked | ❌ | H.264/HEVC not playable in the test Chromium |
| 5c | Graphics drag-to-position | ✅ | ✅ (Dec 8) | ❌ | |
| 5d | Blackout | ✅ | ✅ (Dec 8) | ❌ | |
| 6b | Transparency (PNG, webm VP9, HEVC alpha) | ✅ PNG/SVG | ❌ | ❌ | HEVC alpha unverified |
| 6c | Audio to the chosen output device | ❌ | ❌ | ❌ | |
| 7 | Companion HTTP | ✅ automated (graphic off fixed, #31) | ❌ | ❌ | |
| 7b | Companion OSC | ✅ automated | ❌ | ❌ | |
| 8 | Show saving (atomic), shows list/new/open | ✅ automated | ❌ | ❌ | Folders, move, duplicate (incl. closed shows): 16 tests |
| 8a | Quit asks once; Cancel keeps running (#26) | n/a | ✅ 0.1.0 (Dec 8): asks once, Cancel keeps it running | ❌ | |
| 8b | Recovery after crash or restart restores the wall | ✅ automated (engine) | ❌ | ❌ | Backgrounds, cameras, graphics, lyrics on/off, blackout, brightness come back; play-once clips don't restart. Auto-relaunch after a full app crash not built yet |
| 8c | In-app update (Check for Updates → Install) | n/a | ✅ 0.1.0 → 0.2.0, and to 0.2.3, on the user's Mac (Dec 8) | ❌ | Roll Back not yet tried |
| 11 | Numbered layers (single/stack, add/rename/reorder), 0.1 show conversion | ✅ 54 tests + Chromium renderer/control checks | ❌ re-check on 0.2.0 | ❌ | Rows 2–8 were verified on 0.1.0; the playback core changed in 0.2.0, so re-check them |
| 12 | Service list: scenes, sections, Space/arrows, /api/next·prev, scene editor | ✅ automated + Chromium | ❌ | ❌ | |
| 9 | 8-hour soak, memory/CPU | ✅ 10 min (286 cmds, p95 4 ms, no growth); 0.2 script: 2×2 min PASS, forced leak FAILs | ❌ | ❌ | scripts/soak.mjs (runs with the app's own Node: ELECTRON_RUN_AS_NODE=1, untested on Mac) or soak-lite.sh; 8 h run on the Mac Studio still needed |
| 13 | Safety review fixes (Dec 8 gatekeeper review: bad WS message crash, corrupt show kept, show backups, partial-save refused, cross-site refused, upload disk guard, media error keeps old picture + banner, reload resumes clips, async Quit, menu shortcuts removed, rollback floor 0.2.0) | ✅ engine tests (safety.test.js), renderer in Chromium | ❌ | ❌ | Mac checks B40–B51 in HARDWARE-TESTS. Still open P0-2: full crash/force-quit doesn't reopen unless 'Reopen Automatically' is on — decide on the Mac Studio Dec 9. Venue: wired production network only (P1-4). |
| 14 | 0.2.4 (released Dec 10): shared media library, Check show, no Show/Edit lock, Panic 0.5 s, honest LIVE (no output/blackout/test/FAILED), clip timer only times play-once clips, small-screen layout, ProPresenter 7 layout with orange live outline, checkerboard thumbnails | ✅ browser (Chromium) + engine tests + ui-smoke | ❌ | ❌ | Check on the user's Mac, then Mac Studio test on 0.2.4 (moved from Dec 9) |
| 15 | 0.2.4: pause/play/playpause (HTTP, OSC incl. integer layer, transport + Layers-tab buttons, PAUSED look, Stream Deck key 8); renderer freezes the frame, no `ended` while paused, survives output reload; tiles sized by thumbnail height for any wall shape (3.5:1, 16:9, 4:3, 9:16, 7:1) | ✅ engine tests (pause.test.js, 23) + renderer in Chromium (VP9) + ui-smoke, Dec 9 | ❌ | ❌ | Check pause/play with HEVC/H.264 on the Mac (Electron) |
| 16 | Dec 10 review fixes (#36 live media can't be removed/deleted, output never shows the red Missing-media panel; #37 re-firing a paused loop or its scene resumes it, transport shows paused layers with one Play; #38 delete-cue dialog warns when live) | ✅ engine tests (live-delete.test.js, pause.test.js) + browser (scripts/pause-smoke.mjs, Chromium VP9), Dec 10 | ❌ | ❌ | Stage A A18e–g, Stage B B34b–c |
| 17 | Browser soak, 60 min (Dec 12): 1178 commands incl. pause/play, re-fire, 21 output reloads; 0 failures, 0 errors, 0 stall restarts; engine heap +0.8 MB/h, output page flat; picture-moving check proven (passes on a playing loop, fails on a frozen one) | ✅ browser (Chromium, VP9) | ❌ | ❌ | 8-hour soak on the Mac Studio with real H.264 (soak.mjs --media) |
| 10 | Volunteer can run a service from the guide | ❌ | ❌ | ❌ | |

_Last updated: Dec 8, 2026_
