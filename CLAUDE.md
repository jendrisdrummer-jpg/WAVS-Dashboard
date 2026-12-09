# Repository layout

This repository holds two separate projects:

- **Root (`server/`, `public/`, `scripts/`, `test/`)**: the WAVS Dashboard, a self-hosted production
  dashboard (Express). See `README.md`.
- **`website/`**: the new WAV|S public marketing site for wavspro.com (Next.js + Tailwind + Motion).
  Its brand, design tokens and interaction rules are in `website/CLAUDE.md`; read that before any
  website work.

The two don't share code or dependencies. Run npm commands inside the folder you're working in.
