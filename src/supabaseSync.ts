import { createClient, type User } from '@supabase/supabase-js';
import { DEFAULT_CALIBRATION, type BackupPayload } from './storage';
import { mergeBackupPayloads } from './syncMerge';
import type { ActiveCook, ArchivedCook, SmokerCalibration } from './types';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://zklayfbbonodlepxapdm.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_sN1yetPvoymqUdjZZsL9dg_UOmfULt-';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export async function signInWithPassword(email: string, password: string): Promise<User> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign-in succeeded but no user session was returned.');
  return data.user;
}

export async function signUpWithPassword(
  email: string,
  password: string
): Promise<{ user: User | null; needsEmailConfirmation: boolean }> {
  const redirectTo =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined;
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) throw new Error(error.message);
  return {
    user: data.user,
    needsEmailConfirmation: !data.session,
  };
}

export async function signInWithMagicLink(email: string): Promise<void> {
  const redirectTo =
    typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined;
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  });
  if (error) throw new Error(error.message);
}

export async function signOutSupabase(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

export async function getCurrentUser(): Promise<User | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}

interface SmokerStateRow {
  user_id: string;
  active_cook: ActiveCook | null;
  calibration: SmokerCalibration | null;
  updated_at: string;
}

interface CookArchiveRow {
  user_id: string;
  id: string;
  started_at: string;
  finished_at: string;
  duration_hours: number;
  notes: string;
  data: ArchivedCook;
}

export async function fetchRemotePayload(userId: string): Promise<BackupPayload | null> {
  const [stateRes, archiveRes] = await Promise.all([
    supabase
      .from('smoker_state')
      .select('user_id, active_cook, calibration, updated_at')
      .eq('user_id', userId)
      .maybeSingle<SmokerStateRow>(),
    supabase
      .from('cook_archive')
      .select('user_id, id, started_at, finished_at, duration_hours, notes, data')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .returns<CookArchiveRow[]>(),
  ]);

  if (stateRes.error) throw new Error(`Supabase state fetch failed: ${stateRes.error.message}`);
  if (archiveRes.error) throw new Error(`Supabase archive fetch failed: ${archiveRes.error.message}`);

  const stateRow = stateRes.data;
  const archiveRows = archiveRes.data ?? [];

  if (!stateRow && archiveRows.length === 0) {
    return null;
  }

  const archive: ArchivedCook[] = archiveRows.map((row) => ({
    ...row.data,
    notes: row.notes ?? row.data.notes ?? '',
  }));

  const updatedAtMs = stateRow?.updated_at ? Date.parse(stateRow.updated_at) : 0;

  return {
    version: 1,
    exportedAt: updatedAtMs || Date.now(),
    updatedAt: updatedAtMs || 0,
    activeCook: stateRow?.active_cook ?? null,
    archive,
    calibration: stateRow?.calibration ?? { ...DEFAULT_CALIBRATION, presets: [] },
  };
}

export async function pushPayloadToSupabase(
  userId: string,
  payload: BackupPayload
): Promise<number> {
  const syncedAt = Date.now();
  const updatedAtIso = new Date(payload.updatedAt ?? syncedAt).toISOString();

  const { error: stateError } = await supabase.from('smoker_state').upsert(
    {
      user_id: userId,
      active_cook: payload.activeCook ?? null,
      calibration: payload.calibration,
      updated_at: updatedAtIso,
    },
    { onConflict: 'user_id' }
  );
  if (stateError) throw new Error(`Supabase state save failed: ${stateError.message}`);

  if (payload.archive.length > 0) {
    const rows = payload.archive.map((cook) => ({
      user_id: userId,
      id: cook.id,
      started_at: new Date(cook.startedAt).toISOString(),
      finished_at: new Date(cook.finishedAt).toISOString(),
      duration_hours: cook.durationHours,
      notes: cook.notes ?? '',
      data: cook,
    }));

    const { error: archiveError } = await supabase
      .from('cook_archive')
      .upsert(rows, { onConflict: 'user_id,id' });
    if (archiveError) throw new Error(`Supabase archive save failed: ${archiveError.message}`);
  }

  return syncedAt;
}

export async function deleteArchivedCookFromSupabase(
  userId: string,
  cookId: string
): Promise<void> {
  const { error } = await supabase
    .from('cook_archive')
    .delete()
    .eq('user_id', userId)
    .eq('id', cookId);
  if (error) {
    throw new Error(`Supabase delete failed: ${error.message}`);
  }
}

export async function syncWithSupabase(
  userId: string,
  localPayload: BackupPayload
): Promise<{ mergedPayload: BackupPayload; syncedAt: number }> {
  const remotePayload = await fetchRemotePayload(userId);
  const mergedPayload: BackupPayload = remotePayload
    ? mergeBackupPayloads(localPayload, remotePayload)
    : { ...localPayload, updatedAt: localPayload.updatedAt ?? Date.now() };

  const syncedAt = await pushPayloadToSupabase(userId, mergedPayload);
  return { mergedPayload, syncedAt };
}
