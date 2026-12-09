# WAVS Wall

Simple LED wall playback for services and events, built as an easier replacement for Resolume and ProVideoPlayer.
It runs as a Mac app on the Mac Studio, sends one fullscreen output to the LED processor (Novastar VX400),
and gives volunteers a single screen of big buttons.

- **Rows instead of a layer stack.** From top to bottom: Lyrics, Graphics, Videos, Camera, Backgrounds. Click a card to put it on the wall.
  Clicking another card in the same row crossfades to it. Each row has **Clear**, an opacity slider and a fade time.
- **Screens are named boxes.** Draw the main wall and the banners once (Screens page), then each cue picks
  *All screens*, one screen, or *Whole canvas*. No slicing maths for each clip.
- **Lyrics from ProPresenter 7**, either as text over the network (styled here) or from a capture card.
- **ProPresenter cues:** take a wall cue when ProPresenter reaches a group ("Chorus"), a song, or some slide text.
- **Bitfocus Companion / Stream Deck** over HTTP or OSC. **Remote control** from any browser on the network.
- **Looks** for each cue: opacity, brightness, contrast, colour, hue, blur, mirror, speed. A wall brightness master, Blackout, and a test pattern.

## This month's layout

Canvas 1792×512: main wall 1536×512 at x=128, and a 128×384 banner on each side, centred (y=64).

```
x:0    128                                   1664  1792
   ┌──┐┌───────────────────────────────────────┐┌──┐  y:0
   │L ││              Main wall                ││R │
   └──┘└───────────────────────────────────────┘└──┘  y:512
```

On the VX400, map the main wall from 128,0 and the banners from 0,64 and 1664,64 of its input.
**Test pattern** (Live page, or Wall > Test Pattern) draws every screen's name, size, borders and corner dots, so you can check the mapping.

## Install on the Mac Studio

**Option A: the app (recommended).** In GitHub, open *Actions → WAVS Wall Mac app → latest run → Artifacts* and
download `WAVS-Wall-mac`. Open the .dmg and drag WAVS Wall to Applications. The app isn't signed with an Apple
Developer ID, so the first time macOS blocks it: open *System Settings → Privacy & Security* and click **Open Anyway**
(or run `xattr -cr "/Applications/WAVS Wall.app"` in Terminal).

**Option B: from this folder.** Install Node.js LTS from nodejs.org, then double-click
`Start WAVS Wall (Mac).command`.

When it starts:

1. The control window opens, and the output goes fullscreen on the display that **isn't** the main one.
   Change it in *Settings → Output* (**Identify** shows which display is which). With only one display, the output opens in a window.
2. Set the Mac display that feeds the VX400 to at least 1920×1080. The wall is drawn 1:1 from the top-left pixel,
   with Retina scaling taken into account.
3. macOS asks for camera access the first time you use a capture device. Click Allow.

Shows and media live in `~/Documents/WAVS Wall/` (`shows/*.json`, `media/`).

## Running a service

| Do this | How |
|---|---|
| Background loop | Drop a video onto **Backgrounds** (fills all screens, loops, silent) and click it |
| Walk-in / bumper video | Drop it onto **Videos** (main wall, plays once with sound, then fades out). The card shows the time left. |
| Logo or title anywhere | Drop a PNG onto **Graphics**, click ✎ and drag the box on the preview. Graphics are on/off switches. |
| Camera (ATEM) | **Camera** row → Add → Capture device → choose the USB capture device |
| Lyrics | Lyrics page: enter the ProPresenter IP and port (ProPresenter: Settings → Network → Enable Network). Choose the screen, drag the box and pick a font. |
| Emergencies | **Blackout** (top-right button; no keyboard shortcut, so it cannot be hit by accident) and **Clear everything** |

Cards can be dragged to reorder. Double-click a card (or ✎) to edit it. A cue edited while live updates on the wall straight away.

### Media formats

Use H.264 or HEVC `.mp4`/`.mov`, ideally at 1792×512 (for *Whole canvas*) or 1920×1080. For transparency use HEVC-with-alpha `.mov`,
VP9 `.webm`, or PNG. **ProRes and HAP are not supported**, so export to H.264/HEVC first.

### How lyrics stay reliable

Over the network, WAVS Wall listens to ProPresenter's streaming API, so slide changes arrive in well under a tenth of a second on a wired network.
If the stream isn't available it asks every 250 ms instead. If ProPresenter drops off, the wall keeps the last slide,
the status dot turns red, and it reconnects on its own. For a fully cabled backup, switch *Lyrics → Capture card*:
send ProPresenter's lyrics output (white text on black) into a capture device, and "Screen" blending makes the black disappear.

## Bitfocus Companion

Use Companion's **Generic: HTTP Requests** module (GET) or **Generic: OSC** (UDP). WAVS Wall's *Settings* page lists every address with this
Mac's IP and a Copy button. Full button-by-button guide: `companion/STREAM-DECK-PAGE.md`.

**Finding the address.** Port is `7300` (HTTP) and `7000` (OSC) unless you changed them. The Mac's IP is shown in *Settings* (the wired one, such as `192.168.1.40`).
Without the app: *System Settings > Network > (your connection) > Details*, or in Terminal `ipconfig getifaddr en0` (try `en1` if it prints nothing).
Companion on the same Mac can use `127.0.0.1`. Base URL: `http://MAC-IP:7300`.

**Terms.** A *layer* is a numbered row of the Layers list; **layer 1 is the top one** (`1`, `layer 1`, `l1` and the layer's own name all work).
`NAME` is a cue's name (any case), its id, or `layer/3` (3rd cue on that layer). A space in a URL is `%20`.

| Button | HTTP GET | OSC (UDP 7000) |
|---|---|---|
| Next scene | `/api/next` | `/wall/next` or `/wall/go next` |
| Previous scene | `/api/prev` | `/wall/prev` or `/wall/go prev` |
| Fire a scene | `/api/scene/NAME` (name, or its number in the Scenes list) | `/wall/scene "NAME"` · `/wall/scene 2` (integer) · `/wall/scene/NAME` |
| Fire a cue | `/api/fire/NAME` | `/wall/fire "NAME"` · `/wall/go "NAME"` |
| Fire a cue on layer N | `/api/fire/NAME/2` (or `/api/fire/NAME/layer%202`) | not available (OSC has no layer argument; use a scene or the cue's own layer) |
| Clear layer N | `/api/clear/2` | `/wall/clear 2` (integer) · `/wall/clear/2` |
| Clear everything | `/api/clear` | `/wall/clear` |
| Blackout | `/api/blackout` (toggle) · `/api/blackout/on` · `/off` | `/wall/blackout` · `/wall/blackout 1` · `/wall/blackout 0` |
| Lyrics on/off | `/api/lyrics` · `/on` · `/off` | `/wall/lyrics [1/0]` |
| Next / previous cue on a layer | `/api/next/2` · `/api/prev/2` | `/wall/next 2` · `/wall/prev 2` |
| Turn a cue on / off | `/api/graphic/NAME/on` · `/off` | `/wall/graphic/NAME 1` · `0` |
| Wall brightness | `/api/master/80` | `/wall/master 0.8` |
| Play / pause a video (toggle) | `/api/playpause` · `/api/playpause/2` | `/wall/playpause` · `/wall/playpause/2` |
| Pause only · play only | `/api/pause` · `/api/play` (add `/2` for one layer) | `/wall/pause` · `/wall/play` (layer: `/wall/pause/2` or `"2"` as text) |
| Test pattern | `/api/test` | `/wall/test` |
| Emergency clear | `/api/panic` | `/wall/panic` |

Also accepted: `POST` to the same paths, and `/wall/` may be written `/wavs/`.

**What a button does when something does not exist.** HTTP: nothing changes on the wall and the reply is
`{"ok":false,"error":"No scene called \"Nope\""}` with status 404 (same for an unknown cue or layer: `No cue called ...`, `No layer called ...`).
Companion shows this in its connection log; the button itself gives no sign. OSC: nothing changes and the engine writes the error to its log; OSC has no reply.
Test every button once before the service.

**Behaviour to know.**

- A scene only changes the layers it lists. It does not clear the others, and a clip already playing that the scene wants is left playing.
- Next stays on the last scene (it does not wrap to the first). Previous stays on the first.
- Firing a cue that is already on a *single* layer leaves it on; on a *stack* layer it switches it off. Use `/api/clear/N` to take it off.
- Pause / play acts on the timed clip's layer, else on every video or audio clip showing; pictures and cameras are not affected. A paused clip holds its frame, silent, and resumes from there. Nothing to pause: 404 `No clip is playing`. Over OSC do not pass the layer as an integer (it is ignored and all clips are affected); use the path form `/wall/pause/2` or text `"2"`.
- Old 0.1 names such as `/api/clear/bg` only work if a layer has that id. In a 0.2 show use layer numbers.

### Ready-made Stream Deck page and ProPresenter checklist

- `companion/STREAM-DECK-PAGE.md`: every button with text, colour, URL and OSC address, plus 5-minute setup. Plain HTTP buttons cannot show state (a Blackout button cannot turn red by itself).
- `companion/PROPRESENTER-SETUP.md`: turning on ProPresenter's network, what to type in the Lyrics page, how to tell it works, group rules, and what to do when the light stays red. Not yet verified against a real ProPresenter 7.

Verified against a running engine (HTTP and OSC, fake data, no real Companion and no real Stream Deck). Every address above was sent and the wall state checked (pause / play with a dummy `.mp4` cue: engine state only, no picture seen).

## Development

```bash
npm install
npm test            # engine tests (fake ProPresenter, OSC, HTTP)
npm run browser     # no Electron: open http://localhost:7300/control and /output?main=1 in Chrome (main=1: this page reports clip times and devices)
npm start           # the Mac app
npm run dist        # build the .dmg (on a Mac)
```

- `engine/`: Node server (show file, live state, commands, ProPresenter feed, OSC). It knows nothing about Electron.
- `ui/renderer.js`: draws the canvas. The same code runs in the output window and the preview.
- `ui/control.*`: the operator page. `electron/main.mjs`: windows, displays, keeping the Mac awake.

### Not in this first version

NDI input, MIDI, multiple outputs, ProRes/HAP, and a native key/fill input. NDI and MIDI are next.
