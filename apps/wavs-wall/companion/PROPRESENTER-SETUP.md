# ProPresenter 7 checklist (for the first real test)

Status: written against ProPresenter 7's network API from the engine's code and the fake ProPresenter in the tests.
It has NOT yet been run against a real ProPresenter 7. Write down what you see; the items marked CHECK are the guesses.

## 1. Turn the API on in ProPresenter

1. ProPresenter -> **Settings -> Network**.
2. Tick **Enable Network**.
3. Note the **Port** (you can set it yourself; WAVS Wall assumes 1025 until told otherwise). Use any free port and type that same number in WAVS Wall.
4. If macOS asks "Allow ProPresenter to accept incoming network connections?", click **Allow**. This prompt is the number one reason the light stays red when ProPresenter runs on a different Mac.
5. CHECK: if this ProPresenter version offers an API password or "require authentication" option for the network API, leave it off for now.
   WAVS Wall does not send a password. If it is on, the status will read "ProPresenter refused the connection".

## 2. Point WAVS Wall at it

1. WAVS Wall -> **Lyrics** page -> **Where lyrics come from: ProPresenter (network)**.
2. **ProPresenter computer**: `127.0.0.1` if it is the same Mac, otherwise that computer's IP address (ProPresenter's Network settings or System Settings -> Network shows it).
   Type only the address. A pasted `http://...` or `:1025` is cleaned up for you, but the port belongs in the Port box.
3. **Port**: the number from step 1.3.

## 3. How to tell it works

- The pill next to the port reads **Connected** (green dot in the top bar). Red shows the reason in plain words.
- Click a slide in ProPresenter. Its text should appear on the Lyrics page / wall within a fraction of a second.
- Click a slide that is in a group (Verse, Chorus). The current group name should appear next to the lyrics.
- Click ProPresenter's "clear text" (or a media-only slide): the lyrics should go blank. They do not freeze.
- Quit ProPresenter: the dot turns red within a few seconds and the wall keeps the last slide. Start it again: it reconnects by itself, no clicking.

## 4. Fire a scene when a group starts (e.g. "Chorus")

1. WAVS Wall -> **Cues** page (the rules table). Make sure **Follow ProPresenter** is ticked.
2. **Add rule**. Field: *group*, match: *contains* (or *is*), value: `Chorus`.
3. Then: *scene* and choose the scene (or *fire* a cue, or *clear* a row).
4. Test: in ProPresenter go to a slide whose group is named Chorus. The rule fires once on arrival, not on every slide of the chorus.
   Group names come from the names of the groups in the ProPresenter presentation. Matching ignores upper/lower case.
5. A *presentation* rule works the same way on the song title.

## 5. If the light stays red

| Message | What to try |
|---|---|
| "Can't reach ProPresenter at IP:PORT" | Wrong IP or port, ProPresenter not running, or Enable Network is off. Check step 1. |
| Same, but only from another Mac | macOS firewall prompt (click Allow, or System Settings -> Network -> Firewall -> allow ProPresenter), or the two Macs are on different networks or Wi-Fi guest vs wired. |
| "Can't find a computer called ..." | Use the IP address instead of the name. |
| "ProPresenter is not answering (timed out)" | Network path blocked or very slow. Try a cable. |
| "Something answered ... not ProPresenter's network API (HTTP nnn)" | The port belongs to something else. Use the port shown in ProPresenter. |
| "refused the connection (password or permission)" | See the CHECK in step 1.5. |

Quick test from the Mac running WAVS Wall: open `http://IP:PORT/version` in a browser. ProPresenter answers with a small piece of JSON. If the browser can't, WAVS Wall can't either.
Also try `http://IP:PORT/v1/status/slide` after clicking a slide.

## What to record for the report

- ProPresenter version and the port used; whether /version answered.
- Whether slide changes stream (instant) or only update about 4 times a second (polling fallback). Both are fine; tell us which.
- Whether a group name appears for a slide in a group, and for a slide in a presentation with no groups.
- Result of: clear text, media-only slide, notes-only slide, switching song, quitting and restarting ProPresenter.
