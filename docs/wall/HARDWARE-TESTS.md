# WAVS Wall: hardware test checklists

These checklists are for the person at the computer. You don't need to know how the app works inside.
Do the steps in order, tick **Pass** or **Fail**, and write anything odd on the **Note** line.
If a step fails, carry on with the next one unless the step says to stop.

| | |
|---|---|
| **Build to test** | **Stage B and the soak: WAVS Wall 0.2.1**, installed from the release `.dmg` and then updated inside the app (write the final version in the Results log). Stage A was done on 0.1.0 / 0.2.0 (Dec 8) from the CI build; its wording below was updated for 0.2.x. |
| **Stage A** | Your own Mac (not the Mac Studio). Checks that the app itself works (level: *electron*). |
| **Stage B** | The Mac Studio with the Novastar VX400, the USB capture (ATEM), the real ProPresenter 7 and Companion (level: *hardware*). |
| **Stage C** | Switching to the fallback (Resolume or ProVideoPlayer) in under 1 minute (level: *hardware*). |

**What to have ready**
- A short video with sound (an `.mp4` from a phone is fine), about 10 to 30 seconds long.
- A logo as a `.png` (ideally with a see-through background).
- Stage B only: a stopwatch (your phone), and 60 to 90 minutes with the wall, plus the night for the soak.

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
- Expect: a large window called **WAVS Wall** (the control window, with Live / Screens / Lyrics / Cues / Media / Settings across the top),
  and a smaller window (black, about 960×400) with **no title bar** (frameless). With only one screen the output is a small window, not fullscreen.
  If you can't see the output window, look behind the control window or use the **Window** menu: it is listed there as **WAVS Wall Output**.
- [ ] Pass  [ ] Fail  Note: ____________________

**A6. Status dots**
- Do: look at the status area of the control window.
- Expect: a green dot next to **Output** (it says "Output", not "No output").
- [ ] Pass  [ ] Fail  Note: ____________________

### Pictures on the wall

**A7. Test pattern**
- Do: on the **Live** page, click **Test** at the top right.
- Expect: in the output window and in the preview: a grey grid, three coloured boxes labelled with each screen's name and size (main wall 1536×512, two banners 128×384), crossed diagonals, and a white dot on every corner. The button says **Test pattern ON**.
  Click it again to turn it off (it reads **Test ON** while it is on).
- [ ] Pass  [ ] Fail  Note: ____________________

**A8. Background**
- Do: in the bin at the bottom of the Live page (**Media** tab) click **Add files…** and add your test video and your PNG. Drag the video onto the **bottom layer** in the **Layers** strip (Layer 4 on a new show). When the card appears, click it.
- Expect: it fades in on all three screens (in the output window and the preview), loops, and has no sound.
- [ ] Pass  [ ] Fail  Note: ____________________

**A9. Video clip with sound**
- Do: drag the same video onto **Layer 2**, click its gear (**Settings for this cue**), tick **Play sound**, set **When it ends** to **Fade out**, click **Done**, then click the card.
- Expect: it plays once on the main wall, over the background, **with sound**. The card counts down the time left. At the end it fades out and the background is still there.
- [ ] Pass  [ ] Fail  Note: ____________________

**A10. Logo**
- Do: drag your PNG onto **Layer 1**, then click its card. Click the card again. (To make a layer switch cues on and off like a logo layer: **Settings > Layers > Several at once**.)
- Expect: first click: the logo appears (see-through parts really are see-through). Second click: it goes away.
- [ ] Pass  [ ] Fail  Note: ____________________

**A11. Blackout**
- Do: with the background playing, click **Blackout**. Then click it again.
- Expect: the output goes fully black and the button reads **BLACKOUT ON**. Second click: the picture comes back and the background has kept playing.
- [ ] Pass  [ ] Fail  Note: ____________________

**A12. Clear everything**
- Do: click **Clear everything**.
- Expect: all layers fade out; the output is black. The cards are still in their layers.
- [ ] Pass  [ ] Fail  Note: ____________________

### Camera

**A13. Built-in camera shows up**
- Do: open the bin's **Cameras** tab and click **Find devices** (or on a layer click **Add > Capture device**).
- Expect: your Mac's camera appears in the list by name (for example "FaceTime HD Camera"), not just "Camera 1". If macOS asks for camera access, click **Allow**.
- [ ] Pass  [ ] Fail  Note: ____________________

**A14. Camera on the wall**
- Do: drag your camera from the **Cameras** tab onto a layer, then click the camera card.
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

**A18e. Pause and play with your real H.264 / HEVC files (Electron level)**
- Do: put one of your real service videos on the wall (a looping background and, if you have one, a play-once clip). Press **Pause** on the control page (or open `http://localhost:7300/api/pause`). Wait 10 seconds. Look at the second hand or any moving part of the picture. Then quit nothing, but reload the output: in the Electron app use **View > Reload** on the output window if the menu has it, otherwise close the output window and reopen it from the control page while the clip is still paused. Then press **Play** (or `http://localhost:7300/api/play`).
- Expect: while paused the picture stands still (no flicker, no black, the sound stops). After the reload the same frame is on the wall, still frozen, not black and not playing. **Play** continues from that frame (it does not jump back to the start). Try it with an H.264 file and with a HEVC file if you have both.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18f. Fire a paused loop again, and a scene that keeps it**
- Do: pause a looping background. Press the same background cue again. Pause it again, then fire a scene that keeps that same background.
- Expect: pressing the cue again (or the scene) resumes the background from where it stopped, it does not stay frozen and does not restart from the beginning.
- [ ] Pass  [ ] Fail  Note: ____________________

**A18g. Deleting media that is on the wall is refused**
- Do: put a video or picture on the wall. In the media list try to delete that same item (and, in the library, the same file). Then clear the wall and try again.
- Expect: while it is on the wall you get a clear message that it is on the wall now and must be cleared first, the file stays, and the picture on the wall does not change. After you clear the wall the delete works.
- [ ] Pass  [ ] Fail  Note: ____________________

### Service list and layers (Electron level, your own Mac)

The service list is the list of scenes in service order, with section headers between them (for example **Before service**, **Worship**, **Message**). Make a list with a header, three scenes, a header, and two more scenes. Layers are numbered (Layer 1 is on top).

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
- Expect: the app opens normally, and all your cards (background, video, logo, camera) are still in their layers, and the wall comes back as it was, with a banner on the Live page saying so (play-once videos are not restarted). Note anything that is missing.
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

## Stage B: the Mac Studio, VX400, capture, audio, ProPresenter and Companion

Level: **hardware**. Written for **WAVS Wall 0.2.1** (installed from the release `.dmg`, then updated inside the app). Plan for **60 to 90 minutes** at the wall, then the overnight soak runs by itself.

### If you only have 60 minutes

Do these twelve steps in this order. They settle the event risks. Each one points at the full step below (use its wording, and its **Fail** note). About **56 minutes**, then the soak runs by itself. Do the rest of Stage B another day. Everything here is level **hardware**.

**Before you start:** the `.dmg`, the logo and a real H.264 or HEVC clip with sound (the one you'd use on the day), the ATEM feeding the capture device, ProPresenter open, Companion or the Stream Deck software ready, `soak.mjs` and the test clip on the Desktop. Phone stopwatch in hand. Write the final version (after the update) in the Results log.

**Q1. Install or update, set permissions (B1, B2, B3). About 8 min.**
- Do: B1 and B2 as written. Update to the latest release. Answer the permission questions (B3).
- Expect: About shows the latest version; Camera is listed and on; no question twice.
- [ ] Pass  [ ] Fail  Note: version ________

**Q2. Output on the VX400, 1792 × 512 mapping, test pattern (B6, B7, B9, B10). About 10 min.**
- Do: B6 and B7 to get fullscreen output on the VX400 display. B9: compare the **Screens** page with the VX400 (output canvas 1792 × 512, main wall 128, 0, 1536 × 512, banners 0, 64 and 1664, 64, both 128 × 384). Then B10: **Test**, and walk to the wall.
- Expect: all four corner dots on each of the three screens, borders on all edges, circle round, no menu bar, dock or pointer on the wall.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q3. Capture shows the ATEM and survives unplug and replug (B15, B16, B17). About 6 min.**
- Do: B15 and B16, then B17. Unplug the USB for 10 seconds, plug it in.
- Expect: ATEM picture on the wall within 3 seconds. After the replug it comes back by itself within a few seconds. Write down how it came back.
- [ ] Pass  [ ] Fail  Note: came back by ________

**Q4. LED display replug (B14). About 3 min.**
- Do: B14 with a background, the logo and a playing clip. Time it.
- Expect: fullscreen on the wall again within 10 seconds, same pictures, clip and sound not restarted.
- [ ] Pass  [ ] Fail  Note: seconds ____ ; clip restarted [ ] yes [ ] no

**Q5. ⌘Q, then Cancel (B35). About 2 min.**
- Do: with a background playing, press **⌘Q**, leave the question open for 10 seconds, click **Cancel**. Do not click Quit yet (Q6 needs the app running).
- Expect: the question appears once. The wall does not change or flicker.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q6. Force-quit, time to come back (B37, B38). About 4 min.**
- Do: B37 with a background and the logo on. Time from the force-quit to the wall back. Then B38 if the version is 0.2.2 or newer.
- Expect: fullscreen on the wall by itself after you reopen, the wall as it was. Decide: if it took more than 20 seconds of your time, or nobody will be at the Mac during the show, leave **Reopen Automatically After a Crash** on (B38 shows it comes back under 20 seconds and stays closed after ⌘Q). Tell the Lead what you chose.
- [ ] Pass  [ ] Fail  Note: seconds ____ ; Reopen Automatically [ ] on [ ] off

**Q7. A real clip: play, pause, play, reload while paused (B34b). About 5 min.**
- Do: B34b with your real H.264 or HEVC clip. Play it, pause for 30 seconds, reload the output while paused, then play.
- Expect: one steady frame while paused, also after the reload. Play continues from that frame.
- [ ] Pass  [ ] Fail  Note: codec ____________

**Q8. ProPresenter lyrics, one slide (B20, B21). About 3 min.**
- Do: B20 to connect. Then click one slide in ProPresenter (B21, one slide only).
- Expect: **Connected**, the light is green, and the wall changes at the same moment as ProPresenter.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q9. Stream Deck: Next, Pause/Play, graphic off (B27, B28). About 5 min.**
- Do: B27 with **Next** once or twice and **Prev** once. Then `/api/pause`, `/api/play` and `/api/graphic/NAME/off` (the logo's name) while a clip and the logo are on.
- Expect: one scene per press. Pause holds the frame, Play continues. Graphic off removes only that graphic.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q10. The + buttons (B31). About 3 min.**
- Do: on the **Live** page click **+ Section** and **+ Scene**, and **Save wall as scene**. Also click the **+** above the shows list.
- Expect: each one opens its name box inside the page and creates the item. None does nothing.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q11. Deleting live media is refused (B34c). About 2 min.**
- Do: B34c with a clip live.
- Expect: "is on the wall now, clear it first". The wall isn't disturbed. After **Clear** the delete works.
- [ ] Pass  [ ] Fail  Note: ____________________

**Q12. Start the soak with a real clip (B39). About 5 min.**
- Do: B39 and the **Overnight soak** section. `caffeinate -dimsu &` first. Run the 3 minute check, then the real run with `--hours 8 --media ~/Desktop/test.mp4` (your real clip).
- Expect: the 3 minute run ends with **RESULT: PASS** and lists main, renderer and gpu processes. The 8 hour run is running when you leave.
- [ ] Pass  [ ] Fail  Note: how it was started (A / B / C) ____

**Results table for the 60 minutes.** Fill it in at the wall. Send it to the Lead the same evening.

| Q | B steps | Min | Pass / Fail | Number or note | Issue it closes |
|---|---|---|---|---|---|
| Q1 | B1, B2, B3 | 8 | | version | none |
| Q2 | B6, B7, B9, B10 | 10 | | | none |
| Q3 | B15, B16, B17 | 6 | | came back by | #27 |
| Q4 | B14 | 3 | | seconds | #28 |
| Q5 | B35 | 2 | | | #26 (P0) |
| Q6 | B37, B38 | 4 | | seconds; Reopen on / off | none |
| Q7 | B34b | 5 | | codec | #37 |
| Q8 | B20, B21 | 3 | | | none |
| Q9 | B27, B28 | 5 | | | #31 |
| Q10 | B31 | 3 | | | #32 |
| Q11 | B34c | 2 | | | #36 |
| Q12 | B39 | 5 | | start time | none |
| | **Total** | **56** | | | |

**Left for another day:** the audio interface (B18, B19, a [MUST] before December 27), B24, B25, B30, and the safety checks B40 to B51. If you get the chance, B18 and B24 come first.

### The full Stage B

**Must-pass.** Steps marked **[MUST]** have to pass before December 27. A failed **[MUST]** step goes to the Lead the same evening, with the details listed at the top. Steps without the mark are worth doing but won't stop the event.

**Words used below.** *Layer 1* is the top layer on the **Live** page (the strip called **Layers** under the service list; open it with its arrow if it is folded). A *cue* is a card in a layer; clicking it puts it on the wall. The *service list* is the **Service** block with your scenes in order. The buttons across the top are **Live, Screens, Lyrics, Cues, Media, Settings**, then the lights **Output / ProPresenter / Camera**, then **Test** and **Blackout**.

**Have ready:** a short video with sound (`.mp4` from a phone, 10 to 30 s), a logo `.png`, a stopwatch (your phone), the Companion/Stream Deck laptop or the Stream Deck software, and the ATEM feeding the USB capture device. Take your phone to photograph the wall.

| Part | Steps | About |
|---|---|---|
| 1. Install, update, permissions, sleep | B1 to B5 | 10 min |
| 2. Display, VX400 mapping, test pattern | B6 to B14 | 20 min |
| 3. Capture device | B15 to B17 | 8 min |
| 4. Audio interface | B18 to B19 | 5 min |
| 5. ProPresenter lyrics and a scene from ProPresenter | B20 to B25 | 15 min |
| 6. Companion / Stream Deck | B26 to B30 | 10 min |
| 7. Service list and layers | B31 to B34 | 10 min |
| 8. Quit, relaunch and crash | B35 to B38 | 8 min |
| 8b. Safety checks (do them before B39) | B40 to B51 | 30 min |
| 9. Start the overnight soak | B39 | 5 min |

Fill in the **Results log** at the bottom when you are done (date, the version from B1, who tested).

### Part 1. Install, update, permissions, sleep

**B1. Install 0.2.1 and check the version [MUST]**
- Do: open the release `.dmg` the Lead sent you (or from the GitHub **Releases** page). Drag **WAVS Wall** onto **Applications**. Open it (first time: **System Settings > Privacy & Security > Open Anyway**, as in A3). Then click **WAVS Wall > About WAVS Wall** in the menu bar.
- Expect: the app starts; About says **0.2.1**.
- [ ] Pass  [ ] Fail  Note: version shown ________

**B2. Update inside the app [MUST]**
- Do: **WAVS Wall > Check for Updates…**. If it offers an update, click through to install it. The app restarts.
- Expect: either "you're up to date", or it installs and reopens by itself. After it, About shows the new version. Write the final version here and in the Results log: **all later steps are tested on this version**. (If the menu says **Roll Back to Previous Version**, don't click it.)
- [ ] Pass  [ ] Fail  Note: final version ________

**B3. Permission questions [MUST]**
- Do: answer what macOS asks, once each: **Camera: Allow**; **devices on your local network: Allow**; **accept incoming network connections: Allow**. Then look in **System Settings > Privacy & Security > Camera**.
- Expect: **WAVS Wall** is in the Camera list and switched on. No question appears twice.
- [ ] Pass  [ ] Fail  Note: questions seen ____________________

**B4. The two windows**
- Do: look at the screens.
- Expect: the big control window (Live page, with the **Output** light green) and a frameless black output window. With the Mac Studio's other display attached, the output window may already be on it.
- [ ] Pass  [ ] Fail  Note: ____________________

**B5. The Mac never sleeps [MUST]**
- Do: **System Settings > Lock Screen**: set both "Start Screen Saver when inactive" and "Turn display off when inactive" to **Never**. **System Settings > Energy** (or Battery): switch on **Prevent automatic sleeping when the display is off**. Write down what you changed. This is checked for real by the overnight soak (B39).
- Expect: settings saved.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 2. Display, VX400 mapping, test pattern

**B6. Display resolution [MUST]**
- Do: **System Settings > Displays**. Click the display that goes to the VX400. Choose **1920 × 1080** (if it says "looks like", click **Show all resolutions** and pick the real 1920 × 1080). Refresh rate: 60 Hz (or 50 Hz if your video system is 50). Turn **off** "Mirror" if it is on.
- Expect: the VX400's front screen shows an input at 1920×1080.
- [ ] Pass  [ ] Fail  Note: resolution ________ Hz ____

**B7. Choose the output display [MUST]**
- Do: in WAVS Wall: **Settings** page, card **Output to the LED processor**. **Output on** ticked, **In a window (for testing)** not ticked. In the list choose the VX400 display (not the one marked "· main"). (Only one display on the Mac? **Wall > Full Screen Output** or **⇧⌘F** makes the output fullscreen there.)
- Expect: the list line for the VX400 reads **1920×1080** (no "(… px)" after it). The output goes fullscreen on the wall display: no menu bar, no dock, no mouse pointer on the wall.
- [ ] Pass  [ ] Fail  Note: list shows ____________________

**B8. Identify**
- Do: **Settings > Output to the LED processor > Identify** (or **Wall > Identify Displays**).
- Expect: the LED wall shows a big blue **OUTPUT** for about 3 seconds; the operator monitor shows its name and size.
- [ ] Pass  [ ] Fail  Note: ____________________

**B9. Screens page matches the VX400 mapping [MUST]**
- Do: on the VX400 (front panel or NovaLCT) set the input to 1920×1080 and map: main wall input **x 128, y 0**, size **1536×512**; left banner **x 0, y 64**, size **128×384**; right banner **x 1664, y 64**, size **128×384**. In WAVS Wall open the **Screens** page. Compare with the three screen cards: *Left banner* 0, 64, 128, 384; *Main wall* 128, 0, 1536, 512; *Right banner* 1664, 64, 128, 384; **Output canvas** 1792 × 512. If they differ, the **Wall + 2 banners preset** button puts them right (it asks first).
- Expect: the numbers on the Screens page and on the VX400 agree.
- [ ] Pass  [ ] Fail  Note: ____________________

**B10. Test pattern on the wall [MUST]**
- Do: click **Test** at the top right. Walk to the wall.
- Expect, on **each** of the three LED screens:
  - a white quarter-dot in **all four corners** (none missing),
  - the coloured border visible on all four edges,
  - the two diagonal lines meeting in the middle, and the circle round (not squashed),
  - the name and size readable (the banners' text runs vertically).
  If a corner dot is missing or the picture is shifted, fix the VX400 mapping first. Only if that can't be done, use **Settings > Advanced > Output offset** (X / Y).
- [ ] Pass  [ ] Fail  Note: which corner/screen is wrong ____________________

**B11. Pixel-sharp [MUST]**
- Do: stand close to the main wall with the test pattern on.
- Expect: grid lines are thin and sharp (one LED wide), not blurry or doubled. Compare the dot positions with B10: 1 pixel on the Mac is 1 LED.
- [ ] Pass  [ ] Fail  Note: ____________________

**B12. Brightness, blackout and ⌘W on the wall**
- Do: turn **Test** off. In the bin at the bottom of the Live page, **Media** tab, click **Add files…** and add your logo and your test video. Drag the logo onto a layer and click its card so something is on the wall. Move **Wall brightness** (right side of the Live page) to 50%, then back to 100%. Click **Blackout** and click it again. Then click on the wall display and press **⌘W**.
- Expect: brightness dims smoothly and comes back; Blackout makes the wall fully black (button reads **BLACKOUT ON**) and the picture returns when clicked again; **⌘W** on the wall changes nothing.
- [ ] Pass  [ ] Fail  Note: ____________________

**B13. Other apps never cover the wall [MUST]**
- Do: on the operator monitor click ProPresenter, Finder and System Settings one after the other. Move the mouse to the bottom and top edge of the wall display. Make a notification appear if you can (send yourself an iMessage).
- Expect: nothing (menu bar, dock, notifications, other windows, mouse pointer) ever appears on the LED wall.
- [ ] Pass  [ ] Fail  Note: ____________________

**B14. Unplug and replug the wall display [MUST]**
- Do: put a background and the logo on the wall (and, if you can, a video clip playing). Unplug the cable to the VX400, wait 10 seconds, plug it back in. Time how long until the picture is back.
- Expect: while unplugged the output moves to a small window on the operator monitor (fine). After plugging in, the output is fullscreen on the wall again within 10 seconds, with the same pictures. A playing clip and its sound must **not** start over (write it down if they do). The test pattern still lines up (repeat B10 quickly).
- [ ] Pass  [ ] Fail  Note: seconds to recover ____ ; clip restarted [ ] yes [ ] no

### Part 3. Capture device (ATEM through USB)

**B15. The capture device shows up [MUST]**
- Do: plug the USB capture device into the Mac Studio with the ATEM feeding it. On the Live page open the bin's **Cameras** tab and click **Find devices**.
- Expect: the capture device appears by name (not just "Camera 1") and the **Camera** light at the top turns green. If macOS asks for camera access, click **Allow**.
- [ ] Pass  [ ] Fail  Note: device name ____________________

**B16. Capture at 1080p on the wall [MUST]**
- Do: drag the device tile onto a layer in the **Layers** strip (or, in the layer: **Add > Capture device**, then pick it in the cue settings). Click the camera cue.
- Expect: within 3 seconds the ATEM picture is on the main wall: sharp (not low-resolution), smooth motion, correct colours, no tearing. Compare with the ATEM multiview: delay under about 3 frames.
- [ ] Pass  [ ] Fail  Note: delay ____ frames

**B17. Unplug and replug the capture device [MUST]**
- Do: with the camera on the wall, unplug the USB capture for 10 seconds, plug it back in, wait 10 seconds.
- Expect: within about 1 second of unplugging, the camera area goes transparent (the layers below show through) and the preview says "Camera disconnected: retrying…". After replugging, the picture comes back by itself within a few seconds.
  If it doesn't: click the camera cue off and on, and note whether that fixes it. If it still doesn't: **Settings > Reload output** (or **Wall > Reload Output**) and write down whether that brought it back.
  Also check: after you clear the camera cue, the device is released (Photo Booth can open it); and unplugging the cable from the ATEM (USB still in) behaves the same way.
- [ ] Pass  [ ] Fail  Note: came back by: [ ] itself [ ] cue off/on [ ] Reload output [ ] not at all; device released [ ] yes [ ] no; ATEM signal loss same [ ] yes [ ] no

### Part 4. Audio interface

**B18. Sound goes to the sound desk [MUST]**
- Do: drag your test video (added in B12) from the bin's **Media** tab onto a layer. Click the small gear on its card (**Settings for this cue**) and make sure **Play sound** is on and **When it ends** says **Fade out**; click **Done**. Then **Settings > Sound from video clips**: click **Refresh**, choose the audio interface that goes to the sound desk. Click the video card.
- Expect: the list shows real device names. The sound comes out at the desk (not from the Mac's own speaker or the monitor), at a sensible level, and fades out with the picture at the end.
- [ ] Pass  [ ] Fail  Note: output chosen ____________________

**B19. The audio choice is remembered**
- Do: leave the video off. Click **Settings > Reload output** (this restarts the output page). Click the video card again.
- Expect: the sound still comes out of the same output.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 5. ProPresenter lyrics, and a scene fired from ProPresenter

**B20. Connect [MUST]**
- Do: in ProPresenter: **Settings > Network > Enable Network**, note the port. In WAVS Wall open the **Lyrics** page, under **Where lyrics come from** choose **ProPresenter (network)**, type the ProPresenter IP (or `127.0.0.1` if it runs on this Mac) and the port.
- Expect: the pill next to the port says **Connected** within 10 seconds, and the **ProPresenter** light at the top is green.
- [ ] Pass  [ ] Fail  Note: IP/port ____________________

**B21. Lyrics land on the wall, no delay [MUST]**
- Do: make sure lyrics are on (Live page, **Lyrics** bar: the button says **Hide** when they are showing). Stand where you can see both the ProPresenter screen and the LED wall. Click through 20 slides, some fast.
- Expect: the wall changes at the same moment as ProPresenter, every slide, in the right order, none skipped. The text is in the right place and size on the wall (check **Lyrics > Where on the wall** if not).
- [ ] Pass  [ ] Fail  Note: ____________________

**B22. Lyrics on and off**
- Do: click **Hide** then **Show** on the Lyrics bar. Then, once you have scenes (B31), fire one whose **Lyrics** setting is **off** and one whose setting is **on**.
- Expect: the lyrics disappear and come back with a fade; the button text follows.
- [ ] Pass  [ ] Fail  Note: ____________________

**B23. A scene fires from ProPresenter [MUST]**
- Do: make two scenes first (see B31 if the Service list is empty): **Walk in** (a background, the logo on) and **Worship** (another background, lyrics on). Open the **Cues** page. Tick **Follow ProPresenter**. **Add rule**: **When the slide group contains `Chorus`**, **Then fire scene** **Worship**. In ProPresenter click a Chorus slide, the next Chorus slide, a Verse slide, then a Chorus slide again.
- Expect: the scene fires once when you arrive in the Chorus (not again on the second Chorus slide) and fires again when you come back to a Chorus from the Verse. The **Cues** page shows the current song and group next to "Right now:".
- [ ] Pass  [ ] Fail  Note: ____________________

**B24. Network cable out for 30 seconds [MUST]**
- Do: with lyrics showing, pull the Mac Studio's network cable. Wait 30 seconds. Plug it back in. Then change slides.
- Expect: while unplugged the wall keeps the last slide (it does **not** go blank) and the ProPresenter light turns red. Within about 15 seconds of plugging back in it is green again and slides follow again.
- [ ] Pass  [ ] Fail  Note: seconds to reconnect ____

**B25. ProPresenter restart [MUST]**
- Do: quit ProPresenter, wait 10 seconds, open it again, click a slide.
- Expect: WAVS Wall reconnects on its own and shows the slide, no click needed in WAVS Wall.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 6. Companion / Stream Deck

You need at least the two scenes from B23 for these steps, and one cue with a plain name (for example a background called `Blue loop`).

**B26. The right address [MUST]**
- Do: **Settings**, open **Advanced**, card **Bitfocus Companion / Stream Deck**. Compare the IP in the URLs with **System Settings > Network > Ethernet** (or Wi-Fi) on the Mac Studio. (The addresses are on the Copy buttons.)
- Expect: the same IP (not one starting with 169.254, and not the Thunderbolt Bridge address).
- [ ] Pass  [ ] Fail  Note: IP shown ________ real IP ________

**B27. Next and Previous buttons [MUST]**
- Do: in Companion add the **Generic: HTTP** module pointing at the Mac Studio (port 7300) and make GET buttons `/api/next` and `/api/prev`. Press **Next** through the whole service list, **Prev** once, Next again. Do it once while a video clip is playing.
- Expect: the wall follows one scene per press and the control page marks the same scene (the **LIVE** and **NEXT** flags move). Headers are skipped. A press at the end of the list does nothing and does not turn anything off.
- [ ] Pass  [ ] Fail  Note: ____________________

**B28. The other HTTP buttons [MUST]**
- Do: make GET buttons: `/api/scene/Worship` (use your scene's name; a space is `%20`), `/api/fire/Blue%20loop`, `/api/clear/1` (clears Layer 1), `/api/clear` (everything), `/api/blackout`, `/api/lyrics`, `/api/master/50` and `/api/master/100`. Press each.
- Expect: each does its job on the wall within a moment. Pressing the button of the scene that is already on does not restart a clip or switch the logo off.
- [ ] Pass  [ ] Fail  Note: ____________________

**B29. OSC buttons (optional)**
- Do: add **Generic: OSC**, target the Mac Studio IP, port **7000** (UDP). Buttons: `/wall/go` with the text `next`, `/wall/scene` with the text of a scene name, `/wall/blackout` with `1` and with `0`, `/wall/clear` with the text `1`.
- Expect: each works like its HTTP twin.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**B30. Companion after the network comes back [MUST]**
- Do: after B24 (or pull the cable again for 15 seconds), plug it in and press the **Next** button.
- Expect: it works without restarting anything.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 7. Service list and layers on the real wall

**B31. Build a small service**
- Do: on the **Live** page, in the **Service** block: click **+ Section** and call it **Before service**; click **+ Scene**, then the small gear on the new card (**Edit scene**, also: right-click the card) and give it a name, a colour, a layer-by-layer choice (**Leave as is / Clear / Pick a cue**) and **Lyrics** on or off. Make **Walk in**, then **+ Section** **Worship**, then **Worship**, **Message**. Or get a scene from the wall: put things on the wall, click **Save wall as scene**. Drag a scene card to reorder.
- Expect: the list shows your sections and scenes in order; clicking a scene card puts it on the wall in one go (all fades start together, on all three screens, no black flash).
- [ ] Pass  [ ] Fail  Note: ____________________

**B32. Space and arrow keys during a rehearsal [MUST]**
- Do: click on the control page (not in a text box). Press **Space** (or **→**) through the whole list, **←** twice, then **Space** past the last scene. Try three fast presses.
- Expect: each press changes the wall at once; headers are skipped; nothing fires twice on a fast press; the end of the list is a stop, not a wrap to the top. The first press with nothing fired comes on with the first scene.
- [ ] Pass  [ ] Fail  Note: ____________________

**B33. Layers stack in the right order on the LED**
- Do: **Settings > Layers**: rename Layer 1 to `Logos` and switch it to **Several at once**; put a background on the bottom layer, a camera on a middle layer and the logo on Layer 1. Fire a cue on each. Then use the **↑ ↓** buttons to reorder two layers while everything is on.
- Expect: Layer 1 is drawn on top of the others on the LED. Reordering changes only the stacking; nothing restarts or goes black. A "Several at once" layer lets you switch several cues on and off one by one.
- [ ] Pass  [ ] Fail  Note: ____________________

**B34. A layer removed takes only its cues off**
- Do: **Settings > Layers**: add a spare layer, put a cue on it and fire it. Click the red **x** next to it (accept the question).
- Expect: only that layer's cue leaves the wall; everything else keeps playing. (Its cues move to the bottom layer.)
- [ ] Pass  [ ] Fail  Note: ____________________

**B34b. Pause and play on the real wall with the real files (hardware level)**
- Do: fire the real H.264 / HEVC background and a clip. Press **Pause** (Stream Deck or control page) and watch the LED wall for 30 seconds; reload the output page while paused (or quit and reopen the output window from the control page); then **Play**. Also fire the paused background again, and fire a scene that keeps it.
- Expect: the LED shows one steady frame the whole time, with no flicker, tearing or black frame, also after the reload. Play continues from the frozen frame. Firing the paused loop again or a scene that keeps it resumes it. Note the file codecs you tested.
- [ ] Pass  [ ] Fail  Note: ____________________

**B34c. Deleting live media gives a clear refusal (hardware level)**
- Do: with a clip or background live on the wall, try to delete its media (media list) and its file (library).
- Expect: a clear "is on the wall now, clear it first" message; the wall is not disturbed. After **Clear** the delete works.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 8. Quit, relaunch and crash

**B35. Quit asks once, Cancel keeps it running [MUST]**
- Do: with a background playing, press **⌘Q** and click **Cancel**. Then **⌘Q** again and **Quit WAVS Wall**. The question must appear exactly once each time.
- Expect: Cancel changes nothing on the wall. Quit closes everything.
- [ ] Pass  [ ] Fail  Note: ____________________

**B36. Relaunch brings the wall back [MUST]**
- Do: before quitting in B35, put a background, the logo and lyrics on, and fire a scene. After quitting, open WAVS Wall again from Applications. Time how long until the wall shows the picture.
- Expect: the output comes back fullscreen on the wall display by itself; lyrics reconnect (green light); all cues and scenes are there; the wall is put back as it was, and the Live page shows "The wall was put back the way it was before the app restarted" (**Dismiss** it). A video that was playing is not restarted.
- [ ] Pass  [ ] Fail  Note: seconds until the wall is back ____

**B37. Force-quit [MUST]**
- Do: put a background and the logo on the wall. **Activity Monitor**, search **WAVS**, select **WAVS Wall** (the main one), click **X > Force Quit**. The wall goes dark. Open WAVS Wall again by hand. Time it.
- Expect: the same as B36: fullscreen on the wall, the wall as it was, nothing needs setting up again.
- [ ] Pass  [ ] Fail  Note: seconds until the wall is back ____

**B38. Reopen by itself after a crash (only if 0.2.2 or newer is installed)**
- Do: if B2 ended on **0.2.1**, tick **Skipped** and move on. Otherwise: from the menu bar choose **Wall > Reopen Automatically After a Crash** (it asks for nothing more; read the message it shows). Put a background on the wall. In Activity Monitor force-quit **WAVS Wall** again. Don't touch anything and time it.
- Expect: WAVS Wall reopens by itself in under about 20 seconds, fullscreen on the wall, the wall as it was. Then press **⌘Q** and **Quit WAVS Wall** once: it must **stay** closed (no reopening after a normal quit). Open it again by hand. Leave the setting on only if the Lead says so.
- [ ] Pass  [ ] Fail  [ ] Skipped (0.2.1)  Note: seconds to reopen ____

### Part 8b. Safety checks (only a Mac can confirm these; do them before B39)

Level: **hardware**. These cover the fixes made on December 8. Put a video with sound on layer 1 before each step that says "clip playing".

**B40. Quit question left open, then Cancel [MUST]**
- Do: with a clip playing, press **⌘Q** so the question appears. Leave it open for **10 seconds** (count aloud), then click **Cancel**.
- Expect: the clip keeps playing with sound and without a flicker; the output does **not** reload. In the log there is **no** line with "killing its renderer".
- Check: search the log for `killing its renderer`.
- [ ] Pass  [ ] Fail  Note: ____________________

**B41. Quit question asked once [MUST]**
- Do: with a clip playing, press **⌘Q** three times quickly, then click **Cancel**. Then right-click the Dock icon and choose **Quit**, then click **Cancel**. Then click the red close button of the control window.
- Expect: exactly **one** question appears each time; Cancel keeps the clip playing; the log has no "killing its renderer".
- [ ] Pass  [ ] Fail  Note: ____________________

**B42. Creating the engine fails: clean exit (only if the Lead gives you a way to force it)**
- Do: start a second copy of WAVS Wall while the first still runs (Terminal: `open -n "/Applications/WAVS Wall.app"`), or ask the Lead for the test build.
- Expect: a dialog explains the problem; after you click OK the second copy is gone from the Dock and Activity Monitor and does not reopen. In Terminal `launchctl list | grep -i wavs` shows exit status **0** (not a number like 1 or 78) for it.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**B43. Missing media file shows the amber banner [MUST]**
- Do: with a clip playing on layer 1 and a background on layer 2, quit nothing. In Finder open the app's **media** folder (Media page > open folder) and move the clip's file to the Desktop. Click the clip's cue again on the Live page.
- Expect: an **amber banner** on the control page names the cue and says it could not play; the wall keeps the **previous picture** (no black, no frozen half-frame). Put the file back, click the cue: the banner goes away and the clip plays. Clicking **Clear all** also removes the banner.
- [ ] Pass  [ ] Fail  Note: ____________________

**B44. Reload the output mid-clip [MUST]**
- Do: with a clip (20 s or longer) playing with sound, note its time on the Live page (for example 0:12). Open the output window's menu and choose **Wall > Reload Output** (or the equivalent shown in the menu).
- Expect: the picture comes back within about 2 seconds at the right time (within 1 to 2 s of where it would be), and the sound continues from there. It does **not** start again from 0:00 and does not play twice at once (no echo).
- [ ] Pass  [ ] Fail  Note: ____________________

**B45. Clear Everything asks first [MUST]**
- Do: with a video live, choose **Wall > Clear Everything…** from the menu bar. (The old shortcut **⌘ Shift Backspace** must no longer clear by itself: press it once too.) Click **Cancel**, then repeat and click the confirm button.
- Expect: a question appears each time, naming that video is live. Cancel changes nothing. Confirm clears the wall. **⌘ Shift Backspace** alone never clears without asking.
- [ ] Pass  [ ] Fail  Note: ____________________

**B46. Documents is not synced to iCloud**
- Do: **System Settings > Apple Account > iCloud > Drive**, open **Drive** options and check **Desktop & Documents Folders**. Then find the data folder (Settings page in WAVS Wall shows its path).
- Expect: **Desktop & Documents Folders** is **off**, or the data folder is not inside a synced folder. Write down which. (If it is on, tell the Lead: files can be evicted or conflict during the event.)
- [ ] Pass  [ ] Fail  Note (on/off): ____________

**B47. Free disk space [MUST]**
- Do: click the **Apple menu > About This Mac > More Info > Storage** (or **System Settings > General > Storage**). Write down the free space.
- Expect: at least **20 GB** free. The app refuses uploads when less than 2 GB would stay free; you should never be near that.
- [ ] Pass  [ ] Fail  Free GB: ________

**B48. Safari cannot drive the wall [MUST]**
- Do: on the Mac Studio, create a file `test.html` on the Desktop with this one line: `<img src="http://127.0.0.1:7300/api/blackout/on">`. Open it in **Safari** (and in Chrome if installed). Reload twice.
- Expect: the wall does **not** go to blackout and the Blackout button on the Live page stays off. (If your wall uses another port than 7300, use that one.) Also check that **Test** and **Blackout** still work when clicked on the Live page.
- [ ] Pass  [ ] Fail  Note: ____________________

**B49. A second /output page elsewhere changes nothing [MUST]**
- Do: on another computer on the same network open `http://<Mac Studio address>:7300/output?role=output` in a browser (the address is on the Settings page). Play a clip on the wall.
- Expect: the wall's time display and the audio/video device lists on the Live page are unchanged by the extra page; blackout, clip time and sound on the wall are normal. Close the extra page when done.
- [ ] Pass  [ ] Fail  Note: ____________________

**B50. Update makes a shows backup**
- Do: when B2 installs an update (or when you choose **WAVS Wall > Check for Updates** and install one), look afterwards in the app's data folder.
- Expect: a folder like `backups/shows-<version>-<date>/` exists and contains your shows. If no update was offered, tick Skipped.
- [ ] Pass  [ ] Fail  [ ] Skipped  Note: ____________________

**B51. Roll Back never offers 0.1.x**
- Do: open the menu bar **WAVS Wall** menu and look at the roll-back item (if there is one).
- Expect: it is missing, or it names **0.2.0 or newer**, never a 0.1.x version and never the version you are running. Do not click it.
- [ ] Pass  [ ] Fail  Note: ____________________

### Part 9. Start the overnight soak

**B39. Start the soak and leave [MUST]**
- Do: follow **Overnight soak** below. Check the first 3 minutes with `--minutes 3`, then start the real run (`--hours 8`).
- Expect: the first run says **RESULT: PASS** and the CSV file exists. The real run is running when you leave (Terminal window open, Mac awake).
- [ ] Pass  [ ] Fail  Note: how the soak was started (A / B / C below) ________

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

## Overnight soak (8 hours, run it the night you set up and again before the event)

This drives WAVS Wall by itself for hours with a realistic service: **Next / Prev** through the service list, jumping to a scene, cues fired on every layer, "several at once" layers switched on and off, a layer cleared, everything cleared, **Blackout** on and off, lyrics on and off and wall brightness. With `--media` it also fires the looping and play-once clips, **pauses, plays and play/pauses** them (with and without a layer), fires a paused loop again (it must resume) and now and then **reloads the output page**. About 70% of the commands go over HTTP (what a Companion button sends) and 30% over OSC. After every command it checks the wall really went to the state it asked for. Every 5 minutes it also writes down the memory and CPU of **every WAVS Wall process** (the main one, the output and control pages, the GPU helper). Level: **hardware** when it runs on the Mac Studio with the output on the LED wall.

**It changes the wall.** By default it makes a new show called **Soak test** (using your venue's screens and layers, with colour cues only, no files needed), opens it, and at the end **opens your own show again and deletes Soak test**. Your own shows are never edited. So: run it when nobody needs the wall, and expect colours to change all night. Add `--media ~/Desktop/test.mp4` to also play a real video (a loop and a play-once clip): worth doing, because video playback is where memory problems show up.

**What it needs.** Only the file `soak.mjs` (the Lead sends it to you; put it on the Desktop) and something that can run JavaScript. Pick the first that works:

- **Option A (use this first, nothing to install):** the WAVS Wall app contains Node. In Terminal:
  `ELECTRON_RUN_AS_NODE=1 "/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall" ~/Desktop/soak.mjs --minutes 3`
  It prints a line starting `WAVS Wall soak:` and a summary after 3 minutes. WAVS Wall itself must be open and running as normal. This way of starting it has not been tried on a Mac yet: if it prints an error or nothing at all, go to Option B.
- **Option B (if A prints an error):** install Node from **nodejs.org**: click the green **LTS** button, open the downloaded `.pkg`, click Continue until it finishes (about 1 minute, needs your password). Open a new Terminal window and run `node ~/Desktop/soak.mjs --minutes 3`.
- **Option C (no JavaScript at all):** the shell version `soak-lite.sh` (the Lead sends it too). It uses only what every Mac has, works on the show that is **open** (which must have at least 3 scenes in the service list and 2 layers) and does HTTP only: `bash ~/Desktop/soak-lite.sh 0.05` for a 3 minute test, `bash ~/Desktop/soak-lite.sh 8` for the night.
  From a copy of the project folder (`apps/wavs-wall`), A and B become `node scripts/soak.mjs --hours 8`.

**Run it.**
1. Open WAVS Wall as for an event: output on the LED wall, lyrics connected, capture device plugged in if you want it included.
2. Open **Terminal** and start the Mac staying awake: `caffeinate -dimsu &` (leave that window open; or use the sleep settings from B5).
3. Run the 3 minute check (A shown here, use B or C if needed):
   `ELECTRON_RUN_AS_NODE=1 "/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall" ~/Desktop/soak.mjs --minutes 3 --interval 5`
   Look at the line `Processes sampled`: it must list **main** and at least one **renderer** and one **gpu** process. Nothing listed means it can't see the app (tell the Lead). Look at the wall: the colours change. The last line must be **RESULT: PASS**. (A 3 minute run is too short to judge memory: it only checks the commands and that it found the processes.)
4. Start the real run and leave the Terminal window open:
   `ELECTRON_RUN_AS_NODE=1 "/Applications/WAVS Wall.app/Contents/MacOS/WAVS Wall" ~/Desktop/soak.mjs --hours 8 --media ~/Desktop/test.mp4`
   A progress line appears every 5 minutes. Stop early with **Ctrl+C**: the summary still prints and your show is put back.
5. Other useful options (all optional): `--interval 20` (seconds between commands), `--osc 0` (HTTP only), `--use-open-show` (drive your own show's scenes and cues instead of making Soak test: it needs a service list with scenes), `--url http://127.0.0.1:7300`, `--proc "WAVS Wall"` (which processes to measure), `--help`.

**Browser-level rehearsal (done on a dev machine, not at the wall).** `node scripts/browser-soak.mjs --minutes 60 --csv <file>.csv` starts the engine and a Chromium output and control page, runs `soak.mjs` against it with a VP9 clip, and samples every minute the engine memory and heap, the output page heap and DOM nodes, video count, dropped frames, stall-watchdog restarts and errors. Level: **browser**; it does not replace the Mac Studio run (no H.264/HEVC, no GPU, no capture device, no LED wall).

**In the morning.**
1. Look at the wall: still changing, no black frames, no frozen picture, and the control page answers (click a scene).
2. Copy the whole Terminal output (the **SOAK SUMMARY** part is the important one) and send it to the Lead together with the CSV file `~/Documents/WAVS Wall/logs/soak-<date>.csv` (Finder: **Go > Go to Folder…**, paste `~/Documents/WAVS Wall/logs`).
3. In the Results log add a row for stage **Soak**: the final **RESULT** line, the version, and anything you saw. If the app was not running any more in the morning, or was reopened by itself (look in the logs folder for `crashes.json`), say so: that matters more than the numbers.

**What PASS means** (the script decides; the limits can be changed with `--max-…` options but the Lead should agree first):

| Check | Limit | Why |
|---|---|---|
| Failed commands (no answer, an error, or the wall did not go to the asked state within 2.5 s) | 0 | A Stream Deck button that sometimes does nothing is not acceptable in a live service. |
| Time per command, p95 | under 50 ms | Over loopback the engine answers in 1 to 5 ms. 50 ms leaves 10 times the room and is still under 3 video frames, so a button never feels late. |
| Time per command, slowest one | under 1000 ms | One stall of a second is a visible hiccup. |
| Memory (RSS) growth per process, trend after the first 30 minutes | under 50 MB per hour | The first half hour is warm-up (pages load, caches fill). A real leak keeps climbing: 50 MB/hour is 400 MB over a night and 150 MB over a 3 hour service, which the Mac Studio absorbs. Only judged when the run is at least 60 minutes long. |
| Any one process | peak under 4 GB | Something is badly wrong above that. |
| A process present at the start disappears | not allowed | A helper or the whole app crashed. |
| The output page disconnects during the run | not allowed | The wall was lost for a moment. |

CPU is written down (the `cpu_pct` column and a line per process) but not judged, because on a Mac `ps` shows an average over the process's whole life, not "right now". For live CPU look at Activity Monitor.

**The CSV.** One row per command: `timestamp, type=cmd, command, latency_ms, http_status` (OSC commands show `udp`), `rev` (the show revision: it should stay the same all night, a change means somebody edited the show), and a `note` (`ok` or what went wrong). One row per process every 5 minutes: `type=proc, proc` (main, renderer, gpu, utility…), `pid, rss_mb, cpu_pct`. Open it in Numbers or Excel; filter `type` to see the memory curve.

## Results log

Add one row each time you run a stage. "Result" is e.g. "22 pass / 2 fail (A13, A22)". Send failures (with the details listed at the top) to the Lead.

| Date | Version (final, after B2) | Tester | Stage (A/B/C/Soak) | Mac (model, macOS, chip) | Result | Failed steps / notes |
|---|---|---|---|---|---|---|
| | | | | | | |
| | | | | | | |
| | | | | | | |
