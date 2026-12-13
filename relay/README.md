# WAVS Relay (stages 2 and 3)

The relay receives the encoder's stream in confirmed 2-second chunks, holds it for a fixed delay
(60 s by default), then sends it to YouTube at an even pace, without re-encoding.

```
Mac (encoder) ── 2 s chunks, each confirmed ──► relay ── 60 s later, steady ──► YouTube
```

- **Outage shorter than the delay:** viewers never notice. The encoder keeps the chunks on disk
  and catches up when the connection returns.
- **Outage longer than the delay:** viewers see the **"We'll be right back"** slate (`slate.png`).
  When the chunks return, the relay rebuilds a little buffer and then continues **exactly where it
  stopped**. Nothing is lost; viewers are just that much further behind for the rest of the stream.
- **The relay itself restarts** (update, crash, server reboot): it picks up the chunks it already
  had and carries on.

It runs on a DigitalOcean server at **relay.wavspro.com**: see [`deploy/README.md`](deploy/README.md)
to set that up. It can also run on the MacBook for testing (below).

## Test on the MacBook (one computer, two Terminal windows)

1. Get the latest code: `git pull`
2. Make the shared password (the "relay token") for both ends: `npm run relay:token`
   It also copies your YouTube key from `encoder/.env` into `relay/.env`.
3. **Window 1: start the relay** and leave it running:
   `npm run relay:start`
4. **Window 2 (⌘N): start the encoder through the relay**, 2 minutes of test pattern:
   `npm run encoder:stream -- --relay --input test-pattern-1080 --seconds 120`
5. Watch YouTube Studio. The stream appears about **60 seconds after** the encoder starts, and
   keeps going about 60 seconds after the encoder stops.

### Outage test 1: invisible (30 s outage, shorter than the 90 s delay)
`WAVS_SIMULATE_OUTAGE=20-50 npm run encoder:stream -- --relay --input test-pattern-1080 --seconds 120`

- **Encoder window:** `Relay: CAN'T REACH IT … chunks safe on disk`, then `catching up`, then `up to date`.
- **Relay window:** no "BUFFER RAN DRY" line.
- **YouTube:** the stream never stalls.

### Outage test 2: the slate (90 s outage, longer than the delay)
`WAVS_SIMULATE_OUTAGE=20-110 npm run encoder:stream -- --relay --input test-pattern-1080 --seconds 180`

- **Relay window:** `BUFFER RAN DRY … Showing the slate`, then `back on programme after … s of slate`.
- **YouTube:** the test pattern, then "We'll be right back" for about half a minute, then the test
  pattern again, continuing from the moment it stopped (check the clock in the corner of the pattern).

### Check on it
The dashboard's **Stream** page shows it live (and the relay's log). From Terminal:
`npm run relay:status` shows each stream's state (live / slate), buffer and chunk counts.

The relay also answers, with the token: `GET /log` (its last 500 log lines, secrets blanked) and
`PUT /keys/<destination>` (a new stream key, saved in its `.env`; the Stream page uses this). The encoder can
ask for its own delay per stream (`X-Wavs-Delay` header, 10–600 s); otherwise `delaySeconds` applies.

## Settings
- `relay/config.json`: `delaySeconds` (default 90), port, destinations, `slateImage`.
- `relay/config.local.json` (optional, not on GitHub): your own overrides of anything in config.json.
- `relay/.env`: `RELAY_TOKEN` (must match `encoder/.env`) and `YOUTUBE_STREAM_KEY`. Never on GitHub.
- On the encoder: `"sendTo": "relay"` makes the relay the default (`npm run relay:deploy` sets this in
  `encoder/config.local.json`). `--relay` / `--direct` override it for one run.
- The slate: the encoder makes it from `encoder/slate.png` with exactly the stream's own settings and
  sends it to the relay at the start. If that ever fails, the relay makes one from `relay/slate.png`.
  To use your own design, replace both PNGs (any size; 3840x2160 recommended).

## For troubleshooting
- `RELAY_OUTPUT_FILE=/path/test.flv`: write the outgoing stream to a file instead of YouTube.
- `RELAY_DELAY_SECONDS=10`: override the delay for one run.
- `RELAY_FFMPEG_LOGLEVEL=warning`: show more of FFmpeg's messages.
