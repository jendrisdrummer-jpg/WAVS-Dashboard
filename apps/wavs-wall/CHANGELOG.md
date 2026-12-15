# WAVS Wall changelog

Newest first. Each version below becomes the notes on its GitHub Release, so write them for the church tech director, not for developers.

## Unreleased (planned 0.2.5)

Fixes from the December review. Nothing new to learn: the wall is harder to blank by accident, and pause behaves the way you expect.

Fixes:
- Media that is on the wall can't be removed or deleted.
- A missing video shows nothing on the wall. The red "missing media" panel only shows in the preview.
- Firing a paused loop again, or its scene, resumes it.
- The transport bar shows paused layers, with one Play button.
- Deleting a cue that is live now warns you first.
- Stream Deck pause skips a clip that has already finished and is being held.
- OSC pause and play accept a layer number.
- Folders, move and copy are saved crash-safe, so a power cut can't leave a half-written file.
- If deleting from the library fails, it now says so instead of saying ok.

Good to know:
- Verified with browser and engine tests, plus a 60-minute browser soak. Not yet checked in the Mac app or on the Mac Studio.

## 0.2.4

A calmer, ProPresenter-style control page, one media library for every show, and a real pause button.

What's new:
- Shared media library. Media is available in every show: add it once, then drag it into any show or onto a layer. A file can only be deleted from the library when no show uses it.
- Check show. One button looks through the open show and tells you about missing media, empty scenes and other problems before the event.
- The control page now looks and works like ProPresenter 7. What is live on the wall has an orange outline.
- Transparent parts of a picture or video are shown as a checkerboard in the thumbnails, so you can see what is see-through.
- Pause and play. There are buttons in the transport bar and on the Layers tab. A paused layer freezes on its current frame and shows PAUSED. It also works from Companion (HTTP and OSC), and Stream Deck key 8 is now Pause/Play. A paused clip stays paused if the output page is reloaded.
- New shows start with named layers already in place, and the lyrics feed is off until you turn it on.
- Tiles now fit any wall shape, from very wide to square to portrait.
- The clip timer only times clips that play once. Looping clips no longer show a countdown.
- The LIVE indicator is honest: it only says LIVE when something is really on the wall.
- Control page fits small screens.

Changed:
- The Show/Edit lock is gone, like in ProPresenter 7. Everything is always editable, so be careful while a service is running.
- Panic now needs a half-second hold, so it can't be hit by accident.

Safety (these came in 0.2.3 and are all still here):
- Shows are backed up automatically, a show file that can't be read is kept aside, you get a warning when the disk is full, other websites can't control the wall, and a missing or unplayable video keeps the previous picture on the wall with an amber warning.

Good to know:
- Verified in the browser and with automated tests only. Pause/play with H.264/HEVC videos has not yet been checked in the Mac app, and nothing has been checked on the Mac Studio yet.

## 0.2.3

A safety review of the whole app. Nothing new to learn: it makes the wall harder to break, and tells you clearly when something is wrong.

Fixes:
- A bad network message can no longer crash the app.
- If a show file can't be read, it is kept aside and never overwritten, and a red banner tells you.
- Shows are backed up automatically into the show-backups folder (the 10 newest per show are kept). A copy of all shows is also made before any update or Roll Back.
- You now get a warning when saving fails (for example a full disk).
- Web pages on other sites can no longer control the wall. Companion is not affected.
- Uploads stop before the disk gets full, so shows can still save.
- A missing or unplayable video keeps the previous picture on the wall and shows an amber warning.
- A video that has stalled is restarted.
- Reloading the output page now resumes clips where they were, instead of restarting them with sound.
- The Quit question can no longer risk reloading the wall.
- Cmd+B, Cmd+T and Cmd+Shift+Backspace are removed, because they were too easy to hit by accident. Use Wall > Clear Everything... instead; it asks first when a video is live.
- Opening another show now says it clears the wall.
- Settings changes that affect the wall now ask first.
- Roll Back never offers a 0.1.x version.
- A second output page opened on another computer no longer takes over from the wall.

For the operator:
- New Stream Deck guide.

Good to know:
- Tested in the browser and with automated tests. Not yet checked on the Mac Studio.

## 0.2.2

Makes the wall sturdier for the event: double clicks, restarts after a crash, and the ProPresenter lyrics feed.

What's new:
- Wall > Reopen Automatically After a Crash. When it is on, the app opens itself again if it crashes. It gives up after 4 crashes in 5 minutes so it can't loop forever. It is off by default. It has not been tested on the Mac Studio yet, so please try it there before relying on it.
- A banner tells you when the wall was restored after the app restarted.
- Any show in the Shows list can now be duplicated: right-click it. It no longer has to be the open show.

Fixes:
- A fast double click no longer fires a scene or cue twice.
- Questions like "Delete this?" now appear inside the app window instead of in a system pop-up.
- ProPresenter lyrics feed is more reliable. It tries again when a song can't be read, copes with ProPresenter versions that end the live feed, and reopens the slide feed if it drops.
- Clear messages when the ProPresenter port is wrong, the connection is refused, or the computer name can't be found.
- You can now paste a full address (a URL) into the ProPresenter host box and it works.

For the operator:
- The Volunteer operator guide is updated.
- New overnight soak test script, and the Mac Studio checklist is reordered. These are for testing only and change nothing on the wall.

Good to know:
- Tested in the browser and with automated tests. Not yet checked on the Mac Studio.

## 0.2.1

Fixes the buttons that did nothing in the Mac app, and adds show folders.

What's new:
- Show folders, like ProPresenter's library. The + above the Shows list now gives New show, New folder and Duplicate this show. Folders fold away. Right-click a show to open it, move it to a folder, duplicate it (the open show) or delete it, or drag a show onto a folder. Right-click a folder to add a show to it, or to delete it when it is empty.
- New shows start in the current folder, with your screens, layers, lyrics style and settings already filled in.

Fixes:
- In the Mac app, the + above the shows list, + Section and Save wall as scene did nothing, because the page used a pop-up name box that the Mac app doesn't support (issue #32). They now use a name box built into the page.

Good to know:
- Tested in the browser and with 54 automated tests. Please check the folders and the + buttons in the Mac app itself.

## 0.2.0

A new control page and a service list. Your old shows open as they were and your existing Stream Deck buttons keep working.

What's new:
- A new control page laid out like ProPresenter: a toolbar, thumbnails of your media, LIVE and NEXT boxes, a preview, clear buttons, and Settings > Advanced.
- Service list: your scenes in service order, with section headers. Press Space or the arrow keys, or use Next and Previous on the Stream Deck (/api/next and /api/prev), to step through the service. "Save wall as scene" adds what is on the wall right now to the list, and a scene editor lets you change what each scene does.
- Numbered layers for each show, up to 12. Rename them, reorder them, and choose for each one whether it shows one thing at a time or several at once. Any kind of media can go on any layer. A layers strip lets you fire one layer by hand.
- ProPresenter cues can now fire a scene.

Old shows and buttons:
- Shows made with 0.1.0 are converted automatically when you open them.
- Existing Stream Deck and Companion buttons keep working.

Fixes:
- The release build now attaches the Mac files to a release made on GitHub's website.

Good to know:
- Double-clicking a tile also fires it. To edit a tile, right-click it or use its gear.
- Tested in the browser and with 54 automated tests. The checks in the Mac app itself (Electron) are still to be done on a Mac.

## 0.1.0

First release. WAVS Wall is a simple LED wall playback app for the Mac Studio, built to replace Resolume or ProVideoPlayer for church services and live events.

What it does:
- Plays video, images and backgrounds on layers, with cued clips and looping backgrounds.
- Shows ProPresenter lyrics and your ATEM output (through a USB capture device) on the wall.
- Can be controlled from Bitfocus Companion over HTTP or OSC. Companion's "graphic off" now works correctly.
- Output goes to the LED wall through its own output window. Wall > Full Screen Output (Cmd+Shift+F) lets you test on a single-screen Mac.

Built for a live show:
- The output window cannot be closed by accident (Cmd+W is blocked) and there is one safe way to quit.
- If the app crashes it restarts by itself and brings the wall back as it was. A frozen or crashed window is reloaded.
- Capture devices reconnect by themselves after being unplugged.
- The output window stays put when displays are connected or disconnected.
- The Companion address shown in the app is one that other computers on your network can actually reach.
- Log files are kept in Documents/WAVS Wall/logs, one per day, to help find problems after a service.

Updating:
- WAVS Wall > Check for Updates... finds new versions on the Releases page and installs them. This is the first version with it, so updating to 0.1.0 itself means installing the .dmg once by hand.
- Your shows and media in Documents/WAVS Wall are never touched by an update.

Good to know:
- The app is not signed with an Apple Developer ID. The first time you open it, macOS asks you to confirm: see docs/wall/RELEASE.md.
