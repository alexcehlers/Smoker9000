---
trigger: model_decision
description: Apply when editing Supabase client sync, auth, SQL migrations, RLS policies, GitHub Actions workflows, or hosting/deploy configs.
---

# Backend, Supabase & Hosting Rules

- **Shared Supabase project (`pwvububrckapongxfint`):**
  - This project is shared across hobbies — ONLY read, write, or alter `public.smoker_state` and `public.cook_archive`. Never touch unrelated tables or schemas.
  - Use only the frontend publishable key (`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` fallback). Never place `service_role`, secret keys, or raw passwords in client code, workflows, or docs.
  - Keep `@supabase/supabase-js` exact-pinned in `package.json` and commit `package-lock.json` on dependency changes.
- **Database security & RLS:**
  - Every exposed table must have RLS enabled with explicit per-action policies (`SELECT`, `INSERT`, `UPDATE` with both `USING` and `WITH CHECK`, `DELETE`) scoped `to authenticated` using `(select auth.uid()) = user_id` (never `auth.role()` or `user_metadata`).
  - Revoke `anon` table privileges on private user data. Prefer `SECURITY INVOKER` over `SECURITY DEFINER`.
  - Never run DDL/migrations without explicit user approval; after approved schema changes, run Supabase security/performance advisors.
- **Auth & sync (`src/supabaseSync.ts`):**
  - Preserve local-first behavior: offline failures must never clear local state.
  - Deletions from `cook_archive` must call `deleteArchivedCookFromSupabase` when signed in so deleted entries stay deleted across devices.
- **GitHub Pages & workflows (`.github/workflows/`):**
  - `deploy.yml` runs `npm ci`, `npm test`, `npm run build`, and deploys `dist/` to GitHub Pages on push to `main`.
  - `supabase-keepalive.yml` pings `/rest/v1/` every 3 days to prevent free-tier pausing.
  - Committing and running `git push` to `main` is allowed automatically after `npx.cmd tsc -b --noEmit`, `npm.cmd test`, and `npm.cmd run build` all pass. Keep explicit approval required for Supabase schema/RLS/DDL migrations, destructive `cook_archive` changes, manual `gh-pages` pushes, and workflow changes.
