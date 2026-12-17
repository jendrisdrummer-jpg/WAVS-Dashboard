# WAVS repository

Two products live here:
- **WAVS Dashboard** (repo root: `server/`, `public/`, `test/`): the production dashboard. See README.md and docs/TECH_STACK.md.
- **WAVS Wall** (`apps/wavs-wall/`): the LED wall playback app (an easier Resolume/ProVideoPlayer). **It must run a live production on December 27, 2026.**

## WAVS Wall: how the team works

Plan and dates: `docs/wall/PLAN.md`. What's verified and at what level: `docs/wall/STATUS.md`. Decisions: `docs/wall/DECISIONS.md`.

**The Lead** (the main Claude session) is product owner, architect, project manager and senior developer. It hands work to the agents in `.claude/agents/`, merges their results, and keeps PLAN/STATUS/DECISIONS current.

### File ownership: one owner per file. Edit only what you own.

| Owner | Files |
|---|---|
| Lead | `apps/wavs-wall/engine/server.js`, `engine/show.js`, `bin/`, package.json dependencies, `CLAUDE.md`, `docs/wall/PLAN.md`, `STATUS.md`, `DECISIONS.md`, `apps/wavs-wall/README.md` (except the Companion section) |
| playback-engineer | `apps/wavs-wall/ui/renderer.js`, `ui/wall.css` |
| output-engineer | `apps/wavs-wall/electron/`, `ui/output.html`, `ui/output.js` |
| integrations-engineer | `apps/wavs-wall/engine/propresenter.js`, `engine/osc.js`, `companion/`, the README Companion section |
| operator-ux | `apps/wavs-wall/ui/control.*`, `docs/wall/OPERATOR-GUIDE.md` |
| qa-engineer | `apps/wavs-wall/test/`, `scripts/`, `docs/wall/HARDWARE-TESTS.md` |
| release-manager | package.json `build`/`version`/`scripts`, `.github/workflows/wavs-wall-*.yml`, `CHANGELOG.md`, `docs/wall/RELEASE.md` |
| release-gatekeeper | none (read-only, independent) |

### Rules
1. **Reliability beats features.** Nothing new that isn't on the plan. NDI, MIDI, multiple output devices and advanced effects wait until after Dec 27.
2. Need a change in a file you don't own? Describe it to the Lead; don't make it.
3. The show file format (`engine/show.js`) and the engine-to-page messages and HTTP/OSC commands are shared contracts: only the Lead changes them, and only backwards compatibly.
4. **Say what was verified, and at which level:** `browser` (Chromium against the engine), `electron` (the Mac app on a dev Mac), `hardware` (the Mac Studio + VX400 + capture + real ProPresenter, confirmed by the person at the wall). Never claim a level you didn't run.
5. Bugs are GitHub issues labelled `P0` (could stop, blank or freeze the wall at the event), `P1` (hurts the show, has a workaround) or `P2`. P0 goes straight to the Lead.
6. **Feature freeze Dec 22:** after it, changes only for an open P0/P1 issue, each with a regression test where possible.
7. Keep `npm test` (in apps/wavs-wall) green before handing work back.
