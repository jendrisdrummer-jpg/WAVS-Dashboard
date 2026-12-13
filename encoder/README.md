# WAVS Encoder: stage 1

Captures the program feed, streams it to YouTube and records a local copy at the same time.
For the full plan, see `../CLAUDE.md`.

## One-time setup (by hand)

1. **Get the latest code.** In a terminal, inside the `WAVS-Dashboard` folder:
   `git fetch origin claude/amazing-volta-tt0lul`, then `git checkout claude/amazing-volta-tt0lul`
   (once this branch is merged, `git pull` is enough).
2. **Node.js:** already installed if the dashboard runs on this computer. Check with `node -v` (needs 18 or newer).
3. **FFmpeg:** run the hardware check first (step 4). If it says FFmpeg is missing, install it:
   - Mac: `brew install ffmpeg` (needs Homebrew from https://brew.sh)
   - Windows: `winget install Gyan.FFmpeg`, then close the terminal and open a new one
4. **Hardware check** (installs and changes nothing): `npm run encoder:check`
   It saves `encoder/hardware-report.txt`. Paste that file into Claude.
   On a Mac, if no Elgato shows up, go to System Settings → Privacy & Security → Camera (and Microphone), allow Terminal, and run it again.
5. **Stream key:** copy `encoder/.env.example` to `encoder/.env`, open it in a text editor, and paste your YouTube stream key after `YOUTUBE_STREAM_KEY=`.
   `.env` never goes to GitHub, and the encoder never shows the key.

## Commands

| Command | What it does |
|---|---|
| `npm run encoder:check` | Hardware report |
| `npm run encoder:stream -- --dry-run` | Shows the input, resolution, frame rate and encoder it would use. Starts nothing. |
| `npm run encoder:stream -- --record-only --seconds 30` | Records only, no YouTube |
| `npm run encoder:test` | Streams **and** records for 60 seconds, then stops |
| `npm run encoder:stream` | Streams and records until you press Ctrl+C |
| `npm run encoder:stream -- --relay` | Stage 2: sends through the WAVS relay instead of straight to YouTube (see `relay/README.md`) |
| `npm run encoder:stream -- --direct` | Straight to YouTube, skipping the relay (stage 1 behaviour) |
| `npm run relay:status` | How the relay is doing: live or slate, buffer, chunks |
| `npm run relay:deploy -- <IP>` | Puts the relay on the cloud server (see `relay/deploy/README.md`) |

Recordings are saved in `encoder/recordings/` as `.ts` files (VLC plays them; QuickTime may not).
To change the device, encoder or bitrate, edit `encoder/config.json`. Settings for one computer only
(for example the relay address) go in `encoder/config.local.json`, which overrides config.json and stays
off GitHub.
