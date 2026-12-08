# WAVS Wall: hardware test checklists

These checklists are for the person at the computer. You don't need to know how the app works inside.
Do the steps in order, tick **Pass** or **Fail**, and write anything odd on the **Note** line.
If a step fails, carry on with the next one unless the step says to stop.

| | |
|---|---|
| **Build to test** | GitHub Actions run [48120504514](https://github.com/jendrisdrummer-jpg/WAVS-Dashboard/actions/runs/48120504514), artifact **WAVS-Wall-mac** (version 0.1.0) |
| **Stage A** | Your own Mac (not the Mac Studio). Checks that the app itself works (level: *electron*). |
| **Stage B** | The Mac Studio with the Novastar VX400, the USB capture (ATEM), the real ProPresenter 7 and Companion (level: *hardware*). |
| **Stage C** | Switching to the fallback (Resolume or ProVideoPlayer) in under 1 minute (level: *hardware*). |

**What to have ready**
- A short video with sound (an `.mp4` from a phone is fine), about 10 to 30 seconds long.
- A logo as a `.png` (ideally with a see-through background).
- Stage B only: a stopwatch (your phone), and about 3 hours with the wall.

**If something fails, send back:**
1. The step number (for example **A7**).
2. A screenshot: press **⌘ Shift 4**, then press **Space** and click the window. It saves to your Desktop. For the LED wall itself, take a phone photo.
3. Your macOS version: Apple menu  > **About This Mac** (for example "macOS 15.2").
4. The chip: on the same About This Mac window, **Chip: Apple M…** means Apple silicon; **Processor: Intel** means Intel.
5. If the app crashed: the text from the "quit unexpectedly" window (click **Report…**, select all, copy).
6. If asked for a log: quit WAVS Wall, open **Terminal**, paste
   `"/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall"` and press Return. The app starts and its messages appear in Terminal.
   Repeat the failing step, then copy everything in the Terminal window.

---

## Stage A: your own Mac

Expected time: about 45 minutes. One screen is fine. A second screen (TV or monitor) is a bonus for steps A20 to A22.

### Install and open

**A1. Download the app**
- Do: open the [build page](https://github.com/jendrisdrummer-jpg/WAVS-Dashboard/actions/runs/48120504514) (sign in to GitHub). Scroll to **Artifacts** and click **WAVS-Wall-mac**. Open the downloaded `.zip` in Finder.
- Expect: you get a file ending in `.dmg`.
- [ ] Pass  [ ] Fail  Note: ____________________

**A2. Install**
- Do: double-click the `.dmg`. Drag **WAVS Wall** onto the **Applications** folder.
- Expect: WAVS Wall is now in your Applications folder.
- [ ] Pass  [ ] Fail  Note: ____________________

**A3. First open (the app isn't signed, so macOS blocks it once)**
- Do: double-click WAVS Wall in Applications. macOS says it can't be opened. Click **Done** (or **OK**).
  Open **System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to "WAVS Wall was blocked". Enter your password, then click **Open Anyway** again.
  If there's no Open Anyway button: open **Terminal**, paste `xattr -cr "/Applications/WAVS Wall.app"`, press Return, and double-click the app again.
- Expect: the app starts. Write down which way worked on the Note line.
- [ ] Pass  [ ] Fail  Note: ____________________

**A4. Permission questions**
- Do: answer what macOS asks: **Camera: Allow**. If asked about **devices on your local network: Allow**. If asked to **accept incoming network connections: Allow**.
- Expect: each question appears at most once. Write down which ones you saw.
- [ ] Pass  [ ] Fail  Note: ____________________

**A5. The two windows**
- Do: look at your screen.
- Expect: a large window called **WAVS Wall** (the control window, with Live / Screens / Lyrics / ProPresenter cues / Media / Settings across the top),
  and a smaller window (black, about 960×400) with **no title bar** (frameless). With only one screen the output is a small window, not fullscreen.
  If you can't see the output window, look behind the control window or use the **Window** menu: it is listed there as **WAVS Wall Output**.
- [ ] Pass  [ ] Fail  Note: ____________________

**A6. Status dots**
- Do: look at the status area of the control window.
- Expect: a green dot next to **Output** (it says "Output", not "No output").
- [ ] Pass  [ ] Fail  Note: ____________________

### Pictures on the wall

**A7. Test pattern**
- Do: on the **Live** page, click **Test pattern** (or press **⌘T**).
- Expect: in the output window and in the preview: a grey grid, three coloured boxes labelled with each screen's name and size (main wall 1536×512, two banners 128×384), crossed diagonals, and a white dot on every corner. The button says **Test pattern ON**.
  Click it again to turn it off.
- [ ] Pass  [ ] Fail  Note: ____________________

**A8. Background**
- Do: drag your test video onto the **Backgrounds** row. When the card appears, click it.
- Expect: it fades in on all three screens (in the output window and the preview), loops, and has no sound.
- [ ] Pass  [ ] Fail  Note: ____________________

**A9. Video clip with sound**
- Do: drag the same video onto the **Videos** row and click the card.
- Expect: it plays once on the main wall, over the background, **with sound**. The card counts down the time left. At the end it fades out and the background is still there.
- [ ] Pass  [ ] Fail  Note: ____________________

**A10. Logo**
- Do: drag your PNG onto the **Graphics** row and click the card. Click the card again.
- Expect: first click: the logo appears (see-through parts really are see-through). Second click: it goes away.
- [ ] Pass  [ ] Fail  Note: ____________________

**A11. Blackout**
- Do: with the background playing, click **Blackout** (or press **⌘B**). Then click it again.
- Expect: the output goes fully black and the button reads **BLACKOUT ON**. Second click: the picture comes back and the background has kept playing.
- [ ] Pass  [ ] Fail  Note: ____________________

**A12. Clear everything**
- Do: click **Clear everything**.
- Expect: all rows fade out; the output is black. The cards are still in their rows.
- [ ] Pass  [ ] Fail  Note: ____________________

### Camera

**A13. Built-in camera shows up**
- Do: on the **Camera** row click **Add**, then **📷 Capture device**. In the device list click **Find devices**.
- Expect: your Mac's camera appears in the list by name (for example "FaceTime HD Camera"), not just "Camera 1". If macOS asks for camera access, click **Allow**.
- [ ] Pass  [ ] Fail  Note: ____________________

**A14. Camera on the wall**
- Do: choose your camera in the list, then click the camera card on the Live page.
- Expect: within about 3 seconds your camera picture is in the output window. The camera light is on. Wave: the movement is smooth.
  Click the card again to take it off.
- [ ] Pass  [ ] Fail  Note: ____________________

### ProPresenter (skip if ProPresenter 7 isn't on your network)

**A15. Connect to ProPresenter**
- Do: in ProPresenter: **Settings > Network**, turn on **Enable Network**, note the IP address and port.
  In WAVS Wall: **Lyrics** page, choose **ProPresenter (network)**, type the IP and port.
- Expect: within 10 seconds the pill next to the port says **Connected** (green).
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**A16. Lyrics follow ProPresenter**
- Do: in ProPresenter, click through a few slides of a song.
- Expect: each slide's text appears in the output window right after you click, with no visible delay.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

### Companion commands from a browser

**A17. Command from this Mac**
- Do: in Safari or Chrome on the same Mac, open `http://localhost:7300/api/blackout/on`. Then open `http://localhost:7300/api/blackout/off`.
- Expect: the browser shows text starting with `{"ok":true`. The output goes black, then comes back.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18. Command from a phone**
- Do: in WAVS Wall open **Settings**. Under **Control from another computer or tablet**, note the address (like `http://192.168.1.50:7300/control`).
  On a phone on the same Wi-Fi, open that address, then press Blackout on the phone.
- Expect: the control page opens on the phone, and the output goes black when you press Blackout there.
- [ ] Pass  [ ] Fail  Note: ____________________

### Scenes (Electron level, your own Mac)

A scene puts several things on the wall in one press (a background, a graphic, a clip, lyrics on or off). Use any three cues you already have (a background, a logo, a short clip).

**A18a. Save a scene from the wall**
- Do: put a background and a logo on the wall, with lyrics on. In the control page use **Save wall as scene** and name it `Test one`. Then clear everything and put a different background on, with lyrics off.
- Expect: `Test one` appears in the scenes list.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18b. Fire it from the app**
- Do: press `Test one`.
- Expect: the background and the logo come on together and lyrics come back on. The other background goes away. Press it a second time: nothing flickers, the logo stays on (it does not switch off), a playing clip does not start again from the beginning.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18c. Fire it from a browser**
- Do: open `http://localhost:7300/api/scene/Test%20one` (a space is `%20`). Then open `http://localhost:7300/api/scene/1` and `http://localhost:7300/api/scene/nothing`.
- Expect: the first two show `{"ok":true` and put the wall in that state. The last shows an error and the wall does not change.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18d. A scene survives quit and restart**
- Do: quit WAVS Wall (Cmd+Q, **Quit**), open it again.
- Expect: `Test one` is still in the list and still works.
- [ ] Pass  [ ] Fail  Note: ____________________

### Service list and layers (Electron level, your own Mac)

The service list is the list of scenes in service order, with section headers between them (for example **Before service**, **Worship**, **Message**). Make a list with a header, three scenes, a header, and two more scenes. Layers are the numbered rows (Layer 1 is on top).

**A18e. Step through the service with the keyboard**
- Do: click the control page so it has focus (not a text box). Press **Space** (or the right arrow) four times, then the left arrow twice. Then press **Space** past the last scene.
- Expect: each press goes to the next scene, headers are skipped (never "fired"), the current scene is marked in the list. Left arrow goes back one scene. At the last scene a further press does nothing (the list does not start over from the top). On the very first press with nothing fired, the first scene comes on (not the header).
- [ ] Pass  [ ] Fail  Note: ____________________

**A18f. Next and Previous from a browser**
- Do: open `http://localhost:7300/api/next` three times, then `http://localhost:7300/api/prev` once.
- Expect: each shows `{"ok":true` and the wall follows the service one scene at a time. The control page marks the same scene. On an empty service list the page shows an error and the wall does not change.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18g. Add and rename a layer**
- Do: in the control page open the layers settings. Add a layer (it appears as the bottom or next number), rename it `Lower thirds`, and switch it to **stack**. Put two cues on it. Fire both, then fire one of them again.
- Expect: the new layer shows in the cue list and on the wall at the right depth (Layer 1 over Layer 2 over Layer 3). The name sticks after you click elsewhere. On a stack both cues are on at once and firing one again switches only that one off. The control page and the wall agree. Removing the layer while a cue from it is on the wall takes that cue off without the wall flickering, and the other layers keep playing.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18h. Layers by number and name from a browser**
- Do: with something on Layers 1 and 2, open `/api/clear/2`, then `/api/clear/Lower%20thirds`, then `/api/fire/<cue name>/2` (a cue sent to another layer), then `/api/clear/nothing`.
- Expect: the first three act on the layer named, the last shows an error and nothing changes.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18i. Quit and start again with the service list**
- Do: step to the third scene, quit WAVS Wall (Cmd+Q, **Quit**), open it again, press **Space**.
- Expect: the wall comes back as it was; the next press goes to the fourth scene, not the first.
- [ ] Pass  [ ] Fail  Note: ____________________

### Quit and start again

**A19a. Cancel quitting**
- Do: with the background playing, press **⌘Q**. When asked "Quit WAVS Wall?", click **Cancel**. Then click **Blackout** twice.
- Expect: the app stays open, the output keeps showing the background, the green **Output** dot stays green, and Blackout still works.
  Repeat with **Dock > Quit** and with the red close button: each asks exactly once.
- [ ] Pass  [ ] Fail  Note: ____________________

**A19b. Quit and relaunch**
- Do: press **⌘Q** and click **Quit WAVS Wall**. Write down if the question was asked twice (it must be asked exactly once). Repeat the quit with **Dock > Quit** and with the red close button; each asks exactly once. Open WAVS Wall again.
- Expect: the app opens normally, and all your cards (background, video, logo, camera) are still in their rows.
  **Known for this build:** the wall starts empty; you have to click the background again. Note whether it started empty or not.
- [ ] Pass  [ ] Fail  Note: ____________________

**A19c. Close the output window**
- Do: with the output as a small window and a background playing: click the output window, press **⌘W**, then **Window > Close**.
- Expect: the output stays, the background keeps playing, the control window comes forward, and no quit question appears.
- [ ] Pass  [ ] Fail  Note: ____________________

**A19d. Close the control window, then Cancel**
- Do: on the control window: press **⌘W** and click **Cancel**. Then **Window > Close** and click **Cancel**.
- Expect: asked exactly once each time. After Cancel everything keeps running (background, output, Output dot).
- [ ] Pass  [ ] Fail  Note: ____________________

### Second screen (bonus: only if you have a TV or monitor to plug in)

**A20. Output goes fullscreen on the second screen**
- Do: quit WAVS Wall, plug in the second screen, open WAVS Wall.
- Expect: the output fills the second screen with no window frame and no menu bar; the control window stays on your Mac's screen.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**A21. Identify**
- Do: **Settings**, under **Output to the LED processor**, click **Identify**.
- Expect: for about 3 seconds, the output screen shows a big blue **OUTPUT**; your Mac's screen shows its name and pixel size in blue.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**A22. Unplug the second screen**
- Do: with a background playing, unplug the second screen. Wait 10 seconds. Plug it back in. Wait 10 seconds.
- Expect: when unplugged, the output becomes a small window on your Mac's screen. When plugged back in, it goes back to fullscreen on the second screen. The background (and a playing clip, and its sound) must NOT restart from the beginning; note if it did. Within 10 seconds of replugging, the output is back fullscreen. Repeat the test pattern check (B5/B6 equivalent) if you can.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

---

## Stage B: the Mac Studio, VX400, capture, ProPresenter and Companion

Expected time: about 3 hours (including the 2-hour run). Install the app the same way as **A1 to A4** first.

### Display and mapping

**B1. Display resolution**
- Do: **System Settings > Displays**. Click the display that goes to the VX400. Choose **1920 × 1080** (if it says "looks like", click **Show all resolutions** and pick the real 1920 × 1080). Refresh rate: 60 Hz (or 50 Hz if your video system is 50).
- Expect: the VX400 shows a picture from the Mac at 1920×1080 (check the input info on the VX400's front screen).
- [ ] Pass  [ ] Fail  Note: resolution ________ Hz ____

**B2. Choose the output display**
- Do: in WAVS Wall: **Settings > Output to the LED processor**. Make sure **Output on** is ticked and **In a window (for testing)** is not. In the list, choose the VX400 display (not the one marked "· main").
- Expect: the list entry for the VX400 shows **1920×1080**. The output goes fullscreen on the wall display; there's no menu bar, dock or mouse pointer on the wall.
- [ ] Pass  [ ] Fail  Note: list shows ____________________

**B2a. ⌘W on the wall**
- Do: click on the wall display, then press **⌘W**.
- Expect: the wall stays fullscreen; nothing changes.
- [ ] Pass  [ ] Fail  Note: ____________________

**B3. Identify**
- Do: click **Identify**.
- Expect: the LED wall shows a big blue **OUTPUT** for about 3 seconds; the operator monitor shows its name and size.
- [ ] Pass  [ ] Fail  Note: ____________________

**B4. VX400 mapping**
- Do: on the VX400 (front panel or NovaLCT), set the input to 1920×1080 and map:
  main wall: input **x 128, y 0**, size **1536×512**; left banner: **x 0, y 64**, size **128×384**; right banner: **x 1664, y 64**, size **128×384**.
- Expect: settings saved on the VX400.
- [ ] Pass  [ ] Fail  Note: ____________________

**B5. Test pattern on the wall**
- Do: in WAVS Wall press **⌘T** (or **Test pattern**). Walk to the wall.
- Expect, on **each** of the three LED screens:
  - a white quarter-dot in **all four corners** (none missing, none cut in half the wrong way),
  - the coloured border visible on all four edges,
  - the two diagonal lines meeting in the middle, and the circle round (not squashed),
  - the name and size readable (the banners' text runs vertically).
  If a corner dot is missing or the picture is shifted, fix the VX400 mapping first. Only if that can't be done, use **Offset X / Offset Y** in Settings.
- [ ] Pass  [ ] Fail  Note: which corner/screen is wrong ____________________

**B6. Pixel-sharp**
- Do: stand close to the main wall with the test pattern on.
- Expect: the grid lines are thin and sharp (one LED wide), not blurry or doubled.
- [ ] Pass  [ ] Fail  Note: ____________________

**B7. Wall brightness**
- Do: turn the test pattern off. Put a background on. Move **Wall brightness** to 50%, then back to 100%.
- Expect: the wall dims smoothly and comes back.
- [ ] Pass  [ ] Fail  Note: ____________________

**B8. Other apps don't cover the wall**
- Do: click on ProPresenter, Finder and System Settings on the operator monitor, one after the other. Move the mouse to the bottom and top edge of the wall display.
- Expect: nothing (menu bar, dock, notifications, other windows, mouse pointer) ever appears on the LED wall.
- [ ] Pass  [ ] Fail  Note: ____________________

**B9. Unplug and replug the wall display**
- Do: with a background and a logo on, unplug the cable to the VX400 for 10 seconds, then plug it back in. Time how long until the picture is back.
- Expect: when unplugged, the output moves to a small window on the operator monitor (that's fine). After plugging back in, the output is fullscreen on the wall again within 10 seconds, with the background and logo, and the test pattern still lines up (repeat B5 quickly). The background and any playing clip (and its sound) must NOT restart; note if they did. Then B5 and B6 must still pass.
- [ ] Pass  [ ] Fail  Note: seconds to recover ____

**B10. Mac doesn't sleep**
- Do: before this step, note **System Settings > Lock Screen** settings. Leave the Mac untouched for 30 minutes with a background playing (you can do this during B24).
- Expect: the wall stays on the whole time; no screen saver, no dimming, no lock screen on the wall.
- [ ] Pass  [ ] Fail  Note: ____________________

### Capture (ATEM through USB)

**B11. Capture device shows up**
- Do: plug the USB capture device into the Mac Studio with the ATEM feeding it. **Camera** row > **Add** > **📷 Capture device** > **Find devices**.
- Expect: the capture device appears by name. If macOS asks for camera access, click **Allow**.
- [ ] Pass  [ ] Fail  Note: device name ____________________

**B12. Capture at 1080p on the wall**
- Do: choose it and click the camera card.
- Expect: within 3 seconds the ATEM picture is on the main wall: sharp (not low-resolution), smooth motion, colours correct, no tearing. Compare with the ATEM multiview: delay is small (note it if it's more than about 3 frames).
- [ ] Pass  [ ] Fail  Note: delay ____ frames

**B13. Capture unplug and replug**
- Do: with the camera on the wall, unplug the USB capture for 10 seconds, plug it back in, wait 10 seconds.
- Expect: within about 1 second of unplugging, the wall's camera area goes transparent (the background shows through) and the operator preview shows "Camera disconnected: retrying…". After replugging, the picture comes back by itself within a few seconds.
  If it doesn't come back by itself: try turning the camera card off and on, and note whether that fixes it. If it still doesn't: **Settings > Reload output** and write down whether that brought it back.
  Also check: capture lyrics come back after the replug; after a cleared camera cue, the device is released (another app such as Photo Booth can open it); and losing the signal (cable from the ATEM unplugged, USB still in) behaves the same way. Note any difference.
- [ ] Pass  [ ] Fail  Note: came back by: [ ] itself [ ] card off/on [ ] Reload output [ ] not at all; lyrics back [ ] yes [ ] no; device released [ ] yes [ ] no; signal loss same [ ] yes [ ] no

### ProPresenter 7

**B14. Connect**
- Do: in ProPresenter: **Settings > Network > Enable Network**. In WAVS Wall **Lyrics**: choose **ProPresenter (network)**, type the ProPresenter IP (or `127.0.0.1` if it runs on this Mac) and port.
- Expect: **Connected** within 10 seconds, and the **ProPresenter** dot at the top is green.
- [ ] Pass  [ ] Fail  Note: IP/port ____________________

**B15. Lyrics delay**
- Do: stand where you can see both the ProPresenter screen and the LED wall. Click through 20 slides, some fast.
- Expect: the wall changes at the same moment as ProPresenter (no delay you can see), every slide, in the right order, none skipped.
- [ ] Pass  [ ] Fail  Note: ____________________

**B16. Network cable out for 30 seconds**
- Do: with lyrics showing, pull the Mac Studio's network cable. Wait 30 seconds. Plug it back in. Then change slides.
- Expect: while unplugged, the wall keeps showing the last slide (it does not go blank) and the ProPresenter dot turns red. Within about 15 seconds of plugging back in it says **Connected** again and slides follow again.
- [ ] Pass  [ ] Fail  Note: seconds to reconnect ____

**B17. ProPresenter restart**
- Do: quit ProPresenter, wait 10 seconds, open it again, click a slide.
- Expect: WAVS Wall reconnects on its own and shows the slide.
- [ ] Pass  [ ] Fail  Note: ____________________

### Bitfocus Companion

**B18. The right address**
- Do: **Settings > Bitfocus Companion / Stream Deck**. Compare the IP shown in the URLs with **System Settings > Network > Ethernet** (or Wi-Fi) on the Mac Studio. Settings now prefers the wired/Wi-Fi network address over Thunderbolt Bridge.
- Expect: they are the same IP (not one starting with 169.254, and not the Thunderbolt Bridge address).
- [ ] Pass  [ ] Fail  Note: IP shown ________ real IP ________

**B19. HTTP buttons**
- Do: in Companion, add the **Generic: HTTP** module pointing at the Mac Studio. Make buttons (GET):
  `/api/fire/NAME` (use a background's name; if it has spaces, write `%20` for each space), `/api/blackout`, `/api/clear`, `/api/master/50`, `/api/master/100`. Press each button.
- Expect: each button does its job on the wall within a moment.
- [ ] Pass  [ ] Fail  Note: ____________________

**B20. OSC buttons**
- Do: add the **Generic: OSC** module: target the Mac Studio's IP, port **7000** (UDP). Make buttons:
  `/wall/fire` with the text argument of a cue name, `/wall/blackout` with argument `1`, `/wall/blackout` with argument `0`, `/wall/next` with argument `bg`. Press each.
- Expect: each works the same as the HTTP buttons.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21. Companion after the network comes back**
- Do: after B16, press a Companion button.
- Expect: it works without restarting anything.
- [ ] Pass  [ ] Fail  Note: ____________________

### Scenes on the real wall

Needs at least two scenes saved, for example **Walk in** (background + logo + clip, lyrics off) and **Worship** (other background + lyrics on, clip and graphics cleared).

**B21a. Fire a scene from the app and watch the LED**
- Do: stand where you can see the LED wall. Press **Walk in**, then **Worship**, then **Walk in** again.
- Expect: each scene changes everything in one go: the fades of the background, the logo and the clip start at the same moment (not one after another), on all screen areas. No black flash, no tearing on the wall.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21b. A scene from a Stream Deck button**
- Do: in Companion add a **Generic: HTTP** GET button with `/api/scene/Walk%20in` and another for `/api/scene/Worship` (a number also works: `/api/scene/1`). Press each from the Stream Deck, also while a clip is playing.
- Expect: the wall goes to the scene within a moment. Pressing the button of the scene that is already on does not restart the clip or switch the logo off. `/api/fire/Worship` (the scene name used as a cue button) also works.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21c. A scene from OSC (optional)**
- Do: in the **Generic: OSC** module add a button `/wall/scene` with the text `Worship`. Press it.
- Expect: same as B21b.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**B21d. A scene from ProPresenter**
- Do: in WAVS Wall **Lyrics** add a trigger: **group** is `Chorus` then **scene** `Worship`. In ProPresenter click a Chorus slide, then the next Chorus slide, then a Verse slide, then Chorus again.
- Expect: the scene fires once when you arrive at the Chorus group (not again on the second Chorus slide), and fires again when you come back to a Chorus from the Verse. If you turn a graphic off by hand between two Chorus slides, it stays off.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21e. Scenes keep working after the network comes back and after a crash**
- Do: pull the network cable for 30 seconds, plug it back in, press a scene Stream Deck button. Then force-quit WAVS Wall (Activity Monitor > Quit > Force Quit), open it again, and press a scene.
- Expect: the button works without restarting anything. After the force quit the scenes are all still listed and the wall comes back as it was (a clip that was playing does not start again).
- [ ] Pass  [ ] Fail  Note: ____________________

### Service list and layers on the real wall

**B21f. Space and arrows during a rehearsal**
- Do: on the Mac Studio with the wall lit, step through a full service list with **Space** and the arrow keys (include a header between scenes).
- Expect: each press changes the wall at once, with the fades starting together. Headers are skipped. Nothing fires twice when you press quickly (try three fast presses). The end of the list is a stop, not a wrap.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21g. Stream Deck Next and Prev buttons**
- Do: in Companion add two **Generic: HTTP** GET buttons: `/api/next` and `/api/prev`. Press Next through the list, press Prev once, press Next again, also while a clip is playing and right after a pulled network cable has been plugged back in.
- Expect: the wall follows one scene per press, the control page marks the same scene, a play-once clip from the previous scene is not restarted by a scene that keeps it. A button press at the end of the list does nothing and does not turn anything off.
- [ ] Pass  [ ] Fail  Note: ____________________

**B21h. OSC next (optional)**
- Do: in **Generic: OSC** add buttons `/wall/next` (no text) and `/wall/prev`, or `/wall/go` with the text `next`.
- Expect: same as B21g.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**B21i. Layers on the LED wall**
- Do: with the show's layers (rename one, add one, put a background on the bottom, a camera in the middle and a logo on Layer 1), fire cues on each. Then reorder the layers in settings while everything is on.
- Expect: the stacking order on the LED matches the layer numbers (Layer 1 on top). Reordering changes only the stacking, nothing restarts or goes black. Removing a layer takes only its cues off.
- [ ] Pass  [ ] Fail  Note: ____________________

### Sound

**B22. Sound goes to the sound desk**
- Do: **Settings > Sound from video clips**: click **Refresh**, choose the output that goes to the sound desk. Play the test clip on the **Videos** row.
- Expect: the list shows real device names. The sound comes out at the desk (not from the Mac's speaker), and fades out with the picture at the end.
- [ ] Pass  [ ] Fail  Note: output chosen ____________________

### Long run

**B23. Start the long run**
- Do: set up: background looping, camera on, logo on, lyrics connected. Open **Activity Monitor** (Applications > Utilities). Type `WAVS` in its search box. Write down the CPU % and Memory of every WAVS Wall line in the table below (start).
- Expect: CPU total under about 100 %, nothing in red.
- [ ] Pass  [ ] Fail  Note: ____________________

**B24. Run for 2 hours**
- Do: leave it running. Every 30 minutes: click a slide in ProPresenter, fire one Companion button, play the video clip once, and fill in a row of the table.
- Expect: no freezes, no stutter, no black flashes on the wall. Memory doesn't keep climbing (a small rise in the first 30 minutes is fine).
- [ ] Pass  [ ] Fail  Note: ____________________

| Time | WAVS Wall CPU % | WAVS Wall memory | Helper (GPU) CPU % / memory | Helper (Renderer) CPU % / memory (largest) | Anything odd on the wall? |
|---|---|---|---|---|---|
| Start | | | | | |
| 30 min | | | | | |
| 1 h | | | | | |
| 1 h 30 | | | | | |
| 2 h | | | | | |

**B25. Quit and relaunch on the Mac Studio**
- Do: quit WAVS Wall (⌘Q > Quit WAVS Wall), open it again.
- Expect: the output comes back fullscreen on the wall display by itself (no need to choose it again), lyrics reconnect, all cards are there.
  **Known for this build:** the wall starts empty until you click the cues again.
- [ ] Pass  [ ] Fail  Note: ____________________

---

## Stage C: switching to the fallback (Resolume or ProVideoPlayer)

Goal: from "we're switching" to a picture from the fallback on the wall in **under 1 minute**.

**Before you start:** the fallback app is installed on the Mac Studio, and a fallback show is saved in it with the same VX400 output (1920×1080 on the wall display, the same three screen areas) and at least a background and a logo ready to click.

**C1. Fallback show opens**
- Do: with WAVS Wall closed, open the fallback app and its fallback show. Send its output to the wall display.
- Expect: a background and logo on the wall, lined up correctly on all three screens.
- [ ] Pass  [ ] Fail  Note: app used ____________________

**C2. Practise the switch (time it)**
- Do: start with WAVS Wall running on the wall and the fallback app closed. Start the stopwatch, then:
  1. In WAVS Wall: **⌘Q > Quit WAVS Wall** (or **Settings > untick Output on**, if you want to keep the control window).
  2. Open the fallback app (or click it if it's already open).
  3. Turn on its fullscreen output to the wall display and click the background.
  Stop the stopwatch when the background is on the wall.
- Expect: under 60 seconds. Note: WAVS Wall's output must be off first, or it stays on top of the fallback.
- [ ] Pass  [ ] Fail  Note: time ____ seconds

**C3. Lyrics in the fallback**
- Do: get lyrics on the wall the way the fallback plan says (for example ProPresenter's own output, or the fallback app's text).
- Expect: lyrics show and follow ProPresenter.
- [ ] Pass  [ ] Fail  Note: method ____________________

**C4. Switch back to WAVS Wall**
- Do: turn off the fallback app's output (or quit it), then open WAVS Wall (or tick **Output on** again). Time it.
- Expect: WAVS Wall is back fullscreen on the wall in under 60 seconds.
- [ ] Pass  [ ] Fail  Note: time ____ seconds

**C5. Write it down**
- Do: write the exact switch steps on a card and tape it next to the Mac Studio.
- Expect: someone else can do C2 from the card alone.
- [ ] Pass  [ ] Fail  Note: ____________________

---

## Soak test (8 hours, run it the night before the event)

This drives WAVS Wall by itself for hours: random backgrounds, clips, graphics, lyrics on/off and brightness, sent over HTTP and OSC, while it checks that the engine's state stays correct and arrives in under 500 ms. It prints one line per minute and a PASS or FAIL at the end. Level: hardware if you run it on the Mac Studio with the real output open.

**Set up once.** The script needs Node.js (the WAVS Wall app has its own copy inside, but you can't use that one). Install Node 20 or newer from nodejs.org (the "LTS" installer), then open Terminal and check with `node -v`.

**Run it.**
1. Open WAVS Wall as for a normal event: output on, on the LED wall (or the test display), capture device plugged in if you want to include it.
2. In Terminal: `cd` into the `apps/wavs-wall` folder of the project (drag the folder onto the Terminal window after typing `cd `).
3. Find WAVS Wall's process number: open Activity Monitor, search "WAVS", and note the PID of "WAVS Wall" (the main one). The "WAVS Wall Helper (Renderer)" rows are the output and control pages; note the PID of the one using the most memory too.
4. Run: `node scripts/soak.mjs --minutes 480 --setup --pid <main PID> --extra-pid output=<renderer PID>`
   - `--setup` makes a new show called "Soak test" (colour cues only, so it needs no files) and, at the end, opens your previous show again and deletes "Soak test". Your own shows are never touched. Add `--media /path/to/clip.mp4` to also play a real video file. Add `--osc 7000` if you changed the OSC port.
   - The Mac must not sleep: run `caffeinate -dimsu` in another Terminal window, or set Energy Saver to never sleep.
5. Leave it. Watch Activity Monitor (Memory tab, and the Energy/CPU tab) now and then. Look at the wall: it should keep changing colours with no black frames, stutter or frozen picture.
6. Stop early with Ctrl+C: the summary still prints.

**What to report.** Copy the whole Terminal output (or at least the minute lines and the summary), plus:
- Memory of "WAVS Wall" and the renderer in Activity Monitor at the start, after 4 hours and at the end. Growth of more than about 25% after the first 15 minutes, or steady growth every hour, is a leak: report it.
- Anything you saw on the wall: black flashes, frozen frames, wrong content, fans spinning up, the Mac getting hot.
- Whether the app is still responsive afterwards (open the control page, fire a background).

PASS means: result line says PASS, no black or frozen frames seen, memory flat. Add a row to the results log below (Stage "Soak").

## Results log

Add one row each time you run a stage. "Result" is e.g. "22 pass / 2 fail (A13, A22)". Send failures (with the details listed at the top) to the Lead.

| Date | Build / run id | Tester | Stage (A/B/C) | Mac (model, macOS, chip) | Result | Failed steps / notes |
|---|---|---|---|---|---|---|
| | 48120504514 | | | | | |
| | | | | | | |
| | | | | | | |
