import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  normalizeCustomerWhatsAppNumber,
  sendOrderToCustomerWhatsApp,
} from '../orderExport';
import type {
  DtfPriceItem,
  DtfSideItem,
  DtfSizeCode,
  OrderItem,
  OrderPaymentCard,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PriceMode,
  PricingConfig,
  Product,
  ShirtOrderBlock,
  SizeCode,
  SizeQuantityForm,
  SleeveType,
  StockItem,
  UploadedAssetProof,
  Vendor,
} from '../../types';
import heroSlide1 from '../assets/Hero-slide1.jpeg';
import heroSlide2 from '../assets/Hero-slide2.jpeg';
import heroSlide3 from '../assets/Hero-slide3.jpeg';
import brandLogoImg from '../assets/kaoslab.png';

export type StaffLoginRole = 'STAFF' | 'OWNER';
export type OrderScreenMode = 'CREATE' | 'LIST';

export interface HomePageScreenProps {
  products: Product[];
  dtfPrices: DtfPriceItem[];
  vendors: Vendor[];
  pricingConfig: PricingConfig;
  stocks?: StockItem[];
  onChangeStocks?: React.Dispatch<React.SetStateAction<StockItem[]>>;
  orders?: OrderRecord[];
  initialMode?: OrderScreenMode;
  editingOrder?: OrderRecord | null;
  onClearEditingOrder?: () => void;
  onNavigateToList?: () => void;
  isAdmin?: boolean;
  operatorName: string;
  whatsappAdminNumber: string;
  instagramHandle?: string;
  onOrderCreated: (order: OrderRecord) => void;
  onUpdateOrder?: (order: OrderRecord) => void;
  onDeleteOrder?: (orderId: string) => void;
  onActiveDraftChange?: (items: OrderItem[]) => void;
  brandName?: string;
  onOpenStaffLogin?: (role: StaffLoginRole) => void;
}

interface HeroSlideItem {
  id: string;
  title: string;
  imageUrl?: string;
}

const HERO_SLIDES: readonly HeroSlideItem[] = [
  {
    id: 'slide-1',
    title: 'Banner Kaos Polos & Sablon DTF KaosLab 1',
    imageUrl: heroSlide1,
  },
  {
    id: 'slide-2',
    title: 'Banner Kaos Polos & Sablon DTF KaosLab 2',
    imageUrl: heroSlide2,
  },
  {
    id: 'slide-3',
    title: 'Banner Kaos Polos & Sablon DTF KaosLab 3',
    imageUrl: heroSlide3,
  },
];

const ALL_SIZES: readonly SizeCode[] = [
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
  '4XL',
  '5XL',
  '6XL',
];

const DTF_SIZE_CODES: readonly DtfSizeCode[] = [
  'LOGO',
  'A5',
  'A4',
  'A3',
  'A2',
  'CUSTOM',
];

const SLEEVE_OPTIONS: readonly SleeveType[] = ['Pendek', 'Panjang', 'CUSTOM'];

const QUICK_POSITIONS = [
  'Dada Kiri',
  'Dada Kanan',
  'Depan Penuh',
  'Punggung Atas',
  'Punggung Penuh',
  'Lengan',
];

const WEEKDAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const PALETTE = {
  white: '#FFFFFF',
  surface: '#F8FAFC',
  ink: '#0F172A',
  muted: '#5B677B',
  border: '#CBD5E1',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  navy: '#0F1E3A',
  navyMid: '#1E3A8A',
  navySoft: '#EEF2F8',
  navyBorder: '#C3CFE2',
  rose: '#E11D48',
  roseSoft: '#FFF1F2',
};

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function toIsoDateOnly(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultDeadlineIso(): string {
  const next = new Date();
  next.setDate(next.getDate() + 5);
  return toIsoDateOnly(next);
}

function toDtfSizeCode(
  code?: string,
  fallback: DtfSizeCode = '' as DtfSizeCode
): DtfSizeCode {
  if (code && (DTF_SIZE_CODES as readonly string[]).includes(code)) {
    return code as DtfSizeCode;
  }
  return fallback;
}

function toSleeveType(
  sleeve?: string,
  fallback: SleeveType = '' as SleeveType
): SleeveType {
  if (sleeve === 'Pendek' || sleeve === 'Panjang' || sleeve === 'CUSTOM') {
    return sleeve;
  }
  return fallback;
}

function normalizeStatusValue(raw?: unknown, isDraft?: boolean): OrderStatus {
  if (Boolean(isDraft)) return 'DRAFT';
  const upper = String(raw ?? '')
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

function formatSizeBreakdown(sizeQuantities?: SizeQuantityForm): string {
  if (!sizeQuantities) return '-';
  const parts = ALL_SIZES.map((sz) => {
    const q = Math.max(0, Math.floor(Number(sizeQuantities[sz] ?? 0)));
    return q > 0 ? `${sz}: ${q}` : null;
  }).filter((item): item is string => Boolean(item));
  return parts.length > 0 ? parts.join(', ') : '-';
}

function getStockQtyForItem(
  item: StockItem,
  size?: SizeCode,
  sleeve?: SleeveType
): number {
  const anyItem = item as unknown as Record<string, unknown>;

  if (
    size &&
    anyItem.sizeQuantities &&
    typeof anyItem.sizeQuantities === 'object'
  ) {
    const sq = anyItem.sizeQuantities as Record<string, unknown>;
    const v = Number(sq[size]);
    return Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  }

  if (size && anyItem.sizes && typeof anyItem.sizes === 'object') {
    const szMap = anyItem.sizes as Record<string, unknown>;
    const entry = szMap[size];
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      return Math.max(0, Math.floor(entry));
    }
    if (entry && typeof entry === 'object') {
      const eObj = entry as Record<string, unknown>;
      const q = Number(eObj.qty ?? eObj.stock ?? eObj.quantity ?? 0);
      return Number.isFinite(q) ? Math.max(0, Math.floor(q)) : 0;
    }
    return 0;
  }

  const rawItemSize = String(
    anyItem.size ?? anyItem.sizeCode ?? anyItem.size_code ?? ''
  )
    .trim()
    .toUpperCase();

  if (size && rawItemSize) {
    if (rawItemSize !== size) return 0;
    const q = Number(
      anyItem.quantity ?? anyItem.qty ?? anyItem.stock ?? anyItem.qtyOnHand ?? 0
    );
    return Number.isFinite(q) ? Math.max(0, Math.floor(q)) : 0;
  }

  if (
    sleeve &&
    typeof anyItem.sleeve === 'string' &&
    anyItem.sleeve &&
    anyItem.sleeve !== sleeve
  ) {
    return 0;
  }

  const fallbackQty = Number(
    anyItem.quantity ?? anyItem.qty ?? anyItem.stock ?? anyItem.totalQty ?? 0
  );
  return Number.isFinite(fallbackQty) ? Math.max(0, Math.floor(fallbackQty)) : 0;
}

function getStockTotalQty(item: StockItem): number {
  const anyItem = item as unknown as Record<string, unknown>;
  if (anyItem.sizeQuantities && typeof anyItem.sizeQuantities === 'object') {
    const sq = anyItem.sizeQuantities as Record<string, unknown>;
    const sumFromSizes = ALL_SIZES.reduce((acc, sz) => {
      const v = Number(sq[sz] ?? 0);
      return acc + (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    }, 0);
    if (sumFromSizes > 0) return sumFromSizes;
  }
  const fallbackQty = Number(
    anyItem.qty ?? anyItem.stock ?? anyItem.quantity ?? anyItem.totalQty ?? 0
  );
  return Number.isFinite(fallbackQty) ? Math.max(0, Math.floor(fallbackQty)) : 0;
}

function getStockProductLabel(item: StockItem): string {
  const anyItem = item as unknown as Record<string, unknown>;
  return String(
    anyItem.productName ??
      anyItem.name ??
      anyItem.fabric ??
      anyItem.title ??
      ''
  ).trim();
}

function getStockColorLabel(item: StockItem): string {
  const anyItem = item as unknown as Record<string, unknown>;
  return String(anyItem.color ?? anyItem.warna ?? '').trim();
}

function buildOrderWhatsAppMessage(params: {
  order: OrderRecord;
  brandName: string;
  operatorName: string;
  instagramHandle: string;
}): string {
  const { order, brandName, operatorName, instagramHandle } = params;
  const totalQty =
    order.shirtBlocks?.reduce((sum, blk) => {
      const q = ALL_SIZES.reduce(
        (acc, sz) =>
          acc + Math.max(0, Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))),
        0
      );
      return sum + q;
    }, 0) ||
    order.items?.reduce((sum, it) => sum + Math.max(0, Number(it.qty || 0)), 0) ||
    0;

  const lines: string[] = [
    `*REKAP ORDER ${brandName.toUpperCase()}*`,
    `ID Order: *${order.id}*`,
    `Status: *${order.status}* | Tanggal: ${order.orderDate}`,
    `Operator: ${operatorName}`,
    '',
    '*1. DATA KONSUMEN*',
    `• Nama: ${order.customerName || '-'}`,
    `• No. WA: ${order.customerPhone || '-'}`,
    `• Catatan: ${order.notes || '-'}`,
    '',
    '*2. RINCIAN KAOS & SABLON DTF*',
  ];

  const blocks = order.shirtBlocks ?? [];
  blocks.forEach((blk, idx) => {
    const blkQty = ALL_SIZES.reduce(
      (acc, sz) =>
        acc + Math.max(0, Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))),
      0
    );
    const sleeveLabel = blk.sleeve || '-';
    const sleeveText =
      blk.sleeve === 'CUSTOM' && blk.customSleeveName
        ? `Custom (${blk.customSleeveName})`
        : sleeveLabel;

    lines.push(
      `Model #${idx + 1}: *${blk.productName || '-'}* (${blk.color || '-'}, Lengan ${sleeveText}) - *${blkQty} pcs*`
    );
    lines.push(`  Ukuran: ${formatSizeBreakdown(blk.sizeQuantities)}`);

    if (Array.isArray(blk.dtfSides) && blk.dtfSides.length > 0) {
      const dtfText = blk.dtfSides
        .map((side, sIdx) => {
          const posLabel = side.position || '-';
          const codeLabel = side.dtfCode || side.printSizeLabel || '-';
          return `${sIdx + 1}. ${posLabel} [${codeLabel}]`;
        })
        .join('; ');
      lines.push(`  Sisi DTF: ${dtfText}`);
    }
  });

  const deadline = order.payment?.deadlineDate || '-';
  const method = order.payment?.method || '-';

  lines.push(
    '',
    '*3. MOCKUP & JADWAL*',
    `• Mockup: ${
      order.mockup?.name
        ? order.mockup.name
        : order.mockup?.uri
          ? 'Terlampir'
          : 'Belum diupload'
    }`,
    `• Total Qty: *${totalQty} pcs*`,
    `• Metode Bayar: ${method}`,
    `• Deadline: *${deadline}*`,
    `• Catatan Tambahan: ${order.payment?.paymentNotes || '-'}`
  );

  if (instagramHandle) {
    lines.push('', `Instagram: @${instagramHandle.replace(/^@/, '')}`);
  }

  return lines.join('\n');
}

function createEmptyDtfSide(): DtfSideItem {
  return {
    id: uid('SIDE'),
    position: '',
    printSizeLabel: '',
    dtfCode: '' as DtfSizeCode,
    sideNotes: '',
    unitPrice: 0,
    customPrice: 0,
  };
}

function createShirtBlock(): ShirtOrderBlock {
  const emptySizeQty: SizeQuantityForm = ALL_SIZES.reduce((acc, sz) => {
    acc[sz] = 0;
    return acc;
  }, {} as SizeQuantityForm);

  return {
    id: uid('BLK'),
    productId: '',
    productName: '',
    fabric: '',
    gramasi: '',
    sleeve: '' as SleeveType,
    customSleeveName: '',
    color: '',
    sizeQuantities: emptySizeQty,
    dtfSides: [createEmptyDtfSide()],
    blockNotes: '',
    customShirtPrice: undefined,
    subtotal: 0,
  };
}

function computeBlockMetrics(params: {
  block: ShirtOrderBlock;
  products: Product[];
  dtfPrices: DtfPriceItem[];
  pricingConfig: PricingConfig;
  totalOrderQtyHint?: number;
}): {
  totalQty: number;
  shirtSubtotal: number;
  dtfSubtotal: number;
  surchargeSubtotal: number;
  subtotal: number;
  unitPricePerPc: number;
  priceMode: PriceMode;
  dtfUnitPrice: number;
} {
  const { block, products, dtfPrices, pricingConfig, totalOrderQtyHint } =
    params;

  const totalQty = ALL_SIZES.reduce((sum, sz) => {
    const val = Number(block.sizeQuantities?.[sz] ?? 0);
    return sum + (Number.isFinite(val) && val > 0 ? Math.floor(val) : 0);
  }, 0);

  const effectiveQtyForMode = Math.max(totalQty, totalOrderQtyHint ?? 0);
  const wholesaleMin = Math.max(1, Number(pricingConfig.wholesaleMinQty) || 12);
  const priceMode: PriceMode =
    effectiveQtyForMode >= wholesaleMin ? 'GROSIR' : 'RETAIL';

  const matchedProduct = products.find(
    (p) =>
      (block.productId && p.id === block.productId) ||
      (block.productName &&
        p.name.trim().toLowerCase() === block.productName.trim().toLowerCase())
  );

  const catalogShirtBase =
    priceMode === 'GROSIR'
      ? Number(
          matchedProduct?.wholesalePrice ?? matchedProduct?.retailPrice ?? 45000
        )
      : Number(matchedProduct?.retailPrice ?? 55000);

  const hasCustomShirt =
    typeof block.customShirtPrice === 'number' &&
    Number.isFinite(block.customShirtPrice) &&
    block.customShirtPrice > 0;
  const shirtBase = hasCustomShirt
    ? Number(block.customShirtPrice)
    : catalogShirtBase;

  let surchargeSubtotal = 0;
  for (const sz of ALL_SIZES) {
    const q = Number(block.sizeQuantities?.[sz] ?? 0);
    if (q <= 0) continue;
    const perSizeSurcharge = Number(
      matchedProduct?.sizeSurcharges?.[sz] ??
        pricingConfig.sizeSurcharges?.[sz] ??
        0
    );
    surchargeSubtotal += Math.max(0, perSizeSurcharge) * q;
  }

  const shirtSubtotal = shirtBase * totalQty + surchargeSubtotal;

  const sides = Array.isArray(block.dtfSides) ? block.dtfSides : [];
  let perPcDtf = 0;
  for (const side of sides) {
    const hasCustomSidePrice =
      typeof side.customPrice === 'number' &&
      Number.isFinite(side.customPrice) &&
      side.customPrice > 0;
    if (hasCustomSidePrice) {
      perPcDtf += Number(side.customPrice);
      continue;
    }
    if (typeof side.unitPrice === 'number' && side.unitPrice >= 0) {
      perPcDtf += side.unitPrice;
      continue;
    }
    const matchedDtf = dtfPrices.find(
      (d) =>
        (side.dtfCode && d.code === side.dtfCode) ||
        (side.printSizeLabel &&
          d.label.trim().toLowerCase() ===
            side.printSizeLabel.trim().toLowerCase())
    );
    const dtfPrice =
      priceMode === 'GROSIR'
        ? Number(matchedDtf?.wholesalePrice ?? matchedDtf?.retailPrice ?? 20000)
        : Number(matchedDtf?.retailPrice ?? 25000);
    perPcDtf += dtfPrice;
  }

  const dtfSubtotal = perPcDtf * totalQty;
  const subtotal = shirtSubtotal + dtfSubtotal;
  const unitPricePerPc =
    totalQty > 0 ? Math.round(subtotal / totalQty) : shirtBase + perPcDtf;

  return {
    totalQty,
    shirtSubtotal,
    dtfSubtotal,
    surchargeSubtotal,
    subtotal,
    unitPricePerPc,
    priceMode,
    dtfUnitPrice: perPcDtf,
  };
}

interface InlineCalendarPickerProps {
  visible: boolean;
  valueIso: string;
  onSelectDate: (isoDate: string) => void;
  onClose: () => void;
}

function InlineCalendarPicker({
  visible,
  valueIso,
  onSelectDate,
  onClose,
}: InlineCalendarPickerProps) {
  const initialDate = useMemo(() => {
    const parsed = valueIso ? new Date(`${valueIso}T00:00:00`) : new Date();
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [valueIso]);

  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth());

  useEffect(() => {
    if (!visible) return;
    setViewYear(initialDate.getFullYear());
    setViewMonth(initialDate.getMonth());
  }, [initialDate, visible]);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: { day: number | null; iso: string | null }[] = [];

    for (let i = 0; i < firstDayIndex; i += 1) {
      cells.push({ day: null, iso: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const m = String(viewMonth + 1).padStart(2, '0');
      const d = String(day).padStart(2, '0');
      cells.push({ day, iso: `${viewYear}-${m}-${d}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
      <div
        className="w-full max-w-sm rounded-[22px] p-4 border flex flex-col gap-3 shadow-xl"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.navyBorder,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="px-3.5 py-1.5 rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: PALETTE.navySoft, color: PALETTE.navy }}
          >
            ‹
          </button>
          <span
            className="text-sm font-extrabold"
            style={{ color: PALETTE.ink }}
          >
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="px-3.5 py-1.5 rounded-xl text-sm font-extrabold cursor-pointer"
            style={{ backgroundColor: PALETTE.navySoft, color: PALETTE.navy }}
          >
            ›
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_LABELS.map((h) => (
            <div
              key={h}
              className="text-[11px] font-bold py-1"
              style={{ color: PALETTE.muted }}
            >
              {h}
            </div>
          ))}
          {calendarCells.map((cell, idx) => {
            const isSelected = Boolean(cell.iso && cell.iso === valueIso);
            return (
              <button
                key={cell.iso ?? `empty-${idx}`}
                type="button"
                disabled={!cell.iso}
                onClick={() => {
                  if (cell.iso) {
                    onSelectDate(cell.iso);
                    onClose();
                  }
                }}
                className="h-9 rounded-[11px] text-xs font-bold flex items-center justify-center transition"
                style={{
                  backgroundColor: isSelected ? PALETTE.pink : 'transparent',
                  color: !cell.iso
                    ? 'transparent'
                    : isSelected
                      ? PALETTE.white
                      : PALETTE.ink,
                  cursor: cell.iso ? 'pointer' : 'default',
                }}
              >
                {cell.day ?? ''}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
          style={{ backgroundColor: PALETTE.pinkSoft, color: PALETTE.pinkDark }}
        >
          Tutup
        </button>
      </div>
    </div>
  );
}

export default function HomePageScreen({
  products,
  dtfPrices,
  vendors,
  pricingConfig,
  stocks = [],
  onChangeStocks,
  orders = [],
  editingOrder,
  onClearEditingOrder,
  onNavigateToList,
  operatorName,
  whatsappAdminNumber = '6282319273113',
  instagramHandle = 'kaoslab.id',
  onOrderCreated,
  onUpdateOrder,
  onActiveDraftChange,
  brandName = 'KAOSLAB',
  onOpenStaffLogin,
}: HomePageScreenProps) {
  const orderFormRef = useRef<HTMLElement | null>(null);
  const contactRef = useRef<HTMLElement | null>(null);
  const mockupFileInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);

  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus>('NEW');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState<string>('');

  const [shirtBlocks, setShirtBlocks] = useState<ShirtOrderBlock[]>(() => [
    createShirtBlock(),
  ]);

  const [mockup, setMockup] = useState<UploadedAssetProof | null>(null);
  const [manualMockupUri, setManualMockupUri] = useState<string>('');

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('TRANSFER');
  const [paymentPreset, setPaymentPreset] =
    useState<OrderPaymentCard['presetMode']>('DP_65');
  const [deadlineDate, setDeadlineDate] = useState<string>(() =>
    getDefaultDeadlineIso()
  );
  const [calendarVisible, setCalendarVisible] = useState<boolean>(false);
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');

  const totalSlides = HERO_SLIDES.length;

  const cleanIgHandle = useMemo(
    () => (instagramHandle || 'kaoslab.id').replace(/^@/, '').trim(),
    [instagramHandle]
  );

  const cleanWaAdmin = useMemo(
    () => normalizeCustomerWhatsAppNumber(whatsappAdminNumber) || '082319273113',
    [whatsappAdminNumber]
  );

  const stockCatalog = useMemo(() => {
    const list = Array.isArray(stocks) ? stocks : [];
    const productMap = new Map<string, { name: string; totalQty: number }>();

    for (const st of list) {
      const label = getStockProductLabel(st);
      if (!label) continue;
      const key = label.toLowerCase();
      const qty = getStockTotalQty(st);
      const prev = productMap.get(key);
      if (prev) {
        prev.totalQty += qty;
      } else {
        productMap.set(key, { name: label, totalQty: qty });
      }
    }

    return {
      list,
      productOptions: Array.from(productMap.values()),
    };
  }, [stocks]);

    const getAvailableStockForBlockSize = useCallback(
    (block: ShirtOrderBlock, size: SizeCode): number | null => {
      if (!Array.isArray(stocks) || stocks.length === 0) return null;
      const prodKey = (block.productName || '').trim().toLowerCase();
      const colorKey = (block.color || '').trim().toLowerCase();

      const matching = stocks.filter((st) => {
        const sProd = getStockProductLabel(st).toLowerCase();
        const sColor = getStockColorLabel(st).toLowerCase();
        const prodMatch =
          !prodKey || sProd === prodKey || sProd.includes(prodKey);
        const colorMatch = !colorKey || !sColor || sColor === colorKey;
        return prodMatch && colorMatch;
      });

      if (matching.length === 0) return null;

      return matching.reduce(
        (sum, st) => sum + getStockQtyForItem(st, size, block.sleeve),
        0
      );
    },
    [stocks]
  );

  const handlePrevSlide = useCallback(() => {
    setActiveSlideIndex((prev) => (prev <= 0 ? totalSlides - 1 : prev - 1));
  }, [totalSlides]);

  const handleNextSlide = useCallback(() => {
    setActiveSlideIndex((prev) => (prev >= totalSlides - 1 ? 0 : prev + 1));
  }, [totalSlides]);

  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (touchStartXRef.current === null) return;
      const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
      const deltaX = endX - touchStartXRef.current;
      touchStartXRef.current = null;

      if (Math.abs(deltaX) < 40) return;
      if (deltaX < 0) {
        handleNextSlide();
      } else {
        handlePrevSlide();
      }
    },
    [handleNextSlide, handlePrevSlide]
  );

  const scrollToOrderForm = useCallback(() => {
    orderFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const scrollToContact = useCallback(() => {
    contactRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const resetForm = useCallback(() => {
    setEditingOrderId(null);
    setSelectedStatus('NEW');
    onClearEditingOrder?.();
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setShirtBlocks([createShirtBlock()]);
    setMockup(null);
    setManualMockupUri('');
    setPaymentMethod('TRANSFER');
    setPaymentPreset('DP_65');
    setDeadlineDate(getDefaultDeadlineIso());
    setPaidAmountInput('');
    setPaymentNotes('');
  }, [onClearEditingOrder]);

  useEffect(() => {
    if (!editingOrder) return;
    setEditingOrderId(editingOrder.id);
    setSelectedStatus(
      normalizeStatusValue(editingOrder.status, editingOrder.isDraft)
    );
    setCustomerName(editingOrder.customerName);
    setCustomerPhone(editingOrder.customerPhone ?? '');
    setOrderNotes(editingOrder.notes ?? '');
    if (
      Array.isArray(editingOrder.shirtBlocks) &&
      editingOrder.shirtBlocks.length > 0
    ) {
      setShirtBlocks(editingOrder.shirtBlocks);
    }
    setMockup(editingOrder.mockup ?? null);
    setManualMockupUri(editingOrder.mockup?.uri ?? '');
    setPaymentMethod(editingOrder.payment?.method ?? 'TRANSFER');
    setPaymentPreset(editingOrder.payment?.presetMode ?? 'MANUAL');
    setDeadlineDate(
      editingOrder.payment?.deadlineDate ?? getDefaultDeadlineIso()
    );
    setPaidAmountInput(
      String(editingOrder.payment?.paidAmount ?? editingOrder.paidAmount ?? 0)
    );
    setPaymentNotes(editingOrder.payment?.paymentNotes ?? '');
    scrollToOrderForm();
  }, [editingOrder, scrollToOrderForm]);

  const computedBlocks = useMemo(() => {
    const roughTotalQty = shirtBlocks.reduce((acc, blk) => {
      const q = ALL_SIZES.reduce(
        (s, sz) => s + Math.max(0, Number(blk.sizeQuantities?.[sz] ?? 0)),
        0
      );
      return acc + q;
    }, 0);

    return shirtBlocks.map((blk) => ({
      block: blk,
      metrics: computeBlockMetrics({
        block: blk,
        products,
        dtfPrices,
        pricingConfig,
        totalOrderQtyHint: roughTotalQty,
      }),
    }));
  }, [shirtBlocks, products, dtfPrices, pricingConfig]);

  const totalOrderQty = useMemo(
    () => computedBlocks.reduce((sum, item) => sum + item.metrics.totalQty, 0),
    [computedBlocks]
  );

  const grandTotalBill = useMemo(
    () => computedBlocks.reduce((sum, item) => sum + item.metrics.subtotal, 0),
    [computedBlocks]
  );

  const dp65Amount = useMemo(
    () => Math.round(grandTotalBill * 0.65),
    [grandTotalBill]
  );

  const parsedPaidAmount = useMemo(() => {
    const cleaned = paidAmountInput.replace(/[^\d]/g, '');
    const val = Number(cleaned);
    return Number.isFinite(val) ? Math.max(0, val) : 0;
  }, [paidAmountInput]);

  useEffect(() => {
    if (paymentPreset === 'DP_65') {
      setPaidAmountInput(String(dp65Amount));
    } else if (paymentPreset === 'FULL_100') {
      setPaidAmountInput(String(grandTotalBill));
    }
  }, [paymentPreset, dp65Amount, grandTotalBill]);

  const flattenedItems = useMemo<OrderItem[]>(() => {
    const activeVendor =
      vendors.find((v) => v.id === pricingConfig.activeVendorId) ?? vendors[0];
    const items: OrderItem[] = [];

    for (const { block, metrics } of computedBlocks) {
      for (const sz of ALL_SIZES) {
        const qty = Math.max(
          0,
          Math.floor(Number(block.sizeQuantities?.[sz] ?? 0))
        );
        if (qty <= 0) continue;

        const firstSide = block.dtfSides?.[0];
        const totalSides = block.dtfSides?.length || 1;
        const unitSell = metrics.unitPricePerPc;
        const lineSubtotal = unitSell * qty;
        const shirtHpp =
          Number(
            products.find((p) => p.id === block.productId)?.shirtHppPerPcs ??
              30000
          ) * qty;

        items.push({
          id: `${block.id}-${sz}`,
          productId: block.productId || 'PROD-CUSTOM',
          productName: block.productName || 'Kaos Polos Custom',
          sleeve: toSleeveType(block.sleeve, 'Pendek'),
          customSleeveName: block.customSleeveName,
          color: block.color || 'Hitam',
          size: sz,
          qty,
          dtfSize: toDtfSizeCode(firstSide?.dtfCode, 'A4'),
          dtfLabel: firstSide?.printSizeLabel || 'A4',
          designPositions: totalSides,
          dtfSides: block.dtfSides,
          notes:
            block.blockNotes ||
            block.dtfSides
              .map((s) => s.sideNotes)
              .filter(Boolean)
              .join(' | ') ||
            undefined,
          pricing: {
            priceMode: metrics.priceMode,
            shirtBasePrice: unitSell,
            sizeSurcharge: 0,
            shirtUnitPrice: unitSell,
            dtfUnitPrice: metrics.dtfUnitPrice,
            unitSellPrice: unitSell,
            shirtSubtotal: lineSubtotal,
            dtfSubtotal: metrics.dtfUnitPrice * qty,
            extraCost: 0,
            totalSellPrice: lineSubtotal,
          },
          hpp: {
            vendorId: activeVendor?.id || 'VENDOR-DEFAULT',
            vendorName: activeVendor?.name || 'Vendor DTF',
            vendorPricePerMeter: activeVendor?.pricePerMeter ?? 85000,
            dtfMetersCharged: 0,
            shirtHppTotal: shirtHpp,
            dtfHppTotal: 0,
            extraHppTotal: 0,
            totalHpp: shirtHpp,
            estimatedProfit: lineSubtotal - shirtHpp,
            marginPercent:
              lineSubtotal > 0
                ? Math.round(((lineSubtotal - shirtHpp) / lineSubtotal) * 100)
                : 0,
          },
        });
      }
    }

    return items;
  }, [computedBlocks, products, vendors, pricingConfig.activeVendorId]);

  useEffect(() => {
    onActiveDraftChange?.(flattenedItems);
  }, [flattenedItems, onActiveDraftChange]);

  const handleAddShirtBlock = useCallback(() => {
    setShirtBlocks((prev) => [...prev, createShirtBlock()]);
  }, []);

  const handleDuplicateShirtBlock = useCallback((blockId: string) => {
    setShirtBlocks((prev) => {
      const target = prev.find((b) => b.id === blockId);
      if (!target) return prev;
      const idx = prev.findIndex((b) => b.id === blockId);
      const clonedBlock: ShirtOrderBlock = {
        ...target,
        id: uid('BLK'),
        sizeQuantities: { ...(target.sizeQuantities ?? {}) },
        dtfSides: (target.dtfSides ?? []).map((side) => ({
          ...side,
          id: uid('SIDE'),
        })),
      };
      const next = [...prev];
      next.splice(idx + 1, 0, clonedBlock);
      return next;
    });
  }, []);

  const handleRemoveShirtBlock = useCallback((blockId: string) => {
    setShirtBlocks((prev) =>
      prev.length <= 1 ? prev : prev.filter((b) => b.id !== blockId)
    );
  }, []);

  const updateShirtBlock = useCallback(
    (blockId: string, updater: (blk: ShirtOrderBlock) => ShirtOrderBlock) => {
      setShirtBlocks((prev) =>
        prev.map((blk) => (blk.id === blockId ? updater(blk) : blk))
      );
    },
    []
  );

  const handleSelectStockProduct = useCallback(
    (blockId: string, chosenName: string) => {
      const matchedStock = (stocks ?? []).find(
        (st) =>
          getStockProductLabel(st).toLowerCase() ===
          chosenName.trim().toLowerCase()
      );
      const matchedProd = products.find(
        (p) =>
          p.name.trim().toLowerCase() === chosenName.trim().toLowerCase() ||
          (matchedStock &&
            p.id ===
              (matchedStock as unknown as Record<string, unknown>).productId)
      );
      const stObj = (matchedStock ?? {}) as unknown as Record<string, unknown>;

      updateShirtBlock(blockId, (blk) => {
        const nextName = blk.productName === chosenName ? '' : chosenName;
        return {
          ...blk,
          productName: nextName,
          productId: nextName
            ? matchedProd?.id ||
              (typeof stObj.productId === 'string'
                ? stObj.productId
                : blk.productId)
            : '',
          fabric: nextName
            ? matchedProd?.fabric ||
              (typeof stObj.fabric === 'string' ? stObj.fabric : blk.fabric)
            : '',
          gramasi: nextName
            ? matchedProd?.gramasi ||
              (typeof stObj.gramasi === 'string' ? stObj.gramasi : blk.gramasi)
            : '',
          color: nextName
            ? blk.color ||
              (matchedStock ? getStockColorLabel(matchedStock) : blk.color)
            : '',
          customShirtPrice: nextName
            ? (matchedProd?.retailPrice ?? blk.customShirtPrice)
            : undefined,
        };
      });
    },
    [stocks, products, updateShirtBlock]
  );

  const handleSizeQtyChange = useCallback(
    (blockId: string, size: SizeCode, rawText: string) => {
      const cleaned = rawText.replace(/[^\d]/g, '');
      const num = cleaned === '' ? 0 : Math.max(0, parseInt(cleaned, 10) || 0);
      updateShirtBlock(blockId, (blk) => {
        const nextSizeQty: SizeQuantityForm = {
          ...(blk.sizeQuantities ?? {}),
        };
        if (num <= 0) {
          delete nextSizeQty[size];
        } else {
          nextSizeQty[size] = num;
        }
        return { ...blk, sizeQuantities: nextSizeQty };
      });
    },
    [updateShirtBlock]
  );

  const handleSizeQtyChangeWithStock = useCallback(
    (block: ShirtOrderBlock, size: SizeCode, rawText: string) => {
      const cleaned = rawText.replace(/[^\d]/g, '');
      let num = cleaned === '' ? 0 : Math.max(0, parseInt(cleaned, 10) || 0);
      const avail = getAvailableStockForBlockSize(block, size);

      if (avail !== null && num > avail) {
        num = avail;
        window.alert(
          `Stok ${block.productName || 'kaos'} (${block.color || 'semua warna'}) ukuran ${size} tersisa ${avail} pcs.`
        );
      }

      handleSizeQtyChange(block.id, size, String(num));
    },
    [getAvailableStockForBlockSize, handleSizeQtyChange]
  );

  const handleAddDtfSide = useCallback(
    (blockId: string) => {
      updateShirtBlock(blockId, (blk) => ({
        ...blk,
        dtfSides: [...blk.dtfSides, createEmptyDtfSide()],
      }));
    },
    [updateShirtBlock]
  );

  const handleRemoveDtfSide = useCallback(
    (blockId: string, sideId: string) => {
      updateShirtBlock(blockId, (blk) => ({
        ...blk,
        dtfSides:
          blk.dtfSides.length <= 1
            ? blk.dtfSides
            : blk.dtfSides.filter((s) => s.id !== sideId),
      }));
    },
    [updateShirtBlock]
  );

  const handleUpdateDtfSide = useCallback(
    (blockId: string, sideId: string, patch: Partial<DtfSideItem>) => {
      updateShirtBlock(blockId, (blk) => ({
        ...blk,
        dtfSides: blk.dtfSides.map((s) =>
          s.id === sideId ? { ...s, ...patch } : s
        ),
      }));
    },
    [updateShirtBlock]
  );

  const handlePickMockup = useCallback(() => {
    mockupFileInputRef.current?.click();
  }, []);

  const handleMockupFileSelected = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        const uri =
          typeof reader.result === 'string'
            ? reader.result
            : URL.createObjectURL(file);
        setMockup({
          uri,
          name: file.name || `mockup-${Date.now()}.png`,
          mimeType: file.type || 'image/png',
          uploadedAt: new Date().toISOString(),
        });
        setManualMockupUri(uri);
      };
      reader.readAsDataURL(file);
    },
    []
  );

  const handleApplyManualMockup = useCallback(() => {
    const cleanUri = manualMockupUri.trim();
    if (!cleanUri) {
      window.alert('Masukkan link atau nama berkas mockup terlebih dahulu.');
      return;
    }
    setMockup({
      uri: cleanUri,
      name: cleanUri.split('/').pop() || 'mockup-custom',
      uploadedAt: new Date().toISOString(),
    });
  }, [manualMockupUri]);

  const handleSaveOrder = useCallback(
    (asDraft: boolean) => {
      const cleanName = customerName.trim();
      if (!cleanName) {
        window.alert('Isi nama konsumen terlebih dahulu.');
        return;
      }
      if (totalOrderQty <= 0) {
        window.alert('Isi minimal 1 pcs pada form ukuran kaos.');
        return;
      }

      const nextStatus: OrderStatus = asDraft
        ? 'DRAFT'
        : selectedStatus === 'DRAFT'
          ? 'NEW'
          : selectedStatus;

      const finalPaidAmount =
        nextStatus === 'DRAFT'
          ? parsedPaidAmount
          : paymentPreset === 'FULL_100'
            ? grandTotalBill
            : paymentPreset === 'DP_65'
              ? dp65Amount
              : parsedPaidAmount;

      const finalRemaining = Math.max(0, grandTotalBill - finalPaidAmount);
      const nowIso = new Date().toISOString();
      const existingOrder = editingOrderId
        ? orders.find((o) => o.id === editingOrderId)
        : undefined;

      const paymentCard: OrderPaymentCard = {
        method: paymentMethod,
        presetMode: paymentPreset,
        deadlineDate,
        paidAmount: finalPaidAmount,
        totalBill: grandTotalBill,
        remainingBalance: finalRemaining,
        paymentNotes: paymentNotes.trim() || undefined,
        isSettled: grandTotalBill > 0 && finalRemaining === 0,
      };

      const enrichedBlocks: ShirtOrderBlock[] = computedBlocks.map(
        ({ block, metrics }) => ({
          ...block,
          subtotal: metrics.subtotal,
        })
      );

      const waCustomerPhone = normalizeCustomerWhatsAppNumber(customerPhone);

      const record: OrderRecord = {
        id: existingOrder?.id || `ORD-${Date.now().toString().slice(-6)}`,
        customerName: cleanName,
        customerPhone: waCustomerPhone || customerPhone.trim() || undefined,
        orderDate: existingOrder?.orderDate || toIsoDateOnly(new Date()),
        isDraft: nextStatus === 'DRAFT',
        shirtBlocks: enrichedBlocks,
        mockup: mockup ?? undefined,
        payment: paymentCard,
        paidAmount: finalPaidAmount,
        remainingBalance: finalRemaining,
        items: flattenedItems,
        notes: orderNotes.trim() || undefined,
        fulfillment: existingOrder?.fulfillment || { type: 'PICKUP' },
        status: nextStatus,
        verification: existingOrder?.verification || {
          notaChecked: nextStatus !== 'DRAFT',
          noRevisionConfirmed: nextStatus !== 'DRAFT',
          verifiedBy: operatorName,
          verifiedAt: nowIso,
        },
        cancelledAt:
          nextStatus === 'CANCEL'
            ? existingOrder?.cancelledAt || nowIso
            : undefined,
        totalSellPrice: grandTotalBill,
        createdAt: existingOrder?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const prevWasActiveStockOrder =
        Boolean(existingOrder) &&
        !existingOrder?.isDraft &&
        existingOrder?.status !== 'DRAFT' &&
        existingOrder?.status !== 'CANCEL';

      const willDeductStock = nextStatus !== 'DRAFT' && nextStatus !== 'CANCEL';

      if (prevWasActiveStockOrder || willDeductStock) {
        const collectQtyForStockItem = (
          blocks: ShirtOrderBlock[],
          st: StockItem
        ): number => {
          const stAny = st as unknown as Record<string, unknown>;
          const sProd = getStockProductLabel(st).trim().toLowerCase();
          const sColor = getStockColorLabel(st).trim().toLowerCase();
          const sSize = String(
            stAny.size ?? stAny.sizeCode ?? stAny.size_code ?? ''
          )
            .trim()
            .toUpperCase();

          let qtySum = 0;
          for (const blk of blocks) {
            const bProd = (blk.productName || '').trim().toLowerCase();
            const bColor = (blk.color || '').trim().toLowerCase();
            const prodMatch =
              Boolean(bProd) && (sProd === bProd || sProd.includes(bProd));
            const colorMatch = !bColor || !sColor || sColor === bColor;
            if (!prodMatch || !colorMatch) continue;

            if (sSize && (ALL_SIZES as readonly string[]).includes(sSize)) {
              qtySum += Math.max(
                0,
                Math.floor(Number(blk.sizeQuantities?.[sSize as SizeCode] ?? 0))
              );
            } else {
              for (const sz of ALL_SIZES) {
                qtySum += Math.max(
                  0,
                  Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))
                );
              }
            }
          }
          return qtySum;
        };

        const prevBlocks: ShirtOrderBlock[] =
          prevWasActiveStockOrder && Array.isArray(existingOrder?.shirtBlocks)
            ? existingOrder.shirtBlocks
            : [];

        const applyStockDelta = (list: StockItem[]): StockItem[] =>
          list.map((st) => {
            const refundQty = prevWasActiveStockOrder
              ? collectQtyForStockItem(prevBlocks, st)
              : 0;
            const deductQty = willDeductStock
              ? collectQtyForStockItem(enrichedBlocks, st)
              : 0;

            const netDelta = deductQty - refundQty;
            if (netDelta === 0) return st;

            const stAny = st as unknown as Record<string, unknown>;
            const sSize = String(
              stAny.size ?? stAny.sizeCode ?? stAny.size_code ?? ''
            )
              .trim()
              .toUpperCase();

            if (
              stAny.sizeQuantities &&
              typeof stAny.sizeQuantities === 'object'
            ) {
              const nextSq = {
                ...(stAny.sizeQuantities as Record<string, number>),
              };
              if (sSize && (ALL_SIZES as readonly string[]).includes(sSize)) {
                const curSz = Math.max(0, Math.floor(Number(nextSq[sSize] ?? 0)));
                nextSq[sSize] = Math.max(0, curSz - netDelta);
              } else {
                let rem = netDelta;
                for (const sz of ALL_SIZES) {
                  if (rem <= 0) break;
                  const cur = Math.max(0, Math.floor(Number(nextSq[sz] ?? 0)));
                  const take = Math.min(cur, rem);
                  nextSq[sz] = cur - take;
                  rem -= take;
                }
              }
              const nextTotal = ALL_SIZES.reduce(
                (acc, s) =>
                  acc + Math.max(0, Math.floor(Number(nextSq[s] ?? 0))),
                0
              );
              return {
                ...st,
                sizeQuantities: nextSq as SizeQuantityForm,
                ...(typeof stAny.qty === 'number' ? { qty: nextTotal } : {}),
                ...(typeof stAny.stock === 'number'
                  ? { stock: nextTotal }
                  : {}),
                ...(typeof stAny.quantity === 'number'
                  ? { quantity: nextTotal }
                  : {}),
              };
            }

            const currentQty = Math.max(
              0,
              Number(stAny.qty ?? stAny.stock ?? stAny.quantity ?? 0) || 0
            );
            const nextQty = Math.max(0, currentQty - netDelta);

            return {
              ...st,
              ...(typeof stAny.qty === 'number' ? { qty: nextQty } : {}),
              ...(typeof stAny.stock === 'number' ? { stock: nextQty } : {}),
              ...(typeof stAny.quantity === 'number'
                ? { quantity: nextQty }
                : {}),
            };
          });

        const baseList = Array.isArray(stocks) ? stocks : [];
        const updatedStocks = applyStockDelta(baseList);

        if (onChangeStocks) {
          onChangeStocks((prev) =>
            applyStockDelta(
              Array.isArray(prev) && prev.length > 0 ? prev : baseList
            )
          );
        }

        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(
              'kaoslab_stock_entries_v2',
              JSON.stringify(updatedStocks)
            );
          }
        } catch {
          // Abaikan error penyimpanan lokal
        }
      }

      if (existingOrder && onUpdateOrder) {
        onUpdateOrder(record);
      } else {
        onOrderCreated(record);
      }

      if (!asDraft && cleanWaAdmin) {
        const formattedSummary = buildOrderWhatsAppMessage({
          order: record,
          brandName,
          operatorName,
          instagramHandle: cleanIgHandle,
        });
        void sendOrderToCustomerWhatsApp({
          rawPhone: cleanWaAdmin,
          order: {
            ...record,
            notes: formattedSummary,
          },
          brandName,
        });
      }

      window.alert(
        `${asDraft ? 'Draft Tersimpan' : 'Order Tersimpan'}\nOrder ${
          record.id
        } (${record.customerName}) berhasil disimpan dengan status ${nextStatus}.`
      );
      resetForm();
      onNavigateToList?.();
    },
    [
      customerName,
      totalOrderQty,
      selectedStatus,
      parsedPaidAmount,
      paymentPreset,
      grandTotalBill,
      dp65Amount,
      editingOrderId,
      orders,
      paymentMethod,
      deadlineDate,
      paymentNotes,
      computedBlocks,
      customerPhone,
      cleanWaAdmin,
      mockup,
      flattenedItems,
      orderNotes,
      operatorName,
      brandName,
      cleanIgHandle,
      onUpdateOrder,
      onOrderCreated,
      onChangeStocks,
      stocks,
      resetForm,
      onNavigateToList,
    ]
  );

  const positionOptions = useMemo(() => {
    const merged = [
      ...QUICK_POSITIONS,
      ...(pricingConfig.customPrintPositions ?? []),
    ];
    return Array.from(new Set(merged.filter(Boolean)));
  }, [pricingConfig.customPrintPositions]);

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip min-h-screen bg-white text-slate-900 flex flex-col">
      <InlineCalendarPicker
        visible={calendarVisible}
        valueIso={deadlineDate}
        onSelectDate={setDeadlineDate}
        onClose={() => setCalendarVisible(false)}
      />

      {/* 1. TOP UTILITY BAR */}
      <div className="w-full border-b border-slate-200 bg-slate-50">
        <div className="w-full px-3 sm:px-8 lg:px-12 py-1.5 sm:py-0 sm:h-9 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
          <span className="hidden md:inline text-slate-500">
            Pemesanan Kaos Polos &amp; Sablon DTF • Tanpa Minimum Order
          </span>
          <div className="flex items-center justify-between sm:justify-end gap-2.5 sm:gap-4 w-full sm:w-auto sm:ml-auto flex-wrap">
            <div className="flex items-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={scrollToContact}
                className="hover:text-slate-900 cursor-pointer transition-colors py-0.5"
              >
                Contact Person
              </button>
              <button
                type="button"
                onClick={onNavigateToList}
                className="hover:text-slate-900 cursor-pointer transition-colors py-0.5"
              >
                Lacak Pesanan
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR */}
      <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="w-full px-3 sm:px-8 lg:px-12 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-4 lg:gap-8 min-w-0">
            <a
              href="#order-form"
              className="flex items-center gap-2 font-black text-base sm:text-xl tracking-tight text-slate-900 shrink-0"
            >
              <img
                src={brandLogoImg}
                alt={brandName}
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-contain shrink-0"
              />
              <span className="truncate max-w-[130px] sm:max-w-none">
                {brandName}
              </span>
            </a>

            <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-slate-600">
              <a
                href="#order-form"
                className="hover:text-pink-600 transition-colors"
              >
                Form Pemesanan
              </a>
              <a
                href="#order-form"
                className="hover:text-pink-600 transition-colors"
              >
                Sablon DTF
              </a>
              <a
                href="#contact-person"
                className="hover:text-pink-600 transition-colors"
              >
                Kontak &amp; IG
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenStaffLogin && (
              <button
                type="button"
                onClick={() => onOpenStaffLogin('STAFF')}
                className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-extrabold border border-slate-300 text-slate-800 hover:bg-slate-50 hover:border-slate-400 cursor-pointer transition whitespace-nowrap"
              >
                Portal Staff
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 3. HERO BANNER SLIDER */}
      <section
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full overflow-hidden select-none bg-slate-900"
      >
        <div
          className="flex w-full transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeSlideIndex * 100}%)` }}
        >
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={slide.id}
              className="relative w-full shrink-0 h-[210px] sm:h-[380px] lg:h-[500px] bg-slate-800"
            >
              {slide.imageUrl ? (
                <img
                  src={slide.imageUrl}
                  alt={slide.title || `Banner slide ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              ) : null}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handlePrevSlide}
          aria-label="Slide sebelumnya"
          className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-slate-950/45 hover:bg-slate-950/70 text-white flex items-center justify-center text-lg sm:text-xl font-black cursor-pointer transition backdrop-blur-[2px]"
        >
          ‹
        </button>

        <button
          type="button"
          onClick={handleNextSlide}
          aria-label="Slide berikutnya"
          className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-slate-950/45 hover:bg-slate-950/70 text-white flex items-center justify-center text-lg sm:text-xl font-black cursor-pointer transition backdrop-blur-[2px]"
        >
          ›
        </button>

        <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-slate-950/25 backdrop-blur-[2px]">
          {HERO_SLIDES.map((slide, idx) => {
            const isActive = idx === activeSlideIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveSlideIndex(idx)}
                aria-label={`Pindah ke slide ${idx + 1}`}
                className="h-2 rounded-full transition-all cursor-pointer"
                style={{
                  width: isActive ? '20px' : '8px',
                  backgroundColor: isActive
                    ? PALETTE.pink
                    : 'rgba(255,255,255,0.75)',
                }}
              />
            );
          })}
        </div>
      </section>

      {/* 4. VALUE PROPOSITIONS */}
      <section className="w-full px-3 sm:px-8 lg:px-12 py-6 sm:py-8 border-b border-slate-100 bg-white">
        <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-6">
          <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50/70 sm:bg-transparent hover:bg-slate-50/80 transition">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center text-lg sm:text-xl shrink-0">
              👕
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Tidak ada pesanan minimum!
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                Kustomisasi bahkan untuk satu barang saja.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50/70 sm:bg-transparent hover:bg-slate-50/80 transition">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-lg sm:text-xl shrink-0">
              ⚡
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Desain hari ini, cetak hari ini.
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                Siap produksi cepat dengan kualitas sablon DTF presisi tinggi.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50/70 sm:bg-transparent hover:bg-slate-50/80 transition">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-lg sm:text-xl shrink-0">
              🚚
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                Dipercaya brand, event &amp; reseller se-Indonesia
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-relaxed">
                Stok terjaga, proses jelas, dan pengiriman rapi ke berbagai
                daerah.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FORM PEMESANAN BAJU */}
      <section
        id="order-form"
        ref={orderFormRef}
        className="w-full py-7 sm:py-12"
        style={{ backgroundColor: PALETTE.surface }}
      >
        <div className="w-full px-3 sm:px-8 lg:px-12 flex flex-col gap-3.5 sm:gap-4">
          <input
            ref={mockupFileInputRef}
            type="file"
            accept="image/*"
            onChange={handleMockupFileSelected}
            className="hidden"
          />

          {/* HEADER FORM */}
          <div
            className="rounded-[20px] sm:rounded-[22px] p-3.5 sm:p-5 border-[1.5px] flex flex-col gap-3 shadow-xs"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div className="flex items-start sm:items-center justify-between gap-2.5 flex-wrap">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border tracking-wide"
                    style={{
                      backgroundColor: PALETTE.pinkSoft,
                      borderColor: PALETTE.pinkBorder,
                      color: PALETTE.pinkDark,
                    }}
                  >
                    FORM PEMESANAN BAJU
                  </span>
                  <span
                    className="text-[11px] font-medium truncate"
                    style={{ color: PALETTE.muted }}
                  >
                    Operator: {operatorName}
                  </span>
                </div>
                <h2
                  className="text-lg sm:text-xl font-extrabold tracking-tight"
                  style={{ color: PALETTE.ink }}
                >
                  {editingOrderId
                    ? `Edit Order • ${editingOrderId}`
                    : 'Input Pesanan Baru'}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold cursor-pointer border transition hover:bg-slate-100"
                  style={{
                    backgroundColor: PALETTE.surface,
                    borderColor: PALETTE.border,
                    color: PALETTE.ink,
                  }}
                >
                  {editingOrderId ? 'Batal Edit' : 'Reset Form'}
                </button>
              </div>
            </div>
          </div>

          {/* DATA KONSUMEN */}
          <div
            className="rounded-[18px] sm:rounded-[20px] p-3.5 sm:p-5 border flex flex-col gap-3 shadow-xs"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div
              className="text-xs sm:text-sm font-extrabold"
              style={{ color: PALETTE.ink }}
            >
              1. Data Konsumen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <label className="text-[11px] font-bold text-slate-600">
                  Nama Konsumen *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full min-w-0 rounded-xl border px-3 py-2.5 text-sm outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <label className="text-[11px] font-bold text-slate-600">
                  No. WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full min-w-0 rounded-xl border px-3 py-2.5 text-sm outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
              <div className="flex flex-col gap-1 min-w-0 sm:col-span-2 lg:col-span-1">
                <label className="text-[11px] font-bold text-slate-600">
                  Catatan Pesanan
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Catatan umum untuk order ini..."
                  className="w-full min-w-0 rounded-xl border px-3 py-2.5 text-sm outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
            </div>
          </div>

          {/* BLOK KAOS & UKURAN (LANGSUNG DARI STOK KAOSLAB) */}
          {computedBlocks.map(({ block, metrics }, idx) => {
            const availableColors = Array.from(
              new Set(
                stockCatalog.list
                  .filter((st) => {
                    const pKey = (block.productName || '').trim().toLowerCase();
                    if (!pKey) return true;
                    return getStockProductLabel(st)
                      .toLowerCase()
                      .includes(pKey);
                  })
                  .map(getStockColorLabel)
                  .filter(Boolean)
              )
            );

            return (
              <div
                key={block.id}
                className="rounded-[18px] sm:rounded-[20px] p-3.5 sm:p-5 border flex flex-col gap-3.5 sm:gap-4 shadow-xs"
                style={{
                  backgroundColor: PALETTE.white,
                  borderColor: PALETTE.navyBorder,
                }}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-xs font-extrabold px-2.5 py-1 rounded-lg text-white"
                      style={{ backgroundColor: PALETTE.pink }}
                    >
                      Model #{idx + 1}
                    </span>
                    <span
                      className="text-xs font-bold"
                      style={{ color: PALETTE.muted }}
                    >
                      {metrics.totalQty} pcs
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleAddShirtBlock}
                      className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:opacity-90"
                      style={{
                        backgroundColor: PALETTE.navySoft,
                        color: PALETTE.navy,
                      }}
                    >
                      + Tambah Blok
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateShirtBlock(block.id)}
                      className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:opacity-90"
                      style={{
                        backgroundColor: PALETTE.pinkSoft,
                        color: PALETTE.pinkDark,
                      }}
                    >
                      Duplikat
                    </button>

                    {shirtBlocks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveShirtBlock(block.id)}
                        className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:opacity-90"
                        style={{
                          backgroundColor: PALETTE.roseSoft,
                          color: PALETTE.rose,
                        }}
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>

                {/* PILIHAN JENIS / BAHAN KAOS DARI STOK KAOSLAB */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600">
                    Pilih Jenis / Bahan Kaos (dari Stok KaosLab):
                  </span>
                  {stockCatalog.productOptions.length > 0 ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      {stockCatalog.productOptions.map((opt) => {
                        const active =
                          (block.productName || '').trim().toLowerCase() ===
                          opt.name.toLowerCase();
                        return (
                          <button
                            key={opt.name}
                            type="button"
                            onClick={() =>
                              handleSelectStockProduct(block.id, opt.name)
                            }
                            className="px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition"
                            style={{
                              backgroundColor: active
                                ? PALETTE.navy
                                : PALETTE.navySoft,
                              borderColor: active
                                ? PALETTE.navy
                                : PALETTE.navyBorder,
                              color: active ? PALETTE.white : PALETTE.navy,
                            }}
                          >
                            {opt.name} ({opt.totalQty} pcs)
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 italic">
                      Belum ada data stok di KaosLabStockTab.
                    </div>
                  )}
                </div>

                {/* WARNA KAOS */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold text-slate-600">
                    Warna Kaos
                  </label>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={block.color}
                      onChange={(e) =>
                        updateShirtBlock(block.id, (blk) => ({
                          ...blk,
                          color: e.target.value,
                        }))
                      }
                      placeholder="Contoh: Hitam, Putih, Navy..."
                      className="w-full sm:w-60 rounded-xl border bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-pink-500"
                      style={{ borderColor: PALETTE.border }}
                    />
                    {availableColors.map((col) => {
                      const active =
                        (block.color || '').trim().toLowerCase() ===
                        col.toLowerCase();
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() =>
                            updateShirtBlock(block.id, (blk) => ({
                              ...blk,
                              color: active ? '' : col,
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition"
                          style={{
                            backgroundColor: active
                              ? PALETTE.pinkSoft
                              : PALETTE.white,
                            borderColor: active ? PALETTE.pink : PALETTE.border,
                            color: active ? PALETTE.pinkDark : PALETTE.muted,
                          }}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* LENGAN */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-600">
                    Lengan:
                  </span>
                  {SLEEVE_OPTIONS.map((sl) => {
                    const active = block.sleeve === sl;
                    return (
                      <button
                        key={sl}
                        type="button"
                        onClick={() =>
                          updateShirtBlock(block.id, (blk) => ({
                            ...blk,
                            sleeve:
                              blk.sleeve === sl ? ('' as SleeveType) : sl,
                          }))
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition"
                        style={{
                          backgroundColor: active
                            ? PALETTE.pinkSoft
                            : PALETTE.white,
                          borderColor: active ? PALETTE.pink : PALETTE.border,
                          color: active ? PALETTE.pinkDark : PALETTE.muted,
                        }}
                      >
                        {sl}
                      </button>
                    );
                  })}
                </div>

                {/* GRID UKURAN S-6XL + INFO STOK */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600">
                    Jumlah per Ukuran (pcs)
                  </span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-1.5 sm:gap-2">
                    {ALL_SIZES.map((sz) => {
                      const qty = block.sizeQuantities?.[sz] ?? 0;
                      const availStock = getAvailableStockForBlockSize(
                        block,
                        sz
                      );
                      return (
                        <div
                          key={sz}
                          className="min-w-0 rounded-xl border p-1.5 sm:p-2 flex flex-col items-center gap-1 transition"
                          style={{
                            borderColor:
                              qty > 0 ? PALETTE.pink : PALETTE.border,
                            backgroundColor:
                              qty > 0 ? PALETTE.pinkSoft : PALETTE.surface,
                          }}
                        >
                          <span className="text-[11px] font-extrabold text-slate-700">
                            {sz}
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={qty > 0 ? String(qty) : ''}
                            onChange={(e) =>
                              handleSizeQtyChangeWithStock(
                                block,
                                sz,
                                e.target.value
                              )
                            }
                            placeholder="0"
                            className="w-full min-w-0 text-center rounded-lg border bg-white py-1 text-xs font-bold outline-none focus:border-pink-500"
                            style={{ borderColor: PALETTE.border }}
                          />
                          {availStock !== null && (
                            <span
                              className="text-[10px] font-bold"
                              style={{
                                color:
                                  availStock > 0
                                    ? PALETTE.muted
                                    : PALETTE.rose,
                              }}
                            >
                              Stok: {availStock}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SISI SABLON DTF */}
                <div className="flex flex-col gap-2.5 pt-3 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800">
                      Sisi Sablon DTF
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddDtfSide(block.id)}
                      className="text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:opacity-90"
                      style={{
                        backgroundColor: PALETTE.navySoft,
                        color: PALETTE.navy,
                      }}
                    >
                      + Tambah Sisi
                    </button>
                  </div>

                  {block.dtfSides.map((side) => (
                    <div
                      key={side.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 items-center"
                    >
                      <select
                        value={side.position ?? ''}
                        onChange={(e) =>
                          handleUpdateDtfSide(block.id, side.id, {
                            position: e.target.value,
                          })
                        }
                        className="w-full min-w-0 sm:col-span-6 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-pink-500"
                        style={{ borderColor: PALETTE.border }}
                      >
                        <option value="">-- Pilih Posisi Sablon --</option>
                        {positionOptions.map((pos) => (
                          <option key={pos} value={pos}>
                            {pos}
                          </option>
                        ))}
                      </select>

                      <select
                        value={side.dtfCode ?? ''}
                        onChange={(e) =>
                          handleUpdateDtfSide(block.id, side.id, {
                            dtfCode: e.target.value
                              ? toDtfSizeCode(e.target.value)
                              : ('' as DtfSizeCode),
                            printSizeLabel: e.target.value,
                          })
                        }
                        className="w-full min-w-0 sm:col-span-4 rounded-lg border bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-pink-500"
                        style={{ borderColor: PALETTE.border }}
                      >
                        <option value="">-- Ukuran DTF --</option>
                        {DTF_SIZE_CODES.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>

                      <div className="sm:col-span-2 flex justify-end">
                        {block.dtfSides.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveDtfSide(block.id, side.id)
                            }
                            className="w-full sm:w-auto text-[11px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition hover:opacity-90"
                            style={{
                              backgroundColor: PALETTE.roseSoft,
                              color: PALETTE.rose,
                            }}
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs">
                  <span className="text-slate-500 font-semibold">
                    Jumlah Model #{idx + 1}
                  </span>
                  <span className="text-sm font-black text-slate-900">
                    {metrics.totalQty} pcs
                  </span>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddShirtBlock}
            className="w-full py-3 rounded-2xl border-2 border-dashed text-xs font-extrabold cursor-pointer transition hover:bg-slate-50"
            style={{
              borderColor: PALETTE.navyBorder,
              color: PALETTE.navy,
              backgroundColor: PALETTE.white,
            }}
          >
            + Tambah Model / Warna Kaos Lain
          </button>

          {/* MOCKUP & JADWAL */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
            <div
              className="rounded-[18px] sm:rounded-[20px] p-3.5 sm:p-5 border flex flex-col gap-3 shadow-xs min-w-0"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
              }}
            >
              <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                2. Upload Mockup Desain
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualMockupUri}
                  onChange={(e) => setManualMockupUri(e.target.value)}
                  placeholder="Paste link gambar atau pilih file..."
                  className="flex-1 min-w-0 rounded-xl border px-3 py-2 text-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
                  style={{ borderColor: PALETTE.border }}
                />
                <button
                  type="button"
                  onClick={handleApplyManualMockup}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 transition hover:opacity-90"
                  style={{
                    backgroundColor: PALETTE.navySoft,
                    color: PALETTE.navy,
                  }}
                >
                  Pakai
                </button>
              </div>
              <button
                type="button"
                onClick={handlePickMockup}
                className="w-full py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer transition hover:opacity-95"
                style={{
                  borderColor: PALETTE.pinkBorder,
                  backgroundColor: PALETTE.pinkSoft,
                  color: PALETTE.pinkDark,
                }}
              >
                Pilih Gambar Mockup
              </button>
              {mockup?.uri && (
                <div className="rounded-xl border border-slate-200 p-2.5 flex items-center gap-3 bg-slate-50/60 min-w-0">
                  <img
                    src={mockup.uri}
                    alt={mockup.name}
                    className="w-12 h-12 rounded-lg object-cover border shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">
                      {mockup.name}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold">
                      Mockup siap dilampirkan
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMockup(null);
                      setManualMockupUri('');
                    }}
                    className="text-[11px] font-bold text-rose-600 cursor-pointer shrink-0 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              )}
            </div>

            <div
              className="rounded-[18px] sm:rounded-[20px] p-3.5 sm:p-5 border flex flex-col gap-3 shadow-xs min-w-0"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
              }}
            >
              <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                3. Pembayaran &amp; Target Selesai
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-slate-600">
                  Metode Bayar
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['TRANSFER', 'CASH', 'QRIS'] as const).map((m) => {
                    const active = paymentMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m as PaymentMethod)}
                        className="min-w-0 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition"
                        style={{
                          backgroundColor: active
                            ? PALETTE.navySoft
                            : PALETTE.white,
                          borderColor: active ? PALETTE.navy : PALETTE.border,
                          color: active ? PALETTE.navy : PALETTE.muted,
                        }}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600">
                    Deadline (Target Selesai)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCalendarVisible(true)}
                    className="w-full min-w-0 rounded-xl border px-3 py-2 text-xs font-bold text-left cursor-pointer transition hover:bg-slate-50"
                    style={{
                      borderColor: PALETTE.border,
                      backgroundColor: PALETTE.surface,
                      color: PALETTE.ink,
                    }}
                  >
                    {deadlineDate || getDefaultDeadlineIso()}
                  </button>
                </div>

                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-slate-600">
                    Catatan Tambahan
                  </label>
                  <input
                    type="text"
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder="Catatan jadwal / pengiriman..."
                    className="w-full min-w-0 rounded-xl border px-3 py-2 text-xs outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
                    style={{ borderColor: PALETTE.border }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SUMMARY BAR & TOMBOL SIMPAN */}
          <div
            className="rounded-[20px] sm:rounded-[22px] p-3.5 sm:p-5 border-[1.5px] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 sm:gap-4 shadow-xs"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.pinkBorder,
            }}
          >
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-[11px] font-bold text-slate-500">
                Total Pesanan
              </span>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-xl sm:text-2xl font-black text-slate-900">
                  {totalOrderQty} pcs
                </span>
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.pinkDark }}
                >
                  {shirtBlocks.length} Model Kaos • Deadline {deadlineDate}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSaveOrder(true)}
                className="w-full sm:w-auto px-4 py-3 rounded-xl text-xs font-extrabold border cursor-pointer transition hover:bg-slate-50"
                style={{
                  borderColor: PALETTE.border,
                  backgroundColor: PALETTE.white,
                  color: PALETTE.ink,
                }}
              >
                Simpan Draft
              </button>

              <button
                type="button"
                onClick={() => handleSaveOrder(false)}
                className="w-full sm:w-auto px-5 py-3 rounded-xl text-xs font-extrabold text-white cursor-pointer shadow-sm transition hover:opacity-95"
                style={{ backgroundColor: PALETTE.pink }}
              >
                {editingOrderId
                  ? 'Simpan & Kirim WA'
                  : 'Kirim Pesanan via WA'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 6. CONTACT PERSON & FOOTER */}
      <footer
        id="contact-person"
        ref={contactRef}
        className="mt-auto w-full border-t border-slate-200 bg-slate-900 text-slate-200"
      >
        <div className="w-full px-3 sm:px-8 lg:px-12 py-8 sm:py-10 grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <img
                src={brandLogoImg}
                alt={brandName}
                className="w-7 h-7 rounded-lg object-contain bg-white p-0.5 shrink-0"
              />
              <span className="text-base font-black text-white tracking-tight">
                {brandName}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Layanan pembuatan kaos polos &amp; sablon DTF berkualitas untuk
              kebutuhan satuan, komunitas, event, maupun brand.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-pink-400">
              Contact Person
            </span>
            <p className="text-xs text-slate-300">
              WhatsApp Admin:{' '}
              <span className="font-bold text-white">{cleanWaAdmin}</span>
            </p>
            <p className="text-xs text-slate-300">
              Instagram:{' '}
              <a
                href={`https://instagram.com/${cleanIgHandle}`}
                target="_blank"
                rel="noreferrer"
                className="font-bold text-pink-300 hover:underline"
              >
                @{cleanIgHandle}
              </a>
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-pink-400">
              Jam Operasional
            </span>
            <p className="text-xs text-slate-300">
              Senin – Sabtu: 08.00 – 17.00 WIB
            </p>
            <p className="text-xs text-slate-400">
              Minggu &amp; Tanggal Merah: Libur / By Appointment
            </p>
          </div>
        </div>

        <div className="border-t border-slate-800 px-3 sm:px-8 lg:px-12 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            © {new Date().getFullYear()} {brandName}. All rights reserved.
          </span>
          <span>
            Order tercatat: {orders.length} • Dikelola oleh {operatorName}
          </span>
        </div>
      </footer>
    </div>
  );
}
