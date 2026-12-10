# WAVS Wall 0.2 contract: numbered layers + service list

Owner: Lead. Everything here is backwards compatible with 0.1 show files (they load converted).

## Show file (`engine/show.js`, version 2)
- `show.layers`: array, **top first** (`layers[0]` = Layer 1, drawn over everything else). 1 to 12 layers.
  `{ id, name, mode: 'single' | 'stack', fade, opacity, defaults: { target, fit, loop, audio, end } }`.
  - `single`: one thing at a time; firing replaces with a crossfade.
  - `stack`: several things at once, each an on/off switch (logos, lower thirds).
  - New shows: `l1`..`l4` named "Layer 1".."Layer 4", all single, defaults loop/cover/all screens.
  - 0.1 shows: four layers with the old ids, top first: `graphics` (stack), `video`, `camera`, `bg`.
  - The operator adds, removes, renames, reorders and switches modes by editing `show.layers` and saving the show. A cue whose layer is removed moves to the bottom layer.
- `cue.layer`: the cue's home layer (where firing it puts it unless told otherwise). Any kind of cue on any layer.
- `show.scenes`: **the service list, in service order**.
  - Header: `{ id, kind: 'header', name, color }`.
  - Scene: `{ id, kind: 'scene', name, color, set, lyrics: 'on'|'off'|'keep', notes }`.
    `set[layerId]`: key missing = leave the layer alone; `null` = clear it; single layer = a cue id; stack layer = `{ on: [cue ids], only: true|false }` (only = turn off the others).
  - Scenes in the 0.1-dev form `{ cueIds, clear }` are converted.
- Triggers: `action: 'fire' | 'clear' | 'scene'`, `cueId`, `sceneId`, `layer` (a layer id, `lyrics` or `all`).

## Live state
- `live.layers[layerId]`: `{ cueId, seq, at }` or `null`; a stack layer holds a list of those.
- `live.time`: `{ layer, cueId, seq, t, d, at }`, the clip being timed (from the main output).
- `live.scene`: `{ id, at }`, the last scene fired (also kept across restarts).

## Commands (`run(name, ...args)`, the control page WebSocket `cmd`)
- `fire(ref, { layer })`: put a cue on its layer (or another). On a stack layer it toggles. Re-firing a loop, picture or camera does nothing; a play-once clip restarts.
- `scene(ref)`, `go(1 | -1)` (next/previous scene in the service from the last fired), `saveScene(name)` (adds the wall as it is now to the end of the service).
- `graphic(ref, on, layer)`: explicit on/off for any cue.
- `clear(layerRef | 'lyrics' | 'all')`, `next(layerRef, dir)` (with no layer: the same as `go`).
- Layer refs: id, name (any case), number from the top (`1`, `layer 2`, `l2`), or an 0.1 row name if that layer exists.
- Cue refs: id, name, `layerRef/n`, or a bare number (counting top layer first).

## HTTP / OSC additions
- `GET|POST /api/next`, `/api/prev`: next/previous scene in the service. `/api/next/:layer` still steps one layer.
- `/api/fire/:ref/:layer`, `/api/scene/:ref`.
- OSC: `/wall/go next|prev` (a name or number still fires a cue), `/wall/next` with no argument, `/wall/scene NAME`.

## Output reports (renderer, playback-engineer)
- `{ type: 'time', layer, cueId, seq, t, d }` for the clip being timed: the newest playing clip that doesn't loop, else the newest video.
- `{ type: 'ended', layer, seq, cueId }` (unchanged; now any layer).

## Show folders (0.2.1)
- `show.folder`: a folder name in the shows list ('' = none).
- `GET /api/shows` → `{ current, shows: [{ slug, name, folder, modified, cues }], folders: [names] }`.
- `POST /api/shows { name, folder?, copy?, from? }`: a new show goes in `folder` (default: the current show's) and keeps this venue's screens, layers, lyrics style and settings, and opens. `copy: true` duplicates the open show (and opens the copy); `copy: true, from: slug` duplicates another saved show WITHOUT opening it (returns `opened: false`; the wall is untouched).
- `POST /api/folders { name }`, `DELETE /api/folders/:name` (refused while shows are in it), `POST /api/shows/move { slug, folder }`.

## Media library (0.2.4, Dec 8)
All media files live in `<data>/media/` and are shared by every show. A show lists the files it uses in `show.media` (unchanged).
- `GET /api/library` → `{ media: [{ file, name, kind, size, modified, shows: [slug…], inShow: <this show's media id> | null }] }`, newest first. `shows` lists the shows that use the file (the open show included).
- `POST /api/library/add {file, name?}` → adds that library file to the open show's `media` (no upload) and returns `{ ok, media, added }`. Adding a file the show already has returns its existing record with `added: false`. Unknown file or a path → 404.
- `DELETE /api/library/:file` → deletes the file only when no show uses it; otherwise 409 `{ ok:false, error, shows:[names] }`.
- Change: `DELETE /api/media/:id` now only removes the media from the open show; the file stays in the library.

## Check show and new-show defaults (0.2.4, Dec 8)
- `GET /api/check` → `{ ok, problems: [{ level: 'error'|'warn', kind: 'cue'|'scene'|'show'|'lyrics'|'output'|'save'|'disk', text, cueId?, sceneId?, layer? }], at }`. `ok` is false when any problem is an error. Read-only; safe to call any time.
  - error: a media cue whose media record is gone or whose file is missing on disk; a scene using such a cue; lyrics source set but ProPresenter not online; no output window; saving failing; under 2 GB free.
  - warn: a scene that changes nothing; no scenes; scenes turn lyrics on while the source is Off; under 5 GB free.
- A brand-new show (`defaultShow`, first run only; New show still copies the open show's layers and lyrics) starts with layers Graphics (stack, fit contain), Video (single, plays once with sound, clears at the end), Camera, Background, and lyrics source Off.

## Pause / play (0.2.4, Dec 9)
- Commands `pause(layer?, on = 'toggle')` (on: true pause, false play), `play(layer?)`, `playpause(layer?)`. Layer: id, name or number. No layer: the timed clip's layer (live.time.layer), else every layer showing a video or audio clip. Error "No clip is playing" when there is nothing to pause. Returns `{ paused, layers }`.
- A paused live entry has `paused: <seconds into the clip>`. Play removes it and moves `entry.at` so that `(now - at) / 1000 * speed` is the clip position again. Renderers: a paused entry shows that frame, silent, not playing; never report `ended` for it; the stall watchdog ignores it. `live.time.t`/`at` are frozen at the paused position while paused.
- HTTP (GET or POST): `/api/pause`, `/api/pause/:layer`, `/api/play`, `/api/play/:layer`, `/api/playpause`, `/api/playpause/:layer`. OSC: `/wall/pause [layer]`, `/wall/play [layer]`, `/wall/playpause [layer]`.

### Changes after the Dec 10 review (0.2.5)
- Firing a cue that is already showing and paused (looping clip, or a clip on a stack layer), or a scene that keeps it, **resumes** it from where it was paused. Before, it stayed frozen.
- `DELETE /api/media/:id` and `DELETE /api/library/:file` return **409** `{ ok:false, live:true, error }` while that media is on the wall. Clear it first.
- `DELETE /api/library/:file` returns 500 if the file exists but can't be deleted (it used to report ok).
