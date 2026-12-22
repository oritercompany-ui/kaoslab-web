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
  UploadedAssetProof,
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

export type DtfProductionStageId =
  | 'ORDER_MASUK'
  | 'ANTRIAN_DESAIN'
  | 'ACC_DESAIN'
  | 'ANTRIAN_PRINT'
  | 'PRINTING_POWDERING'
  | 'CUTTING_FILM'
  | 'PERSIAPAN_BAHAN'
  | 'HEAT_PRESS'
  | 'PEELING_FINISHING'
  | 'QUALITY_CONTROL'
  | 'PACKING_PELUNASAN'
  | 'SIAP_KIRIM_AMBIL'
  | 'SELESAI';

interface DtfStageMeta {
  id: DtfProductionStageId;
  stepNumber: number;
  phaseTitle: string;
  label: string;
  progress: number;
}

const DTF_STAGES: readonly DtfStageMeta[] = [
  {
    id: 'ORDER_MASUK',
    stepNumber: 1,
    phaseTitle: '1. Pra-Produksi',
    label: 'Order Masuk / Menunggu Pembayaran',
    progress: 8,
  },
  {
    id: 'ANTRIAN_DESAIN',
    stepNumber: 2,
    phaseTitle: '1. Pra-Produksi',
    label: 'Antrean Desain & Layouting',
    progress: 16,
  },
  {
    id: 'ACC_DESAIN',
    stepNumber: 3,
    phaseTitle: '1. Pra-Produksi',
    label: 'ACC Desain / Revisi',
    progress: 25,
  },
  {
    id: 'ANTRIAN_PRINT',
    stepNumber: 4,
    phaseTitle: '2. Cetak DTF',
    label: 'Antrean Print',
    progress: 33,
  },
  {
    id: 'PRINTING_POWDERING',
    stepNumber: 5,
    phaseTitle: '2. Cetak DTF',
    label: 'Proses Printing & Powdering',
    progress: 42,
  },
  {
    id: 'CUTTING_FILM',
    stepNumber: 6,
    phaseTitle: '2. Cetak DTF',
    label: 'Cutting Film',
    progress: 50,
  },
  {
    id: 'PERSIAPAN_BAHAN',
    stepNumber: 7,
    phaseTitle: '3. Pengepresan',
    label: 'Persiapan Bahan / Kaos',
    progress: 58,
  },
  {
    id: 'HEAT_PRESS',
    stepNumber: 8,
    phaseTitle: '3. Pengepresan',
    label: 'Proses Heat Press',
    progress: 67,
  },
  {
    id: 'PEELING_FINISHING',
    stepNumber: 9,
    phaseTitle: '3. Pengepresan',
    label: 'Peeling & Finishing (Post-Press)',
    progress: 75,
  },
  {
    id: 'QUALITY_CONTROL',
    stepNumber: 10,
    phaseTitle: '4. Pasca-Produksi',
    label: 'Quality Control (QC)',
    progress: 83,
  },
  {
    id: 'PACKING_PELUNASAN',
    stepNumber: 11,
    phaseTitle: '4. Pasca-Produksi',
    label: 'Packing & Pelunasan',
    progress: 92,
  },
  {
    id: 'SIAP_KIRIM_AMBIL',
    stepNumber: 12,
    phaseTitle: '4. Pasca-Produksi',
    label: 'Siap Diambil / Dikirim',
    progress: 96,
  },
  {
    id: 'SELESAI',
    stepNumber: 13,
    phaseTitle: '4. Pasca-Produksi',
    label: 'Selesai',
    progress: 100,
  },
];

const STAGE_STORAGE_KEY = '@kaoslab_order_production_stages_v1';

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

type MockupAssetLike = Partial<UploadedAssetProof> & {
  url?: string;
  dataUrl?: string;
  previewUrl?: string;
  imageUrl?: string;
  base64?: string;
};

type OrderWithExtrasLike = OrderRecord & {
  isDraft?: boolean;
  productionStage?: string;
  productionProgress?: string;
  progressStage?: string;
  progressStatus?: string;
  progress?: string;
  mockup?: UploadedAssetProof | string | MockupAssetLike | null;
  mockupUrl?: string;
  mockupImage?: string;
  mockupUri?: string;
  mockupDataUrl?: string;
  customerMockup?: UploadedAssetProof | string | MockupAssetLike | null;
  designMockup?: UploadedAssetProof | string | MockupAssetLike | null;
  attachments?: Array<MockupAssetLike & { type?: string; kind?: string }>;
  mockups?: Array<string | MockupAssetLike>;
};

interface MockupPreviewModalState {
  orderId: string;
  customerName: string;
  mockupName: string;
  stageText: string;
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

function readPersistedStageMap(): Record<string, DtfProductionStageId> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STAGE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed as Record<string, DtfProductionStageId>;
        }
      }
    }
  } catch {
    // Abaikan error storage
  }
  return {};
}

function getStageMetaById(stageId?: string): DtfStageMeta | null {
  if (!stageId) return null;
  return DTF_STAGES.find((s) => s.id === stageId) ?? null;
}

function inferDefaultStage(
  _order: OrderRecord,
  normalizedStatus: AllowedOrderStatus
): DtfStageMeta {
  if (normalizedStatus === 'SUKSES') {
    return DTF_STAGES[DTF_STAGES.length - 1];
  }
  if (normalizedStatus === 'DRAFT') {
    return DTF_STAGES[0];
  }
  return DTF_STAGES[1];
}

function resolveOrderStageMeta(
  order: OrderRecord,
  normalizedStatus: AllowedOrderStatus,
  persistedStages: Record<string, DtfProductionStageId>
): DtfStageMeta {
  const ext = order as OrderWithExtrasLike;
  const fromRecord = getStageMetaById(ext.productionStage);
  if (fromRecord) return fromRecord;

  const fromStorage = getStageMetaById(persistedStages[order.id]);
  if (fromStorage) return fromStorage;

  const inferred = inferDefaultStage(order, normalizedStatus);
  const customLabel =
    ext.productionProgress ||
    ext.progressStage ||
    ext.progressStatus ||
    ext.progress;

  if (typeof customLabel === 'string' && customLabel.trim().length > 0) {
    return {
      ...inferred,
      label: customLabel.trim(),
    };
  }

  return inferred;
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
      trimmed.startsWith('file://') ||
      trimmed.startsWith('/')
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
      extractMockupUriFromValue(obj.imageUrl) ||
      extractMockupUriFromValue(obj.previewUrl) ||
      extractMockupUriFromValue(obj.dataUrl) ||
      (typeof obj.base64 === 'string' && obj.base64.trim().length > 0
        ? obj.base64.startsWith('data:image/')
          ? obj.base64.trim()
          : `data:image/png;base64,${obj.base64.trim()}`
        : '')
    );
  }
  return '';
}

function extractMockupNameFromValue(val: unknown, fallbackUri: string): string {
  if (val && typeof val === 'object') {
    const obj = val as MockupAssetLike;
    if (typeof obj.name === 'string' && obj.name.trim().length > 0) {
      return obj.name.trim();
    }
  }
  if (fallbackUri && !fallbackUri.startsWith('data:')) {
    const clean = fallbackUri.split('?')[0];
    const last = clean.split('/').pop();
    if (last && last.trim().length > 0) return last.trim();
  }
  return 'Mockup Konsumen';
}

function getOrderMockupInfo(order: OrderRecord): {
  uri: string;
  name: string;
} {
  const ext = order as OrderWithExtrasLike;
  const candidates: unknown[] = [
    ext.mockup,
    ext.customerMockup,
    ext.designMockup,
    ext.mockupUri,
    ext.mockupUrl,
    ext.mockupImage,
    ext.mockupDataUrl,
  ];

  for (const cand of candidates) {
    const uri = extractMockupUriFromValue(cand);
    if (uri) {
      return {
        uri,
        name: extractMockupNameFromValue(cand, uri),
      };
    }
  }

  if (Array.isArray(ext.mockups)) {
    for (const m of ext.mockups) {
      const uri = extractMockupUriFromValue(m);
      if (uri) {
        return {
          uri,
          name: extractMockupNameFromValue(m, uri),
        };
      }
    }
  }

  if (Array.isArray(ext.attachments)) {
    for (const att of ext.attachments) {
      const uri = extractMockupUriFromValue(att);
      if (uri) {
        return {
          uri,
          name: extractMockupNameFromValue(att, uri),
        };
      }
    }
  }

  for (const item of order.items ?? []) {
    const itemMap = item as unknown as Record<string, unknown>;
    const itemCandidates: unknown[] = [
      itemMap.mockup,
      itemMap.customerMockup,
      itemMap.designMockup,
      itemMap.mockupUri,
      itemMap.mockupUrl,
      itemMap.mockupImage,
    ];
    for (const ic of itemCandidates) {
      const uri = extractMockupUriFromValue(ic);
      if (uri) {
        return {
          uri,
          name: extractMockupNameFromValue(ic, uri),
        };
      }
    }
  }

  return { uri: '', name: '' };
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
  const [persistedStages, setPersistedStages] = useState<
    Record<string, DtfProductionStageId>
  >(() => readPersistedStageMap());
  const [previewMockup, setPreviewMockup] =
    useState<MockupPreviewModalState | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const syncStageStorage = () => {
      setPersistedStages(readPersistedStageMap());
    };
    window.addEventListener('storage', syncStageStorage);
    window.addEventListener('focus', syncStageStorage);
    return () => {
      window.removeEventListener('storage', syncStageStorage);
      window.removeEventListener('focus', syncStageStorage);
    };
  }, []);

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
        const stageMeta = resolveOrderStageMeta(
          ord,
          normalizedStatus,
          persistedStages
        );
        const mockupInfo = getOrderMockupInfo(ord);
        return {
          order: ord,
          normalizedStatus,
          stageMeta,
          mockupUri: mockupInfo.uri,
          mockupName: mockupInfo.name,
          creatorAccount: getOrderCreator(ord, operatorName),
        };
      }),
    [safeOrders, operatorName, persistedStages]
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

      {/* DAFTAR ORDER TERBARU + 13 TAHAP PROGRESS DTF + MOCKUP KONSUMEN */}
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
            onClick={() => onNavigateTab('PROGRESS')}
            className="text-xs font-extrabold cursor-pointer hover:underline"
            style={{ color: PND_DASH.pinkDark }}
          >
            Kelola 13 Tahap →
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredEntries
              .slice(0, 6)
              .map(
                ({
                  order,
                  normalizedStatus,
                  stageMeta,
                  mockupUri,
                  mockupName,
                  creatorAccount,
                }) => {
                  const badge = getStatusBadgeStyle(normalizedStatus);
                  const nextSt = getNextStatus(normalizedStatus);
                  const totalQty = (order.items ?? []).reduce(
                    (sum, it) => sum + (Number(it.qty) || 0),
                    0
                  );
                  const stageBadgeText = `${stageMeta.stepNumber}/13 • ${stageMeta.label}`;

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
                        className="text-left flex flex-col gap-1.5 cursor-pointer w-full"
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

                      {/* BLOK STATUS PROGRESS ORDERAN (13 TAHAP DTF) */}
                      <div
                        className="rounded-2xl p-2.5 border flex flex-col gap-1.5"
                        style={{
                          backgroundColor: PND_DASH.canvas,
                          borderColor: PND_DASH.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[10px] font-extrabold uppercase tracking-wide"
                            style={{ color: PND_DASH.navyMuted }}
                          >
                            {stageMeta.phaseTitle}
                          </span>
                          <span
                            className="text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: PND_DASH.pinkSoft,
                              color: PND_DASH.pinkDark,
                            }}
                          >
                            {stageMeta.stepNumber}/13 • {stageMeta.progress}%
                          </span>
                        </div>

                        <div
                          className="text-xs font-extrabold"
                          style={{ color: PND_DASH.navy }}
                        >
                          {stageMeta.label}
                        </div>

                        <div
                          className="w-full h-1.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: PND_DASH.navySoft }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${
                                normalizedStatus === 'CANCEL'
                                  ? 0
                                  : stageMeta.progress
                              }%`,
                              backgroundColor:
                                normalizedStatus === 'CANCEL'
                                  ? PND_DASH.dangerText
                                  : normalizedStatus === 'SUKSES'
                                    ? PND_DASH.successText
                                    : PND_DASH.pink,
                            }}
                          />
                        </div>
                      </div>

                      {/* BLOK MOCKUP YANG DIKIRIM KONSUMEN (order.mockup) */}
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
                                  mockupName,
                                  stageText: stageBadgeText,
                                  uri: mockupUri,
                                })
                              }
                              title="Klik untuk perbesar mockup konsumen"
                              className="w-12 h-12 rounded-xl overflow-hidden border shrink-0 cursor-pointer bg-white"
                              style={{ borderColor: PND_DASH.border }}
                            >
                              <img
                                src={mockupUri}
                                alt={mockupName}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : (
                            <div
                              className="w-12 h-12 rounded-xl border flex items-center justify-center text-[10px] font-extrabold shrink-0 text-center px-1"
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
                              className="text-[10px] font-extrabold uppercase tracking-wide"
                              style={{ color: PND_DASH.navyMuted }}
                            >
                              Mockup Konsumen
                            </div>
                            <div
                              className="text-xs font-bold truncate"
                              style={{
                                color: mockupUri
                                  ? PND_DASH.navy
                                  : PND_DASH.navyMuted,
                              }}
                            >
                              {mockupUri
                                ? mockupName
                                : 'Belum ada mockup dikirim'}
                            </div>
                          </div>
                        </div>

                        {mockupUri && (
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewMockup({
                                orderId: order.id,
                                customerName:
                                  order.customerName || 'Konsumen Umum',
                                mockupName,
                                stageText: stageBadgeText,
                                uri: mockupUri,
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border shrink-0 cursor-pointer"
                            style={{
                              backgroundColor: PND_DASH.white,
                              borderColor: PND_DASH.border,
                              color: PND_DASH.pinkDark,
                            }}
                          >
                            Lihat Mockup
                          </button>
                        )}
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
                  {previewMockup.mockupName} • {previewMockup.stageText}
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
                alt={previewMockup.mockupName}
                className="max-h-[64vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
