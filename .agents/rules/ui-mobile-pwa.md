---
description: Tactical dark UI palette, iOS mobile ergonomics, wall-clock timers, and subpath-safe PWA rules.
trigger: glob
globs: "**/src/components/**, **/src/App.tsx, **/src/index.css, **/src/main.tsx, **/index.html, **/public/**"
---

# UI, Mobile Ergonomics & PWA Rules

- **Tactical dark palette (`src/index.css`):**
  - Base `#121212`, elevated cards `#1E1E1E` with `1px solid #2E2E2E` (`16px–20px` radius), Blaze Orange `#FF5500` primary accent/active stage, Forest Green `#1B3B2B` fill / `#34D399` icon for Finish Cook.
  - Use `Barlow Condensed` (`font-display`) for headers/timers and tabular numerals (`tabular-nums`) with wide uppercase tracking (`micro-label`) for metadata.
- **iOS mobile-first ergonomics:**
  - Single-column layout (`max-width: 430px` centered on desktop) with `dvh` sizing and safe-area insets (`env(safe-area-inset-*)`).
  - Use `NumericInput` (`16px+` text input, `inputMode`, clamping only on blur) for numeric fields so iOS users can clear/retype freely; never reintroduce raw `<input type="number">` with aggressive onChange clamping.
  - Maintain `44px+` comfortable tap targets for primary actions, quick-pick chips, and header controls.
  - Always anchor live countdowns and elapsed timers to wall-clock `Date.now()` so timers snap accurately after iOS phone lock/unlock.
  - Keep the **Cancel / Discard Cook** path discoverable inside both **Manage Active Cook** and the **Finish Cook** modal with 2-tap confirmation.
- **Subpath-safe PWA (`vite.config.ts`, `index.html`, `public/`):**
  - Keep all asset, manifest (`start_url`, `scope`, `icons`), and Service Worker registration paths relative (`./`) for GitHub Pages subpath hosting.
  - Keep `public/sw.js` bypassing `open-meteo.com` and `supabase.co`; bump `CACHE_NAME` when changing the precached app shell.
