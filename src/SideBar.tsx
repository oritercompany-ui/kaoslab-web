import { useEffect } from 'react';
import type { LanConnectionStatus } from './lanSync';
import type { KaosLabRole } from './authStaff';

export type AdminSidebarSection =
  | 'ACCOUNT'
  | 'FINANCE'
  | 'AUDIT_LOG'
  | 'LAN'
  | 'PRICING'
  | 'DTF_VENDOR'
  | 'STOCK';

export const OWNER_SIDEBAR_ITEMS: { key: AdminSidebarSection; label: string }[] =
  [
    { key: 'ACCOUNT', label: 'Info Akun & Staff' },
    { key: 'FINANCE', label: 'Finance & Rekap' },
    { key: 'AUDIT_LOG', label: 'Audit Log' },
    { key: 'LAN', label: 'Cloud Sync' },
    { key: 'PRICING', label: 'Produk & Harga' },
    { key: 'DTF_VENDOR', label: 'DTF & Vendor' },
    { key: 'STOCK', label: 'Stok & Beli' },
  ];

const SIDEBAR_PALETTE = {
  white: '#FFFFFF',
  navy: '#0F1E3A',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
  backdrop: 'rgba(15, 30, 58, 0.42)',
  connected: '#15803D',
  warning: '#B45309',
  danger: '#B91C1C',
  muted: '#475569',
};

export interface SideBarProps {
  visible: boolean;
  onClose: () => void;
  operatorName: string;
  actorRole: KaosLabRole;
  isOwner: boolean;
  lanStatus: LanConnectionStatus;
  roomId: string;
  isAdminTabActive: boolean;
  adminSection: AdminSidebarSection;
  onSelectAdminSection: (section: AdminSidebarSection) => void;
  onNavigateHome: () => void;
  onLogout: () => void;
}

function getSyncColor(status: LanConnectionStatus): string {
  switch (status) {
    case 'CONNECTED':
      return SIDEBAR_PALETTE.connected;
    case 'CONNECTING':
      return SIDEBAR_PALETTE.warning;
    case 'ERROR':
      return SIDEBAR_PALETTE.danger;
    default:
      return SIDEBAR_PALETTE.muted;
  }
}

export default function SideBar({
  visible,
  onClose,
  operatorName,
  actorRole,
  isOwner,
  lanStatus,
  roomId,
  isAdminTabActive,
  adminSection,
  onSelectAdminSection,
  onNavigateHome,
  onLogout,
}: SideBarProps) {
  useEffect(() => {
    if (!visible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

  const syncColor = getSyncColor(lanStatus);

  return (
    <div
      className="fixed inset-0 z-40 flex"
      style={{ backgroundColor: SIDEBAR_PALETTE.backdrop }}
      role="dialog"
      aria-modal="true"
      aria-label="Menu navigasi KaosLab"
    >
      <aside
        className="w-[76%] max-w-[260px] h-full flex flex-col gap-2 p-3.5 border-r rounded-r-[20px] overflow-y-auto shadow-xl"
        style={{
          backgroundColor: SIDEBAR_PALETTE.white,
          borderColor: SIDEBAR_PALETTE.border,
        }}
      >
        <div className="pb-2 border-b" style={{ borderColor: SIDEBAR_PALETTE.border }}>
          <div
            className="text-sm font-extrabold truncate"
            style={{ color: SIDEBAR_PALETTE.navy }}
          >
            KAOSLAB • {operatorName}
          </div>
          <div
            className="text-xs mt-0.5 truncate"
            style={{ color: SIDEBAR_PALETTE.muted }}
          >
            Role: {actorRole} •{' '}
            <span className="font-bold" style={{ color: syncColor }}>
              {lanStatus}
            </span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto flex flex-col gap-1.5 py-1">
          {isOwner ? (
            OWNER_SIDEBAR_ITEMS.map((item) => {
              const selected = isAdminTabActive && adminSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    onSelectAdminSection(item.key);
                    onClose();
                  }}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer truncate"
                  style={{
                    backgroundColor: selected
                      ? SIDEBAR_PALETTE.pink
                      : SIDEBAR_PALETTE.navySoft,
                    color: selected
                      ? SIDEBAR_PALETTE.white
                      : SIDEBAR_PALETTE.navy,
                  }}
                >
                  {item.label}
                </button>
              );
            })
          ) : (
            <div className="flex flex-col gap-2.5 py-1">
              <p
                className="text-xs leading-relaxed"
                style={{ color: SIDEBAR_PALETTE.muted }}
              >
                Akun Staff aktif tersinkron ke Supabase ({roomId}).
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateHome();
                }}
                className="w-full py-2.5 px-3.5 rounded-xl text-xs font-extrabold cursor-pointer"
                style={{
                  backgroundColor: SIDEBAR_PALETTE.pinkSoft,
                  color: SIDEBAR_PALETTE.pinkDark,
                }}
              >
                Ke Home
              </button>
            </div>
          )}
        </nav>

        <button
          type="button"
          onClick={() => {
            onClose();
            onLogout();
          }}
          className="w-full mt-1 py-2.5 px-3.5 rounded-xl text-xs font-extrabold cursor-pointer"
          style={{
            backgroundColor: SIDEBAR_PALETTE.navy,
            color: SIDEBAR_PALETTE.white,
          }}
        >
          Keluar Akun
        </button>
      </aside>

      <button
        type="button"
        aria-label="Tutup menu navigasi"
        onClick={onClose}
        className="flex-1 h-full cursor-default bg-transparent border-0"
      />
    </div>
  );
}
