import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  canStartProduction,
  formatOrderWhatsAppMessage,
  formatRupiah,
  getStockPurchaseRecommendations,
} from '../kaoslab/KaoslabPricing';
import type {
  OrderRecord,
  PricingConfig,
  StockItem,
  Vendor,
} from '../../types';

export type DashboardTargetTab =
  | 'DASHBOARD'
  | 'ORDER'
  | 'ORDERS'
  | 'PROGRESS'
  | 'ADMIN';

export type AllowedOrderStatus = 'DRAFT' | 'NEW' | 'SUKSES' | 'CANCEL';
export type StatusFilter = 'ALL' | AllowedOrderStatus;

export interface DashboardScreenProps {
  orders: OrderRecord[];
  stocks?: StockItem[];
  vendors?: Vendor[];
  pricingConfig?: PricingConfig;
  operatorName?: string;
  isAdmin?: boolean;
  whatsappAdminNumber?: string;
  avatarUri?: string | null;
  onChangeAvatarUri?: (uri: string | null) => void;
  onNavigateTab: (tab: DashboardTargetTab) => void;
  onSelectOrder?: (order: OrderRecord) => void;
  onUpdateOrderStatus?: (
    orderId: string,
    nextStatus: AllowedOrderStatus
  ) => void;
}

type MockupAssetLike = {
  uri?: string;
  url?: string;
  dataUrl?: string;
  previewUrl?: string;
  name?: string;
};

type OrderWithExtrasLike = OrderRecord & {
  isDraft?: boolean;
  productionProgress?: string;
  progressStage?: string;
  progressStatus?: string;
  progress?: string;
  mockupUrl?: string;
  mockupImage?: string;
  mockupUri?: string;
  customerMockup?: string | MockupAssetLike;
  mockup?: string | MockupAssetLike;
  designMockup?: string | MockupAssetLike;
  attachments?: Array<MockupAssetLike & { type?: string; kind?: string }>;
};

interface MockupPreviewModalState {
  orderId: string;
  customerName: string;
  progressLabel: string;
  uri: string;
}

const ALLOWED_STATUS_LIST: readonly AllowedOrderStatus[] = [
  'DRAFT',
  'NEW',
  'SUKSES',
  'CANCEL',
];

const DEFAULT_WA_NUMBER = '6282319273113';
const AVATAR_STORAGE_PREFIX = '@kaoslab_dashboard_avatar_v1:';
const fallbackAvatarMemory = new Map<string, string>();

const PND_DASH = {
  white: '#FFFFFF',
  canvas: '#F4F7FB',
  navy: '#0F1E3A',
  navyCard: '#152A50',
  navyAccent: '#234076',
  navyMuted: '#52607A',
  navySoft: '#E9EEF6',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkBright: '#F472B6',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
  successBg: '#DCFCE7',
  successText: '#15803D',
  warningBg: '#FEF3C7',
  warningText: '#B45309',
  dangerBg: '#FEE2E2',
  dangerText: '#B91C1C',
};

function buildAvatarStorageKey(operatorName?: string): string {
  const clean = String(operatorName ?? 'default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `${AVATAR_STORAGE_PREFIX}${clean || 'default'}`;
}

function readPersistedAvatar(storageKey: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(storageKey);
      if (saved && saved.trim().length > 0) {
        fallbackAvatarMemory.set(storageKey, saved);
        return saved;
      }
    }
  } catch {
    // Fallback ke memori
  }
  return fallbackAvatarMemory.get(storageKey) ?? null;
}

function writePersistedAvatar(storageKey: string, uri: string | null): void {
  if (uri && uri.trim().length > 0) {
    fallbackAvatarMemory.set(storageKey, uri);
  } else {
    fallbackAvatarMemory.delete(storageKey);
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (uri && uri.trim().length > 0) {
        window.localStorage.setItem(storageKey, uri);
      } else {
        window.localStorage.removeItem(storageKey);
      }
    }
  } catch {
    // Abaikan error penyimpanan agar UI tetap responsif
  }
}

function normalizeOrderStatus(
  rawStatus: unknown,
  isDraftFlag?: unknown
): AllowedOrderStatus {
  if (Boolean(isDraftFlag)) return 'DRAFT';
  const upper = String(rawStatus ?? '')
    .trim()
    .toUpperCase();
  if (upper === 'DRAFT') return 'DRAFT';
  if (upper === 'NEW' || upper === 'FIXED') return 'NEW';
  if (
    upper === 'SUKSES' ||
    upper === 'DONE' ||
    upper === 'COMPLETED' ||
    upper === 'FINISHED' ||
    upper === 'SELESAI'
  ) {
    return 'SUKSES';
  }
  if (upper === 'CANCEL' || upper === 'CANCELLED' || upper === 'BATAL') {
    return 'CANCEL';
  }
  return 'NEW';
}

function getStatusBadgeStyle(status: AllowedOrderStatus): {
  bg: string;
  text: string;
} {
  switch (status) {
    case 'SUKSES':
      return { bg: PND_DASH.successBg, text: PND_DASH.successText };
    case 'DRAFT':
      return { bg: PND_DASH.warningBg, text: PND_DASH.warningText };
    case 'CANCEL':
      return { bg: PND_DASH.dangerBg, text: PND_DASH.dangerText };
    case 'NEW':
    default:
      return { bg: PND_DASH.pinkSoft, text: PND_DASH.pinkDark };
  }
}

function getOrderCreator(
  order: OrderRecord,
  fallbackOperatorName: string
): string {
  const map = order as unknown as Record<string, unknown>;
  for (const key of [
    'createdBy',
    'creatorName',
    'accountName',
    'authorName',
    'operatorName',
    'staffName',
    'userName',
  ]) {
    const val = map[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallbackOperatorName;
}

function getNextStatus(current: AllowedOrderStatus): AllowedOrderStatus | null {
  if (current === 'DRAFT') return 'NEW';
  if (current === 'NEW') return 'SUKSES';
  return null;
}

function extractMockupUriFromValue(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (
      trimmed.startsWith('data:image/') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('file://')
    ) {
      return trimmed;
    }
    return '';
  }
  if (typeof val === 'object') {
    const obj = val as MockupAssetLike;
    return (
      extractMockupUriFromValue(obj.uri) ||
      extractMockupUriFromValue(obj.url) ||
      extractMockupUriFromValue(obj.previewUrl) ||
      extractMockupUriFromValue(obj.dataUrl)
    );
  }
  return '';
}

function getOrderMockupUri(order: OrderRecord): string {
  const ext = order as OrderWithExtrasLike;
  const direct =
    extractMockupUriFromValue(ext.customerMockup) ||
    extractMockupUriFromValue(ext.designMockup) ||
    extractMockupUriFromValue(ext.mockup) ||
    extractMockupUriFromValue(ext.mockupUrl) ||
    extractMockupUriFromValue(ext.mockupImage) ||
    extractMockupUriFromValue(ext.mockupUri);

  if (direct) return direct;

  if (Array.isArray(ext.attachments)) {
    for (const att of ext.attachments) {
      const fromAtt = extractMockupUriFromValue(att);
      if (fromAtt) return fromAtt;
    }
  }

  for (const item of order.items ?? []) {
    const itemMap = item as unknown as Record<string, unknown>;
    const fromItem =
      extractMockupUriFromValue(itemMap.customerMockup) ||
      extractMockupUriFromValue(itemMap.designMockup) ||
      extractMockupUriFromValue(itemMap.mockup) ||
      extractMockupUriFromValue(itemMap.mockupUrl) ||
      extractMockupUriFromValue(itemMap.mockupImage) ||
      extractMockupUriFromValue(itemMap.mockupUri);
    if (fromItem) return fromItem;
  }

  return '';
}

function getOrderProgressLabel(
  order: OrderRecord,
  normalizedStatus: AllowedOrderStatus
): string {
  const ext = order as OrderWithExtrasLike;
  const explicit =
    ext.productionProgress ||
    ext.progressStage ||
    ext.progressStatus ||
    ext.progress;

  if (typeof explicit === 'string' && explicit.trim().length > 0) {
    return explicit.trim();
  }

  if (normalizedStatus === 'CANCEL') return 'Dibatalkan';
  if (normalizedStatus === 'SUKSES') return 'Selesai / Siap Kirim';
  if (normalizedStatus === 'DRAFT') return 'Draft / Menunggu Konfirmasi';
  return canStartProduction(order)
    ? 'Siap Cetak DTF & Produksi'
    : 'Menunggu Cek Pembayaran';
}

function resolveWaTargetPhone(
  customerPhone?: string,
  fallbackAdminPhone = DEFAULT_WA_NUMBER
): string {
  const digits = (customerPhone || '').replace(/\D/g, '');
  if (digits.length >= 9) {
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
  }
  return fallbackAdminPhone.replace(/\D/g, '') || DEFAULT_WA_NUMBER;
}

export default function DashboardScreen({
  orders,
  stocks = [],
  vendors = [],
  pricingConfig,
  operatorName = 'KaosLab',
  isAdmin = true,
  whatsappAdminNumber = DEFAULT_WA_NUMBER,
  avatarUri: controlledAvatarUri,
  onChangeAvatarUri,
  onNavigateTab,
  onSelectOrder,
  onUpdateOrderStatus,
}: DashboardScreenProps) {
  const [selectedStatusFilter, setSelectedStatusFilter] =
    useState<StatusFilter>('ALL');
  const [internalAvatarUri, setInternalAvatarUri] = useState<string | null>(
    null
  );
  const [avatarError, setAvatarError] = useState<boolean>(false);
  const [previewMockup, setPreviewMockup] =
    useState<MockupPreviewModalState | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const avatarStorageKey = useMemo(
    () => buildAvatarStorageKey(operatorName),
    [operatorName]
  );

  const effectiveAvatarUri =
    controlledAvatarUri !== undefined ? controlledAvatarUri : internalAvatarUri;

  useEffect(() => {
    const saved = readPersistedAvatar(avatarStorageKey);
    if (controlledAvatarUri !== undefined) {
      if (!controlledAvatarUri && saved) {
        onChangeAvatarUri?.(saved);
      }
    } else {
      setInternalAvatarUri(saved);
    }
  }, [avatarStorageKey, controlledAvatarUri, onChangeAvatarUri]);

  const updatePersistentAvatar = useCallback(
    (nextUri: string | null) => {
      if (controlledAvatarUri === undefined) {
        setInternalAvatarUri(nextUri);
      }
      onChangeAvatarUri?.(nextUri);
      writePersistedAvatar(avatarStorageKey, nextUri);
    },
    [avatarStorageKey, controlledAvatarUri, onChangeAvatarUri]
  );

  const safeOrders = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders]
  );

  const normalizedOrders = useMemo(
    () =>
      safeOrders.map((ord) => {
        const extOrder = ord as OrderWithExtrasLike;
        const normalizedStatus = normalizeOrderStatus(
          ord.status,
          extOrder.isDraft
        );
        return {
          order: ord,
          normalizedStatus,
          progressLabel: getOrderProgressLabel(ord, normalizedStatus),
          mockupUri: getOrderMockupUri(ord),
          creatorAccount: getOrderCreator(ord, operatorName),
        };
      }),
    [safeOrders, operatorName]
  );

  useEffect(() => {
    setAvatarError(false);
  }, [effectiveAvatarUri]);

  const handleOpenAvatarPicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleAvatarFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        window.alert('Pilih file gambar (JPG, PNG, WEBP) untuk foto profil.');
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          updatePersistentAvatar(reader.result);
        }
      };
      reader.onerror = () => {
        window.alert('Gagal membaca file gambar dari perangkat.');
      };
      reader.readAsDataURL(file);
    },
    [updatePersistentAvatar]
  );

  const activeVendor = useMemo(() => {
    if (!vendors.length) return null;
    if (pricingConfig?.activeVendorId) {
      return (
        vendors.find(
          (v) => v.id === pricingConfig.activeVendorId && v.isActive
        ) ??
        vendors.find((v) => v.isActive) ??
        vendors[0]
      );
    }
    return vendors.find((v) => v.isActive) ?? vendors[0];
  }, [vendors, pricingConfig?.activeVendorId]);

  const filteredEntries = useMemo(() => {
    if (selectedStatusFilter === 'ALL') return normalizedOrders;
    return normalizedOrders.filter(
      (entry) => entry.normalizedStatus === selectedStatusFilter
    );
  }, [normalizedOrders, selectedStatusFilter]);

  const metrics = useMemo(() => {
    const sourceEntries =
      selectedStatusFilter === 'ALL'
        ? normalizedOrders.filter((e) => e.normalizedStatus !== 'CANCEL')
        : filteredEntries;

    const sourceOrders = sourceEntries.map((e) => e.order);
    const cancelledCount =
      selectedStatusFilter === 'ALL'
        ? normalizedOrders.filter((e) => e.normalizedStatus === 'CANCEL').length
        : 0;
    const totalOrders = sourceOrders.length;
    const totalRevenue = sourceOrders.reduce(
      (sum, o) => sum + (o.totalSellPrice ?? 0),
      0
    );
    const totalHpp = sourceOrders.reduce(
      (sum, o) => sum + (o.totalHpp ?? 0),
      0
    );
    const totalProfit = totalRevenue - totalHpp;

    type FulfillmentLike = { type?: string };
    const deliveryCount = sourceOrders.filter(
      (o) =>
        (o as OrderRecord & { fulfillment?: FulfillmentLike }).fulfillment
          ?.type === 'DELIVERY'
    ).length;
    const pickupCount = sourceOrders.filter(
      (o) =>
        ((o as OrderRecord & { fulfillment?: FulfillmentLike }).fulfillment
          ?.type ?? 'PICKUP') === 'PICKUP'
    ).length;
    const readyForProductionCount = sourceOrders.filter((o) =>
      canStartProduction(o)
    ).length;

    const allItems = sourceOrders.flatMap((o) => o.items ?? []);
    const stockShortages = getStockPurchaseRecommendations({
      items: allItems,
      stocks,
    });
    const totalShortagePcs = stockShortages.reduce(
      (sum, item) => sum + item.shortageQty,
      0
    );

    return {
      totalOrders,
      cancelledCount,
      totalRevenue,
      totalHpp,
      totalProfit,
      deliveryCount,
      pickupCount,
      readyForProductionCount,
      shortageCount: stockShortages.length,
      totalShortagePcs,
    };
  }, [normalizedOrders, filteredEntries, selectedStatusFilter, stocks]);

  const statusPills = useMemo(
    () => [
      {
        key: 'ALL' as StatusFilter,
        label: 'ALL',
        count: normalizedOrders.length,
      },
      ...ALLOWED_STATUS_LIST.map((status) => ({
        key: status as StatusFilter,
        label: status,
        count: normalizedOrders.filter((e) => e.normalizedStatus === status)
          .length,
      })),
    ],
    [normalizedOrders]
  );

  const handleSendWhatsApp = useCallback(
    (order: OrderRecord) => {
      const message = formatOrderWhatsAppMessage(order);
      const targetPhone = resolveWaTargetPhone(
        order.customerPhone,
        whatsappAdminNumber
      );
      const url = `https://wa.me/${targetPhone}?text=${encodeURIComponent(
        message
      )}`;
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        window.alert(
          `Order ID ${order.id} siap dikirim. Izinkan pop-up atau buka WhatsApp secara manual.`
        );
      }
    },
    [whatsappAdminNumber]
  );

  const handleSetOrderStatus = useCallback(
    (orderId: string, nextStatus: AllowedOrderStatus) => {
      if (!onUpdateOrderStatus) return;
      onUpdateOrderStatus(orderId, nextStatus);
    },
    [onUpdateOrderStatus]
  );

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }, []);

  return (
    <div
      className="w-full px-4 sm:px-6 lg:px-8 pt-4 pb-6 flex flex-col gap-4"
      style={{ backgroundColor: PND_DASH.canvas }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarFileChange}
        className="hidden"
      />

      {/* TOP HEADER */}
      <header
        className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-[22px] border shadow-2xs"
        style={{
          backgroundColor: PND_DASH.white,
          borderColor: PND_DASH.border,
        }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            title="Klik untuk ganti foto profil (klik kanan untuk reset)"
            onClick={handleOpenAvatarPicker}
            onContextMenu={(e) => {
              if (!effectiveAvatarUri) return;
              e.preventDefault();
              updatePersistentAvatar(null);
            }}
            className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center shrink-0 border-2 cursor-pointer transition hover:opacity-90"
            style={{
              backgroundColor: PND_DASH.pinkSoft,
              borderColor: PND_DASH.pink,
            }}
          >
            {effectiveAvatarUri && !avatarError ? (
              <img
                src={effectiveAvatarUri}
                alt={operatorName}
                className="w-full h-full object-cover"
                onError={() => setAvatarError(true)}
              />
            ) : (
              <span
                className="text-xs font-extrabold tracking-wide"
                style={{ color: PND_DASH.navy }}
              >
                KL
              </span>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="text-sm sm:text-base font-extrabold truncate"
                style={{ color: PND_DASH.navy }}
              >
                Halo, {operatorName}
              </span>
              <span
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 tracking-wide"
                style={{
                  backgroundColor: PND_DASH.pinkSoft,
                  color: PND_DASH.pinkDark,
                }}
              >
                {isAdmin ? 'ADMIN' : 'STAFF'}
              </span>
            </div>
            <p
              className="text-xs truncate mt-0.5"
              style={{ color: PND_DASH.navyMuted }}
            >
              {todayLabel} • Siap produksi {metrics.readyForProductionCount}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('ORDER')}
          className="px-4 py-2 rounded-[14px] text-xs font-extrabold text-white shrink-0 cursor-pointer transition hover:opacity-95"
          style={{ backgroundColor: PND_DASH.pink }}
        >
          + Order
        </button>
      </header>

      {/* HERO BANNER — KAOSLAB WORKSPACE */}
      <section
        className="w-full rounded-[24px] p-4 sm:p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{
          backgroundColor: PND_DASH.navy,
          borderColor: PND_DASH.navyAccent,
        }}
      >
        <div className="flex flex-col gap-2 min-w-0 flex-1">
          <span
            className="self-start text-[10px] font-extrabold px-2.5 py-1 rounded-full tracking-wider"
            style={{
              backgroundColor: PND_DASH.navyAccent,
              color: PND_DASH.pinkBright,
            }}
          >
            STUDIO &amp; PRINT HUB
          </span>

          <h1
            className="text-xl sm:text-2xl font-extrabold leading-snug tracking-tight"
            style={{ color: PND_DASH.white }}
          >
            KaosLab Workspace
          </h1>

          <p
            className="text-xs sm:text-sm leading-relaxed"
            style={{ color: PND_DASH.navySoft }}
          >
            {activeVendor
              ? `Vendor aktif: ${activeVendor.name} (${formatRupiah(
                  activeVendor.pricePerMeter
                )}/m)`
              : 'Sistem harga dinamis retail/grosir & DTF'}
          </p>

          <div className="flex items-center gap-2.5 flex-wrap pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('ORDER')}
              className="px-4 py-2 rounded-full text-xs font-extrabold text-white cursor-pointer transition hover:opacity-95"
              style={{ backgroundColor: PND_DASH.pink }}
            >
              🧮 Hitung Order
            </button>

            {pricingConfig && (
              <span
                className="px-3 py-2 rounded-full text-xs font-bold"
                style={{
                  backgroundColor: PND_DASH.white,
                  color: PND_DASH.navy,
                }}
              >
                📦 Grosir ≥ {pricingConfig.wholesaleMinQty} pcs
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('ORDERS')}
          className="rounded-[20px] px-4 py-3.5 flex sm:flex-col items-center justify-between sm:justify-center gap-1 min-w-[112px] shrink-0 cursor-pointer transition hover:opacity-95"
          style={{ backgroundColor: PND_DASH.white }}
        >
          <span className="text-lg" aria-hidden="true">
            🧾
          </span>
          <span
            className="text-xl sm:text-2xl font-extrabold tabular-nums"
            style={{ color: PND_DASH.pinkDark }}
          >
            {metrics.totalOrders}
          </span>
          <span
            className="text-[11px] font-bold"
            style={{ color: PND_DASH.navy }}
          >
            {selectedStatusFilter === 'ALL'
              ? 'Order Aktif'
              : selectedStatusFilter}
          </span>
        </button>
      </section>

      {/* STRIP FILTER STATUS ORDER */}
      <div
        role="tablist"
        aria-label="Filter status order"
        className="w-full flex items-center gap-2 overflow-x-auto pb-1"
      >
        {statusPills.map((pill) => {
          const active = selectedStatusFilter === pill.key;
          const badgeTone = getStatusBadgeStyle(
            pill.key === 'ALL' ? 'NEW' : pill.key
          );
          return (
            <button
              key={pill.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedStatusFilter(pill.key)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-[16px] border shrink-0 cursor-pointer transition"
              style={{
                backgroundColor: active ? PND_DASH.pink : PND_DASH.white,
                borderColor: active ? PND_DASH.pink : PND_DASH.border,
              }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: active
                    ? PND_DASH.white
                    : pill.key === 'ALL'
                      ? PND_DASH.navy
                      : badgeTone.text,
                }}
              />
              <span
                className="text-xs font-extrabold"
                style={{ color: active ? PND_DASH.white : PND_DASH.navy }}
              >
                {pill.label}
              </span>
              <span
                className="text-[11px] font-extrabold px-2 py-0.5 rounded-full tabular-nums"
                style={{
                  backgroundColor: active
                    ? PND_DASH.pinkDark
                    : PND_DASH.navySoft,
                  color: active ? PND_DASH.white : PND_DASH.navy,
                }}
              >
                {pill.count}
              </span>
            </button>
          );
        })}

        {selectedStatusFilter !== 'ALL' && (
          <button
            type="button"
            onClick={() => setSelectedStatusFilter('ALL')}
            className="px-3 py-2 rounded-[16px] text-xs font-bold border shrink-0 cursor-pointer transition hover:opacity-90"
            style={{
              backgroundColor: PND_DASH.white,
              borderColor: PND_DASH.border,
              color: PND_DASH.navyMuted,
            }}
          >
            Reset
          </button>
        )}
      </div>

      {/* SECTION TITLE */}
      <div className="w-full flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-8 h-8 rounded-[11px] flex items-center justify-center text-sm shrink-0"
            style={{ backgroundColor: PND_DASH.pinkSoft }}
            aria-hidden="true"
          >
            ⚡
          </span>
          <h2
            className="text-sm sm:text-base font-extrabold truncate"
            style={{ color: PND_DASH.navy }}
          >
            Ringkasan{' '}
            {selectedStatusFilter === 'ALL'
              ? 'Operasional'
              : `Status ${selectedStatusFilter}`}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('ORDERS')}
          className="text-xs font-extrabold shrink-0 cursor-pointer hover:underline"
          style={{ color: PND_DASH.pinkDark }}
        >
          Lihat semua →
        </button>
      </div>

      {/* BENTO GRID */}
      <section className="w-full grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('ORDERS')}
          className="text-left rounded-[22px] p-4 sm:p-5 flex flex-col justify-between gap-4 cursor-pointer transition hover:opacity-98"
          style={{ backgroundColor: PND_DASH.navyCard }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center text-xs"
              aria-hidden="true"
            >
              💵
            </span>
            <span
              className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
              style={{
                backgroundColor: PND_DASH.white,
                color: PND_DASH.navy,
              }}
            >
              {selectedStatusFilter === 'ALL'
                ? 'Penjualan'
                : selectedStatusFilter}
            </span>
          </div>

          <div>
            <div
              className="text-base font-extrabold"
              style={{ color: PND_DASH.white }}
            >
              {selectedStatusFilter === 'ALL'
                ? 'Total Order'
                : `Order ${selectedStatusFilter}`}
            </div>
            <div
              className="text-xs mt-0.5"
              style={{ color: PND_DASH.navySoft }}
            >
              {metrics.totalOrders} order
              {metrics.cancelledCount > 0
                ? ` • ${metrics.cancelledCount} CANCEL`
                : ''}
            </div>
            <div
              className="text-xl sm:text-2xl font-extrabold mt-2.5 tabular-nums"
              style={{ color: PND_DASH.pinkBright }}
            >
              {formatRupiah(metrics.totalRevenue)}
            </div>
          </div>
        </button>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab(isAdmin ? 'ADMIN' : 'ORDERS')}
            className="text-left rounded-[22px] p-4 flex flex-col justify-between gap-2.5 cursor-pointer transition hover:opacity-98"
            style={{ backgroundColor: PND_DASH.pink }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center text-xs"
                aria-hidden="true"
              >
                {isAdmin ? '📈' : '🚚'}
              </span>
              <span
                className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
                style={{
                  backgroundColor: PND_DASH.white,
                  color: PND_DASH.navy,
                }}
              >
                {isAdmin ? 'Internal Profit' : 'Fulfillment'}
              </span>
            </div>

            {isAdmin ? (
              <div>
                <div
                  className="text-lg sm:text-xl font-extrabold tabular-nums"
                  style={{ color: PND_DASH.white }}
                >
                  {formatRupiah(metrics.totalProfit)}
                </div>
                <div
                  className="text-[11px] mt-0.5 tabular-nums"
                  style={{ color: PND_DASH.pinkSoft }}
                >
                  HPP: {formatRupiah(metrics.totalHpp)} • Siap:{' '}
                  {metrics.readyForProductionCount}
                </div>
              </div>
            ) : (
              <div>
                <div
                  className="text-sm sm:text-base font-extrabold tabular-nums"
                  style={{ color: PND_DASH.white }}
                >
                  Pickup {metrics.pickupCount} • Kirim{' '}
                  {metrics.deliveryCount}
                </div>
                <div
                  className="text-[11px] mt-0.5"
                  style={{ color: PND_DASH.pinkSoft }}
                >
                  Siap produksi: {metrics.readyForProductionCount} order
                </div>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab(isAdmin ? 'ADMIN' : 'ORDERS')}
            className="text-left rounded-[22px] p-4 border flex items-center justify-between gap-3 cursor-pointer transition hover:opacity-98"
            style={{
              backgroundColor: PND_DASH.white,
              borderColor: PND_DASH.border,
            }}
          >
            <div className="min-w-0">
              <div
                className="text-xs font-extrabold"
                style={{ color: PND_DASH.navy }}
              >
                Kebutuhan Stok
              </div>
              <div
                className="text-[11px] mt-0.5 truncate"
                style={{ color: PND_DASH.navyMuted }}
              >
                {metrics.shortageCount > 0
                  ? `${metrics.shortageCount} item kurang (${metrics.totalShortagePcs} pcs)`
                  : 'Stok bahan aman'}
              </div>
            </div>
            <span
              className="text-xs font-extrabold px-3 py-1 rounded-full shrink-0"
              style={{
                backgroundColor:
                  metrics.shortageCount > 0
                    ? PND_DASH.pinkSoft
                    : PND_DASH.successBg,
                color:
                  metrics.shortageCount > 0
                    ? PND_DASH.pinkDark
                    : PND_DASH.successText,
              }}
            >
              {metrics.shortageCount > 0 ? 'Cek Stok' : 'Aman'}
            </span>
          </button>
        </div>
      </section>

      {/* DAFTAR ORDER TERBARU */}
      <section className="w-full flex flex-col gap-2.5 pt-1">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3
            className="text-sm font-extrabold"
            style={{ color: PND_DASH.navy }}
          >
            Order Terbaru ({filteredEntries.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigateTab('ORDERS')}
            className="text-xs font-extrabold cursor-pointer hover:underline"
            style={{ color: PND_DASH.pinkDark }}
          >
            Kelola semua →
          </button>
        </div>

        {filteredEntries.length === 0 ? (
          <div
            className="rounded-[22px] p-6 border text-center flex flex-col items-center gap-1"
            style={{
              backgroundColor: PND_DASH.white,
              borderColor: PND_DASH.border,
            }}
          >
            <div
              className="text-sm font-extrabold"
              style={{ color: PND_DASH.navy }}
            >
              Belum Ada Order
            </div>
            <p className="text-xs" style={{ color: PND_DASH.navyMuted }}>
              Tekan tombol + Order untuk membuat transaksi baru.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filteredEntries
              .slice(0, 6)
              .map(
                ({
                  order,
                  normalizedStatus,
                  progressLabel,
                  mockupUri,
                  creatorAccount,
                }) => {
                  const badge = getStatusBadgeStyle(normalizedStatus);
                  const nextSt = getNextStatus(normalizedStatus);
                  const totalQty = (order.items ?? []).reduce(
                    (sum, it) => sum + (Number(it.qty) || 0),
                    0
                  );

                  return (
                    <article
                      key={order.id}
                      className="rounded-[20px] p-4 border flex flex-col justify-between gap-3 transition hover:shadow-xs"
                      style={{
                        backgroundColor: PND_DASH.white,
                        borderColor: PND_DASH.border,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectOrder?.(order)}
                        className="text-left flex flex-col gap-2 cursor-pointer w-full"
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span
                            className="text-xs font-extrabold"
                            style={{ color: PND_DASH.pinkDark }}
                          >
                            #{order.id}
                          </span>
                          <span
                            className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: badge.bg,
                              color: badge.text,
                            }}
                          >
                            {normalizedStatus}
                          </span>
                        </div>

                        <div className="w-full min-w-0">
                          <div
                            className="text-sm font-extrabold truncate"
                            style={{ color: PND_DASH.navy }}
                          >
                            {order.customerName || 'Konsumen Umum'}
                          </div>
                          <div
                            className="text-xs truncate mt-0.5 tabular-nums"
                            style={{ color: PND_DASH.navyMuted }}
                          >
                            {totalQty} pcs •{' '}
                            {formatRupiah(order.totalSellPrice)} • Oleh{' '}
                            {creatorAccount}
                          </div>
                        </div>
                      </button>

                      {/* PROGRESS ORDER & MOCKUP KONSUMEN */}
                      <div
                        className="rounded-2xl p-2.5 border flex items-center justify-between gap-2.5"
                        style={{
                          backgroundColor: PND_DASH.canvas,
                          borderColor: PND_DASH.border,
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {mockupUri ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewMockup({
                                  orderId: order.id,
                                  customerName:
                                    order.customerName || 'Konsumen Umum',
                                  progressLabel,
                                  uri: mockupUri,
                                })
                              }
                              title="Klik untuk perbesar mockup konsumen"
                              className="w-11 h-11 rounded-xl overflow-hidden border shrink-0 cursor-pointer bg-white"
                              style={{ borderColor: PND_DASH.border }}
                            >
                              <img
                                src={mockupUri}
                                alt={`Mockup ${order.id}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div
                              className="w-11 h-11 rounded-xl border flex items-center justify-center text-[10px] font-bold shrink-0 text-center px-1"
                              style={{
                                backgroundColor: PND_DASH.white,
                                borderColor: PND_DASH.border,
                                color: PND_DASH.navyMuted,
                              }}
                            >
                              No Mockup
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div
                              className="text-[10px] font-bold uppercase tracking-wide"
                              style={{ color: PND_DASH.navyMuted }}
                            >
                              Status Progress
                            </div>
                            <div
                              className="text-xs font-extrabold truncate"
                              style={{ color: PND_DASH.navy }}
                            >
                              {progressLabel}
                            </div>
                            <div
                              className="text-[11px] truncate"
                              style={{
                                color: mockupUri
                                  ? PND_DASH.pinkDark
                                  : PND_DASH.navyMuted,
                              }}
                            >
                              {mockupUri
                                ? 'Mockup konsumen tersedia (klik gambar)'
                                : 'Belum ada mockup konsumen'}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">
                        {nextSt && onUpdateOrderStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSetOrderStatus(order.id, nextSt)
                            }
                            className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold text-white cursor-pointer transition hover:opacity-95"
                            style={{ backgroundColor: PND_DASH.navy }}
                          >
                            Tandai {nextSt}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onNavigateTab('PROGRESS')}
                          className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition hover:opacity-90"
                          style={{
                            backgroundColor: PND_DASH.canvas,
                            borderColor: PND_DASH.border,
                            color: PND_DASH.navy,
                          }}
                        >
                          Progress
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(order)}
                          className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer transition hover:opacity-90"
                          style={{
                            backgroundColor: PND_DASH.pinkSoft,
                            color: PND_DASH.pinkDark,
                          }}
                        >
                          Kirim WA
                        </button>
                      </div>
                    </article>
                  );
                }
              )}
          </div>
        )}
      </section>

      {/* MODAL PREVIEW MOCKUP KONSUMEN */}
      {previewMockup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Mockup order ${previewMockup.orderId}`}
          onClick={() => setPreviewMockup(null)}
          className="fixed inset-0 z-50 bg-black/70 p-4 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3 shadow-xl"
            style={{
              backgroundColor: PND_DASH.white,
              borderColor: PND_DASH.border,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="text-xs font-extrabold"
                  style={{ color: PND_DASH.pinkDark }}
                >
                  #{previewMockup.orderId} • {previewMockup.customerName}
                </div>
                <div
                  className="text-xs font-bold truncate"
                  style={{ color: PND_DASH.navy }}
                >
                  Progress: {previewMockup.progressLabel}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPreviewMockup(null)}
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer shrink-0"
                style={{
                  backgroundColor: PND_DASH.canvas,
                  borderColor: PND_DASH.border,
                  color: PND_DASH.navy,
                }}
              >
                Tutup ✕
              </button>
            </div>

            <div
              className="w-full max-h-[65vh] rounded-2xl overflow-hidden border flex items-center justify-center"
              style={{
                backgroundColor: PND_DASH.canvas,
                borderColor: PND_DASH.border,
              }}
            >
              <img
                src={previewMockup.uri}
                alt={`Mockup konsumen ${previewMockup.orderId}`}
                className="max-h-[64vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
