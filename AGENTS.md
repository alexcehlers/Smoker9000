---
description: Core workflow, Windows commands, token discipline, and guardrails for Smoker9000.
---

# Smoker9000 Agent Guide

## Project Overview
Personal mobile-first BBQ pitmaster telemetry & thermodynamic cook prediction PWA (`smoker9000`).
- **Stack:** React 19, TypeScript 5.7, Vite 6 (`base: './'`), `lucide-react`, Vitest 3, `@supabase/supabase-js` (`2.120.1`).
- **Storage & Backend:** Local-first `IndexedDB` + `localStorage` synced to the shared hobbies Supabase project (`pwvububrckapongxfint`, tables `public.smoker_state`, `public.cook_archive`).
- **Hosting:** GitHub Pages via `.github/workflows/deploy.yml` + 3-day `.github/workflows/supabase-keepalive.yml`.
- **Screens:** State-driven in `src/App.tsx` (`dashboard` [Idle/Active] | `config`). No file-based router.

## Verification & Deploy Commands (Windows PowerShell)
Prepend Node PATH when needed: `$env:PATH = "C:\Program Files\nodejs;$env:PATH"`. Always use `npm.cmd`, `npx.cmd`, and `;` (never `&&`).
- **Typecheck:** `npx.cmd tsc -b --noEmit`
- **Targeted test (preferred after edits):** `npx.cmd vitest run src/thermodynamics.test.ts` or `npx.cmd vitest run src/syncMerge.test.ts`
- **Full test suite (before handoff):** `npm.cmd test`
- **Build:** `npm.cmd run build`
- **Context export:** `npm.cmd run context:sync`
- **Deploy Guard:** Committing and running `git push` to `main` (triggering GitHub Pages via `.github/workflows/deploy.yml`) is allowed automatically **after** `npx.cmd tsc -b --noEmit`, `npm.cmd test`, and `npm.cmd run build` all pass. NEVER run unapproved Supabase schema/RLS/DDL migrations, destructive `cook_archive` changes, or manual `gh-pages` pushes without explicit user approval.

## Context & Token Discipline
- **Search -> Outline -> Target:** Search for symbols first and read only needed line ranges—never dump whole files.
- **No speculative reads / No re-reading:** Track file paths, exports, and line numbers in working notes.
- **Concise output:** Skip filler and post-edit recaps unless asked; prefer targeted diffs over full files.

## Universal Guardrails
- **No secrets:** Never commit or write `.env` values, `service_role` keys, tokens, or API keys in docs, rules, or exported context. Frontend uses the publishable key only.
- **Shared Supabase safety:** Touch only `public.smoker_state` and `public.cook_archive`; keep RLS (`to authenticated`, `(select auth.uid()) = user_id`) enabled; never run unapproved migrations.
- **Domain invariants:** Preserve altitude boiling point (`212 - alt * 0.00184`), ISA air-density convection, energy-balance stall (`Q_in - Q_evap`), and Bayesian recalibration. Anchor timers to wall-clock `Date.now()` and format context exports in `America/Denver`.
- **Out-of-scope:** Keep removed/unrequested integrations (Bluetooth/BLE hardware, Google Drive app sync, Netlify configs, native App Store wrappers) out unless explicitly requested.
