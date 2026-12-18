# WAVS Wall: plan to December 27, 2026

**Goal:** WAVS Wall runs the LED wall for the Dec 27 event on the Mac Studio → Novastar VX400 (canvas 1792×512: main wall 1536×512 at x=128, 128×384 banners at y=64), with lyrics from ProPresenter 7, an ATEM feed through USB capture, and Bitfocus Companion. **Fallback:** Resolume/ProVideoPlayer stays installed and ready on the Mac Studio.

## Priorities (in order)
1. The Electron Mac app works (opens, stays up, installs from the .dmg)
2. Reliable fullscreen output to the VX400 display, pixel-exact
3. Reliable ProPresenter 7 lyrics
4. Real capture hardware (ATEM through USB capture)
5. Multiple LED screens and routing (wall + banners)
6. Media playback and compositing together
7. Bitfocus Companion
8. Saving shows and recovering after a crash or restart
9. Long-run reliability and performance
10. A simple interface volunteers can run

## Milestones
| Date | Milestone | Done when | Review |
|---|---|---|---|
| Dec 8–12 | **M1 Runs on a real Mac** | The .dmg builds in CI; the app runs on the dev Mac (Electron level); then on the Mac Studio: output on the VX400 display with correct mapping, capture device visible, lyrics from the real ProPresenter | Dec 12 review |
| Dec 13–19 | **M2 Hardware fixes + reliability** | Hardware findings fixed; recovery after a crash or restart (app relaunch, show reload, wall restored); 8-hour soak passes; Companion page built | Dec 19 review |
| Dec 20–21 | **RC1** | Volunteer runs a full service from the guide; rc tag cut | gatekeeper pass |
| **Dec 22** | **Feature freeze** | Only P0/P1 fixes after this | |
| Dec 23–25 | **Dress rehearsal** | The real Dec 27 show built and run start to finish on the real wall, including the fallback switch | |
| Dec 26 | **Go/no-go** | release-gatekeeper GO; `wall-v1.0.0` tagged; previous .dmg kept for rollback | final review |
| Dec 27 | **Event** | | debrief Dec 28 |

## Go / fallback decision points (added Dec 14, hardware test not yet done)
M1 slipped: on Dec 14 nothing has run on the Mac Studio yet. To keep Dec 27 safe whatever happens:

| By | Must have happened | If not |
|---|---|---|
| **Dec 18** | 60-minute Mac Studio list (HARDWARE-TESTS Stage B, "If you only have 60 minutes") done on the latest release; overnight soak started | Fixes for what it finds can't be tested before the freeze. Start preparing the fallback show in Resolume/ProVideoPlayer as the **main** plan |
| **Dec 21** | P0 #26 and P1s #27, #28 closed on hardware; 8-hour soak passed with a real H.264 clip | WAVS Wall runs only as a backup at the event; Resolume/ProVideoPlayer is the main system |
| **Dec 23** | Dress rehearsal on the real wall, including the timed switch to the fallback (Stage C) | Fallback is the main system |
| **Dec 26** | release-gatekeeper GO | Fallback is the main system |

The fallback show (background, logo, lyrics method, same VX400 output) should be built and saved on the Mac Studio regardless, by Dec 21.

**Dec 18 checkpoint: missed.** No Mac Studio test happened and the user hasn't replied since Dec 10. Following the table above, the main plan for Dec 27 is now **Resolume/ProVideoPlayer**; WAVS Wall is the backup. This reverses as soon as the 60-minute list passes on the Mac Studio before the Dec 23 rehearsal.

## Work queue (Lead keeps this current)
### Now (M1)
- [x] release-manager: get the GitHub .dmg build green (Dec 8, first run)
- [ ] **User** + output-engineer: launch the Electron app on the user's Mac (Remote Control isn't available for this session, so the user runs it and reports back); fix startup, window and permission problems; add a log file
- [x] qa-engineer: write the hardware checklist (`docs/wall/HARDWARE-TESTS.md`); Electron smoke test on the dev Mac
- [x] Lead: restore the wall after a restart (engine, Dec 8)
- [x] output-engineer: relaunch automatically after a full app crash; operator-ux: show "restored after restart" on the control page
- [x] Fixed in code (verify on Mac): #26 quit, #27 capture replug, #28 display replug, #29 fullscreen churn, #30 Companion IP
- [x] Lead: Scenes in the engine (show format, `scene`/`saveScene` commands, HTTP/OSC, triggers) (Dec 8)
- [x] Lead: numbered layers + service list in the engine (Dec 8; `docs/wall/CONTRACT-0.2.md`)
- [x] playback-engineer: renderer for numbered layers (single/stack, any order) (Dec 8, browser level)
- [x] operator-ux: control page redesign in the ProPresenter layout: service list, scene editor, layers strip, layer settings (Dec 8, browser level)
- [x] operator-ux: OPERATOR-GUIDE for 0.2; double-click no longer fires twice (Dec 8)
- [ ] **User**: re-run the Electron checks on 0.2 (launch, test pattern, loop, graphics, webcam, blackout, quit, clip with sound) plus the service list
- [x] qa-engineer: regression tests for Scenes (Dec 8)
- [x] qa-engineer: tests for numbered layers and the service list; checklist steps (Dec 8, 54 tests)
- [x] integrations-engineer: Scenes in the README Companion section (Dec 8)
- [x] integrations-engineer: README Companion section for /api/next, /api/prev and layer numbers (after 0.2 lands)
- [x] Lead: show folders; duplicate any show without opening it (Dec 8)
- [x] output-engineer: reopen automatically after a full crash (LaunchAgent; off by default until the Mac Studio test decides)
- [x] operator-ux: no double-fire on double-click; "restored after restart" banner; duplicate any show; in-page confirms; OPERATOR-GUIDE for 0.2 (Dec 8, browser level)
- [x] integrations-engineer: Stream Deck page for Companion; ProPresenter setup checklist; PP API review
- [x] qa-engineer: soak script for 0.2 + overnight run instructions; Stage B checklist ready for Dec 9; tests for folders/duplicate
- [ ] **User**: Mac Studio + VX400 + capture + ProPresenter + Stream Deck (Stage B) on **0.2.4**, then start the overnight soak. Moved from Dec 9 (user unavailable); new date to be set, target by Dec 12
- [x] Lead: shared media library in the engine; Check show route; new shows get named layers, lyrics off (Dec 8)
- [x] operator-ux: 0.2.4 UI from the Dec 8 UX + design reviews (user approved all): media library bin, colours fixed, LIVE never shown when the wall isn't showing it, Check show, duplicate scene, Show/Edit lock, small-screen layout, new look
- [x] playback-engineer: clip timer never times a loop
- [x] qa-engineer: tests for Check show and new defaults; UI smoke script
- [x] Dec 8: gatekeeper safety review; fixes released as 0.2.3 (browser/engine level)
- [x] **User** answered (Dec 9): Panic 0.5 s hold, no Show/Edit lock, cues kept when media is removed
- [x] operator-ux: finish type/spacing tokens on older rules; sidebar Layers vs layers strip duplication (Dec 9, browser)
- [x] Dec 9: pause/play (engine, renderer, UI, tests, Companion); tiles fit any wall shape (browser level)
- [x] Released 0.2.4 on Dec 10 (user approved releasing before the Mac Studio test)
- [ ] **User**: quick 0.2.4 check on own Mac: update, pause/play a real video and a loop, Media bin
- [x] release-gatekeeper: review of 0.2.4 (Dec 10): fit for the Mac Studio test, no new P0; P1s #36 (live media deletable → red panel), #37 (paused loop stays frozen), #38 (deleting a live cue, no warning)
- [x] Lead: engine fixes for #36/#37 (refuse deleting live media; re-fire resumes a paused loop) (Dec 10)
- [ ] playback-engineer (#36 output never shows the red panel), operator-ux (#36/#37/#38 dialogs + transport), qa (tests + browser pause smoke) → then release 0.2.5
- [x] Lead (Dec 11): review P2s: folder/move/copy writes use the safe write (fsync); pause with no layer skips a finished hold clip; library delete reports unlink errors
- [ ] qa: tests for the Dec 11 P2 fixes
- [ ] At the Mac Studio test: decide crash relaunch (P0-2), pause/play with real H.264/HEVC, confirm the venue network keeps the Mac Studio off guest/church Wi-Fi
### Next (M2)
- [ ] integrations-engineer: real ProPresenter test; Companion button page
- [ ] qa-engineer: 8-hour soak script and run; performance numbers on the Mac Studio
- [ ] operator-ux: volunteer guide; guard against mistakes (e.g. confirm Clear everything while a video plays)
- [ ] release-gatekeeper: M2 review
### Later (after Dec 27)
NDI input, MIDI, multiple output devices, advanced effects, password on remote control, ProRes/HAP.

## Daily report (Technical Project Manager, from the Lead)
Each morning: what changed yesterday (git), the milestone at risk or on track, open P0/P1, what changed level in STATUS, what's needed from people (hardware time, answers).
