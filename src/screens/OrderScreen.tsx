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

export type OrderScreenMode = 'CREATE' | 'LIST';

export interface OrderScreenProps {
  products: Product[];
  dtfPrices: DtfPriceItem[];
  vendors: Vendor[];
  pricingConfig: PricingConfig;
  stocks: StockItem[];
  onChangeStocks?: React.Dispatch<React.SetStateAction<StockItem[]>>;
  orders: OrderRecord[];
  initialMode?: OrderScreenMode;
  editingOrder?: OrderRecord | null;
  onClearEditingOrder?: () => void;
  onNavigateToList?: () => void;
  isAdmin: boolean;
  operatorName: string;
  whatsappAdminNumber: string;
  onOrderCreated: (order: OrderRecord) => void;
  onUpdateOrder: (order: OrderRecord) => void;
  onDeleteOrder?: (orderId: string) => void;
  onActiveDraftChange?: (items: OrderItem[]) => void;
}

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

const ORDER_STATUS_CHOICES: readonly OrderStatus[] = [
  'DRAFT',
  'NEW',
  'SUKSES',
  'CANCEL',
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
const QUICK_PRINT_SIZES: readonly DtfSizeCode[] = DTF_SIZE_CODES;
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

export default function OrderScreen({
  products,
  dtfPrices,
  vendors,
  pricingConfig,
  orders,
  editingOrder,
  onClearEditingOrder,
  onNavigateToList,
  operatorName,
  onOrderCreated,
  onUpdateOrder,
  onActiveDraftChange,
}: OrderScreenProps) {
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
  const mockupFileInputRef = useRef<HTMLInputElement | null>(null);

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
    } else {
      const rebuiltSizeQty: SizeQuantityForm = {};
      for (const it of editingOrder.items ?? []) {
        rebuiltSizeQty[it.size] =
          (rebuiltSizeQty[it.size] ?? 0) + (it.qty || 0);
      }
      const first = editingOrder.items?.[0];
      setShirtBlocks([
        {
          id: uid('BLK'),
          productId: first?.productId,
          productName: first?.productName || 'Kaos Polos',
          fabric: first?.fabric ?? '',
          gramasi: first?.gramasi ?? '',
          sleeve: toSleeveType(first?.sleeve, 'Pendek'),
          customSleeveName: first?.customSleeveName,
          color: first?.color || 'Hitam',
          sizeQuantities: rebuiltSizeQty,
          dtfSides: first?.dtfSides?.length
            ? first.dtfSides
            : [
                {
                  id: uid('SIDE'),
                  position: 'Depan Penuh',
                  printSizeLabel: first?.dtfLabel || 'A4',
                  dtfCode: toDtfSizeCode(first?.dtfSize, 'A4'),
                  sideNotes: first?.notes,
                  unitPrice: first?.pricing?.dtfUnitPrice ?? 25000,
                  customPrice: first?.pricing?.dtfUnitPrice ?? 25000,
                },
              ],
          blockNotes: first?.notes,
          customShirtPrice: first?.pricing?.shirtBasePrice,
          subtotal: editingOrder.totalSellPrice || 0,
        },
      ]);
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
  }, [editingOrder]);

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

      const waPhone = normalizeCustomerWhatsAppNumber(customerPhone);

      const record: OrderRecord = {
        id: existingOrder?.id || `ORD-${Date.now().toString().slice(-6)}`,
        customerName: cleanName,
        customerPhone: waPhone || customerPhone.trim() || undefined,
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

      if (existingOrder) {
        onUpdateOrder(record);
      } else {
        onOrderCreated(record);
      }

      if (!asDraft && waPhone) {
        void sendOrderToCustomerWhatsApp({
          rawPhone: waPhone,
          order: record,
          brandName: 'KAOSLAB',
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
      mockup,
      flattenedItems,
      orderNotes,
      operatorName,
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
    <div className="w-full flex flex-col gap-3.5 pb-8">
      <input
        ref={mockupFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleMockupFileSelected}
        className="hidden"
      />

      {/* HEADER PUTIH + PINK & BIRU NAVY */}
      <div
        className="rounded-[22px] p-3.5 border-[1.5px] flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.navyBorder,
        }}
      >
        <div className="flex items-center justify-between gap-2">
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
                PINK • NAVY • WHITE
              </span>
              <span className="text-[11px]" style={{ color: PALETTE.muted }}>
                {operatorName}
              </span>
            </div>
            <h1
              className="text-lg font-extrabold truncate"
              style={{ color: PALETTE.ink }}
            >
              {editingOrderId
                ? `Edit Order • ${editingOrderId}`
                : 'Input Pesanan Baru'}
            </h1>
          </div>

          {editingOrderId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1.5 rounded-[10px] text-xs font-bold cursor-pointer shrink-0"
              style={{ backgroundColor: PALETTE.roseSoft, color: PALETTE.rose }}
            >
              Batal Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-12 gap-2.5">
          <div
            className="col-span-5 rounded-[15px] p-2.5 border"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
            }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.pinkDark }}
            >
              Total Kaos
            </div>
            <div
              className="text-[17px] font-extrabold mt-0.5"
              style={{ color: PALETTE.ink }}
            >
              {totalOrderQty} pcs
            </div>
          </div>

          <div
            className="col-span-7 rounded-[15px] p-2.5 border"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.navy }}
            >
              Total Tagihan
            </div>
            <div
              className="text-[17px] font-extrabold mt-0.5"
              style={{ color: PALETTE.ink }}
            >
              {formatRupiah(grandTotalBill)}
            </div>
          </div>
        </div>
      </div>

      {/* 1. KONSUMEN & STATUS — PINK */}
      <div
        className="rounded-[20px] p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.pinkBorder,
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-extrabold px-2 py-0.5 rounded-full text-white"
            style={{ backgroundColor: PALETTE.pink }}
          >
            01
          </span>
          <span
            className="text-[15px] font-extrabold"
            style={{ color: PALETTE.ink }}
          >
            Konsumen &amp; Status
          </span>
        </div>

        <label className="flex flex-col gap-1">
          <span
            className="text-xs font-bold"
            style={{ color: PALETTE.muted }}
          >
            Nama Konsumen *
          </span>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Contoh: Budi Santoso / Komunitas Lari"
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
              color: PALETTE.ink,
            }}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span
            className="text-xs font-bold"
            style={{ color: PALETTE.muted }}
          >
            Nomor WhatsApp Konsumen
          </span>
          <input
            type="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Contoh: 081234567890"
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.navyBorder,
              color: PALETTE.ink,
            }}
          />
        </label>

        <div className="flex flex-col gap-1">
          <span
            className="text-xs font-bold"
            style={{ color: PALETTE.muted }}
          >
            Status Order
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            {ORDER_STATUS_CHOICES.map((st) => {
              const active = selectedStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedStatus(st)}
                  className="px-3 py-1.5 rounded-[11px] border text-xs font-bold cursor-pointer transition"
                  style={{
                    backgroundColor: active ? PALETTE.pink : PALETTE.pinkSoft,
                    borderColor: active ? PALETTE.pink : PALETTE.pinkBorder,
                    color: active ? PALETTE.white : PALETTE.pinkDark,
                  }}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span
            className="text-xs font-bold"
            style={{ color: PALETTE.muted }}
          >
            Catatan Order
          </span>
          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder="Catatan pengiriman, packing, atau request khusus..."
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.border,
              color: PALETTE.ink,
            }}
          />
        </label>
      </div>

      {/* 2. BLOK PRODUK KAOS & SABLON DTF — BIRU NAVY */}
      <div
        className="rounded-[20px] p-3.5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.navyBorder,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="text-[11px] font-extrabold px-2 py-0.5 rounded-full text-white"
              style={{ backgroundColor: PALETTE.navy }}
            >
              02
            </span>
            <span
              className="text-[15px] font-extrabold"
              style={{ color: PALETTE.ink }}
            >
              Kaos &amp; DTF ({shirtBlocks.length} Blok)
            </span>
          </div>

          <button
            type="button"
            onClick={handleAddShirtBlock}
            className="px-3 py-1.5 rounded-[11px] text-xs font-extrabold text-white cursor-pointer"
            style={{ backgroundColor: PALETTE.navy }}
          >
            + Tambah Blok
          </button>
        </div>

        {computedBlocks.map(({ block, metrics }, idx) => (
          <div
            key={block.id}
            className="rounded-2xl p-3 border flex flex-col gap-2.5"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.navyBorder,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className="text-[13px] font-extrabold"
                  style={{ color: PALETTE.navy }}
                >
                  Blok #{idx + 1}
                </span>
                <span
                  className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border"
                  style={{
                    backgroundColor:
                      metrics.priceMode === 'GROSIR'
                        ? PALETTE.pinkSoft
                        : PALETTE.white,
                    borderColor:
                      metrics.priceMode === 'GROSIR'
                        ? PALETTE.pinkBorder
                        : PALETTE.navyBorder,
                    color:
                      metrics.priceMode === 'GROSIR'
                        ? PALETTE.pinkDark
                        : PALETTE.navy,
                  }}
                >
                  {metrics.priceMode} • {metrics.totalQty} pcs
                </span>
              </div>

              {shirtBlocks.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveShirtBlock(block.id)}
                  className="px-2.5 py-1 rounded-[9px] text-[11px] font-bold cursor-pointer"
                  style={{
                    backgroundColor: PALETTE.roseSoft,
                    color: PALETTE.rose,
                  }}
                >
                  Hapus
                </button>
              )}
            </div>

            <label className="flex flex-col gap-1">
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.muted }}
              >
                Nama Produk / Model Kaos
              </span>
              <input
                type="text"
                value={block.productName}
                onChange={(e) =>
                  updateShirtBlock(block.id, (b) => ({
                    ...b,
                    productName: e.target.value,
                  }))
                }
                placeholder="Contoh: Kaos Oversize / Reglan"
                className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                style={{
                  backgroundColor: PALETTE.white,
                  borderColor: PALETTE.navyBorder,
                  color: PALETTE.ink,
                }}
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Warna
                </span>
                <input
                  type="text"
                  value={block.color}
                  onChange={(e) =>
                    updateShirtBlock(block.id, (b) => ({
                      ...b,
                      color: e.target.value,
                    }))
                  }
                  placeholder="Hitam, Putih, Navy..."
                  className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                  style={{
                    backgroundColor: PALETTE.white,
                    borderColor: PALETTE.navyBorder,
                    color: PALETTE.ink,
                  }}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Harga Kaos/Pc (Opsional)
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={block.customShirtPrice ? String(block.customShirtPrice) : ''}
                  onChange={(e) => {
                    const num = Number(e.target.value.replace(/[^\d]/g, ''));
                    updateShirtBlock(block.id, (b) => ({
                      ...b,
                      customShirtPrice: num > 0 ? num : undefined,
                    }));
                  }}
                  placeholder="Otomatis katalog"
                  className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                  style={{
                    backgroundColor: PALETTE.white,
                    borderColor: PALETTE.navyBorder,
                    color: PALETTE.ink,
                  }}
                />
              </label>
            </div>

            <div className="flex flex-col gap-1">
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.muted }}
              >
                Tipe Lengan
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                {SLEEVE_OPTIONS.map((slv) => {
                  const active = block.sleeve === slv;
                  return (
                    <button
                      key={slv}
                      type="button"
                      onClick={() =>
                        updateShirtBlock(block.id, (b) => ({
                          ...b,
                          sleeve: slv,
                        }))
                      }
                      className="px-3 py-1.5 rounded-[10px] border text-xs font-bold cursor-pointer"
                      style={{
                        backgroundColor: active ? PALETTE.navy : PALETTE.white,
                        borderColor: active
                          ? PALETTE.navy
                          : PALETTE.navyBorder,
                        color: active ? PALETTE.white : PALETTE.ink,
                      }}
                    >
                      {slv}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.muted }}
              >
                Ukuran &amp; Jumlah (pcs)
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
                {ALL_SIZES.map((sz) => {
                  const qtyVal = Number(block.sizeQuantities?.[sz] ?? 0);
                  return (
                    <label
                      key={sz}
                      className="rounded-[11px] border p-2 flex flex-col gap-0.5"
                      style={{
                        backgroundColor:
                          qtyVal > 0 ? PALETTE.pinkSoft : PALETTE.white,
                        borderColor:
                          qtyVal > 0 ? PALETTE.pink : PALETTE.navyBorder,
                      }}
                    >
                      <span
                        className="text-[11px] font-extrabold"
                        style={{
                          color: qtyVal > 0 ? PALETTE.pinkDark : PALETTE.navy,
                        }}
                      >
                        {sz}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={qtyVal > 0 ? String(qtyVal) : ''}
                        onChange={(e) =>
                          handleSizeQtyChange(block.id, sz, e.target.value)
                        }
                        placeholder="0"
                        className="w-full text-sm font-bold outline-none bg-transparent py-0.5"
                        style={{ color: PALETTE.ink }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* SISI DTF */}
            <div className="flex flex-col gap-2 mt-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Posisi &amp; Ukuran Sablon DTF ({block.dtfSides.length})
                </span>
                <button
                  type="button"
                  onClick={() => handleAddDtfSide(block.id)}
                  className="px-2.5 py-1 rounded-[9px] border text-[11px] font-bold cursor-pointer"
                  style={{
                    backgroundColor: PALETTE.pinkSoft,
                    borderColor: PALETTE.pinkBorder,
                    color: PALETTE.pinkDark,
                  }}
                >
                  + Sisi DTF
                </button>
              </div>

              {block.dtfSides.map((side, sideIdx) => (
                <div
                  key={side.id}
                  className="rounded-xl border p-2.5 flex flex-col gap-2"
                  style={{
                    backgroundColor: PALETTE.white,
                    borderColor: PALETTE.navyBorder,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs font-bold"
                      style={{ color: PALETTE.ink }}
                    >
                      Sisi #{sideIdx + 1}
                    </span>
                    {block.dtfSides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveDtfSide(block.id, side.id)}
                        className="text-[11px] font-bold cursor-pointer"
                        style={{ color: PALETTE.rose }}
                      >
                        Hapus Sisi
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {positionOptions.map((pos) => {
                      const active = side.position === pos;
                      return (
                        <button
                          key={pos}
                          type="button"
                          onClick={() =>
                            handleUpdateDtfSide(block.id, side.id, {
                              position: pos,
                            })
                          }
                          className="px-2.5 py-1 rounded-[9px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                          style={{
                            backgroundColor: active
                              ? PALETTE.navy
                              : PALETTE.surface,
                            borderColor: active
                              ? PALETTE.navy
                              : PALETTE.border,
                            color: active ? PALETTE.white : PALETTE.ink,
                          }}
                        >
                          {pos}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {QUICK_PRINT_SIZES.map((code) => {
                      const active = side.dtfCode === code;
                      const matched = dtfPrices.find((d) => d.code === code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => {
                            const nextPrice =
                              metrics.priceMode === 'GROSIR'
                                ? matched?.wholesalePrice ??
                                  matched?.retailPrice ??
                                  side.customPrice ??
                                  20000
                                : matched?.retailPrice ??
                                  side.customPrice ??
                                  25000;
                            handleUpdateDtfSide(block.id, side.id, {
                              dtfCode: code,
                              printSizeLabel: matched?.label || code,
                              unitPrice: nextPrice,
                              customPrice: nextPrice,
                            });
                          }}
                          className="px-2.5 py-1 rounded-[9px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                          style={{
                            backgroundColor: active
                              ? PALETTE.pinkSoft
                              : PALETTE.surface,
                            borderColor: active
                              ? PALETTE.pink
                              : PALETTE.border,
                            color: active ? PALETTE.pinkDark : PALETTE.ink,
                          }}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span
                        className="text-xs font-bold"
                        style={{ color: PALETTE.muted }}
                      >
                        Harga DTF/Pc
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={
                          side.customPrice !== undefined
                            ? String(side.customPrice)
                            : ''
                        }
                        onChange={(e) => {
                          const num = Number(
                            e.target.value.replace(/[^\d]/g, '')
                          );
                          handleUpdateDtfSide(block.id, side.id, {
                            customPrice: num,
                            unitPrice: num,
                          });
                        }}
                        placeholder="25000"
                        className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
                        style={{
                          backgroundColor: PALETTE.surface,
                          borderColor: PALETTE.border,
                          color: PALETTE.ink,
                        }}
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span
                        className="text-xs font-bold"
                        style={{ color: PALETTE.muted }}
                      >
                        Catatan Sisi
                      </span>
                      <input
                        type="text"
                        value={side.sideNotes ?? ''}
                        onChange={(e) =>
                          handleUpdateDtfSide(block.id, side.id, {
                            sideNotes: e.target.value,
                          })
                        }
                        placeholder="Ukuran cm / warna tinta"
                        className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
                        style={{
                          backgroundColor: PALETTE.surface,
                          borderColor: PALETTE.border,
                          color: PALETTE.ink,
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div
              className="flex items-center justify-between rounded-[11px] p-2.5 border"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
              }}
            >
              <span className="text-xs" style={{ color: PALETTE.muted }}>
                @{formatRupiah(metrics.unitPricePerPc)}/pc
              </span>
              <span
                className="text-[13px] font-extrabold"
                style={{ color: PALETTE.navy }}
              >
                Subtotal Blok: {formatRupiah(metrics.subtotal)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* 3. MOCKUP DESAIN — PINK */}
      <div
        className="rounded-[20px] p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.pinkBorder,
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-extrabold px-2 py-0.5 rounded-full text-white"
            style={{ backgroundColor: PALETTE.pink }}
          >
            03
          </span>
          <span
            className="text-[15px] font-extrabold"
            style={{ color: PALETTE.ink }}
          >
            Mockup Desain
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePickMockup}
            className="flex-1 py-2.5 px-3.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
              color: PALETTE.pinkDark,
            }}
          >
            Pilih Gambar Mockup
          </button>

          <button
            type="button"
            onClick={handleApplyManualMockup}
            className="py-2.5 px-3.5 rounded-xl border text-xs font-bold cursor-pointer shrink-0"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.navyBorder,
              color: PALETTE.navy,
            }}
          >
            Pakai Link
          </button>
        </div>

        <input
          type="text"
          value={manualMockupUri}
          onChange={(e) => setManualMockupUri(e.target.value)}
          placeholder="Tempel link drive / path gambar mockup..."
          className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
          style={{
            backgroundColor: PALETTE.pinkSoft,
            borderColor: PALETTE.pinkBorder,
            color: PALETTE.ink,
          }}
        />

        {mockup?.uri && (
          <div
            className="flex items-center gap-2.5 rounded-xl p-2.5 border"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
            }}
          >
            <img
              src={mockup.uri}
              alt={mockup.name || 'Mockup Terpasang'}
              className="w-[52px] h-[52px] rounded-[10px] object-cover shrink-0"
            />
            <div className="flex-1 min-w-0">
              <div
                className="text-xs font-bold truncate"
                style={{ color: PALETTE.ink }}
              >
                {mockup.name || 'Mockup Terpasang'}
              </div>
              <div
                className="text-[11px] truncate"
                style={{ color: PALETTE.muted }}
              >
                {mockup.uri}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMockup(null);
                setManualMockupUri('');
              }}
              className="text-xs font-bold cursor-pointer shrink-0"
              style={{ color: PALETTE.rose }}
            >
              Hapus
            </button>
          </div>
        )}
      </div>

      {/* 4. PEMBAYARAN & DEADLINE — BIRU NAVY + PINK */}
      <div
        className="rounded-[20px] p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.navyBorder,
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-extrabold px-2 py-0.5 rounded-full text-white"
            style={{ backgroundColor: PALETTE.navy }}
          >
            04
          </span>
          <span
            className="text-[15px] font-extrabold"
            style={{ color: PALETTE.ink }}
          >
            Pembayaran &amp; Target Selesai
          </span>
        </div>

        <span
          className="text-xs font-bold"
          style={{ color: PALETTE.muted }}
        >
          Metode Bayar
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          {(['TRANSFER', 'CASH', 'QRIS'] as PaymentMethod[]).map((m) => {
            const active = paymentMethod === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMethod(m)}
                className="px-3.5 py-1.5 rounded-[11px] border text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor: active ? PALETTE.navy : PALETTE.navySoft,
                  borderColor: active ? PALETTE.navy : PALETTE.navyBorder,
                  color: active ? PALETTE.white : PALETTE.navy,
                }}
              >
                {m}
              </button>
            );
          })}
        </div>

        <span
          className="text-xs font-bold"
          style={{ color: PALETTE.muted }}
        >
          Skema Pembayaran
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              { key: 'DP_65', label: `DP 65% (${formatRupiah(dp65Amount)})` },
              { key: 'FULL_100', label: 'LUNAS 100%' },
              { key: 'MANUAL', label: 'MANUAL' },
            ] as const
          ).map((item) => {
            const active = paymentPreset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setPaymentPreset(item.key)}
                className="py-[7px] px-2.5 rounded-[11px] border text-[11px] font-bold text-center truncate cursor-pointer"
                style={{
                  backgroundColor: active ? PALETTE.pink : PALETTE.pinkSoft,
                  borderColor: active ? PALETTE.pink : PALETTE.pinkBorder,
                  color: active ? PALETTE.white : PALETTE.pinkDark,
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1">
            <span
              className="text-xs font-bold"
              style={{ color: PALETTE.muted }}
            >
              Nominal Dibayar (Rp)
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={paidAmountInput}
              onChange={(e) => {
                setPaymentPreset('MANUAL');
                setPaidAmountInput(e.target.value.replace(/[^\d]/g, ''));
              }}
              placeholder="0"
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: PALETTE.navySoft,
                borderColor: PALETTE.navyBorder,
                color: PALETTE.ink,
              }}
            />
          </label>

          <div className="flex flex-col gap-1">
            <span
              className="text-xs font-bold"
              style={{ color: PALETTE.muted }}
            >
              Deadline Selesai
            </span>
            <button
              type="button"
              onClick={() => setCalendarVisible(true)}
              className="w-full px-3.5 py-2.5 rounded-xl border text-left text-sm font-bold cursor-pointer"
              style={{
                backgroundColor: PALETTE.pinkSoft,
                borderColor: PALETTE.pinkBorder,
                color: PALETTE.pinkDark,
              }}
            >
              📅 {deadlineDate}
            </button>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span
            className="text-xs font-bold"
            style={{ color: PALETTE.muted }}
          >
            Catatan Pembayaran
          </span>
          <input
            type="text"
            value={paymentNotes}
            onChange={(e) => setPaymentNotes(e.target.value)}
            placeholder="Contoh: Transfer BCA a/n ..."
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.border,
              color: PALETTE.ink,
            }}
          />
        </label>

        <div
          className="rounded-[14px] p-3 border flex flex-col gap-1.5"
          style={{
            backgroundColor: PALETTE.navySoft,
            borderColor: PALETTE.navyBorder,
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: PALETTE.muted }}>Total Tagihan</span>
            <span className="font-extrabold" style={{ color: PALETTE.ink }}>
              {formatRupiah(grandTotalBill)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: PALETTE.muted }}>Sudah Dibayar</span>
            <span className="font-extrabold" style={{ color: PALETTE.navy }}>
              {formatRupiah(parsedPaidAmount)}
            </span>
          </div>
          <div
            className="flex items-center justify-between pt-1.5 border-t text-sm"
            style={{ borderColor: PALETTE.navyBorder }}
          >
            <span className="font-bold" style={{ color: PALETTE.ink }}>
              Sisa Tagihan
            </span>
            <span
              className="font-extrabold"
              style={{
                color: remainingBalance > 0 ? PALETTE.pinkDark : PALETTE.navy,
              }}
            >
              {formatRupiah(remainingBalance)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2.5 mt-1">
          <button
            type="button"
            onClick={() => handleSaveOrder(true)}
            className="col-span-5 py-3 px-4 rounded-xl border text-xs font-bold cursor-pointer"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
              color: PALETTE.pinkDark,
            }}
          >
            Simpan Draft
          </button>

          <button
            type="button"
            onClick={() => handleSaveOrder(false)}
            className="col-span-7 py-3 px-4 rounded-xl text-xs font-extrabold text-white cursor-pointer"
            style={{ backgroundColor: PALETTE.navy }}
          >
            {editingOrderId ? 'Update Order' : 'Simpan Order'}
          </button>
        </div>
      </div>

      <InlineCalendarPicker
        visible={calendarVisible}
        valueIso={deadlineDate}
        onSelectDate={setDeadlineDate}
        onClose={() => setCalendarVisible(false)}
      />
    </div>
  );
}
