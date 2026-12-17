import { useEffect, useState } from 'react';
import type { LanConnectionStatus } from './lanSync';
import type { KaosLabRole } from './authStaff';
import kaoslabLogo from './assets/kaoslab.png';


const TOPBAR_PALETTE = {
  white: '#FFFFFF',
  navy: '#0F1E3A',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  border: '#DCE3EE',
  connected: '#15803D',
  warning: '#B45309',
  danger: '#B91C1C',
  muted: '#475569',
};

export interface TopBarProps {
  operatorName?: string;
  actorRole: KaosLabRole;
  lanStatus: LanConnectionStatus;
  lastRemoteActor?: string;
  logoSrc?: string;
  onToggleSidebar: () => void;
  onLogout: () => void;
}

function getStatusAccentColor(status: LanConnectionStatus): string {
  switch (status) {
    case 'CONNECTED':
      return TOPBAR_PALETTE.connected;
    case 'CONNECTING':
      return TOPBAR_PALETTE.warning;
    case 'ERROR':
      return TOPBAR_PALETTE.danger;
    default:
      return TOPBAR_PALETTE.muted;
  }
}

export default function TopBar({
  operatorName,
  actorRole,
  lanStatus,
  lastRemoteActor,
  logoSrc,
  onToggleSidebar,
  onLogout,
}: TopBarProps) {
  const [logoFailed, setLogoFailed] = useState<boolean>(false);
  const statusColor = getStatusAccentColor(lanStatus);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoSrc]);

  return (
    <header className="w-full px-4 sm:px-6 lg:px-8 pt-2">
      <div
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[20px] border"
        style={{
          backgroundColor: TOPBAR_PALETTE.white,
          borderColor: TOPBAR_PALETTE.border,
        }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            aria-label="Buka menu navigasi KaosLab"
            onClick={onToggleSidebar}
            className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center shrink-0 border-2 cursor-pointer transition hover:opacity-90"
            style={{
                backgroundColor: TOPBAR_PALETTE.pinkSoft,
                borderColor: TOPBAR_PALETTE.pink,
            }}
            >
            {!logoFailed ? (
                <img
                src={kaoslabLogo}
                alt="KAOSLAB"
                className="w-full h-full object-cover"
                onError={() => setLogoFailed(true)}
                />
            ) : (
                <span
                className="text-xs font-extrabold"
                style={{ color: TOPBAR_PALETTE.navy }}
                >
                KL
                </span>
            )}
            </button>


          <div className="min-w-0 flex-1">
            <div
              className="text-sm sm:text-base font-extrabold truncate"
              style={{ color: TOPBAR_PALETTE.navy }}
            >
              KAOSLAB{operatorName ? ` • ${operatorName}` : ''}
            </div>
            <div
              className="text-xs truncate"
              style={{ color: TOPBAR_PALETTE.muted }}
            >
              {actorRole} •{' '}
              <span className="font-bold" style={{ color: statusColor }}>
                {lanStatus}
              </span>
              {lastRemoteActor ? ` • ${lastRemoteActor}` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-label="Keluar dari sesi KaosLab"
          onClick={onLogout}
          className="px-3.5 py-2 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer"
          style={{
            backgroundColor: TOPBAR_PALETTE.pinkSoft,
            borderColor: TOPBAR_PALETTE.pinkBorder,
            color: TOPBAR_PALETTE.pinkDark,
          }}
        >
          Keluar
        </button>
      </div>
    </header>
  );
}
