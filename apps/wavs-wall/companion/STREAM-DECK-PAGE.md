# Stream Deck page for WAVS Wall (Bitfocus Companion), 0.2

A button-by-button recipe, not an importable file. The exact `.companionconfig` page export format of current Companion could not be
confirmed from authoritative sources, and a wrongly guessed export would fail on the day, so none is shipped. Building the page takes about 5 minutes.

Tested: every HTTP path and OSC address below was sent to a running engine and the wall state checked (see "What was tested" at the end).
Not tested: Companion itself and a real Stream Deck. Companion's editor differs between 3.x and 4.x, so field names may not match exactly; the paths do not change.

## 1. Find the Mac's address

- **Port:** `7300` for buttons (HTTP), `7000` for OSC. These are the defaults.
- **IP address:** open WAVS Wall's *Settings* page. It shows this Mac's IP and port with a Copy button (for example `http://192.168.1.40:7300`).
  Without the app: *System Settings > Network > your connection > Details*, or in Terminal run `ipconfig getifaddr en0` (try `en1` if it prints nothing).
- Use the wired network's IP. If Companion runs on the same Mac as the wall, use `127.0.0.1`.
- Quick check: open `http://MAC-IP:7300/api/info` in a browser on the Companion computer. You should see JSON. If not, it is a network or firewall problem, not a button problem.

## 2. Set up Companion (once)

1. In Companion, open **Connections** and add **Generic: HTTP Requests**. Name it `wall`.
2. Set its **Base URL** to `http://MAC-IP:7300`. If your version has no Base URL field, put the full URL in each button instead.
3. Open **Buttons**, pick a page, and drag **GET Request** from the `wall` connection onto a key.
   In the action, type only the path from the table (for example `/api/next`).
4. Set the button text and colours from the table. Repeat for each key.
5. Press the button. The wall acts at once. In the connection log, `{"ok":true,...}` means it worked.

For OSC instead, add **Generic: OSC**, target IP = the Mac's IP, target port `7000`, and use *Send message* with the address from the OSC column.

## 3. Buttons

A layer number is the row in WAVS Wall's Layers list. **Layer 1 is the top layer.** Layers are also accepted as `layer 1` (write the space as `%20` in a URL) or by the layer's name.

| Key | Button text | Colour | HTTP GET path | OSC (UDP 7000) |
|---|---|---|---|---|
| 1 | `NEXT` | white on green | `/api/next` | `/wall/next` or `/wall/go next` |
| 2 | `PREV` | white on dark grey | `/api/prev` | `/wall/prev` or `/wall/go prev` |
| 3 | `BLACKOUT` | white on dark red | `/api/blackout` | `/wall/blackout` |
| 4 | `CLEAR ALL` | white on orange | `/api/clear` | `/wall/clear` |
| 5 | `CLEAR L1` | white on dark blue | `/api/clear/1` | `/wall/clear 1` (integer) |
| 6 | `CLEAR L2` | white on dark blue | `/api/clear/2` | `/wall/clear 2` |
| 7 | `CLEAR L3` | white on dark blue | `/api/clear/3` | `/wall/clear 3` |
| 8 | `PLAY / PAUSE` | black on white | `/api/playpause` | `/wall/playpause` |
| 9 | `OPENING` (scene) | white on teal | `/api/scene/Opening` | `/wall/scene "Opening"` (string) |
| 10 | `SCENE 2` | white on teal | `/api/scene/2` | `/wall/scene 2` (integer) |
| 11 | `LOGO L2` (cue on layer 2) | white on purple | `/api/fire/Logo/2` | not available over OSC (see below) |
| 12 | `LYRICS` | black on yellow | `/api/lyrics` | `/wall/lyrics` |
| spare | `CLEAR L4` | white on dark blue | `/api/clear/4` | `/wall/clear 4` |
| spare | `PAUSE` | black on white | `/api/pause` | `/wall/pause` |
| spare | `PLAY` | black on white | `/api/play` | `/wall/play` |
| spare | `PANIC` | white on red | `/api/panic` | `/wall/panic` |
| spare | `TEST` | white on purple | `/api/test` | `/wall/test` |

Replace `Opening` and `Logo` with your own scene and cue names.

Key 8 is Play / Pause because it sits at the end of the blue Clear column, away from NEXT (key 1) so it is not hit by mistake, and the
12-key page has no free key. If you rarely clear layer 4, that is the one to give up: `CLEAR L4` moves to a spare key (or a second page).
If you prefer to keep all four Clear keys, swap out `SCENE 2` (key 10) instead.

### How each button works

- **Next / Previous** step through the Scenes list, in the order shown in WAVS Wall. Next on the last scene stays on the last scene; Previous on the first stays on the first (no wrap-around).
- **Fire a scene** (`/api/scene/NAME`): `NAME` is the scene's name (any capitals), its number in the Scenes list (`/api/scene/2`), or its id. A space in a name is `%20`:
  `/api/scene/Sunday%20Opening`. A name with no spaces is simplest. A scene changes only the layers it lists; others are left as they are.
  If you reorder the Scenes list, number buttons follow the new order, so use names for a fixed show.
- **Fire a cue on a numbered layer** (`/api/fire/CUE/LAYER`): puts the cue on that layer instead of its own. `/api/fire/Logo/2` and `/api/fire/Logo/layer%202` do the same thing.
  Without the layer (`/api/fire/Logo`) the cue goes on its own layer. Pressing it again on a stack layer switches it off; on a single layer it stays on, so use Clear to take it off.
  OSC has no layer argument: `/wall/fire "Logo"` always uses the cue's own layer. Use HTTP for this button, or a scene.
- **Clear a layer** (`/api/clear/N`) empties just that layer. `/api/clear` empties everything. `/api/panic` is the emergency version: put it on a spare key.
- **Blackout** toggles. For a button that can only switch on (safe to press twice) use `/api/blackout/on` and a second key `/api/blackout/off` (OSC `/wall/blackout 1` and `/wall/blackout 0`). Lyrics and Test work the same way (`/on`, `/off`).
- **Next / previous cue inside one layer:** `/api/next/2`, `/api/prev/2` (OSC `/wall/next 2`).

- **Pause / play a video** is like ProPresenter's transport. `/api/playpause` flips between the two with one key. `/api/pause` only pauses and `/api/play` only plays,
  so they are safe to press twice (use these as two keys if you want a button that can never get the state wrong). With no layer it acts on the clip that
  is timing (the countdown or time-left display), otherwise on every video or audio clip showing. To aim at one layer add it: `/api/playpause/2`, `/api/pause/2`, `/api/play/2`
  (also the layer's name, or `layer%202`). The reply is `{"ok":true,"result":{"paused":true,"layers":["l2"]}}`. A paused clip holds its frame (silent) and picks up where it stopped on play.
  Pictures, colours and cameras are not paused. With nothing to pause the reply is `{"ok":false,"error":"No clip is playing"}` with status 404, and the wall is unchanged.
  Over OSC, give the layer in the address (`/wall/pause/2`) or as text (`/wall/pause "2"`), not as an integer: an integer argument is currently ignored
  and the command acts on every clip. The plain `/wall/playpause` with no argument is always fine.

### If the name or number does not exist

The wall does nothing and the current picture stays. HTTP replies `{"ok":false,"error":"No scene called \"Nope\""}` with status 404
(`No cue called ...` for a cue, `No layer called ...` for a layer). The Stream Deck key shows no error by itself; you can only see it in Companion's connection log.
Over OSC there is no reply at all; the engine writes the error to its own log. So press every button once before the service and watch the wall.

## 4. Feedback (button lights)

Plain HTTP GET only sends. It cannot read the wall's state, so **the Blackout button cannot turn red by itself**, and Lyrics and Test cannot show on/off. To keep the operator honest:

- Look at the wall, or the WAVS Wall control page, which does show blackout and lyrics state.
- Use separate On and Off keys so a press never leaves you guessing.
- Reading `/api/state` for lights is possible with an HTTP-capable Companion module but is not set up here and has not been tested.

## What was tested

Against a running engine (`node bin/start.js --port 5097 --osc 5098 --data <tmpdir>`, a show with two colour cues and two scenes), live state read back after every press:

- HTTP: `/api/next`, `/api/prev`, `/api/scene/Opening`, `/api/scene/Sunday%20Service`, `/api/scene/2`, `/api/scene/Nope` (404, wall unchanged),
  `/api/fire/Blue/1`, `/api/fire/Blue/layer%202`, `/api/fire/Red/2`, `/api/fire/Red/9` (404), `/api/fire/nope` (404), `/api/clear`, `/api/clear/1`, `/api/clear/layer%202`, `/api/clear/9` (404),
  `/api/blackout` and `/on`/`/off`, `/api/lyrics`, `/api/test`, `/api/master/80`, `/api/graphic/Red/on|off`, `/api/next/1`, `/api/prev/1`, `/api/panic`, and POST to `/api/clear/1`.
- OSC (string and integer arguments sent as a Companion would): `/wall/go next|prev`, `/wall/next`, `/wall/prev`, `/wall/scene "Sunday Service"`, `/wall/scene 1`, `/wall/scene/Sunday%20Service`,
  `/wall/scene "Nope"` (logged, no change), `/wall/clear`, `/wall/clear 2`, `/wall/clear/1`, `/wavs/clear 1`, `/wall/blackout 1|0|(none)`, `/wall/fire "Red"`, `/wall/go "Blue"`,
  `/wall/next 1`, `/wall/graphic/Blue 1|0`, `/wall/master 0.5`, `/wall/lyrics 1|0`, `/wall/test`, `/wall/panic`.
- Pause / play, same engine, one uploaded `.mp4` cue live on layer 2 (the file is dummy data, so this checks engine state, not that a picture freezes on the wall; a real wall has not been looked at):
  HTTP `/api/pause`, `/api/play`, `/api/playpause` (twice, flips each time), `/api/pause/2`, `/api/play/2`, `/api/playpause/Video`, `/api/pause/layer%202`, `/api/pause/9` (404 "No layer"),
  `/api/pause/1` (404 "No clip is playing", layer 1 shows no clip), POST `/api/play` and `/api/playpause/2`, and `/api/pause` with no clip live (404). OSC: `/wall/pause`, `/wall/play`, `/wall/playpause`,
  `/wavs/pause`, `/wall/pause "2"`, `/wall/play "Video"`, `/wall/pause "layer 2"`, `/wall/playpause/2`, `/wall/playpause/Video`, `/wall/pause "9"` and `"1"` (logged, no change).
  `/wall/pause 2` with an integer was sent too: it paused, but only because it ignored the 2 and acted on all clips.
- Not tested: Companion's own modules and a real Stream Deck. Only the requests were sent, from curl and a small Node OSC sender.
