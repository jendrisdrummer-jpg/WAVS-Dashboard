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
**Test pattern** (Live page or ⌘T) draws every screen's name, size, borders and corner dots, so you can check the mapping.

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
| Emergencies | **Blackout** (⌘B) and **Clear everything** |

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

Use the **Generic: HTTP** module (GET) or **Generic: OSC** (UDP port 7000). *Settings* lists every address with
this Mac's IP and a Copy button. `NAME` is a cue's name, or `bg/2` (2nd background), or a number.

| HTTP GET | OSC | Does |
|---|---|---|
| `/api/fire/NAME` | `/wall/fire "NAME"` | Take a cue (graphics toggle). If no cue has that name, a scene with that name is taken instead |
| `/api/scene/NAME` | `/wall/scene "NAME"` · `/wall/scene 2` · `/wall/scene/NAME` | Take a scene: fires its cues together and takes the wall to its saved state |
| `/api/graphic/NAME/on` · `/off` | `/wall/graphic/NAME 1` | Set a graphic on or off |
| `/api/clear/ROW` · `/api/clear` | `/wall/clear "ROW"` · `/wall/clear` | Clear a row (`bg`, `camera`, `video`, `graphics`, `lyrics`) or everything |
| `/api/next/ROW` · `/api/prev/ROW` | `/wall/next "ROW"` | Step through a row |
| `/api/blackout` · `/on` · `/off` | `/wall/blackout [1/0]` | Blackout |
| `/api/lyrics` · `/on` · `/off` | `/wall/lyrics [1/0]` | Lyrics on/off |
| `/api/master/80` | `/wall/master 0.8` | Wall brightness |
| `/api/test` | `/wall/test` | Test pattern |

### Ready-made Stream Deck page and ProPresenter checklist

- `companion/STREAM-DECK-PAGE.md`: every button (next, previous, blackout, clear, lyrics, test, clear layer 1 to 4, scenes) with text, colour, URL and OSC address, plus 5-minute setup. Plain HTTP buttons cannot show state (a Blackout button cannot turn red by itself).
- `companion/PROPRESENTER-SETUP.md`: turning on ProPresenter's network, what to type in the Lyrics page, how to tell it works, group rules, and what to do when the light stays red. Not yet verified against a real ProPresenter 7.

### A button for a scene

A scene is a saved state of the wall (background, camera, video, graphics, lyrics) that one button takes in a single step.
`NAME` is the scene's name, its number in the Scenes list (`2` is the second scene; `scene/2` also works), or its id.
A scene's name is not case sensitive. In a URL, write a space as `%20` (`/api/scene/Sunday%20Opening`);
a name with no spaces is simplest. Scenes can also be taken by a ProPresenter trigger, with no button at all.

**Generic: HTTP module**

1. Add a button and choose *Generic: HTTP* → *GET Request*.
2. URL: `http://MAC-IP:PORT/api/scene/Opening` (the IP and port are shown in *Settings*, with a Copy button). A number works too: `http://MAC-IP:PORT/api/scene/2`.
3. Press the button. The reply `{"ok":true,...}` means it worked; `{"ok":false,"error":"No scene called ..."}` (HTTP 404) means the name or number is wrong.

**Generic: OSC module** (UDP port 7000)

1. Add a button and choose *Generic: OSC* → *Send message*. Target IP: this Mac's IP. Target port: `7000`.
2. Path `/wall/scene`, with one argument: type *string* and value `Opening`, or type *integer* and value `2` for the second scene.
3. Alternatively put the name in the path and send no argument: `/wall/scene/Opening`.

A scene button does not need clearing first; the scene itself says what to clear. A clip already playing that the scene also wants is left playing, not restarted.

## Development

```bash
npm install
npm test            # engine tests (fake ProPresenter, OSC, HTTP)
npm run browser     # no Electron: open http://localhost:7300/control and /output in Chrome
npm start           # the Mac app
npm run dist        # build the .dmg (on a Mac)
```

- `engine/`: Node server (show file, live state, commands, ProPresenter feed, OSC). It knows nothing about Electron.
- `ui/renderer.js`: draws the canvas. The same code runs in the output window and the preview.
- `ui/control.*`: the operator page. `electron/main.mjs`: windows, displays, keeping the Mac awake.

### Not in this first version

NDI input, MIDI, multiple outputs, ProRes/HAP, and a native key/fill input. NDI and MIDI are next.
