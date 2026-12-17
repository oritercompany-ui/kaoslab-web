import { useMemo } from 'react';

const DOCK_PALETTE = {
  white: '#FFFFFF',
  navy: '#0F1E3A',
  navyMuted: '#94A3B8',
  pink: '#EC4899',
  border: 'rgba(255, 255, 255, 0.12)',
};

export interface FloatingDockProps {
  isHomeActive: boolean;
  isCreateOrderActive: boolean;
  isListOrderActive: boolean;
  onNavigateHome: () => void;
  onNavigateCreateOrder: () => void;
  onNavigateOrderList: () => void;
}

interface DockNavItem {
  key: 'home' | 'create' | 'list';
  label: string;
  active: boolean;
  onPress: () => void;
}

export default function FloatingDock({
  isHomeActive,
  isCreateOrderActive,
  isListOrderActive,
  onNavigateHome,
  onNavigateCreateOrder,
  onNavigateOrderList,
}: FloatingDockProps) {
  const navItems = useMemo<DockNavItem[]>(
    () => [
      {
        key: 'home',
        label: '⌂ Home',
        active: isHomeActive,
        onPress: onNavigateHome,
      },
      {
        key: 'create',
        label: '+ Order',
        active: isCreateOrderActive,
        onPress: onNavigateCreateOrder,
      },
      {
        key: 'list',
        label: '☰ List',
        active: isListOrderActive,
        onPress: onNavigateOrderList,
      },
    ],
    [
      isHomeActive,
      isCreateOrderActive,
      isListOrderActive,
      onNavigateHome,
      onNavigateCreateOrder,
      onNavigateOrderList,
    ]
  );

  return (
    <div className="fixed bottom-4 inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
      <nav
        aria-label="Navigasi utama KaosLab"
        className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-full border shadow-xl max-w-sm w-full"
        style={{
          backgroundColor: DOCK_PALETTE.navy,
          borderColor: DOCK_PALETTE.border,
        }}
      >
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.active}
            onClick={item.onPress}
            className="flex-1 py-2.5 px-3 rounded-full text-xs sm:text-[13px] transition cursor-pointer truncate flex items-center justify-center"
            style={{
              backgroundColor: item.active ? DOCK_PALETTE.pink : 'transparent',
              color: item.active ? DOCK_PALETTE.white : DOCK_PALETTE.navyMuted,
              fontWeight: item.active ? 800 : 700,
            }}
          >
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
