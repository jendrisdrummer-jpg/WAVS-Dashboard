# WAVS Wall: running a service

Print this page and keep it at the booth. Wall version 0.2.4.

## Part 1. Running a service

### Before the service (15 minutes early)

1. Open the **WAVS Wall** app on the Mac Studio. The wall window should fill the LED screen.
2. Top left shows the show name (for example "Sunday"). If it is the wrong show, click the name, then click the right show in the list under **SHOWS** on the left, and press **Open show**.
3. Press **Check show** (top bar). It lists anything that could go wrong: red items (a missing video file, no output window, lyrics source down) must be fixed first, amber items are worth a look. Click an item and the page jumps to the scene or cue. A green tick means no problems. The little number on the button is how many items there are.
4. Look at the three lights in the pill at the top right: **Output**, **ProPresenter**, **Camera**.
   - Output green: the wall is connected. If it is red, the wall window is not open: a red bar says **NOT REACHING THE WALL** and the picture on the right is covered in red. Nothing you press will reach the LED wall. Ask the person who set up the Mac.
   - ProPresenter green: lyrics will work. Red: see "If something goes wrong".
   - Camera green: the camera is connected. Grey means this show does not use one.
5. Press **Test** (top right). A grid pattern appears on the wall (the button and the picture turn amber and the picture says TEST PATTERN). Check that it fills the whole screen with no black gaps, then press **Test ON** to turn it off.
6. Know where **Blackout** is: the big button in the top right corner, set apart from Test. Pressing it turns the whole wall black at once, with no questions asked. Press it again to bring the wall back. No key on the keyboard presses it, so typing can never black out the wall.
7. Switch to **SHOW MODE** (top bar, next to Check show). Setup buttons, the gear, deleting and dragging disappear, so nothing can be changed by a stray click. Firing scenes, Space and the arrows, Clear, Blackout and Panic all still work. The top bar gets a blue line and the setup pages are locked. Press **Edit** to change things again. The choice is remembered on this computer.
8. Press Space once to try the first scene, then press **Clear everything** (right side). The wall should go empty. Try **Panic reset** once too (see below): press and hold it until the red fill reaches the end.

### During the service

1. **Go to the next scene:** press **Space** or the **right arrow**. Go back one with the **left arrow**.
2. The scenes are the tiles in the **Service** list in the middle of the screen.
   - **LIVE** (red flag) is what is on the wall now.
   - **NEXT** (orange flag) is what Space will put up next. The list scrolls by itself to keep both in view.
   - **FAILED** (white flag, red dashed outline) means the wall could not play that scene's video or picture. Click another scene, or press **Clear** on that layer.
   - The small numbers on a tile are the layers the scene changes (a hollow number means it clears that layer). The time on a tile is how long its video plays, when known.
   - A red corner on a tile means **Check show** found a problem with it.
3. **Click a scene tile** to put it on the wall straight away. Click once only: a second click right away is ignored on purpose. To change a scene, use the small gear on the tile or right-click it (not possible in Show mode). Editing never puts anything on the wall.
4. **One thing by hand:** open the **Layers** strip below the scenes. Each row is a layer (the top row is on top). Click a tile in a row to put it on the wall. On a layer marked **Stack** (logos, lower thirds), each tile is an on/off switch. Click again to turn it off.
5. **Clear one layer:** press **Clear** at the end of that layer's row, or its button in the **Clear** box on the right.
6. **Clear everything:** the **Clear everything** button on the right takes everything off the wall, lyrics too. If a video or a camera is on the wall, it asks "Clear everything?" first. Press **Clear everything** in the box to confirm. **Cancel** is already selected, so pressing Enter or Escape keeps the wall as it is. If only pictures are up, or the wall is empty, it clears at once with one click.
7. **Lyrics on or off:** in the **Lyrics** bar press **Hide lyrics** or **Show lyrics** (the button is not there when lyrics are turned off for this show). A scene can also turn lyrics on or off by itself (the tile says "Lyrics on" or "Lyrics off"). A red **LYRICS NOT SHOWING** bar means lyrics are on but ProPresenter is not connected; scene tiles then say **No lyrics** in red.
7a. **The clip timer** (right side, under the picture) shows how long a video has played and how long is **Left**, in big numbers. It turns red only in the last 10 seconds. **--:--** means the length is not known. **Restart** plays the clip again, **Skip** goes to the next cue on that layer.
8. **Stream Deck:** if your show is set up with one, the buttons do the same things (scene, next, clear, blackout, lyrics). Ask the person who built the service which button is which.

### If something goes wrong

1. **First, press Blackout.** The wall goes black and nobody sees the problem. Then fix it calmly. Press Blackout again to come back.
2. **Lyrics stopped, ProPresenter light is red, or a red LYRICS NOT SHOWING bar.** ProPresenter and the wall are not talking. In the app, check that ProPresenter is open and its network setting is on. The wall keeps trying by itself. Until it is green, use **Hide lyrics** on the Lyrics bar so no old words stay up, and run the service without lyrics on the wall. Tell the person who programs the service.
3. **A camera shows "Camera disconnected: retrying…".** The wall hides the camera and shows what is under it. Check the cable. It reconnects by itself. Press **Clear** on the camera layer if you want the message gone.
4. **The app restarted or crashed.** Do nothing. The wall comes back by itself the way it was. A yellow note at the top of the Live page says so. Videos that play once are not restarted, so press them again if needed, then press **Dismiss**.
5. **The wrong thing is on the wall.** Click the right scene tile, or press **Clear everything**.
6. **Everything is a mess and Blackout is not enough: Panic reset.** At the bottom of the right side. Press and **hold** it for 1 second until the red fill reaches the end, then let go. It takes every layer off the wall and turns Blackout and Test off, so the wall goes back to empty and visible. Lyrics are not touched (use **Hide** for those). A quick click does nothing on purpose; if you let go early, nothing happens. Works with a finger on a touch screen too.
7. **A red bar under the top row, or an amber box at the bottom of the page.** Read it, then:
   - **Red: "NOT REACHING THE WALL — no output window is open".** The LED wall is not receiving anything, whatever you press. The picture on the right is red, and LIVE flags turn grey with dashed outlines. Tell the tech lead now; the wall window must be opened.
   - **BLACKOUT** in the picture and red outlined LIVE flags: the wall is black on purpose. Press Blackout again to bring it back.
   - **Red: "Your changes are NOT being saved: ..."** (the disk may be full). The wall keeps running, so carry on with the service. Do not close the app, and tell the tech lead as soon as you can. The bar goes away by itself once saving works again.
   - **Red: "The show file ... couldn't be read ..."** The app could not read the show you expected, so it opened an empty one. The old file was kept, nothing is lost. Do not run the service from this empty show: click the show name, open the right show from the list, and tell the tech lead.
   - **Amber box: "The wall could not play ... on layer N"** (a video or picture is missing or stuck). It floats over the page and never moves the buttons. The tile says **FAILED**. The wall may be showing something else or nothing. Press **Clear** on that layer, or click a different scene. Press **Dismiss** once you have seen it (it only hides the box). Tell the tech lead after the service.
8. **Still stuck:** stay on Blackout, then call: ______________________ (name and phone, filled in by the tech lead).

### After the service

1. Press **Clear everything** (confirm if it asks), then **Blackout** if the wall should stay dark.
2. Leave the app open and the Mac on unless told otherwise. Do not drag or delete anything.
3. Tell the tech lead about anything odd (lights that went red, scenes that misfired).

---

## Part 2. Building a service

For the person who programs it. Do this during the week, never during a service.

### Shows and folders

0. Switch to **Edit** mode (top bar) before changing anything. Everything below is hidden in Show mode.
1. The **SHOWS** list (left side) holds every service. Click the **+** next to it for **New show…**, **New folder…** or **Duplicate this show…**.
2. Right-click a show for **Open**, **Move to folder**, **Duplicate…** and **Delete…** (delete is a solid red button, and the box starts on Cancel). Duplicate works on any show in the list; the copy appears in the list and the open show and the wall are not touched. Drag a show onto a folder to move it.
3. Opening another show **clears the wall**, because the new show has different cues. If anything is on the wall, the box says "The wall will be CLEARED" and **Cancel** is already selected, so pressing Enter or Escape keeps everything as it is. The same box appears for **New show** and **Duplicate this show** from the Settings page or the **+** menu, because those open the new show. Duplicating another show from the right-click menu only saves the copy and does not ask.
4. Never open, create or duplicate-and-open a show during a service.

### Settings that change the wall at once

These ask first, and **Cancel** is selected, so a stray Enter does nothing:
- Unticking **Output on**: the LED wall then shows the Mac desktop.
- Changing the output display: the wall moves to that display straight away.
- **Reload output**: the wall goes blank for a moment.
- **Identify** does not ask, but it puts a big number over the whole wall for a few seconds. Never press it during a service.

### Layers

1. Go to **Settings**, then **Layers**. A layer is one level of the wall. The top layer is drawn over the ones below.
2. Each layer is **One at a time** (a new item replaces the old with a fade, good for backgrounds and videos) or **Stack** (several at once: each item is an on/off switch, good for logos and lower thirds). A new show starts with Graphics (Stack), Video, Camera and Background.
3. Rename a layer, set its **Fade** in seconds, move it with the arrows, or remove it. Removing a layer asks you to confirm and moves its cues to the bottom layer.

### Adding media

1. Go to **Media** and drop in files, or press **Add files…**. Use H.264 or HEVC .mp4 or .mov at 1080p or wall size.
2. Press the **…** on a media tile and choose **Add to** a layer to make a cue on that layer. You can also drag media from the tray at the bottom of the Live page onto a layer row.
3. **Remove from this show…** (in the same **…** menu) takes it out of this show and asks first. The file stays in the media library (see below).
4. A cue's gear opens its settings (screens, fit, loop, sound, fade). Cues can also be a camera or colors and text.

### Media library

The **Media** tab at the bottom of the Live page shows every picture, video and sound on the computer, whichever show is open. A small green dot marks files this show already uses. **This show** (next to **All media**) hides the rest.

1. **Put media in a scene:** drag a tile onto a scene in the Service list. While you drag, every scene tile shows three labelled zones: the left and right thirds say **New scene** (a new scene before or after), the middle says **Add to this scene**. A small box asks which layer; click one, or press its number, or Enter for the highlighted one (Escape cancels, and then nothing is created). The highlighted layer is a suggestion: videos go on the Video layer, PNG pictures (logos, lower thirds) on the Stack layer, JPG pictures on the Background layer, sound on the Video layer. If you chose a different layer before, the box remembers it for that kind of file.
2. **Make a new scene from media:** drag a tile to the left or right third of a scene tile, onto a section heading (**New scene here**), or onto **Add a scene** at the end (**New scene at the end**). The new scene is named after the file.
3. **Put media on a layer:** drag a tile onto a layer row, as before. Files from Finder work in all of these places too.
4. **Right-click a tile** for **Add to this show**, **Remove from this show** (it warns you if cues use it; the file stays in the library) and **Delete file…**. Deleting erases the file from the computer and is refused while any show still uses it; the message names those shows.

### Scenes and sections

1. The **Service** list is the order of the service. **Add a scene** (or **+ Scene**) makes a new one. **+ Section** adds a heading such as "Worship" to group scenes.
2. Open a scene with its gear or by right-clicking it. For each layer choose: leave it alone, clear it, or put a cue on it. Choose whether lyrics go on, off, or stay as they are. Notes are for the operator.
3. Drag scenes to reorder them. Right-click a scene for **Duplicate scene** (the copy opens with its name selected: type a new name), **Edit scene…** and **Delete scene…**. The same buttons are at the bottom of the editor. Delete asks first. A scene made with **+ Scene** that you close without putting anything in it is removed again, so no empty "Scene 7" is left behind.

### Save wall as scene

Build the look on the wall by clicking cues, then press **Save wall as scene** in the Service bar. Name it and it is added to the end of the service. Fix it afterwards in the scene editor.

### ProPresenter cues firing scenes

1. Go to **Triggers** (it used to be called Cues) and tick **Follow ProPresenter**.
2. Press the add button, then choose: when the slide group, song, or slide text contains or is a value, then **fire scene** (or fire cue, or clear layer), and pick the scene.
3. Group and song rules fire once when ProPresenter arrives there, not on every slide. Test it with ProPresenter before the service.

### Before you hand it over

1. Press **Check show** and fix every red item.
2. Click through every scene once and check the wall.
3. Check the three lights, the test pattern and Blackout. Switch to **SHOW MODE** for the service.
4. Write the phone number into "who to call" above and print Part 1.
