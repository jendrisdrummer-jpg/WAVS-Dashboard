# WAVS Wall changelog

Newest first. Each version below becomes the notes on its GitHub Release, so write them for the church tech director, not for developers.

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
