# WAVS Relay: stage 2

The relay receives the encoder's stream in confirmed 2-second chunks, holds it for a fixed delay
(60 s by default), then sends it to YouTube at an even pace, without re-encoding. If the venue's
internet drops for less than the delay, viewers never notice: the encoder keeps the chunks on disk
and catches up when the connection returns.

```
Mac (encoder) ── 2 s chunks, each confirmed ──► relay ── 60 s later, steady ──► YouTube
```

It will run on a DigitalOcean server at `relay.wavspro.com`. For now, test it on the MacBook, with both ends on one computer.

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

### Outage test (the important one)
Same as above, but the encoder pretends the internet is down from 20 s to 50 s (a 30-second outage):

`WAVS_SIMULATE_OUTAGE=20-50 npm run encoder:stream -- --relay --input test-pattern-1080 --seconds 120`

- **Encoder window:** `Relay: CAN'T REACH IT … chunks safe on disk`, then `catching up`, then `up to date`.
- **Relay window:** no "BUFFER RAN DRY" line.
- **YouTube Studio:** the stream never stalls, and stream health stays Good/Excellent.

## Settings
- `relay/config.json`: `delaySeconds` (default 60), port, destinations.
- `relay/.env`: `RELAY_TOKEN` (must match `encoder/.env`) and `YOUTUBE_STREAM_KEY`. Never on GitHub.
- On the encoder: `"sendTo": "relay"` in `encoder/config.json` makes the relay the default.
  `--relay` / `--direct` override it for one run.
