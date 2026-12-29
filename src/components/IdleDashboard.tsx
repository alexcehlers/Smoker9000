import React from 'react';
import { Cloud, CloudOff, Flame, RefreshCw } from 'lucide-react';
import type { ArchivedCook } from '../types';
import { CookArchive } from './CookArchive';

interface IdleDashboardProps {
  archive: ArchivedCook[];
  cloudConnected: boolean;
  cloudSyncing: boolean;
  onOpenCloudSync: () => void;
  onIgniteClick: () => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onDeleteCook: (id: string) => void;
}

export const IdleDashboard: React.FC<IdleDashboardProps> = ({
  archive,
  cloudConnected,
  cloudSyncing,
  onOpenCloudSync,
  onIgniteClick,
  onUpdateNotes,
  onDeleteCook,
}) => {
  return (
    <div style={{ padding: '14px 16px 24px' }}>
      {/* Compact Brand + Supabase Cloud Sync Pill Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 14,
        }}
      >
        <span
          className="font-display"
          style={{
            fontSize: 19,
            fontWeight: 800,
            letterSpacing: '0.08em',
            color: '#9CA3AF',
          }}
        >
          MEAT <span style={{ color: '#FF5500' }}>MASTER</span>
        </span>

        <button
          type="button"
          onClick={onOpenCloudSync}
          className="btn-press"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            backgroundColor: '#1E1E1E',
            border: cloudConnected ? '1px solid #2A5B43' : '1px solid #2E2E2E',
            borderRadius: 999,
            padding: '6px 11px',
            color: cloudConnected ? '#34D399' : '#9CA3AF',
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.06em',
          }}
        >
          {cloudSyncing ? (
            <RefreshCw size={13} color="#FF5500" className="animate-spin" />
          ) : cloudConnected ? (
            <Cloud size={13} color="#34D399" />
          ) : (
            <CloudOff size={13} color="#6B7280" />
          )}
          {cloudSyncing ? 'SYNCING' : cloudConnected ? 'SYNCED' : 'CLOUD SYNC'}
        </button>
      </div>

      {/* Hero Cold Pit Card */}
      <div
        className="tactical-card"
        style={{
          padding: '38px 22px 26px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 72,
            height: 72,
            borderRadius: 20,
            backgroundColor: '#161616',
            border: '1px solid #2E2E2E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 18,
          }}
        >
          <Flame size={36} color="#6B7280" strokeWidth={1.8} />
          {/* Slashed-out diagonal line */}
          <div
            style={{
              position: 'absolute',
              width: 52,
              height: 3,
              backgroundColor: '#6B7280',
              borderRadius: 2,
              transform: 'rotate(-45deg)',
              boxShadow: '0 0 0 2px #161616',
            }}
          />
        </div>

        <h1
          className="font-display"
          style={{
            margin: 0,
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: '0.04em',
            lineHeight: 1.05,
            color: '#FFFFFF',
          }}
        >
          PIT IS COLD
        </h1>
        <div
          className="micro-label"
          style={{
            color: '#9CA3AF',
            marginTop: 6,
            marginBottom: 26,
          }}
        >
          READY FOR TELEMETRY
        </div>

        <button
          type="button"
          onClick={onIgniteClick}
          className="btn-press font-display"
          style={{
            width: '100%',
            backgroundColor: '#FF5500',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 16,
            padding: '15px 18px',
            fontSize: 21,
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            boxShadow: '0 8px 24px rgba(255, 85, 0, 0.28)',
          }}
        >
          IGNITE NEW COOK
        </button>
      </div>

      {/* Cook Archive */}
      <CookArchive
        archive={archive}
        onUpdateNotes={onUpdateNotes}
        onDeleteCook={onDeleteCook}
      />
    </div>
  );
};
