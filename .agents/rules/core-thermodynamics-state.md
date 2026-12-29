---
description: Guardrails for thermodynamic physics, cut profiles, local persistence, conflict-free sync, Supabase client sync, weather, and reminders.
trigger: glob
globs: "**/src/thermodynamics*.ts, **/src/syncMerge*.ts, **/src/storage.ts, **/src/supabaseSync.ts, **/src/types.ts, **/src/weather.ts, **/src/reminders*.ts"
---

# Core Thermodynamics, State & Utility Rules

- **Physics invariants (`src/thermodynamics.ts`):**
  - Keep boiling point lapse (`212 - altitudeFt * 0.00184`), ISA barometric pressure/air density scaling, and Magnus-Tetens vapor pressure energy balance (`Q_in - Q_evap`) intact.
  - Keep poultry food-safety pull-temp floors intact (`computeRecommendedPullTempF` never depresses poultry targets below safe pull temps).
  - Keep `bare > paper > foil` stall duration ordering, humidity/water-pan stall sensitivity, and real-time Bayesian recalibration (`predictCook`) intact.
  - Always differentiate **Pull From Pit** (`projectedPullAt`) from **Projected Completion** (`projectedCompletionAt = projectedPullAt + restMinutes * 60_000`, or `projectedSearAt + searMinutes * 60_000` when `reverseSear` is enabled) including `carryoverEstimateF`.
  - Add or update targeted assertions in `src/thermodynamics.test.ts` whenever modifying physics math or cut profiles.
- **Persistence & conflict-free sync (`src/storage.ts`, `src/syncMerge.ts`):**
  - Maintain dual-layer `IndexedDB` + `localStorage` mirror so iOS cold launches stay instant and offline-reliable.
  - `mergeBackupPayloads` must stay pure/deterministic, merge `archive` by `id`, merge `activeCook` logs/pit events without duplicates, and never resurrect an `activeCook` whose `id` is already archived.
  - Update `src/syncMerge.test.ts` for any merge rule change.
- **Supabase client sync (`src/supabaseSync.ts`):**
  - Keep sync strictly offline-safe (never wipe local state on failure) and call `deleteArchivedCookFromSupabase` when deleting archived cooks while signed in so deletions propagate across devices.
- **Weather & reminders (`src/weather.ts`, `src/reminders.ts`):**
  - Keep Open-Meteo geolocation weather sync keyless and fail gracefully when offline or denied.
  - Keep `.ics`, Google Calendar URL, and Share Sheet reminders strictly client-side with zero backend dependencies.
