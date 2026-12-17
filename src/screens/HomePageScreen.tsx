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

function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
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
  fallback: DtfSizeCode = 'CUSTOM'
): DtfSizeCode {
  if (code && (DTF_SIZE_CODES as readonly string[]).includes(code)) {
    return code as DtfSizeCode;
  }
  return fallback;
}

function toSleeveType(
  sleeve?: string,
  fallback: SleeveType = 'Pendek'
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

function formatPaymentPresetLabel(
  preset?: OrderPaymentCard['presetMode']
): string {
  if (preset === 'DP_65') return 'DP 65%';
  if (preset === 'FULL_100') return 'Lunas 100%';
  return 'Manual';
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
        (acc, sz) => acc + Math.max(0, Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))),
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
    `• Nama: ${order.customerName}`,
    `• No. WA: ${order.customerPhone || '-'}`,
    `• Catatan: ${order.notes || '-'}`,
    '',
    '*2. RINCIAN KAOS & SABLON DTF*',
  ];

  const blocks = order.shirtBlocks ?? [];
  blocks.forEach((blk, idx) => {
    const blkQty = ALL_SIZES.reduce(
      (acc, sz) => acc + Math.max(0, Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))),
      0
    );
    const sleeveText =
      blk.sleeve === 'CUSTOM' && blk.customSleeveName
        ? `Custom (${blk.customSleeveName})`
        : blk.sleeve;

    lines.push(
      `Model #${idx + 1}: *${blk.productName}* (${blk.color}, Lengan ${sleeveText}) - *${blkQty} pcs*`
    );
    lines.push(`  Ukuran: ${formatSizeBreakdown(blk.sizeQuantities)}`);

    if (Array.isArray(blk.dtfSides) && blk.dtfSides.length > 0) {
      const dtfText = blk.dtfSides
        .map((side, sIdx) => {
          const price = Number(side.customPrice ?? side.unitPrice ?? 0);
          return `${sIdx + 1}. ${side.position} [${side.dtfCode}] (${formatRupiah(price)})`;
        })
        .join('; ');
      lines.push(`  Sisi DTF: ${dtfText}`);
    }

    if (typeof blk.subtotal === 'number' && blk.subtotal > 0) {
      lines.push(`  Subtotal Model #${idx + 1}: *${formatRupiah(blk.subtotal)}*`);
    }
  });

  const totalBill = Number(order.payment?.totalBill ?? order.totalSellPrice ?? 0);
  const paidAmount = Number(order.payment?.paidAmount ?? order.paidAmount ?? 0);
  const remaining = Number(
    order.payment?.remainingBalance ?? order.remainingBalance ?? Math.max(0, totalBill - paidAmount)
  );
  const deadline = order.payment?.deadlineDate || '-';
  const method = order.payment?.method || '-';
  const presetLabel = formatPaymentPresetLabel(order.payment?.presetMode);

  lines.push(
    '',
    '*3. MOCKUP & PEMBAYARAN*',
    `• Mockup: ${order.mockup?.name ? order.mockup.name : order.mockup?.uri ? 'Terlampir' : 'Belum diupload'}`,
    `• Total Qty: *${totalQty} pcs*`,
    `• Total Tagihan: *${formatRupiah(totalBill)}*`,
    `• Pembayaran: ${method} (${presetLabel})`,
    `• Sudah Dibayar: *${formatRupiah(paidAmount)}*`,
    `• Sisa Bayar: *${formatRupiah(remaining)}*`,
    `• Deadline: *${deadline}*`,
    `• Catatan Bayar: ${order.payment?.paymentNotes || '-'}`
  );

  if (instagramHandle) {
    lines.push('', `Instagram: @${instagramHandle.replace(/^@/, '')}`);
  }

  return lines.join('\n');
}

function createEmptyDtfSide(
  defaultDtf?: DtfPriceItem,
  customPositions?: string[]
): DtfSideItem {
  const pos =
    (customPositions && customPositions[0]) ||
    QUICK_POSITIONS[0] ||
    'Dada Kiri';
  const resolvedCode = toDtfSizeCode(defaultDtf?.code, 'A4');
  const defaultPrice = defaultDtf?.retailPrice ?? 25000;
  return {
    id: uid('SIDE'),
    position: pos,
    printSizeLabel: defaultDtf?.label || resolvedCode,
    dtfCode: resolvedCode,
    sideNotes: '',
    unitPrice: defaultPrice,
    customPrice: defaultPrice,
  };
}

function createShirtBlock(params: {
  products: Product[];
  dtfPrices: DtfPriceItem[];
  customPositions?: string[];
  seedIndex?: number;
}): ShirtOrderBlock {
  const { products, dtfPrices, customPositions, seedIndex = 0 } = params;
  const activeProd =
    products.find((p) => p.isActive !== false) ?? products[0] ?? null;
  const defaultDtf =
    dtfPrices.find((d) => d.isActive !== false) ?? dtfPrices[0] ?? undefined;

  const initialSizeQty: SizeQuantityForm =
    seedIndex === 0 ? { M: 1, L: 1 } : { M: 1 };

  return {
    id: uid('BLK'),
    productId: activeProd?.id ?? '',
    productName: activeProd?.name ?? 'Kaos Polos Custom',
    fabric: activeProd?.fabric ?? '',
    gramasi: activeProd?.gramasi ?? '',
    sleeve: toSleeveType(activeProd?.sleeve, 'Pendek'),
    customSleeveName: activeProd?.customSleeveName ?? '',
    color: activeProd?.colors?.[0] || 'Hitam',
    sizeQuantities: initialSizeQty,
    dtfSides: [createEmptyDtfSide(defaultDtf, customPositions)],
    blockNotes: '',
    customShirtPrice: activeProd?.retailPrice ?? undefined,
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
      p.name.trim().toLowerCase() === block.productName.trim().toLowerCase()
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
        d.label.trim().toLowerCase() ===
          side.printSizeLabel.trim().toLowerCase()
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
    createShirtBlock({
      products,
      dtfPrices,
      customPositions: pricingConfig.customPrintPositions,
      seedIndex: 0,
    }),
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
    setShirtBlocks([
      createShirtBlock({
        products,
        dtfPrices,
        customPositions: pricingConfig.customPrintPositions,
        seedIndex: 0,
      }),
    ]);
    setMockup(null);
    setManualMockupUri('');
    setPaymentMethod('TRANSFER');
    setPaymentPreset('DP_65');
    setDeadlineDate(getDefaultDeadlineIso());
    setPaidAmountInput('');
    setPaymentNotes('');
  }, [
    products,
    dtfPrices,
    pricingConfig.customPrintPositions,
    onClearEditingOrder,
  ]);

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

  const remainingBalance = useMemo(
    () => Math.max(0, grandTotalBill - parsedPaidAmount),
    [grandTotalBill, parsedPaidAmount]
  );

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
    setShirtBlocks((prev) => [
      ...prev,
      createShirtBlock({
        products,
        dtfPrices,
        customPositions: pricingConfig.customPrintPositions,
        seedIndex: prev.length,
      }),
    ]);
  }, [products, dtfPrices, pricingConfig.customPrintPositions]);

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

  const handleAddDtfSide = useCallback(
    (blockId: string) => {
      const defaultDtf =
        dtfPrices.find((d) => d.isActive !== false) ?? dtfPrices[0];
      updateShirtBlock(blockId, (blk) => ({
        ...blk,
        dtfSides: [
          ...blk.dtfSides,
          createEmptyDtfSide(defaultDtf, pricingConfig.customPrintPositions),
        ],
      }));
    },
    [dtfPrices, pricingConfig.customPrintPositions, updateShirtBlock]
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
    <div className="w-full min-w-0 min-h-screen bg-white text-slate-900 flex flex-col">
      {/* 1. TOP UTILITY BAR */}
      <div className="w-full border-b border-slate-200 bg-slate-50">
        <div className="w-full px-4 sm:px-8 lg:px-12 h-9 flex items-center justify-between gap-4 text-[11px] font-medium text-slate-600">
          <span className="hidden sm:inline text-slate-500">
            Pemesanan Kaos Polos &amp; Sablon DTF • Tanpa Minimum Order
          </span>
          <div className="flex items-center gap-4 ml-auto">
            <button
              type="button"
              onClick={scrollToContact}
              className="hover:text-slate-900 cursor-pointer"
            >
              Contact Person
            </button>
            <button
              type="button"
              onClick={onNavigateToList}
              className="hover:text-slate-900 cursor-pointer"
            >
              Lacak Pesanan
            </button>
            {onOpenStaffLogin && (
              <>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => onOpenStaffLogin('STAFF')}
                  className="font-bold text-slate-800 hover:text-pink-600 cursor-pointer"
                >
                  Login Staff
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStaffLogin('OWNER')}
                  className="font-bold text-pink-600 hover:text-pink-700 cursor-pointer"
                >
                  Login Owner
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR */}
      <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="w-full px-4 sm:px-8 lg:px-12 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2 font-black text-xl tracking-tight text-slate-900">
              <img
                src={brandLogoImg}
                alt={brandName}
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
              <span>{brandName}</span>
            </div>
            <nav className="hidden md:flex items-center gap-5 text-xs font-semibold text-slate-700">
              <a href="#order-form" className="hover:text-slate-950">
                Form Pemesanan
              </a>
              <a href="#order-form" className="hover:text-slate-950">
                Sablon DTF
              </a>
              <a href="#contact-person" className="hover:text-slate-950">
                Kontak &amp; IG
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {onOpenStaffLogin && (
              <button
                type="button"
                onClick={() => onOpenStaffLogin('STAFF')}
                className="px-3.5 py-2 rounded-full text-xs font-bold border border-slate-300 text-slate-800 hover:bg-slate-50 cursor-pointer"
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
        className="relative w-full overflow-hidden select-none"
      >
        <div
          className="flex w-full transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${activeSlideIndex * 100}%)` }}
        >
          {HERO_SLIDES.map((slide, idx) => (
            <div
              key={slide.id}
              className="relative w-full shrink-0 h-[320px] sm:h-[460px] lg:h-[540px]"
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
          className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center text-xl font-black cursor-pointer transition"
        >
          ‹
        </button>

        <button
          type="button"
          onClick={handleNextSlide}
          aria-label="Slide berikutnya"
          className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center text-xl font-black cursor-pointer transition"
        >
          ›
        </button>

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          {HERO_SLIDES.map((slide, idx) => {
            const isActive = idx === activeSlideIndex;
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveSlideIndex(idx)}
                aria-label={`Pindah ke slide ${idx + 1}`}
                className="h-2.5 rounded-full transition-all cursor-pointer"
                style={{
                  width: isActive ? '24px' : '10px',
                  backgroundColor: isActive
                    ? PALETTE.pink
                    : 'rgba(255,255,255,0.65)',
                }}
              />
            );
          })}
        </div>
      </section>

      {/* 4. VALUE PROPOSITIONS */}
      <section className="w-full px-4 sm:px-8 lg:px-12 py-8 border-b border-slate-100">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center text-xl shrink-0">
              👕
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Tidak ada pesanan minimum!
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Kustomisasi bahkan untuk satu barang saja dengan harga transparan.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-xl shrink-0">
              ⚡
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Desain hari ini, cetak hari ini.
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Siap produksi cepat dengan kualitas sablon DTF presisi tinggi.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xl shrink-0">
              🚚
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Dipercaya brand, event &amp; reseller se-Indonesia
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Stok terjaga, hitungan jelas, dan pengiriman rapi ke berbagai daerah.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FORM PEMESANAN BAJU */}
      <section
        id="order-form"
        ref={orderFormRef}
        className="w-full py-12"
        style={{ backgroundColor: PALETTE.surface }}
      >
          <input
            ref={mockupFileInputRef}
            type="file"
            accept="image/*"
            onChange={handleMockupFileSelected}
            className="hidden"
          />

          {/* HEADER FORM */}
          <div
            className="rounded-[22px] p-4 border-[1.5px] flex flex-col gap-3"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: PALETTE.pinkSoft,
                      borderColor: PALETTE.pinkBorder,
                      color: PALETTE.pinkDark,
                    }}
                  >
                    FORM PEMESANAN BAJU
                  </span>
                  <span className="text-[11px]" style={{ color: PALETTE.muted }}>
                    Operator: {operatorName}
                  </span>
                </div>
                <h2
                  className="text-xl font-extrabold"
                  style={{ color: PALETTE.ink }}
                >
                  {editingOrderId
                    ? `Edit Order • ${editingOrderId}`
                    : 'Input Pesanan Baru'}
                </h2>
              </div>

              {editingOrderId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded-[10px] text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: PALETTE.navySoft,
                    color: PALETTE.navy,
                  }}
                >
                  Batal Edit
                </button>
              )}
            </div>


          {/* DATA KONSUMEN */}
          <div
            className="rounded-[20px] p-4 border flex flex-col gap-3"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div
              className="text-sm font-extrabold"
              style={{ color: PALETTE.ink }}
            >
              1. Data Konsumen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-slate-600">
                  Nama Konsumen *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-pink-500"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-slate-600">
                  No. WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-pink-500"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-slate-600">
                  Catatan Pesanan
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Catatan umum untuk order ini..."
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-pink-500"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>
            </div>
          </div>

          {/* BLOK KAOS & UKURAN */}
          {computedBlocks.map(({ block, metrics }, idx) => (
            <div
              key={block.id}
              className="rounded-[20px] p-4 border flex flex-col gap-3.5"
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
                    {metrics.totalQty} pcs • {metrics.priceMode}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAddShirtBlock}
                    className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg cursor-pointer"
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
                    className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg cursor-pointer"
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
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg cursor-pointer"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Nama Produk
                  </label>
                  <input
                    type="text"
                    value={block.productName}
                    onChange={(e) =>
                      updateShirtBlock(block.id, (blk) => ({
                        ...blk,
                        productName: e.target.value,
                      }))
                    }
                    className="rounded-xl border px-3 py-2 text-sm"
                    style={{ borderColor: PALETTE.border }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Warna
                  </label>
                  <input
                    type="text"
                    value={block.color}
                    onChange={(e) =>
                      updateShirtBlock(block.id, (blk) => ({
                        ...blk,
                        color: e.target.value,
                      }))
                    }
                    className="rounded-xl border px-3 py-2 text-sm"
                    style={{ borderColor: PALETTE.border }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Harga Kaos / pcs
                  </label>
                  <input
                    type="number"
                    value={block.customShirtPrice ?? ''}
                    onChange={(e) =>
                      updateShirtBlock(block.id, (blk) => ({
                        ...blk,
                        customShirtPrice: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      }))
                    }
                    placeholder="Otomatis katalog"
                    className="rounded-xl border px-3 py-2 text-sm"
                    style={{ borderColor: PALETTE.border }}
                  />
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
                          sleeve: sl,
                        }))
                      }
                      className="px-3 py-1 rounded-lg text-xs font-bold border cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? PALETTE.pinkSoft
                          : PALETTE.white,
                        borderColor: active
                          ? PALETTE.pink
                          : PALETTE.border,
                        color: active ? PALETTE.pinkDark : PALETTE.muted,
                      }}
                    >
                      {sl}
                    </button>
                  );
                })}
              </div>

              {/* GRID UKURAN S-6XL */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold text-slate-600">
                  Jumlah per Ukuran (pcs)
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-2">
                  {ALL_SIZES.map((sz) => (
                    <div
                      key={sz}
                      className="rounded-xl border p-2 flex flex-col items-center gap-1"
                      style={{
                        borderColor:
                          (block.sizeQuantities?.[sz] ?? 0) > 0
                            ? PALETTE.pink
                            : PALETTE.border,
                        backgroundColor:
                          (block.sizeQuantities?.[sz] ?? 0) > 0
                            ? PALETTE.pinkSoft
                            : PALETTE.surface,
                      }}
                    >
                      <span className="text-[11px] font-extrabold text-slate-700">
                        {sz}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={
                          block.sizeQuantities?.[sz]
                            ? String(block.sizeQuantities[sz])
                            : ''
                        }
                        onChange={(e) =>
                          handleSizeQtyChange(block.id, sz, e.target.value)
                        }
                        placeholder="0"
                        className="w-full text-center rounded-lg border bg-white py-1 text-xs font-bold"
                        style={{ borderColor: PALETTE.border }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* SISI SABLON DTF */}
              <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    Sisi Sablon DTF
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddDtfSide(block.id)}
                    className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg cursor-pointer"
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
                      value={side.position}
                      onChange={(e) =>
                        handleUpdateDtfSide(block.id, side.id, {
                          position: e.target.value,
                        })
                      }
                      className="sm:col-span-4 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
                      style={{ borderColor: PALETTE.border }}
                    >
                      {positionOptions.map((pos) => (
                        <option key={pos} value={pos}>
                          {pos}
                        </option>
                      ))}
                    </select>

                    <select
                      value={side.dtfCode}
                      onChange={(e) =>
                        handleUpdateDtfSide(block.id, side.id, {
                          dtfCode: toDtfSizeCode(e.target.value),
                          printSizeLabel: e.target.value,
                        })
                      }
                      className="sm:col-span-3 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
                      style={{ borderColor: PALETTE.border }}
                    >
                      {DTF_SIZE_CODES.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      value={side.customPrice ?? ''}
                      onChange={(e) =>
                        handleUpdateDtfSide(block.id, side.id, {
                          customPrice: e.target.value
                            ? Number(e.target.value)
                            : 0,
                          unitPrice: e.target.value
                            ? Number(e.target.value)
                            : 0,
                        })
                      }
                      placeholder="Harga DTF"
                      className="sm:col-span-3 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold"
                      style={{ borderColor: PALETTE.border }}
                    />

                    <div className="sm:col-span-2 flex justify-end">
                      {block.dtfSides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDtfSide(block.id, side.id)}
                          className="text-[11px] font-bold px-2 py-1 rounded-lg cursor-pointer"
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

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500 font-semibold">
                  Subtotal Model #{idx + 1}
                </span>
                <span className="text-sm font-black text-slate-900">
                  {formatRupiah(metrics.subtotal)}
                </span>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={handleAddShirtBlock}
            className="w-full py-3 rounded-2xl border-2 border-dashed text-xs font-extrabold cursor-pointer"
            style={{
              borderColor: PALETTE.navyBorder,
              color: PALETTE.navy,
              backgroundColor: PALETTE.white,
            }}
          >
            + Tambah Model / Warna Kaos Lain
          </button>

          {/* MOCKUP & PEMBAYARAN */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div
              className="rounded-[20px] p-4 border flex flex-col gap-3"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
              }}
            >
              <div className="text-sm font-extrabold text-slate-900">
                2. Upload Mockup Desain
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualMockupUri}
                  onChange={(e) => setManualMockupUri(e.target.value)}
                  placeholder="Paste link gambar atau pilih file..."
                  className="flex-1 rounded-xl border px-3 py-2 text-xs"
                  style={{ borderColor: PALETTE.border }}
                />
                <button
                  type="button"
                  onClick={handleApplyManualMockup}
                  className="px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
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
                className="w-full py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer"
                style={{
                  borderColor: PALETTE.pinkBorder,
                  backgroundColor: PALETTE.pinkSoft,
                  color: PALETTE.pinkDark,
                }}
              >
                Pilih Gambar Mockup
              </button>
              {mockup?.uri && (
                <div className="rounded-xl border border-slate-200 p-2 flex items-center gap-3">
                  <img
                    src={mockup.uri}
                    alt={mockup.name}
                    className="w-12 h-12 rounded-lg object-cover border"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">
                      {mockup.name}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMockup(null);
                        setManualMockupUri('');
                      }}
                      className="text-[11px] font-bold text-rose-600 cursor-pointer"
                    >
                      Hapus Mockup
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div
              className="rounded-[20px] p-4 border flex flex-col gap-3"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
              }}
            >
              <div className="text-sm font-extrabold text-slate-900">
                3. Pembayaran &amp; Deadline
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['DP_65', 'FULL_100', 'MANUAL'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPaymentPreset(preset)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer"
                    style={{
                      backgroundColor:
                        paymentPreset === preset
                          ? PALETTE.navy
                          : PALETTE.surface,
                      borderColor:
                        paymentPreset === preset
                          ? PALETTE.navy
                          : PALETTE.border,
                      color:
                        paymentPreset === preset
                          ? PALETTE.white
                          : PALETTE.muted,
                    }}
                  >
                    {preset === 'DP_65'
                      ? 'DP 65%'
                      : preset === 'FULL_100'
                        ? 'Lunas 100%'
                        : 'Manual'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Metode
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="rounded-xl border px-2.5 py-2 text-xs font-semibold"
                    style={{ borderColor: PALETTE.border }}
                  >
                    <option value="TRANSFER">Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="QRIS">QRIS</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Deadline
                  </label>
                  <button
                    type="button"
                    onClick={() => setCalendarVisible(true)}
                    className="rounded-xl border px-2.5 py-2 text-xs font-bold text-left cursor-pointer"
                    style={{ borderColor: PALETTE.border }}
                  >
                    📅 {deadlineDate}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-slate-600">
                  Nominal Dibayar
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={paidAmountInput}
                  onChange={(e) => {
                    setPaymentPreset('MANUAL');
                    setPaidAmountInput(e.target.value);
                  }}
                  className="rounded-xl border px-3 py-2 text-sm font-bold"
                  style={{ borderColor: PALETTE.border }}
                />
              </div>

              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="Catatan pembayaran..."
                className="rounded-xl border px-3 py-2 text-xs"
                style={{ borderColor: PALETTE.border }}
              />
            </div>
          </div>

          {/* RINGKASAN & TOMBOL SIMPAN */}
          <div
            className="rounded-[22px] p-4 border-[1.5px] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            style={{
              backgroundColor: PALETTE.navy,
              borderColor: PALETTE.navy,
              color: PALETTE.white,
            }}
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] text-slate-300 font-semibold">
                Total {totalOrderQty} pcs • Sisa Bayar:{' '}
                {formatRupiah(remainingBalance)}
              </span>
              <span className="text-2xl font-black">
                {formatRupiah(grandTotalBill)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSaveOrder(true)}
                className="px-4 py-2.5 rounded-xl text-xs font-extrabold border border-white/30 bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                Simpan Draft
              </button>
              <button
                type="button"
                onClick={() => handleSaveOrder(false)}
                className="px-5 py-2.5 rounded-xl text-xs font-extrabold text-white cursor-pointer"
                style={{ backgroundColor: PALETTE.pink }}
              >
                Simpan &amp; Kirim WA
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 6. CONTACT PERSON (WA & INSTAGRAM) */}
      <footer
        id="contact-person"
        ref={contactRef}
        className="w-full px-4 sm:px-8 lg:px-12 py-8 border-t border-slate-200 bg-white"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={brandLogoImg}
              alt={brandName}
              className="w-9 h-9 rounded-lg object-contain shrink-0"
            />
            <div>
              <div className="text-sm font-black text-slate-900">
                Contact Person {brandName}
              </div>
              <p className="text-xs text-slate-500">
                Konsultasi ukuran, sablon DTF, dan pemesanan langsung ke admin.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
  <a
    href={`https://wa.me/${cleanWaAdmin}`}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold text-white transition hover:opacity-95"
    style={{ backgroundColor: PALETTE.navy }}
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
    <span> +{cleanWaAdmin}</span>
  </a>

  <a
    href={`https://instagram.com/${cleanIgHandle}`}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold border transition hover:opacity-95"
    style={{
      backgroundColor: PALETTE.pinkSoft,
      borderColor: PALETTE.pinkBorder,
      color: PALETTE.pinkDark,
    }}
  >
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
    </svg>
    <span>{cleanIgHandle}</span>
  </a>
</div>
        </div>
      </footer>

      <InlineCalendarPicker
        visible={calendarVisible}
        valueIso={deadlineDate}
        onSelectDate={setDeadlineDate}
        onClose={() => setCalendarVisible(false)}
      />
    </div>
  );
}
