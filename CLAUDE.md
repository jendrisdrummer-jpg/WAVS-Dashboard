# CLAUDE.md

This repo is the **WAVS Dashboard**: the event dashboard (Node/Express). See `README.md`.

The user works in broadcast but is not a developer. Video terms are fine; explain anything they must do by hand step by step. Keep things simple.

## The streaming encoder lives in its own repo

The streaming encoder (the self-built Resi: encoder, chunk uploader, cloud relay at `relay.wavspro.com`) was built here at first. Since 2026-12-14 it is a **separate Mac app, WAVS Encoder**, in the private repo **`jendrisdrummer-jpg/wavs-encoder`**. Its CLAUDE.md has the full history, design and test results. Decided with the user:
- the dashboard stays a dashboard; it does **not** start, stop or configure the stream;
- if the dashboard closes, crashes or updates, the stream is unaffected.

What the dashboard has:
- **Stream (WAVS Encoder) widget** (`encoder` in `public/js/widgets.js`, category Stream): read-only.
  - Shows the state (OFF / GOING LIVE / ON AIR / BE RIGHT BACK slate / STALLED / ENCODER PROBLEM), the program picture (1 fps), small L/R audio meters (`audio` in the summary, every 2 s), WAVS Encoder's alerts (`alerts`, minus the ones the widget already says), the relay's safety buffer, the venue internet state, the format and the live viewer total.
  - Option `host`: empty = this computer, or the encoder computer's name/IP (e.g. `mac-studio.local`).
- **`GET /api/encoder-status?host=`** and **`/api/encoder-status/preview.jpg?host=`** (`server/index.js`, host-only): the server asks `http://<host>:8097/api/status` and `/api/preview.jpg`.
  - These are the only two things WAVS Encoder serves to other computers; its controls answer only on its own computer.
  - Status is cached for 1.5 s. Errors come back as plain words ("WAVS Encoder is not open on that computer").
