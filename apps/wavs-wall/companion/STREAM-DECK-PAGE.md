# Stream Deck page for WAVS Wall (Bitfocus Companion)

This is a button-by-button recipe, not an importable file. I could not confirm the exact `.companionconfig` / page export format of
current Companion from authoritative sources, and a wrongly guessed export would fail on the day, so none is shipped.
Building the page takes about 5 minutes.

## Setup (5 minutes)

1. In Companion, open **Connections** and add **Generic: HTTP Requests** (the stock module). Name it `wall`.
2. Set its **Base URL** to `http://MAC-IP:PORT`. WAVS Wall's *Settings* page shows this Mac's IP and port, with a Copy button.
   If Companion runs on the same Mac, `http://127.0.0.1:PORT` works. Nothing else needs setting.
3. Open **Buttons**, pick a page (say page 1) and drag **HTTP GET Request** from the `wall` connection onto a key.
   In the action, put only the path from the table below (for example `/api/next`).
   If your Companion version has no Base URL field, type the full URL instead (`http://MAC-IP:PORT/api/next`).
4. Set the button's text and colours from the table. Repeat for each key.
5. Press a button. The wall acts at once. In Companion's connection log a reply of `{"ok":true,...}` means it worked.
   `{"ok":false,"error":"..."}` (HTTP 404) means the name or number is wrong.

Companion's button editor changes its layout between versions (3.x and 4.x differ), so field names may not match exactly.
The paths below do not change.

## Buttons

Suggested layout is 4 columns by 3 rows (a 15-key Stream Deck is 5 by 3; the order is free).

| Key | Button text | Colour (text on background) | HTTP GET path | OSC alternative (UDP 7000) |
|---|---|---|---|---|
| 1 | `NEXT` | white on green | `/api/next` | `/wall/next` |
| 2 | `PREV` | white on dark grey | `/api/prev` | `/wall/prev` |
| 3 | `BLACK-OUT` | white on dark red | `/api/blackout` | `/wall/blackout` |
| 4 | `CLEAR ALL` | white on orange | `/api/clear` | `/wall/clear` |
| 5 | `LYRICS` | black on yellow | `/api/lyrics` | `/wall/lyrics` |
| 6 | `TEST` | white on purple | `/api/test` | `/wall/test` |
| 7 | `CLEAR L1` | white on dark blue | `/api/clear/1` | `/wall/clear 1` |
| 8 | `CLEAR L2` | white on dark blue | `/api/clear/2` | `/wall/clear 2` |
| 9 | `CLEAR L3` | white on dark blue | `/api/clear/3` | `/wall/clear 3` |
| 10 | `CLEAR L4` | white on dark blue | `/api/clear/4` | `/wall/clear 4` |
| 11 | `SCENE 1` | white on teal | `/api/scene/1` | `/wall/scene 1` (integer) |
| 12 | `SCENE 2` | white on teal | `/api/scene/2` | `/wall/scene 2` (integer) |

Notes:

- Blackout, Lyrics and Test are toggles. If you want a button that can only switch on (safe to press twice), use
  `/api/blackout/on`, `/api/blackout/off`, `/api/lyrics/on`, `/api/lyrics/off`, `/api/test/on`, `/api/test/off`
  (OSC: `/wall/blackout 1` or `0`).
- Clear Layer `1..4`: the number is the layer's position in the Layers list (the same `NAME` rules as in the README table apply: a layer id such as `bg` works too).
  `/api/clear` with no layer clears everything; `/api/panic` (OSC `/wall/panic`) is the emergency version, worth putting on a spare key.
- Scene buttons: use the scene's number in the Scenes list, or its name (`/api/scene/Opening`; write a space as `%20`).
  If you reorder the Scenes list, numbered buttons follow the new order. Names are safer for a fixed show.
- `/api/next` and `/api/prev` (no layer) step through the scenes of the service. `/api/next/bg` steps one row instead.

## Feedback (button lights)

Plain HTTP GET only sends. It cannot read the wall's state, so **the Blackout button cannot turn red by itself** and the Lyrics and Test
buttons cannot show on/off. To keep the operator honest without extra features:

- Look at the wall (or the WAVS Wall control page, which does show blackout and lyrics state).
- Use separate On and Off keys (`/api/blackout/on`, `/api/blackout/off`) so a press never leaves you guessing.
- Companion can only light a button from a poll if you add a feedback that reads JSON from `/api/state` through an HTTP-capable
  module. That is possible in principle but is not set up here, and has not been tested.
