import { useCallback, useEffect, useState } from 'react';
import { SUPABASE_PROJECT_URL, type LanConnectionStatus } from './lanSync';

const SYNC_PALETTE = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navyMuted: '#475569',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
};

export interface CloudSyncCardProps {
  lanEnabled: boolean;
  lanServerUrl: string;
  roomId: string;
  lanStatus: LanConnectionStatus;
  lanStatusDetail: string;
  lastRemoteActor?: string;
  onApplyServerUrl: (nextUrl: string) => void;
  onToggleEnabled: () => void;
  onManualSync: () => void;
}

export default function CloudSyncCard({
  lanEnabled,
  lanServerUrl,
  roomId,
  lanStatus,
  lanStatusDetail,
  lastRemoteActor = '',
  onApplyServerUrl,
  onToggleEnabled,
  onManualSync,
}: CloudSyncCardProps) {
  const [serverInput, setServerInput] = useState<string>(lanServerUrl);

  useEffect(() => {
    setServerInput(lanServerUrl);
  }, [lanServerUrl]);

  const handleConnectPress = useCallback(() => {
    const cleaned = serverInput.trim();
    if (!cleaned) return;
    setServerInput(cleaned);
    onApplyServerUrl(cleaned);
  }, [serverInput, onApplyServerUrl]);

  return (
    <div
      className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
      style={{
        backgroundColor: SYNC_PALETTE.white,
        borderColor: SYNC_PALETTE.border,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="w-8 h-8 rounded-[11px] flex items-center justify-center text-sm font-extrabold shrink-0"
            style={{
              backgroundColor: SYNC_PALETTE.pinkSoft,
              color: SYNC_PALETTE.pink,
            }}
          >
            ⇄
          </span>
          <h2
            className="text-sm sm:text-base font-extrabold truncate"
            style={{ color: SYNC_PALETTE.navy }}
          >
            Supabase Cloud Sync
          </h2>
        </div>

        <span
          className="text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0"
          style={{
            backgroundColor: SYNC_PALETTE.navySoft,
            color: SYNC_PALETTE.navy,
          }}
        >
          {lanStatus}
        </span>
      </div>

      <p className="text-xs" style={{ color: SYNC_PALETTE.navyMuted }}>
        Status: {lanStatusDetail} • Room: {roomId}
      </p>

      {lastRemoteActor ? (
        <p
          className="text-xs font-bold"
          style={{ color: SYNC_PALETTE.navy }}
        >
          Update terakhir dari perangkat lain: {lastRemoteActor}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="kaoslab-supabase-url"
          className="text-xs font-bold"
          style={{ color: SYNC_PALETTE.navy }}
        >
          Endpoint Supabase Cloud Project
        </label>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="kaoslab-supabase-url"
            type="url"
            value={serverInput}
            onChange={(e) => setServerInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleConnectPress();
              }
            }}
            placeholder={SUPABASE_PROJECT_URL}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: SYNC_PALETTE.canvas,
              borderColor: SYNC_PALETTE.border,
              color: SYNC_PALETTE.navy,
            }}
          />

          <button
            type="button"
            onClick={handleConnectPress}
            className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-white shrink-0 cursor-pointer"
            style={{ backgroundColor: SYNC_PALETTE.pink }}
          >
            Hubungkan
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onToggleEnabled}
          className="py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold border cursor-pointer truncate"
          style={{
            backgroundColor: SYNC_PALETTE.white,
            borderColor: SYNC_PALETTE.navy,
            color: SYNC_PALETTE.navy,
          }}
        >
          {lanEnabled ? 'Matikan Cloud Sync' : 'Aktifkan Cloud Sync'}
        </button>

        <button
          type="button"
          onClick={onManualSync}
          className="py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer truncate"
          style={{ backgroundColor: SYNC_PALETTE.navy }}
        >
          Sync Sekarang
        </button>
      </div>
    </div>
  );
}
