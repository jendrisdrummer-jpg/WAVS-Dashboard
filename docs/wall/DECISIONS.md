# WAVS Wall: decisions

| Date | Decision | Why |
|---|---|---|
| Dec 8 | Electron Mac app; the engine is plain Node (Express + ws) and also runs in a browser (`npm run browser`) | Runs on the Mac Studio, controls displays; the browser mode makes cloud testing possible |
| Dec 8 | Rows (Backgrounds, Camera, Videos, Graphics, Lyrics) instead of free layers; screens are named boxes that cues target | Volunteers found Resolume/ProVideoPlayer layers and slicing too hard |
| Dec 8 | Lyrics as text over the ProPresenter network API (streaming + polling), with a capture card as the cabled alternative; NDI later | Fastest reliable path; no extra hardware |
| Dec 8 | Companion through HTTP GET and OSC (UDP 7000); control on port 7300 | Works with the stock Companion Generic modules |
| Dec 8 | Media: H.264/HEVC/VP9, PNG/JPG/SVG. No ProRes/HAP | Chromium decoders |
| Dec 8 | Agent team: Lead + 7 agents, one owner per file (see CLAUDE.md) | Covers all 18 roles without agents colliding in the same files |
| Dec 8 | Test first on the user's own computer, then the Mac Studio | User's choice; gets Electron-level verification early |
| Dec 8 | Resolume/ProVideoPlayer kept ready as a fallback for Dec 27 | User's choice |
