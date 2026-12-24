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

export interface StockToOrderPayload {
  productId: string;
  productName: string;
  color: string;
  size: SizeCode;
  qty: number;
  stockId?: string;
  availableStock?: number;
  isOutOfStock?: boolean;
  unitPrice?: number;
  message?: string;
}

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

const QUICK_POSITIONS = [
  'Dada Kiri',
  'Dada Kanan',
  'Depan Penuh',
  'Punggung Atas',
  'Punggung Penuh',
  'Lengan',
];

const WEEKDAY_LABELS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const DELETED_STOCK_STORAGE_KEY = 'kaoslab_deleted_stock_ids_v1';
const DELETED_PRODUCT_STORAGE_KEYS = [
  '@kaoslab:deleted_product_ids_v1',
  'kaoslab_deleted_product_ids_v1',
];

const PALETTE = {
  white: '#FFFFFF',
  surface: '#F8FAFC',
  ink: '#0F172A',
  muted: '#5B677B',
  navyMuted: '#475569',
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

function readDeletedIds(keys: string[]): Set<string> {
  const out = new Set<string>();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (const k of keys) {
        const raw = window.localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string' && item.trim()) {
              out.add(item.trim());
            }
          }
        }
      }
    }
  } catch {
    // Abaikan error storage
  }
  return out;
}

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

function toSizeCode(raw?: string, fallback: SizeCode = 'L'): SizeCode {
  if (raw && (ALL_SIZES as readonly string[]).includes(raw)) {
    return raw as SizeCode;
  }
  return fallback;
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

function getProductModelLabel(product?: Product | null): string {
  if (!product) return '';
  const rawModel = (product as Product & { model?: string }).model;
  if (rawModel && String(rawModel).trim()) {
    return String(rawModel).trim();
  }
  if (product.sleeve === 'CUSTOM' && product.customSleeveName?.trim()) {
    return product.customSleeveName.trim();
  }
  return `${product.sleeve || 'Pendek'} Fit`;
}

function findMasterProduct(
  products: Product[],
  block: Pick<ShirtOrderBlock, 'productId' | 'productName'>
): Product | undefined {
  if (block.productId) {
    const byId = products.find((p) => p.id === block.productId);
    if (byId) return byId;
  }
  const cleanName = block.productName.trim().toLowerCase();
  if (!cleanName) return undefined;
  return products.find((p) => p.name.trim().toLowerCase() === cleanName);
}

function createEmptyDtfSide(): DtfSideItem {
  return {
    id: uid('SIDE'),
    position: '',
    printSizeLabel: '',
    dtfCode: 'CUSTOM',
    sideNotes: '',
    unitPrice: 0,
    customPrice: undefined,
  };
}

function createEmptyShirtBlock(): ShirtOrderBlock {
  return {
    id: uid('BLK'),
    productId: '',
    productName: '',
    fabric: '',
    gramasi: '',
    sleeve: 'Pendek',
    customSleeveName: '',
    color: '',
    sizeQuantities: {},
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
  matchedProduct?: Product;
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

  const matchedProduct = findMasterProduct(products, block);

  const catalogShirtBase =
    priceMode === 'GROSIR'
      ? Number(
          matchedProduct?.wholesalePrice ?? matchedProduct?.retailPrice ?? 0
        )
      : Number(matchedProduct?.retailPrice ?? 0);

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
        (side.printSizeLabel.trim() &&
          d.label.trim().toLowerCase() ===
            side.printSizeLabel.trim().toLowerCase())
    );
    const dtfPrice =
      priceMode === 'GROSIR'
        ? Number(matchedDtf?.wholesalePrice ?? matchedDtf?.retailPrice ?? 0)
        : Number(matchedDtf?.retailPrice ?? 0);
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
    matchedProduct,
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
  stocks,
  onChangeStocks,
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
    createEmptyShirtBlock(),
  ]);

  const [stockAlertBanner, setStockAlertBanner] = useState<string>('');
  const [blockStockWarnings, setBlockStockWarnings] = useState<
    Record<string, string>
  >({});
  const lastHandledStockEventRef = useRef<string>('');

  const [mockup, setMockup] = useState<UploadedAssetProof | null>(null);
  const [manualMockupUri, setManualMockupUri] = useState<string>('');
  const mockupFileInputRef = useRef<HTMLInputElement | null>(null);

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('TRANSFER');
  const [paymentPreset, setPaymentPreset] =
    useState<OrderPaymentCard['presetMode']>('MANUAL');
  const [deadlineDate, setDeadlineDate] = useState<string>(() =>
    getDefaultDeadlineIso()
  );
  const [calendarVisible, setCalendarVisible] = useState<boolean>(false);
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');

  const activeProducts = useMemo(() => {
    const deletedProdIds = readDeletedIds(DELETED_PRODUCT_STORAGE_KEYS);
    return (Array.isArray(products) ? products : []).filter(
      (p) => p && p.id && !deletedProdIds.has(p.id)
    );
  }, [products]);

  const activeStocks = useMemo(() => {
    const deletedStockIds = readDeletedIds([DELETED_STOCK_STORAGE_KEY]);
    const deletedProdIds = readDeletedIds(DELETED_PRODUCT_STORAGE_KEYS);
    const validProdIds = new Set(activeProducts.map((p) => p.id));

    return (Array.isArray(stocks) ? stocks : []).filter((st) => {
      if (!st || !st.id) return false;
      if (deletedStockIds.has(st.id)) return false;
      if (st.productId && deletedProdIds.has(st.productId)) return false;
      if (
        activeProducts.length > 0 &&
        st.productId &&
        !validProdIds.has(st.productId)
      ) {
        return false;
      }
      return true;
    });
  }, [stocks, activeProducts]);

  const masterProducts = useMemo(
    () => activeProducts.filter((p) => p.isActive !== false),
    [activeProducts]
  );

  const masterProductCatalog = useMemo(
    () => (masterProducts.length > 0 ? masterProducts : activeProducts),
    [masterProducts, activeProducts]
  );

  const masterModels = useMemo(() => {
    const set = new Set<string>();
    for (const p of masterProductCatalog) {
      const m = getProductModelLabel(p);
      if (m) set.add(m);
    }
    return Array.from(set);
  }, [masterProductCatalog]);

  const masterDtfList = useMemo(() => {
    const active = dtfPrices.filter((d) => d.isActive !== false);
    return active.length > 0 ? active : dtfPrices;
  }, [dtfPrices]);

  const getProductAvailableStock = useCallback(
    (
      productId: string,
      productName?: string,
      color?: string,
      size?: SizeCode
    ) => {
      const cleanColor = (color ?? '').trim().toLowerCase();
      return activeStocks.reduce((sum, st) => {
        const stQty = Math.max(0, Number(st.quantity) || 0);
        const matchProd =
          (productId && st.productId === productId) ||
          (productName &&
            st.productName.trim().toLowerCase() ===
              productName.trim().toLowerCase());
        if (!matchProd) return sum;
        if (cleanColor && st.color.trim().toLowerCase() !== cleanColor) {
          return sum;
        }
        if (size && st.size !== size) {
          return sum;
        }
        return sum + stQty;
      }, 0);
    },
    [activeStocks]
  );

  const resetForm = useCallback(() => {
    setEditingOrderId(null);
    setSelectedStatus('NEW');
    onClearEditingOrder?.();
    setCustomerName('');
    setCustomerPhone('');
    setOrderNotes('');
    setShirtBlocks([createEmptyShirtBlock()]);
    setStockAlertBanner('');
    setBlockStockWarnings({});
    setMockup(null);
    setManualMockupUri('');
    setPaymentMethod('TRANSFER');
    setPaymentPreset('MANUAL');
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
    setCustomerName(editingOrder.customerName ?? '');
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
        const cur = Number(rebuiltSizeQty[it.size] ?? 0) || 0;
        rebuiltSizeQty[it.size] = cur + (Number(it.qty) || 0);
      }
      const first = editingOrder.items?.[0];
      setShirtBlocks([
        {
          id: uid('BLK'),
          productId: first?.productId ?? '',
          productName: first?.productName ?? '',
          fabric: first?.fabric ?? '',
          gramasi: first?.gramasi ?? '',
          sleeve: toSleeveType(first?.sleeve, 'Pendek'),
          customSleeveName: first?.customSleeveName ?? '',
          color: first?.color ?? '',
          sizeQuantities: rebuiltSizeQty,
          dtfSides: first?.dtfSides?.length
            ? first.dtfSides
            : [
                {
                  id: uid('SIDE'),
                  position: '',
                  printSizeLabel: first?.dtfLabel ?? '',
                  dtfCode: toDtfSizeCode(first?.dtfSize, 'CUSTOM'),
                  sideNotes: first?.notes ?? '',
                  unitPrice: first?.pricing?.dtfUnitPrice ?? 0,
                  customPrice: first?.pricing?.dtfUnitPrice,
                },
              ],
          blockNotes: first?.notes ?? '',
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
    const initialPaid =
      editingOrder.payment?.paidAmount ?? editingOrder.paidAmount ?? 0;
    setPaidAmountInput(initialPaid > 0 ? String(initialPaid) : '');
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
        products: masterProductCatalog,
        dtfPrices: masterDtfList,
        pricingConfig,
        totalOrderQtyHint: roughTotalQty,
      }),
    }));
  }, [shirtBlocks, masterProductCatalog, masterDtfList, pricingConfig]);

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

  const handleSelectPaymentPreset = useCallback(
    (preset: OrderPaymentCard['presetMode']) => {
      setPaymentPreset(preset);
      if (preset === 'DP_65') {
        setPaidAmountInput(String(dp65Amount));
      } else if (preset === 'FULL_100') {
        setPaidAmountInput(String(grandTotalBill));
      } else {
        setPaidAmountInput('');
      }
    },
    [dp65Amount, grandTotalBill]
  );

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
          Number(metrics.matchedProduct?.shirtHppPerPcs ?? 0) * qty;

        items.push({
          id: `${block.id}-${sz}`,
          productId: metrics.matchedProduct?.id || block.productId || '',
          productName:
            metrics.matchedProduct?.name || block.productName || '',
          sleeve: toSleeveType(
            block.sleeve || metrics.matchedProduct?.sleeve,
            'Pendek'
          ),
          customSleeveName:
            block.customSleeveName || metrics.matchedProduct?.customSleeveName,
          color: block.color || '',
          size: sz,
          qty,
          dtfSize: toDtfSizeCode(firstSide?.dtfCode, 'CUSTOM'),
          dtfLabel: firstSide?.printSizeLabel || 'CUSTOM',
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
            vendorId: activeVendor?.id || '',
            vendorName: activeVendor?.name || '',
            vendorPricePerMeter: activeVendor?.pricePerMeter ?? 0,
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
  }, [computedBlocks, vendors, pricingConfig.activeVendorId]);

  useEffect(() => {
    onActiveDraftChange?.(flattenedItems);
  }, [flattenedItems, onActiveDraftChange]);

  const applyStockPayloadToOrderForm = useCallback(
    (payload: StockToOrderPayload) => {
      if (!payload) return;

      const matchedProd =
        masterProductCatalog.find(
          (p) =>
            (payload.productId && p.id === payload.productId) ||
            (payload.productName &&
              p.name.trim().toLowerCase() ===
                payload.productName.trim().toLowerCase())
        ) ?? null;

      const matchedStock =
        activeStocks.find(
          (s) =>
            (payload.stockId && s.id === payload.stockId) ||
            (s.productId === (matchedProd?.id ?? payload.productId) &&
              s.color.trim().toLowerCase() ===
                String(payload.color ?? '')
                  .trim()
                  .toLowerCase() &&
              (!payload.size || s.size === payload.size))
        ) ?? null;

      const available: number = matchedStock
        ? Math.max(0, Number(matchedStock.quantity) || 0)
        : getProductAvailableStock(
            matchedProd?.id ?? payload.productId,
            matchedProd?.name ?? payload.productName,
            payload.color,
            payload.size
          );

      const targetSize: SizeCode = toSizeCode(
        payload.size ?? matchedStock?.size,
        'L'
      );
      const targetColor: string = String(
        payload.color ?? matchedStock?.color ?? ''
      ).trim();

      if (available <= 0) {
        const msg =
          payload.message ||
          `Peringatan Stok Kosong: ${
            matchedProd?.name || payload.productName || 'Produk'
          }${targetColor ? ` • ${targetColor}` : ''} • Size ${targetSize} stoknya 0 pcs.`;
        setStockAlertBanner(msg);
        return;
      }

      const qtyToSet: number = Math.min(
        available,
        Math.max(1, Number(payload.qty) || 1)
      );
      setStockAlertBanner('');

      setShirtBlocks((prev) => {
        const baseBlock: ShirtOrderBlock = prev[0] ?? createEmptyShirtBlock();
        const prevSizeMap: SizeQuantityForm = baseBlock.sizeQuantities ?? {};
        const prevQtyForTarget: number =
          Number(prevSizeMap[targetSize] ?? 0) || 0;
        const nextQtyForTarget: number = Math.min(
          available,
          prevQtyForTarget + qtyToSet
        );

        const nextSizeQty: SizeQuantityForm = {
          ...prevSizeMap,
          [targetSize]: nextQtyForTarget,
        };

        const updatedFirst: ShirtOrderBlock = {
          ...baseBlock,
          productId: matchedProd?.id || payload.productId || baseBlock.productId,
          productName:
            matchedProd?.name || payload.productName || baseBlock.productName,
          fabric: matchedProd?.fabric ?? baseBlock.fabric,
          gramasi: matchedProd?.gramasi ?? baseBlock.gramasi,
          sleeve: matchedProd
            ? toSleeveType(matchedProd.sleeve, baseBlock.sleeve)
            : baseBlock.sleeve,
          customSleeveName: matchedProd
            ? getProductModelLabel(matchedProd)
            : baseBlock.customSleeveName,
          color: targetColor || baseBlock.color,
          sizeQuantities: nextSizeQty,
          customShirtPrice:
            typeof payload.unitPrice === 'number' && payload.unitPrice > 0
              ? payload.unitPrice
              : baseBlock.customShirtPrice ?? matchedProd?.retailPrice,
        };

        setBlockStockWarnings((prevWarn) => {
          const next = { ...prevWarn };
          delete next[updatedFirst.id];
          return next;
        });

        return [updatedFirst, ...prev.slice(1)];
      });
    },
    [masterProductCatalog, activeStocks, getProductAvailableStock]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleStockEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<Record<string, unknown>>;
      const detail = customEv.detail;
      if (!detail || typeof detail !== 'object') return;

      const sig = JSON.stringify(detail);
      if (lastHandledStockEventRef.current === sig) return;
      lastHandledStockEventRef.current = sig;

      applyStockPayloadToOrderForm({
        productId: String(detail.productId ?? ''),
        productName: String(detail.productName ?? ''),
        color: String(detail.color ?? ''),
        size: toSizeCode(detail.size ? String(detail.size) : undefined, 'L'),
        qty: Number(detail.qty ?? 1),
        stockId: detail.stockId ? String(detail.stockId) : undefined,
        availableStock:
          typeof detail.availableStock === 'number'
            ? detail.availableStock
            : undefined,
        isOutOfStock: Boolean(detail.isOutOfStock),
        unitPrice:
          typeof detail.unitPrice === 'number' ? detail.unitPrice : undefined,
        message: detail.message ? String(detail.message) : undefined,
      });
    };

    window.addEventListener('kaoslab:stock-alert', handleStockEvent);
    window.addEventListener('kaoslab:send-to-order', handleStockEvent);
    return () => {
      window.removeEventListener('kaoslab:stock-alert', handleStockEvent);
      window.removeEventListener('kaoslab:send-to-order', handleStockEvent);
    };
  }, [applyStockPayloadToOrderForm]);

  const handleAddShirtBlock = useCallback(() => {
    setShirtBlocks((prev) => [...prev, createEmptyShirtBlock()]);
  }, []);

  const handleRemoveShirtBlock = useCallback((blockId: string) => {
    setShirtBlocks((prev) =>
      prev.length <= 1 ? prev : prev.filter((b) => b.id !== blockId)
    );
    setBlockStockWarnings((prev) => {
      const next = { ...prev };
      delete next[blockId];
      return next;
    });
  }, []);

  const updateShirtBlock = useCallback(
    (blockId: string, updater: (blk: ShirtOrderBlock) => ShirtOrderBlock) => {
      setShirtBlocks((prev) =>
        prev.map((blk) => (blk.id === blockId ? updater(blk) : blk))
      );
    },
    []
  );

  const handleSelectMasterProduct = useCallback(
    (blockId: string, prod: Product) => {
      const availQty = getProductAvailableStock(prod.id, prod.name);
      if (availQty <= 0) {
        setBlockStockWarnings((prev) => ({
          ...prev,
          [blockId]: `Stok kaos "${prod.name}" kosong (0 pcs). Tidak bisa dipilih/diisi sampai stok tersedia.`,
        }));
        return;
      }

      setBlockStockWarnings((prev) => {
        const next = { ...prev };
        delete next[blockId];
        return next;
      });

      const matchedItem = activeStocks.find((st) => {
        const r = st as unknown as Record<string, unknown>;
        return (
          st.productId === prod.id ||
          String(st.productName ?? r.skuLabel ?? '')
            .trim()
            .toLowerCase() === prod.name.trim().toLowerCase()
        );
      });
      const itemPrice = matchedItem
        ? Number(
            (matchedItem as unknown as Record<string, unknown>).unitPrice ?? 0
          ) || 0
        : 0;

      const firstReadyStock =
        matchedItem && (Number(matchedItem.quantity) || 0) > 0
          ? matchedItem
          : activeStocks.find(
              (st) =>
                (st.productId === prod.id ||
                  st.productName.trim().toLowerCase() ===
                    prod.name.trim().toLowerCase()) &&
                (Number(st.quantity) || 0) > 0
            );

      const modelLabel = getProductModelLabel(prod);
      updateShirtBlock(blockId, (blk) => {
        const isSame = blk.productId === prod.id;
        if (isSame) {
          return {
            ...blk,
            productId: '',
            productName: '',
            fabric: '',
            gramasi: '',
            sleeve: 'Pendek',
            customSleeveName: '',
            color: '',
            customShirtPrice: undefined,
          };
        }
        return {
          ...blk,
          productId: prod.id,
          productName: prod.name,
          fabric: prod.fabric ?? blk.fabric,
          gramasi: prod.gramasi ?? blk.gramasi,
          sleeve: toSleeveType(prod.sleeve, blk.sleeve),
          customSleeveName: modelLabel || blk.customSleeveName,
          color: firstReadyStock?.color || blk.color,
          customShirtPrice: itemPrice > 0 ? itemPrice : blk.customShirtPrice,
        };
      });
    },
    [getProductAvailableStock, activeStocks, updateShirtBlock]
  );
  
  const handleSelectMasterModel = useCallback(
    (blockId: string, modelLabel: string) => {
      updateShirtBlock(blockId, (blk) => {
        const currentModel = getProductModelLabel(
          findMasterProduct(masterProductCatalog, blk)
        );
        const isSame =
          blk.customSleeveName === modelLabel || currentModel === modelLabel;
        if (isSame) {
          return {
            ...blk,
            customSleeveName: '',
          };
        }

        const matchedProd = masterProductCatalog.find(
          (p) => getProductModelLabel(p) === modelLabel
        );

        const nextSleeve: SleeveType = matchedProd
          ? toSleeveType(matchedProd.sleeve, blk.sleeve)
          : modelLabel.toLowerCase().includes('panjang')
            ? 'Panjang'
            : modelLabel.toLowerCase().includes('pendek')
              ? 'Pendek'
              : 'CUSTOM';

        return {
          ...blk,
          sleeve: nextSleeve,
          customSleeveName: modelLabel,
        };
      });
    },
    [masterProductCatalog, updateShirtBlock]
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
          productId: metrics.matchedProduct?.id || block.productId || '',
          productName: metrics.matchedProduct?.name || block.productName || '',
          fabric: metrics.matchedProduct?.fabric ?? block.fabric ?? '',
          gramasi: metrics.matchedProduct?.gramasi ?? block.gramasi ?? '',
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

      const prevWasActiveStockOrder =
        Boolean(existingOrder) &&
        !existingOrder?.isDraft &&
        existingOrder?.status !== 'DRAFT' &&
        existingOrder?.status !== 'CANCEL';

      const willDeductStock = nextStatus !== 'DRAFT' && nextStatus !== 'CANCEL';

      if (prevWasActiveStockOrder || willDeductStock) {
        const collectDeductionFromBlocks = (
          blocks: ShirtOrderBlock[],
          st: StockItem
        ): number => {
          const stAny = st as unknown as Record<string, unknown>;
          const sProdId = String(stAny.productId ?? stAny.product_id ?? '').trim();
          const sProdName = String(
            stAny.productName ?? stAny.skuLabel ?? stAny.sku_label ?? ''
          )
            .replace(/\s*\([^)]*\)\s*$/, '')
            .trim()
            .toLowerCase();
          const sColor = String(
            stAny.color ?? stAny.colorName ?? stAny.color_name ?? ''
          )
            .trim()
            .toLowerCase();
          const sSize = String(
            stAny.size ?? stAny.sizeCode ?? stAny.size_code ?? ''
          )
            .trim()
            .toUpperCase();

          let qtyToDeduct = 0;
          for (const blk of blocks) {
            const bProdId = (blk.productId || '').trim();
            const bProdName = (blk.productName || '').trim().toLowerCase();
            const bColor = (blk.color || '').trim().toLowerCase();

            const prodMatch =
              (Boolean(bProdId) && Boolean(sProdId) && bProdId === sProdId) ||
              (Boolean(bProdName) &&
                (sProdName === bProdName || sProdName.includes(bProdName)));
            if (!prodMatch) continue;
            if (bColor && sColor && sColor !== bColor) continue;

            if (sSize) {
              qtyToDeduct += Math.max(
                0,
                Math.floor(Number(blk.sizeQuantities?.[sSize as SizeCode] ?? 0))
              );
            } else {
              for (const sz of ALL_SIZES) {
                qtyToDeduct += Math.max(
                  0,
                  Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))
                );
              }
            }
          }
          return qtyToDeduct;
        };

        const prevBlocks: ShirtOrderBlock[] =
          prevWasActiveStockOrder && Array.isArray(existingOrder?.shirtBlocks)
            ? existingOrder.shirtBlocks
            : [];

        const applyStockDelta = (list: StockItem[]): StockItem[] =>
          list.map((st) => {
            const stAny = st as unknown as Record<string, unknown>;
            const refundQty = prevWasActiveStockOrder
              ? collectDeductionFromBlocks(prevBlocks, st)
              : 0;
            const nextDeductQty = willDeductStock
              ? collectDeductionFromBlocks(enrichedBlocks, st)
              : 0;

            const netDelta = nextDeductQty - refundQty;
            if (netDelta === 0) return st;

            const currentQty = Math.max(
              0,
              Number(stAny.quantity ?? stAny.qtyOnHand ?? stAny.qty_on_hand ?? 0) ||
                0
            );
            const nextQty = Math.max(0, currentQty - netDelta);

            return {
              ...st,
              quantity: nextQty,
              qtyOnHand: nextQty,
              qty_on_hand: nextQty,
              updatedAt: nowIso,
              updated_at: nowIso,
            } as StockItem;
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
      stocks,
      onChangeStocks,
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

      <InlineCalendarPicker
        visible={calendarVisible}
        valueIso={deadlineDate}
        onSelectDate={setDeadlineDate}
        onClose={() => setCalendarVisible(false)}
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
            <p className="text-[11px]" style={{ color: PALETTE.muted }}>
              Pilih produk &amp; model kaos dari master, lengkapi ukuran &amp; DTF, lalu simpan order.
            </p>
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

      {stockAlertBanner && (
        <div
          role="alert"
          className="rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2 text-xs font-extrabold"
          style={{
            backgroundColor: PALETTE.roseSoft,
            borderColor: PALETTE.rose,
            color: PALETTE.rose,
          }}
        >
          <span>{stockAlertBanner}</span>
          <button
            type="button"
            onClick={() => setStockAlertBanner('')}
            className="text-[11px] font-bold underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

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
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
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
          <span className="text-[11px]" style={{ color: PALETTE.muted }}>
            Wajib diisi untuk identifikasi order dan nota konsumen.
          </span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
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
          <span className="text-[11px]" style={{ color: PALETTE.muted }}>
            Digunakan untuk konfirmasi progres produksi atau pengiriman invoice.
          </span>
        </label>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
            Status Order
          </span>
          <span className="text-[11px]" style={{ color: PALETTE.muted }}>
            Pilih tahap order saat ini.
          </span>
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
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
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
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

        <p className="text-[11px]" style={{ color: PALETTE.muted }}>
          Nama kaos, warna &amp; size, stok (qty), dan harga satuan terhubung ke Stok Kaos &amp; master katalog.
        </p>

        {computedBlocks.map(({ block, metrics }, idx) => {
          const activeModelLabel =
            block.customSleeveName || getProductModelLabel(metrics.matchedProduct);

          const stockEntriesForProduct = stocks.filter((st) => {
            const r = st as unknown as Record<string, unknown>;
            const stProdId = String(st.productId ?? r.product_id ?? '').trim();
            const stProdName = String(
              st.productName ?? r.skuLabel ?? ''
            )
              .trim()
              .toLowerCase();
            const blkProdId = (
              metrics.matchedProduct?.id ||
              block.productId ||
              ''
            ).trim();
            const blkProdName = (
              metrics.matchedProduct?.name ||
              block.productName ||
              ''
            )
              .trim()
              .toLowerCase();
            return (
              (Boolean(blkProdId) && stProdId === blkProdId) ||
              (Boolean(blkProdName) && stProdName === blkProdName)
            );
          });

          const stockColorOptions = Array.from(
            new Set(
              stockEntriesForProduct
                .map((st) => String(st.color ?? '').trim())
                .filter(Boolean)
            )
          );

          const colorOptions = Array.from(
            new Set([
              ...(metrics.matchedProduct?.colors ?? []),
              ...stockColorOptions,
            ])
          );

          const matchedStockEntry =
            stockEntriesForProduct.find(
              (st) =>
                !block.color.trim() ||
                String(st.color ?? '').trim().toLowerCase() ===
                  block.color.trim().toLowerCase()
            ) ?? stockEntriesForProduct[0];

          const stockUnitPrice = matchedStockEntry
            ? Number(
                (matchedStockEntry as unknown as Record<string, unknown>)
                  .unitPrice ?? 0
              ) || 0
            : 0;

          const matchedColorSizeSummary = stockEntriesForProduct
            .filter(
              (st) =>
                !block.color.trim() ||
                String(st.color ?? '').trim().toLowerCase() ===
                  block.color.trim().toLowerCase()
            )
            .map((st) => {
              const r = st as unknown as Record<string, unknown>;
              const q = Math.max(
                0,
                Number(st.quantity ?? r.qty ?? r.stock ?? 0) || 0
              );
              return `${String(st.color ?? 'Warna')} ${String(st.size ?? 'L')}: ${q} pcs`;
            });

          return (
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

              {/* PILIH NAMA PRODUK DARI MASTER & STOK KAOS */}
              <div className="flex flex-col gap-1">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Nama Kaos (Stok &amp; Master Katalog)
                </span>
                <span className="text-[11px]" style={{ color: PALETTE.muted }}>
                  Klik produk untuk memilih nama kaos, stok tersedia, warna &amp; size, serta harga satuan.
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5">
                  {masterProductCatalog.map((prod) => {
                    const availQty = getProductAvailableStock(
                      prod.id,
                      prod.name
                    );
                    const isOutOfStock = availQty <= 0;
                    const selected =
                      !isOutOfStock &&
                      (metrics.matchedProduct?.id === prod.id ||
                        (Boolean(block.productName.trim()) &&
                          prod.name.trim().toLowerCase() ===
                            block.productName.trim().toLowerCase()));
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        disabled={isOutOfStock}
                        onClick={() => {
                          handleSelectMasterProduct(block.id, prod);
                          const matchedItem = stocks.find((st) => {
                            const r = st as unknown as Record<string, unknown>;
                            return (
                              st.productId === prod.id ||
                              String(st.productName ?? r.skuLabel ?? '')
                                .trim()
                                .toLowerCase() === prod.name.trim().toLowerCase()
                            );
                          });
                          const itemPrice = matchedItem
                            ? Number(
                                (matchedItem as unknown as Record<string, unknown>)
                                  .unitPrice ?? 0
                              ) || 0
                            : 0;
                          if (itemPrice > 0) {
                            updateShirtBlock(block.id, (b) => ({
                              ...b,
                              customShirtPrice: itemPrice,
                            }));
                          }
                        }}
                        className="px-3 py-1.5 rounded-[10px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition disabled:opacity-55 disabled:cursor-not-allowed"
                        style={{
                          backgroundColor: isOutOfStock
                            ? PALETTE.roseSoft
                            : selected
                              ? PALETTE.navy
                              : PALETTE.white,
                          borderColor: isOutOfStock
                            ? PALETTE.rose
                            : selected
                              ? PALETTE.navy
                              : PALETTE.navyBorder,
                          color: isOutOfStock
                            ? PALETTE.rose
                            : selected
                              ? PALETTE.white
                              : PALETTE.ink,
                        }}
                      >
                        {prod.name} (
                        {isOutOfStock ? 'Stok Kosong' : `${availQty} pcs`})
                      </button>
                    );
                  })}
                </div>
                {blockStockWarnings[block.id] && (
                  <div
                    role="alert"
                    className="rounded-xl px-3 py-2 border text-[11px] font-extrabold mt-1"
                    style={{
                      backgroundColor: PALETTE.roseSoft,
                      borderColor: PALETTE.rose,
                      color: PALETTE.rose,
                    }}
                  >
                    {blockStockWarnings[block.id]}
                  </div>
                )}
                {(metrics.matchedProduct || matchedStockEntry) && (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: PALETTE.navy }}
                  >
                    Kaos terpilih:{' '}
                    {metrics.matchedProduct?.name ||
                      block.productName ||
                      matchedStockEntry?.productName}
                    {metrics.matchedProduct?.fabric
                      ? ` • ${metrics.matchedProduct.fabric}`
                      : ''}
                    {' • Harga Satuan: '}
                    {formatRupiah(
                      block.customShirtPrice ??
                        (stockUnitPrice > 0
                          ? stockUnitPrice
                          : metrics.priceMode === 'GROSIR'
                            ? Number(
                                metrics.matchedProduct?.wholesalePrice ??
                                  metrics.matchedProduct?.retailPrice ??
                                  0
                              )
                            : Number(metrics.matchedProduct?.retailPrice ?? 0))
                    )}
                    /pc
                  </span>
                )}
              </div>

              {/* PILIH MODEL KAOS DARI MASTER */}
              <div className="flex flex-col gap-1">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Model Kaos (Master)
                </span>
                <span className="text-[11px]" style={{ color: PALETTE.muted }}>
                  Pilih model kaos sesuai master produk atau tipe lengan.
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-0.5">
                  {masterModels.map((modelName) => {
                    const active = activeModelLabel === modelName;
                    return (
                      <button
                        key={modelName}
                        type="button"
                        onClick={() =>
                          handleSelectMasterModel(block.id, modelName)
                        }
                        className="px-3 py-1.5 rounded-[10px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0 transition"
                        style={{
                          backgroundColor: active
                            ? PALETTE.pink
                            : PALETTE.white,
                          borderColor: active
                            ? PALETTE.pink
                            : PALETTE.navyBorder,
                          color: active ? PALETTE.white : PALETTE.ink,
                        }}
                      >
                        {modelName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex flex-col gap-1">
                  <span
                    className="text-xs font-bold"
                    style={{ color: PALETTE.muted }}
                  >
                    Warna Kaos &amp; Stok Tersedia
                  </span>
                  {colorOptions.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      {colorOptions.map((col) => {
                        const active =
                          block.color.trim().toLowerCase() ===
                          col.trim().toLowerCase();
                        const colStock = stockEntriesForProduct.find(
                          (st) =>
                            String(st.color ?? '').trim().toLowerCase() ===
                            col.trim().toLowerCase()
                        );
                        const colPrice = colStock
                          ? Number(
                              (colStock as unknown as Record<string, unknown>)
                                .unitPrice ?? 0
                            ) || 0
                          : 0;
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() =>
                              updateShirtBlock(block.id, (b) => ({
                                ...b,
                                color: active ? '' : col,
                                customShirtPrice:
                                  !active && colPrice > 0
                                    ? colPrice
                                    : b.customShirtPrice,
                              }))
                            }
                            className="px-2.5 py-1 rounded-[9px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                            style={{
                              backgroundColor: active
                                ? PALETTE.navy
                                : PALETTE.white,
                              borderColor: active
                                ? PALETTE.navy
                                : PALETTE.navyBorder,
                              color: active ? PALETTE.white : PALETTE.ink,
                            }}
                          >
                            {col}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input
                    type="text"
                    value={block.color}
                    onChange={(e) => {
                      const nextColor = e.target.value;
                      const foundByColor = stockEntriesForProduct.find(
                        (st) =>
                          String(st.color ?? '').trim().toLowerCase() ===
                          nextColor.trim().toLowerCase()
                      );
                      const foundPrice = foundByColor
                        ? Number(
                            (foundByColor as unknown as Record<string, unknown>)
                              .unitPrice ?? 0
                          ) || 0
                        : 0;
                      updateShirtBlock(block.id, (b) => ({
                        ...b,
                        color: nextColor,
                        customShirtPrice:
                          foundPrice > 0 ? foundPrice : b.customShirtPrice,
                      }));
                    }}
                    placeholder="Ketik atau pilih warna kaos..."
                    className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                    style={{
                      backgroundColor: PALETTE.white,
                      borderColor: PALETTE.navyBorder,
                      color: PALETTE.ink,
                    }}
                  />
                  {matchedColorSizeSummary.length > 0 && (
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: PALETTE.navy }}
                    >
                      Stok per Warna &amp; Size: {matchedColorSizeSummary.join(' • ')}
                    </span>
                  )}
                </div>

                <label className="flex flex-col gap-1">
                  <span
                    className="text-xs font-bold"
                    style={{ color: PALETTE.muted }}
                  >
                    Harga Satuan Kaos / Pc (Rp)
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      block.customShirtPrice !== undefined
                        ? String(block.customShirtPrice)
                        : stockUnitPrice > 0
                          ? String(stockUnitPrice)
                          : ''
                    }
                    onChange={(e) => {
                      const num = Number(e.target.value.replace(/[^\d]/g, ''));
                      updateShirtBlock(block.id, (b) => ({
                        ...b,
                        customShirtPrice: num > 0 ? num : undefined,
                      }));
                    }}
                    placeholder="0"
                    className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
                    style={{
                      backgroundColor: PALETTE.white,
                      borderColor: PALETTE.navyBorder,
                      color: PALETTE.ink,
                    }}
                  />
                  <span className="text-[11px]" style={{ color: PALETTE.muted }}>
                    Otomatis menarik harga satuan dari Stok Kaos / master, bisa diubah manual.
                  </span>
                </label>
              </div>

                           {/* INPUT QTY PER UKURAN */}
              <div className="flex flex-col gap-1">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.muted }}
                >
                  Jumlah per Ukuran (pcs)
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5">
                  {ALL_SIZES.map((sz) => {
                    const q = Number(block.sizeQuantities?.[sz] ?? 0) || 0;
                    const availSz = getProductAvailableStock(
                      metrics.matchedProduct?.id || block.productId || '',
                      metrics.matchedProduct?.name || block.productName || '',
                      block.color || '',
                      sz
                    );
                    return (
                      <label
                        key={sz}
                        className="flex flex-col gap-0.5 rounded-lg border p-1.5"
                        style={{
                          backgroundColor: PALETTE.white,
                          borderColor: PALETTE.navyBorder,
                        }}
                      >
                        <span
                          className="text-[10px] font-extrabold text-center"
                          style={{ color: PALETTE.navy }}
                        >
                          {sz} ({availSz})
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={q > 0 ? String(q) : ''}
                          onChange={(e) =>
                            handleSizeQtyChange(block.id, sz, e.target.value)
                          }
                          placeholder="0"
                          className="w-full text-center text-xs font-bold rounded border py-1 outline-none"
                          style={{
                            backgroundColor: PALETTE.surface,
                            borderColor: PALETTE.border,
                            color: PALETTE.ink,
                          }}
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

                    <div className="flex flex-col gap-1">
                      <span
                        className="text-[11px] font-bold"
                        style={{ color: PALETTE.muted }}
                      >
                        Posisi Sablon
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {positionOptions.map((pos) => {
                          const active = side.position === pos;
                          return (
                            <button
                              key={pos}
                              type="button"
                              onClick={() =>
                                handleUpdateDtfSide(block.id, side.id, {
                                  position: active ? '' : pos,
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
                    </div>

                    <div className="flex flex-col gap-1">
                      <span
                        className="text-[11px] font-bold"
                        style={{ color: PALETTE.muted }}
                      >
                        Ukuran &amp; Tarif DTF (Master)
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {masterDtfList.map((dtfItem, dtfIdx) => {
                          const active =
                            (side.dtfCode &&
                              side.dtfCode === dtfItem.code &&
                              Boolean(side.printSizeLabel)) ||
                            (Boolean(side.printSizeLabel) &&
                              side.printSizeLabel.trim().toLowerCase() ===
                                dtfItem.label.trim().toLowerCase());
                          const nextPrice =
                            metrics.priceMode === 'GROSIR'
                              ? (dtfItem.wholesalePrice ??
                                dtfItem.retailPrice ??
                                0)
                              : (dtfItem.retailPrice ?? 0);

                          return (
                            <button
                              key={`${dtfItem.code}-${dtfItem.label}-${dtfIdx}`}
                              type="button"
                              onClick={() => {
                                if (active) {
                                  handleUpdateDtfSide(block.id, side.id, {
                                    dtfCode: 'CUSTOM',
                                    printSizeLabel: '',
                                    unitPrice: 0,
                                    customPrice: undefined,
                                  });
                                  return;
                                }
                                handleUpdateDtfSide(block.id, side.id, {
                                  dtfCode: toDtfSizeCode(
                                    dtfItem.code,
                                    'CUSTOM'
                                  ),
                                  printSizeLabel: dtfItem.label,
                                  unitPrice: nextPrice,
                                  customPrice: nextPrice,
                                });
                              }}
                              className="px-2.5 py-1 rounded-[9px] border text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                              style={{
                                backgroundColor: active
                                  ? PALETTE.pink
                                  : PALETTE.surface,
                                borderColor: active
                                  ? PALETTE.pink
                                  : PALETTE.border,
                                color: active ? PALETTE.white : PALETTE.ink,
                              }}
                            >
                              {dtfItem.label} ({formatRupiah(nextPrice)})
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: PALETTE.muted }}
                        >
                          Tarif DTF / Pc (Rp)
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={
                            typeof side.customPrice === 'number' &&
                            side.customPrice > 0
                              ? String(side.customPrice)
                              : (side.unitPrice ?? 0) > 0
                                ? String(side.unitPrice)
                                : ''
                          }
                          onChange={(e) => {
                            const num = Number(
                              e.target.value.replace(/[^\d]/g, '')
                            );
                            handleUpdateDtfSide(block.id, side.id, {
                              unitPrice: num > 0 ? num : 0,
                              customPrice: num > 0 ? num : undefined,
                            });
                          }}
                          placeholder="0"
                          className="w-full px-3 py-1.5 rounded-lg border text-xs outline-none"
                          style={{
                            backgroundColor: PALETTE.surface,
                            borderColor: PALETTE.border,
                            color: PALETTE.ink,
                          }}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: PALETTE.muted }}
                        >
                          Catatan Sisi DTF
                        </span>
                        <input
                          type="text"
                          value={side.sideNotes ?? ''}
                          onChange={(e) =>
                            handleUpdateDtfSide(block.id, side.id, {
                              sideNotes: e.target.value,
                            })
                          }
                          placeholder="Ukuran cm / detail sablon..."
                          className="w-full px-3 py-1.5 rounded-lg border text-xs outline-none"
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

              <div className="flex items-center justify-between pt-1 border-t border-slate-200/80">
                <span
                  className="text-xs font-bold"
                  style={{ color: PALETTE.navyMuted }}
                >
                  Subtotal Blok #{idx + 1}
                </span>
                <span
                  className="text-sm font-extrabold"
                  style={{ color: PALETTE.navy }}
                >
                  {formatRupiah(metrics.subtotal)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. MOCKUP DESAIN — PINK */}
      <div
        className="rounded-[20px] p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.pinkBorder,
        }}
      >
        <div className="flex items-center justify-between gap-2">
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

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePickMockup}
              className="px-3 py-1.5 rounded-[10px] text-xs font-extrabold text-white cursor-pointer"
              style={{ backgroundColor: PALETTE.pink }}
            >
              Pilih Gambar
            </button>
            <button
              type="button"
              onClick={handleApplyManualMockup}
              className="px-3 py-1.5 rounded-[10px] border text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: PALETTE.pinkSoft,
                borderColor: PALETTE.pinkBorder,
                color: PALETTE.pinkDark,
              }}
            >
              Pakai Link
            </button>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
            Link / Path Gambar Mockup
          </span>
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
        </label>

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

        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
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
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
            Skema Pembayaran
          </span>
          <span className="text-[11px]" style={{ color: PALETTE.muted }}>
            Klik opsi skema jika ingin mengisi otomatis nominal bayar, atau isi manual di kolom nominal.
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5">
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
                  onClick={() => handleSelectPaymentPreset(item.key)}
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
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
                backgroundColor: PALETTE.pinkSoft,
                borderColor: PALETTE.pinkBorder,
                color: PALETTE.ink,
              }}
            />
            <span className="text-[11px]" style={{ color: PALETTE.muted }}>
              Sisa tagihan: {formatRupiah(remainingBalance)}
            </span>
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
              Target Selesai (Deadline)
            </span>
            <button
              type="button"
              onClick={() => setCalendarVisible(true)}
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-bold text-left outline-none cursor-pointer"
              style={{
                backgroundColor: PALETTE.white,
                borderColor: PALETTE.navyBorder,
                color: PALETTE.ink,
              }}
            >
              {deadlineDate}
            </button>
            <span className="text-[11px]" style={{ color: PALETTE.muted }}>
              Klik untuk memilih tanggal target selesai.
            </span>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PALETTE.muted }}>
            Catatan Pembayaran
          </span>
          <input
            type="text"
            value={paymentNotes}
            onChange={(e) => setPaymentNotes(e.target.value)}
            placeholder="Contoh: Transfer BCA a/n admin, bukti sudah dicek..."
            className="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.border,
              color: PALETTE.ink,
            }}
          />
        </label>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleSaveOrder(true)}
            className="py-3 px-4 rounded-xl border text-xs sm:text-sm font-extrabold cursor-pointer shrink-0"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.navyBorder,
              color: PALETTE.navy,
            }}
          >
            Simpan Draft
          </button>

          <button
            type="button"
            onClick={() => handleSaveOrder(false)}
            className="flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer"
            style={{ backgroundColor: PALETTE.pink }}
          >
            {editingOrderId ? 'Simpan Perubahan Order' : 'Simpan Pesanan'}
          </button>
        </div>
      </div>
    </div>
  );
}
