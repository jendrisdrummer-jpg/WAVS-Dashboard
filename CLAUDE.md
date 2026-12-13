# CLAUDE.md

This repo holds two things:

- **WAVS Dashboard** (everything outside `encoder/`): the existing event dashboard (Node/Express). See `README.md`.
- **WAVS Encoder** (`encoder/`): a custom streaming encoder that replaces a Blackmagic Web Presenter. **This file is mainly about the encoder.**

**Goal:** a reliable, affordable streaming encoder, in effect a self-built Resi (Resi is too expensive; the Web Presenter has been unreliable). It is NOT an OBS replacement: the program feed comes finished from the switcher, so there are no scenes and no graphics beyond the Instagram vertical layouts and the branded frame. The priority is that viewers never see a drop or a buffer caused by the venue's internet.

The user works in broadcast but is not a developer. Video terms are fine; explain anything they must do by hand step by step. Keep things simple.

## Where we are

**Current stage: 2–3 built and tested in the cloud container; waiting for the user's MacBook test and the DigitalOcean setup (2026-12-13).**
- Passed on the MacBook:
  - test patterns at 29.97 and 23.98 (exact frame counts, 2 s GOP);
  - 4K HEVC via hevc_videotoolbox at real-time speed;
  - the built-in camera + mic via AVFoundation (900 frames in 30 s, dup=1 at start, drop=0);
  - a live YouTube test (test pattern, RTMPS): YouTube Studio reported "Excellent / Stream is healthy", with no warnings.
- Not yet tested:
  - a real capture card. The MacBook has none; test on the Mac Studio or whenever an Elgato/Blackmagic is available, and set `deviceOptions.framerate`/`video_size` to match the program feed.
- Lip sync in VLC: good.
- **Stage 2 steps 1–3 built (2026-12-13), tested in the cloud container** (software encoding, relay writing to a file):
  - end to end, all frames continuous;
  - simulated outages:
    - A: a 15 s outage with a 20 s delay was invisible (no stall, all 1499 frames).
    - B: a 25 s outage with a 10 s delay ran dry once, resumed from the exact chunk after rebuffering, nothing lost (1499 frames).
  - Bugs those tests fixed: per-chunk retry timers let newer chunks overtake older ones (now connection-level backoff, strict oldest-first); the relay skipped "missing" chunks after 5 s (now only when later chunks have waited 20 s behind a gap).
- **Stage 3 (slate, continuous timestamps, relay restart safety) + step 6 deploy kit built overnight (2026-12-13), tested in the container** (Ubuntu 24.04 with Ubuntu's own Node 18.19 and FFmpeg 6.1.1, i.e. the droplet's exact versions):
  - B: 25 s outage, 10 s delay → 16–18 s of slate, then resumed exactly; all programme frames + slate frames, no decoder warnings, video timestamps fully continuous.
  - Relay-made fallback slate (encoder slate missing) works the same.
  - C: relay killed mid-stream and restarted 8 s later → carried on, nothing lost (the cut-off chunk is resent).
  - install.sh run here with stand-ins for systemctl/ufw (no systemd in containers): relay starts as the `wavsrelay` user on 127.0.0.1; Caddyfile valid; uploads through Caddy work.
  - Bugs found and fixed: a finished session restored after a relay restart blocked the next one; the playing chunk was deleted before it was fully sent; FFmpeg bundles silent AAC frames into one PES (pes_payload_size 0 really means 170 bytes), which hid audio overlaps at splices (ts.js now counts ADTS frames); chunk 0's listed length didn't match its frames (pieces are now measured from their own video); the relay folder needed its own package.json ("type": "module") to run on the server.
  - Not yet verified on real YouTube: the spliced slate in HEVC/4K.
- **MacBook one-machine test passed (2026-12-13, VideoToolbox H.264 1080p, real YouTube):**
  - 30 s simulated outage, 60 s delay: relay went live with 62 s buffered, no dry; YouTube "Excellent" throughout.
  - 90 s simulated outage: YouTube showed the encoder-made slate (VideoToolbox) with health still "Excellent / healthy", then the test pattern resumed from ~0:20 (where it cut away). Spliced slate verified on real YouTube for H.264 1080p.
  - Found on the MacBook: port 8090 clash with the dashboard (fixed → 8095); simulated outage froze the encoder's event loop (test-only bug, fixed).
- **Real-world test passed (2026-12-13, MacBook on Wi-Fi → relay.wavspro.com → YouTube):** Wi-Fi off 30 s: buffer fell 60 → 6 s, never dry, invisible. Wi-Fi off longer: 28 s of slate, then exact resume. All 150 chunks delivered, nothing lost. Finding: a 30 s outage cost ~54 s of buffer, because an upload cut off mid-flight waited for the 30 s fetch timeout → chunk upload timeout cut to 10 s; friendlier error names ("no internet connection").
- Next (the user):
  1. ~~MacBook one-machine test~~ done.
  2. ~~DigitalOcean droplet~~ done 2026-12-13: droplet `wavs-relay`, $6/mo Regular 1 GB, **TOR1**, IP **165.22.239.189**; DNS A record `relay` added at **Squarespace Domains** (wavspro.com's DNS; Google Workspace email records live there too, don't touch them); `npm run relay:deploy -- 165.22.239.189` succeeded ("relay is live at https://relay.wavspro.com"). The MacBook's `encoder/config.local.json` now sends to the relay by default.
  - (was:) DigitalOcean droplet + DNS A record `relay` → droplet IP at wavspro.com's DNS, then `npm run relay:deploy -- <IP>` (`relay/deploy/README.md`).
  3. Real-world test: Wi-Fi off for 30 s (invisible) and 90 s (slate) while streaming.
- The business website is **wavspro.com**; the relay is **`relay.wavspro.com`**. `wavsevents.com` in docs/HOSTING.md is only an example, NOT the user's domain.

- **Stream page (stage 6 control, pulled forward at the user's request, 2026-12-13):** `/stream` in the WAVS Dashboard (`public/stream.html`, `public/js/stream.js`, `server/encoder.js`, routes `/api/encoder/*`, host-only, start/stop = producer, settings = admin). Container-tested with Playwright: start, going live, on air, simulated outage → slate → resume, stop, settings, key save, hardware check; the encoder survived a dashboard restart. **Not yet tried on the Mac.** Things to check there:
  - macOS camera/mic permission when the encoder is started by the dashboard's background service (launchd) instead of Terminal: the permission belongs to `node`. Test with "This Mac's camera" from the page.
  - the encoder (spawned `detached`, its own session) surviving `launchctl bootout` / a dashboard update.
  - The dashboard's Settings → "Update now" moves to `main`: only safe once this branch is merged.
  - How it works: the page spawns `node encoder/stream.js` detached, stdout → `encoder/run/encoder.log`; stream.js keeps `encoder/run/status.json` (phase, input, ffmpeg stats, uploader state) and `encoder/run/preview.jpg` (1 fps, 360p, a second tiny output in the same FFmpeg); the page stops it by writing `encoder/run/stop` (`stop` = clean, `now` = skip sending the rest).
  - Relay additions (need one `relay:deploy`): per-stream delay (`X-Wavs-Delay`), `GET /log`, `PUT /keys/<dest>` (also writes the local `relay/.env` so deploys stay in step), `/status` gives per-stream `delaySeconds` and `keys`.
  - Not on the page yet: audio meters, alerts in the dashboard's alert bar, relay software updates (still `npm run relay:deploy` in Terminal).

### Stages
1. Basic YouTube stream + local recording ← **done on the MacBook (capture card still to test)**
2. Cloud relay + confirmed-chunk transport + delay buffer (decided 2026-12-13: chunks, not SRT) ← **built + container-tested; user test + deploy pending**
3. Outage catch-up + "be right back" slate (the Resi-style part, see below) ← **built + container-tested**
4. All platforms (YouTube, Facebook, Instagram) + LUT
5. Instagram vertical layout presets
6. Web control page (dashboard) + alerts
7. Second location + autostart
8. (Optional, proposed) Send over two internet connections at once (venue + cellular)

## Machines

- **Dev machine:** a **MacBook Pro, M4 Pro, 24 GB, macOS 26.6** (hardware check run 2026-12-13). VideoToolbox H.264 and HEVC both work with true CBR at 1080p and 4K. It uses the same AVFoundation capture and VideoToolbox encoding as the Mac Studio, whose model is still unknown; the hardware check on it will report it.
- **FFmpeg on the MacBook: 9.1 (Homebrew).** It has RTMPS, HEVC-over-RTMP and lut3d, but **no SRT and no zmq**. Not a problem: stage 2 uses confirmed chunks over HTTPS, not SRT. zmq may matter at stage 5 (live layout switching).
- FFmpeg 8+ prints AVFoundation device names with a `  [uid:...]` suffix; `lib.js` strips it (`-i` needs the bare name).
- **Final machine:** a **Mac Studio** (VideoToolbox hardware encoding, AVFoundation capture).
- The same code runs on both. **Everything platform-specific lives in `encoder/config.json`**: `machines.<darwin|win32|linux>` picks the input and video encoder for each OS. The encoder (`videoEncoder: auto`) is auto-detected by really test-encoding: Mac → VideoToolbox; Windows → NVENC, then Quick Sync, then AMD AMF; Linux → NVENC, then Quick Sync. Software (x264) is only a loud last resort for testing.
- Code moves between machines with git (GitHub: `jendrisdrummer-jpg/WAVS-Dashboard`).

### Sharing the Mac Studio with ProPresenter and the WAVS Dashboard
- Encodes run on Apple's media engines (VideoToolbox), leaving the CPU and graphics to ProPresenter. The dashboard is light.
- The encoder needs its **own** capture device: a device ProPresenter uses (for example a Blackmagic card for key/fill output) can't be shared.
- LUT and scaling are CPU filters in FFmpeg. If 4K load is high, move them to the graphics chip (e.g. `scale_vt`, or a Metal/VideoToolbox path).
- Service setup (stage 7): keep the Mac awake while live, stop macOS from slowing the encoder in the background, and recommend turning off automatic macOS updates.
- Disk: ~4.5 GB/h at 1080p, ~13 GB/h at 4K, plus the stage 3 chunk queue. Alert when space runs low.
- **Load test before relying on it:** ProPresenter with heavy video backgrounds, plus the dashboard, plus a 4K event on all platforms. Watch dropped frames, encoder speed and temperatures. Show these on the stage 6 control page with alerts.
- A single machine is a single point of failure. Later option: a cheap second computer as a backup encoder.

## Tool choice: FFmpeg (decided)

FFmpeg over GStreamer because it covers capture, all the hardware encoders, tee (one encode feeding several outputs), RTMPS, SRT and `lut3d` in readable one-line commands. The relay will run FFmpeg too.
- GStreamer's advantages: its standard builds include a Blackmagic input (`decklinkvideosrc`), and it handles live pipeline changes well. **Revisit at stage 5** (live layout switching). FFmpeg options there: `zmq`/`sendcmd` filters, or a separate vertical process.
- Keep the FFmpeg-specific command building in `encoder/stream.js` / `encoder/lib.js`, so a swap would stay contained.

## Input devices

Never tie the code to one device. Inputs are named entries in `config.json` → `inputs`. Each one has a `capture` type and a device name, either exact or `{"match": [...]}` (matched against the device list).
- **Elgato** (current): a standard UVC device. Mac `avfoundation`, Windows `dshow`. On Windows it often appears as "Game Capture HD60 X" or "Cam Link 4K", not "Elgato".
- **Blackmagic** (UltraStudio Recorder 3G, UltraStudio 4K, DeckLink): need the Desktop Video driver.
  - Route A (default): through the OS capture system. Mac `avfoundation`; Windows `dshow` ("Decklink Video Capture").
  - Route B (`blackmagic-native`): FFmpeg's `decklink` input, which gives full format control and up to 16 channels of audio. Standard FFmpeg downloads (Homebrew, gyan.dev) do **not** include it; it needs an FFmpeg built with the Blackmagic SDK (`--enable-decklink --enable-nonfree`). Not built yet.
  - Not yet tested with real Blackmagic hardware.
- `test-pattern-*` inputs are for testing without hardware.
- **Elgato is a UVC device: the computer picks a capture mode, and the Elgato scales or converts to that mode.** To honour "never convert the frame rate", set the input's `deviceOptions.framerate` (and `video_size`) to match the program feed (29.97 or 23.976). Blackmagic devices via Desktop Video report the real signal instead. When opening fails, `stream.js` lists the device's modes.
- `mac-camera` input: the MacBook's own camera and mic, for testing the capture path without a capture card.
- AVFoundation sometimes needs `deviceOptions.framerate` set to the real input rate before the device will open. That selects the device's mode; it is not a conversion.

## Resolution / frame rate rules

- **Never hardcode 1080p.** The resolution and frame rate are read from the input with ffprobe.
- **Never convert the frame rate.** The output is constant frame rate at exactly the input's rate (`-fps_mode cfr -r <probed num/den>`). It was `passthrough` at first, but AVFoundation stamps frames with a 1/1000000 clock, and the output was then labelled "1000k fps". With CFR at the native rate, dup/drop only absorb device timing jitter and should stay ~0 (a health metric for the stage 6 alerts). Expected inputs are 23.98 or 30 (29.97) fps, at 1080p or 4K.
- Frame rate reading: prefer ffprobe's `avg_frame_rate`, then `r_frame_rate`, accepting only 1–240 fps; otherwise use the input's `deviceOptions.framerate`.
- Open question: on the MacBook, VideoToolbox "true CBR" undershot the target (test pattern ~6.7 of 10 Mbps, webcam ~5 Mbps). Check the received bitrate in YouTube Studio with real program content; if it's still well under, look at the VideoToolbox rate-control options.
- Keyframe every 2 s (`gop = round(fps × 2)`, plus `-force_key_frames`). CBR. AAC 48 kHz.
- Presets in `config.json` → `presets` hold the resolution, codec and bitrate for each platform:
  - **"1080p event":** YouTube source res, H.264 10 Mbps. Facebook 1080p H.264 6 Mbps. Instagram 720x1280 3.5 Mbps.
  - **"4K event":** YouTube 4K HEVC 20 Mbps, falling back to H.264 30 Mbps. Facebook 1080p downscale at 6 Mbps (Facebook doesn't take 4K). Instagram 720x1280.
  - `presetSelection: auto` picks "4K event" when the input height is 2160 or more.
- HEVC/AV1 to YouTube over RTMP needs enhanced RTMP (FFmpeg 6.1+); the script falls back to H.264 automatically.
  - Apple Silicon (VideoToolbox) has **no AV1 encoder**, so the Mac Studio uses HEVC for 4K.
  - **TODO before a paid 4K event:** confirm the 4K bitrates against YouTube's current "Choose live encoder settings" page. The copies found in Dec 2026 disagreed.

## Full system plan (build stage by stage; don't jump ahead)

- Runs on the event computer alongside the WAVS Dashboard.
- Input: 1080p or 4K program feed, 23.98 or 30 fps.
- **Encoder runs as a background service, separate from any UI**, so the stream survives if the dashboard closes. The repo already has a service installer pattern in `scripts/service.mjs`.
- Applies a LUT, then makes separate encodes per platform:
  - YouTube: ~10 Mbps H.264 at 1080p.
  - Facebook: ~6 Mbps over RTMPS, max 1080p.
  - Instagram: 720x1280 vertical, with layout presets (pannable crop, branded frame PNG, split) that switch live without restarting the stream.
- Local backup recording.
- Sends everything to a **cloud relay** (a cheap Linux VPS) as confirmed 2 s chunks over HTTPS (originally planned as SRT; see the stage 2 design). The relay:
  - buffers a few minutes;
  - passes video through without re-encoding;
  - rides out internet drops;
  - shows a "be right back" slate if the buffer runs dry;
  - pushes to each platform.
- **Resilience design (stages 2–3), modelled on Resi's approach:** SRT alone gives up on lost data after about a second, so stage 3 needs chunked store-and-forward:
  - The encoder cuts the stream into 2 s chunks (aligned with the 2 s keyframes) and keeps each chunk on local disk until the relay confirms it arrived.
  - During an outage the chunks queue up on disk; afterwards they upload faster than real time to catch up.
  - The relay plays out on a fixed delay (configurable, ~1–2 min), so an outage shorter than the delay is invisible to viewers.
  - The relay shows the slate only if an outage outlasts the delay.
  - Trade-offs to explain to the user: viewers are behind real time by the delay, and catching up needs spare upload (about 2× the stream bitrate).
- Web control page with live previews, go-live switches, layouts and alerts.
- Later: a second location using the same relay.

## Stage 2 design (decided 2026-12-13)

User decisions:
- **Transport: confirmed 2 s chunks over HTTPS, not SRT** ("our own Resi"). Reasons:
  - long outages catch up for free;
  - easy to send over two connections later (stage 8);
  - works with Homebrew FFmpeg, which has no SRT.
  - The latency cost (a few seconds) is hidden by the playout delay.
- **Playout delay: 90 s default** (was 60 s; raised 2026-12-13 after the real-world test), configurable per event; suggest 120 s for high-stakes events at shaky venues.
- **Relay host: DigitalOcean** droplet, Ubuntu 24.04 LTS, ~$6–12/month (the $6 plan includes 1 TB/month). Region: the nearest of NYC/TOR/SFO.
- **Build and test the relay locally on the MacBook first** (both ends on one machine), then deploy.

Encoder side:
- FFmpeg tee gets a `segment` output: 2 s MPEG-TS chunks, aligned to the 2 s keyframes, written to `encoder/outbox/<session>/<seq>.ts`. Use `reset_timestamps=0`, so chunks concatenate into one continuous stream.
- The local recording output stays as it is.
- A Node uploader sends chunks oldest-first to the relay (`PUT /ingest/<session>/<seq>`, with a shared-secret token from `.env`) and retries until the relay acknowledges each one.
  - After an outage the backlog uploads faster than real time (a few parallel uploads), which is the catch-up.
  - The outbox is capped (e.g. 30 min) so the disk can't fill up.
- Stream keys move to the relay; the encoder only needs the relay URL and token.

Relay side (Node, no npm dependencies, plus FFmpeg on the VPS):
- Receives chunks and stores them on disk in sequence.
- Starts playout once the buffer holds `delay` seconds. Feeds the chunks in order, paced in real time, into FFmpeg via stdin as one continuous MPEG-TS, then `-c copy` to RTMPS for YouTube. No re-encoding.
- Stage 2 behaviour if the next chunk is missing at its play time: hold and wait. Stage 3 replaces that with the slate (a pre-encoded clip matching the stream's codec, resolution and fps, spliced in with continuous timestamps) and rejoins on the next keyframe chunk.
- A status endpoint (buffer depth, upload lag, last chunk time) for the stage 6 dashboard.
- HTTPS: Caddy with automatic Let's Encrypt if the user has a domain (e.g. `relay.<their domain>`). Otherwise a self-signed certificate pinned by fingerprint in the encoder config. Local tests use http://localhost.

Stage 2 build order:
1. Encoder chunk output + uploader.
2. Relay ingest + storage.
3. Relay delayed playout to YouTube.
4. Local end-to-end test on the MacBook.
5. Simulated outage test (block the upload for 30 s, confirm catch-up, and confirm YouTube sees no gap).
6. DigitalOcean droplet + one-time install script + HTTPS. The user does the account and droplet creation by hand, with step-by-step instructions.
7. Real-world test.

### Stage 2 as built
- `encoder/uploader.js`: watches `chunks.csv`, PUTs chunks oldest-first, deletes only after a 200.
  - Uses 3 parallel uploads when more than 2 chunks are waiting.
  - Retries with backoff and caps the queue at `relay.maxQueueMinutes`.
  - On stop, drains for up to `relay.drainMinutes`, then sends `/end`.
  - `WAVS_SIMULATE_OUTAGE="20-50"` (test only) fails uploads in that window.
- `encoder/stream.js` `--relay`: tee → segment muxer (cwd = `encoder/outbox/<session>`, `%06d.ts`, `chunks.csv`) + recording.
  - `config.sendTo` sets the default (still "youtube" in config.json; `relay:deploy` sets "relay" in `encoder/config.local.json`); `--relay` / `--direct` override it.
  - Makes a 2 s slate clip (`encoder/slate.png`, same encoder/settings/size as the stream, silent audio) and PUTs it to `/ingest/<session>/<rendition>/slate`.
  - All chunk/slate MPEG-TS use `pes_payload_size=0` (normally one audio frame per PES; silent frames still get bundled, which ts.js handles).
- `relay/server.js` (`npm run relay:start`), Node built-ins only:
  - Per session/rendition `Stream`. Playout starts `delaySeconds` after the first chunk.
  - Each piece (chunk or slate) goes through `relay/ts.js` `Splicer.rewrite(buf, offset)`: PTS/DTS/PCR shifted so the piece starts where the previous one ended (length measured from its own video frames, `videoTiming`), continuity counters renumbered, any PES overlapping the previous piece by more than half a frame dropped (audio PES length from counted ADTS frames). Then fed in 10 slices across its duration into `ffmpeg -f mpegts -i pipe:0 -c copy -f flv <rtmps>` (tee if a rendition has several destinations).
  - **Runs dry (stage 3):** logs "BUFFER RAN DRY" and plays the slate back to back. When chunks return it waits until `min(delay/2, 10)` s are buffered (or the chunk waited 15 s, or the stream is ending), then resumes from the exact chunk: nothing lost, the delay grows by the slate time.
  - Fallback slate: if no encoder slate arrived 20 s after the first chunk, the relay ffprobes that chunk and makes one from `relay/slate.png` (libx264/libx265).
  - Skips a missing chunk only when later chunks have waited 20 s behind the gap.
  - Restarts FFmpeg if the RTMP push dies (new Splicer, new timeline), resending the current piece.
  - A newer session takes over when the older one has run dry.
  - Persistence: chunks stay on disk until fully sent; `index.jsonl` (seq/start/end), `slate.ts`/`slate.json`, `end.json`, `done` per stream folder. On start, sessions newer than `sessionTimeoutMinutes` resume immediately.
  - `RELAY_OUTPUT_FILE` = test mode (writes FLV instead of RTMP). `RELAY_DELAY_SECONDS`, `RELAY_HOST`, `RELAY_PORT`, `RELAY_FFMPEG_LOGLEVEL` overrides. `relay/config.local.json` merges over config.json.
- Relay port is **8095** (8090 is taken by the WAVS Dashboard's comms remote server, which answered the encoder with 404s on the MacBook). The encoder uses `127.0.0.1`, and `/health` returns `wavs-relay ok` so the encoder can tell the relay apart from anything else.
- `relay/make-token.js` (`npm run relay:token`): same random `RELAY_TOKEN` in both .env files, and copies the YouTube key into `relay/.env`. For one-machine tests.
- `relay/status.js` (`npm run relay:status`): the relay's `/status`, readable, using the encoder's relay URL + token.
- `relay/deploy/` (step 6): `install.sh` (Ubuntu 24.04: apt ffmpeg/nodejs/caddy/ufw, `wavsrelay` user, systemd `wavs-relay` with `RELAY_HOST=127.0.0.1` and `Restart=always`, Caddyfile with `request_body max_size 64MB` + reverse_proxy, ufw 22/80/443); `deploy.js` (`npm run relay:deploy -- <IP> [domain]`: tar over one SSH connection to `/opt/wavs-relay`, run install.sh, wait for HTTPS, set `encoder/config.local.json`); `README.md` (the user's droplet + DNS steps).
- Tests: `node --test test/relay-ts.test.js` (needs ffmpeg).

## Encoder files

- `encoder/config.json`: all per-machine and per-preset settings.
- `encoder/lib.js`: config and .env loading, FFmpeg discovery, device listing, encoder detection, input probing.
- `encoder/check-hardware.js` (`npm run encoder:check`): read-only report saved to `encoder/hardware-report.txt` (gitignored).
- `encoder/stream.js` (`npm run encoder:stream`, `npm run encoder:test` = 60 s): one hardware encode, tee'd to YouTube RTMPS (`onfail=ignore`, so the recording keeps going if YouTube drops) and to an MPEG-TS recording in `encoder/recordings/` (gitignored).
  - Flags: `--seconds N`, `--record-only`, `--dry-run`, `--input NAME`, `--preset NAME`.
- `encoder/.env` holds the stream keys and is gitignored; `encoder/.env.example` is the template.
- **Never print a stream key.** `stream.js` scrubs the key from everything FFmpeg prints. Keep that whenever output handling changes.
- No npm dependencies: Node built-ins only, plus FFmpeg/ffprobe on the machine.

## Known limits of stage 1

- If YouTube drops, the stream does not reconnect by itself (the recording continues). That's fixed by the relay in stages 2–3.
- Real capture devices, hardware encoders and the Mac Studio haven't been tested yet.
