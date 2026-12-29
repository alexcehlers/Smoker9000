import React, { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  signInWithMagicLink,
  signInWithPassword,
  signUpWithPassword,
} from '../supabaseSync';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  lastSyncedAt: number | null;
  isSyncing: boolean;
  onSyncNow: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onAuthSuccess: (user: User) => Promise<void>;
}

function formatSyncedTime(ms: number | null): string {
  if (!ms) return 'Never synced';
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  onClose,
  user,
  lastSyncedAt,
  isSyncing,
  onSyncNow,
  onSignOut,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!isOpen) return null;

  const handlePasswordAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!email.trim() || !password) {
      setStatusMsg({ type: 'err', text: 'Enter both email and password.' });
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const signedInUser = await signInWithPassword(email, password);
        await onAuthSuccess(signedInUser);
        setStatusMsg({ type: 'ok', text: 'Signed in and synced with Supabase.' });
        setPassword('');
      } else {
        const result = await signUpWithPassword(email, password);
        if (result.needsEmailConfirmation) {
          setStatusMsg({
            type: 'ok',
            text: 'Account created! Check your email to confirm, then sign in.',
          });
        } else if (result.user) {
          await onAuthSuccess(result.user);
          setStatusMsg({ type: 'ok', text: 'Account created and synced with Supabase.' });
        }
        setPassword('');
      }
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Authentication failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleMagicLink = async () => {
    setStatusMsg(null);
    if (!email.trim()) {
      setStatusMsg({ type: 'err', text: 'Enter your email address first.' });
      return;
    }
    setSubmitting(true);
    try {
      await signInWithMagicLink(email);
      setStatusMsg({
        type: 'ok',
        text: 'Magic link sent! Open it on this device to sign in.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send magic link.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncClick = async () => {
    setStatusMsg(null);
    try {
      await onSyncNow();
      setStatusMsg({ type: 'ok', text: 'Synced with Supabase.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Cloud sync failed.',
      });
    }
  };

  const handleSignOutClick = async () => {
    setStatusMsg(null);
    try {
      await onSignOut();
      setStatusMsg({ type: 'ok', text: 'Signed out. Local data remains on this device.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sign-out failed.',
      });
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 75,
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="tactical-card"
        style={{
          width: '100%',
          maxWidth: 400,
          maxHeight: '90dvh',
          overflowY: 'auto',
          padding: 18,
          backgroundColor: '#191919',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {user ? (
              <Cloud size={20} color="#34D399" />
            ) : (
              <CloudOff size={20} color="#FF5500" />
            )}
            <span
              className="font-display"
              style={{ fontSize: 21, fontWeight: 800, letterSpacing: '0.04em' }}
            >
              SUPABASE CLOUD SYNC
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close cloud sync dialog"
            style={{
              background: '#262626',
              border: '1px solid #333',
              borderRadius: 10,
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#D1D5DB',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {user ? (
          <>
            {/* Connected Status Card */}
            <div
              style={{
                backgroundColor: '#131313',
                border: '1px solid #2A5B43',
                borderRadius: 14,
                padding: 12,
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div className="micro-label" style={{ color: '#34D399', marginBottom: 3 }}>
                  SUPABASE CONNECTED
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.email || 'Authenticated User'}
                </div>
                <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 3 }}>
                  Last Sync: <strong>{formatSyncedTime(lastSyncedAt)}</strong>
                </div>
              </div>
              <CheckCircle2 size={22} color="#34D399" style={{ flexShrink: 0 }} />
            </div>

            <div style={{ fontSize: 12, color: '#9CA3AF', marginBottom: 14, lineHeight: 1.45 }}>
              Local-first storage keeps Meat Master instant and offline-ready by the pit. Changes
              automatically sync to your private Supabase database secured with Row-Level Security.
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={handleSyncClick}
                disabled={isSyncing}
                className="btn-press font-display"
                style={{
                  flex: 1,
                  backgroundColor: '#FF5500',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 12,
                  padding: '12px 14px',
                  fontSize: 18,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: isSyncing ? 0.65 : 1,
                }}
              >
                {isSyncing ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <RefreshCw size={16} />
                )}
                {isSyncing ? 'SYNCING...' : 'SYNC NOW'}
              </button>

              <button
                type="button"
                onClick={handleSignOutClick}
                aria-label="Sign out of Supabase"
                className="btn-press"
                style={{
                  backgroundColor: '#262626',
                  border: '1px solid #333',
                  borderRadius: 12,
                  padding: '0 14px',
                  color: '#D1D5DB',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                <LogOut size={15} />
                OUT
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Signed Out Mode Toggle */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 6,
                backgroundColor: '#131313',
                border: '1px solid #2A2A2A',
                borderRadius: 12,
                padding: 4,
                marginBottom: 14,
              }}
            >
              {(
                [
                  { id: 'signin', label: 'SIGN IN' },
                  { id: 'signup', label: 'CREATE ACCOUNT' },
                ] as const
              ).map((tab) => {
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setStatusMsg(null);
                    }}
                    style={{
                      backgroundColor: active ? '#FF5500' : 'transparent',
                      color: active ? '#FFFFFF' : '#9CA3AF',
                      border: 'none',
                      borderRadius: 9,
                      padding: '8px 6px',
                      fontSize: 11,
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handlePasswordAuth}
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div>
                <label
                  className="micro-label"
                  style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}
                >
                  EMAIL
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  className="tactical-input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{ fontSize: 14, fontWeight: 500, minHeight: 42 }}
                />
              </div>

              <div>
                <label
                  className="micro-label"
                  style={{ color: '#9CA3AF', display: 'block', marginBottom: 4 }}
                >
                  PASSWORD
                </label>
                <input
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="tactical-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ fontSize: 14, fontWeight: 500, minHeight: 42 }}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-press font-display"
                style={{
                  width: '100%',
                  backgroundColor: '#FF5500',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: 12,
                  padding: '12px 14px',
                  fontSize: 19,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  marginTop: 4,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  opacity: submitting ? 0.65 : 1,
                }}
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                {mode === 'signin' ? 'SIGN IN & SYNC' : 'CREATE ACCOUNT'}
              </button>
            </form>

            <button
              type="button"
              onClick={handleMagicLink}
              disabled={submitting}
              className="btn-press"
              style={{
                width: '100%',
                marginTop: 8,
                backgroundColor: '#232323',
                border: '1px solid #333333',
                borderRadius: 12,
                padding: '10px 12px',
                color: '#D1D5DB',
                fontSize: 12,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                opacity: submitting ? 0.65 : 1,
              }}
            >
              <Mail size={14} color="#FF5500" />
              SEND MAGIC LINK
            </button>

            <div style={{ marginTop: 10, fontSize: 11, color: '#6B7280', lineHeight: 1.4 }}>
              Project: <code>meat-smoker-pro</code> &bull; Offline-first local storage works even
              when signed out.
            </div>
          </>
        )}

        {statusMsg && (
          <div
            style={{
              marginTop: 12,
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 600,
              backgroundColor:
                statusMsg.type === 'ok' ? 'rgba(52, 211, 153, 0.12)' : 'rgba(239, 68, 68, 0.12)',
              border:
                statusMsg.type === 'ok'
                  ? '1px solid rgba(52, 211, 153, 0.35)'
                  : '1px solid rgba(239, 68, 68, 0.35)',
              color: statusMsg.type === 'ok' ? '#34D399' : '#FCA5A5',
            }}
          >
            {statusMsg.text}
          </div>
        )}
      </div>
    </div>
  );
};
