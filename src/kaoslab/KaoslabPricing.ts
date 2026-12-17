import type {
  DtfLayoutRequirement,
  DtfPriceItem,
  DtfSizeCode,
  FulfillmentInfo,
  OrderDoubleVerification,
  OrderHppSnapshot,
  OrderItem,
  OrderPricingSnapshot,
  OrderRecord,
  OrderStatus,
  PriceMode,
  PricingConfig,
  Product,
  SizeCode,
  SizeSurchargeMap,
  StockItem,
  StockPurchaseRecommendation,
  Vendor,
} from '../../types';

// ==========================================
// 1. DATA ACUAN AWAL KAOSLAB
// ==========================================

export const ALL_SIZES: SizeCode[] = [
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

export const DEFAULT_COLORS: string[] = [
  'Hitam',
  'Putih',
  'Navy',
  'Maroon',
  'Abu Misty',
  'Olive',
  'Sage Green',
];

export const ORDER_STATUS_LIST: OrderStatus[] = [
  'NEW',
];

export const DEFAULT_SIZE_SURCHARGES: SizeSurchargeMap = {
  S: 0,
  M: 0,
  L: 0,
  XL: 0,
  '2XL': 5000,
  '3XL': 10000,
  '4XL': 15000,
  '5XL': 20000,
  '6XL': 25000,
};

export const DEFAULT_WHOLESALE_MIN_QTY = 12;

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'PRD-24SP',
    name: 'Kaos 24s Pendek Premium',
    category: 'Kaos Custom / DTF',
    fabric: 'Cotton Combed 24s',
    model: 'Regular Fit',
    sleeve: 'Pendek',
    brand: 'Premium',
    retailPrice: 50000,
    wholesalePrice: 47000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s lengan pendek kualitas premium (dasar S–XL).',
  },
  {
    id: 'PRD-24LP',
    name: 'Kaos 24s Panjang Premium',
    category: 'Kaos Custom / DTF',
    fabric: 'Cotton Combed 24s',
    model: 'Regular Fit',
    sleeve: 'Panjang',
    brand: 'Premium',
    retailPrice: 60000,
    wholesalePrice: 57000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s lengan panjang kualitas premium (dasar S–XL).',
  },
  {
    id: 'PRD-30SP',
    name: 'Kaos 30s Pendek Soft Cotton',
    category: 'Kaos Custom / DTF',
    fabric: 'Soft Cotton 30s',
    model: 'Regular Fit',
    sleeve: 'Pendek',
    brand: 'Soft Cotton',
    retailPrice: 45000,
    wholesalePrice: 42000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 30s lengan pendek soft cotton (dasar S–XL).',
  },
  {
    id: 'PRD-30LP',
    name: 'Kaos 30s Panjang Soft Cotton',
    category: 'Kaos Custom / DTF',
    fabric: 'Soft Cotton 30s',
    model: 'Regular Fit',
    sleeve: 'Panjang',
    brand: 'Soft Cotton',
    retailPrice: 55000,
    wholesalePrice: 52000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 30s lengan panjang soft cotton (dasar S–XL).',
  },
  {
    id: 'PRD-24SK',
    name: 'Kaos 24s Pendek Cotton Knitto',
    category: 'Kaos Custom / DTF',
    fabric: 'Cotton Knitto 24s',
    model: 'Regular Fit',
    sleeve: 'Pendek',
    brand: 'Knitto',
    retailPrice: 55000,
    wholesalePrice: 52000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s pendek bahan Cotton Knitto (dasar S–XL).',
  },
  {
    id: 'PRD-24LK',
    name: 'Kaos 24s Panjang Cotton Knitto',
    category: 'Kaos Custom / DTF',
    fabric: 'Cotton Knitto 24s',
    model: 'Regular Fit',
    sleeve: 'Panjang',
    brand: 'Knitto',
    retailPrice: 65000,
    wholesalePrice: 62000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s panjang bahan Cotton Knitto (dasar S–XL).',
  },
  {
    id: 'PRD-24LRP',
    name: 'Kaos 24s Panjang Rib Premium',
    category: 'Kaos Rib / DTF',
    fabric: 'Cotton Rib 24s',
    model: 'Ribbed',
    sleeve: 'Panjang',
    brand: 'Premium',
    retailPrice: 65000,
    wholesalePrice: 62000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s panjang rib premium (dasar S–XL).',
  },
  {
    id: 'PRD-24LRK',
    name: 'Kaos 24s Panjang Rib Cotton Knitto',
    category: 'Kaos Rib / DTF',
    fabric: 'Cotton Knitto Rib 24s',
    model: 'Ribbed',
    sleeve: 'Panjang',
    brand: 'Knitto',
    retailPrice: 70000,
    wholesalePrice: 67000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s panjang rib Cotton Knitto (dasar S–XL).',
  },
  {
    id: 'PRD-KDSP',
    name: 'Kaos 24s Pendek Kids Premium',
    category: 'Kids / DTF',
    fabric: 'Cotton Combed 24s Kids',
    model: 'Kids Fit',
    sleeve: 'Pendek',
    brand: 'Premium',
    retailPrice: 45000,
    wholesalePrice: 42000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s pendek kids premium (dasar S–XL).',
  },
  {
    id: 'PRD-KDSK',
    name: 'Kaos 24s Pendek Kids Cotton Knitto',
    category: 'Kids / DTF',
    fabric: 'Cotton Knitto 24s Kids',
    model: 'Kids Fit',
    sleeve: 'Pendek',
    brand: 'Knitto',
    retailPrice: 50000,
    wholesalePrice: 47000,
    isActive: true,
    availableSizes: ALL_SIZES,
    colors: DEFAULT_COLORS,
    description: 'Kaos 24s pendek kids Cotton Knitto (dasar S–XL).',
  },
];

export const DEFAULT_DTF_PRICES: DtfPriceItem[] = [
  {
    code: 'LOGO',
    label: 'Logo',
    referenceArea: '± 10×10 cm',
    retailPrice: 7500,
    wholesalePrice: 6000,
    isActive: true,
  },
  {
    code: 'A5',
    label: 'A5',
    referenceArea: '± 14.8×21 cm',
    retailPrice: 15000,
    wholesalePrice: 12000,
    isActive: true,
  },
  {
    code: 'A4',
    label: 'A4',
    referenceArea: '± 21×29.7 cm',
    retailPrice: 20000,
    wholesalePrice: 18000,
    isActive: true,
  },
  {
    code: 'A3',
    label: 'A3',
    referenceArea: '± 29.7×42 cm',
    retailPrice: 28000,
    wholesalePrice: 25000,
    isActive: true,
  },
  {
    code: 'A2',
    label: 'A2',
    referenceArea: '± 42×59.4 cm',
    retailPrice: 35000,
    wholesalePrice: 30000,
    isActive: true,
  },
];

export const DEFAULT_VENDORS: Vendor[] = [
  {
    id: 'VND-MAIN',
    name: 'Vendor DTF Utama (58×100 cm)',
    isActive: true,
    pricePerMeter: 28000,
    widthCm: 58,
    lengthCm: 100,
    notes: 'Standar 58×100 cm = Rp28.000/meter (kurang dari 1m dihitung 1 meter)',
    updatedAt: '2026-11-27',
  },
  {
    id: 'VND-ALT',
    name: 'Vendor DTF Alternatif',
    isActive: true,
    pricePerMeter: 30000,
    widthCm: 58,
    lengthCm: 100,
    notes: 'Vendor cadangan bila antrean/stok vendor utama penuh',
    updatedAt: '2026-11-27',
  },
];

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  wholesaleMinQty: DEFAULT_WHOLESALE_MIN_QTY,
  sizeSurcharges: DEFAULT_SIZE_SURCHARGES,
  activeVendorId: DEFAULT_VENDORS[0].id,
  defaultExtraCostPerOrder: 0,
};

// ==========================================
// 2. FORMAT & HELPER DASAR
// ==========================================

function toSafeNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizePositiveInt(val: unknown, fallback = 1): number {
  return Math.max(1, Math.floor(toSafeNum(val, fallback)));
}

function computeMarginPercent(profit: number, revenue: number): number {
  return revenue > 0 ? (profit / revenue) * 100 : 0;
}

function buildVariantKey(
  productId: string,
  color: unknown,
  size: SizeCode
): string {
  const cleanColor = String(color ?? '').trim().toLowerCase();
  return `${productId}::${cleanColor}::${size}`;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp${safe.toLocaleString('id-ID')}`;
}

export function generateKaosLabOrderId(now: Date = new Date()): string {
  const safeDate =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const yy = String(safeDate.getFullYear()).slice(-2);
  const mm = String(safeDate.getMonth() + 1).padStart(2, '0');
  const dd = String(safeDate.getDate()).padStart(2, '0');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `KL-${yy}${mm}${dd}-${suffix}`;
}

export function resolvePriceMode(
  qty: number,
  wholesaleMinQty: number = DEFAULT_WHOLESALE_MIN_QTY
): PriceMode {
  const safeQty = Math.max(0, toSafeNum(qty, 0));
  const minQty = normalizePositiveInt(
    wholesaleMinQty,
    DEFAULT_WHOLESALE_MIN_QTY
  );
  return safeQty >= minQty ? 'GROSIR' : 'RETAIL';
}

export function getSizeSurcharge(
  size: SizeCode,
  product?: Product,
  configSurcharges: SizeSurchargeMap = DEFAULT_SIZE_SURCHARGES
): number {
  if (
    product?.sizeSurcharges &&
    typeof product.sizeSurcharges[size] === 'number' &&
    Number.isFinite(product.sizeSurcharges[size])
  ) {
    return Math.max(0, product.sizeSurcharges[size] ?? 0);
  }
  return Math.max(0, toSafeNum(configSurcharges[size], 0));
}

export function getActiveVendor(
  vendors: Vendor[],
  preferredVendorId?: string
): Vendor | null {
  if (!Array.isArray(vendors) || vendors.length === 0) return null;
  if (preferredVendorId) {
    const exact = vendors.find((v) => v.id === preferredVendorId);
    if (exact) return exact;
  }
  return vendors.find((v) => v.isActive) ?? vendors[0];
}

// ==========================================
// 3. KALKULASI HARGA JUAL & HPP VENDOR
// ==========================================

const ESTIMATED_LENGTH_CM_PER_PCS: Record<DtfSizeCode, number> = {
  LOGO: 12,
  A5: 22,
  A4: 30,
  A3: 42,
  A2: 58,
  CUSTOM: 30,
};

/**
 * Menghitung kebutuhan meter DTF vendor.
 * Aturan vendor: kebutuhan kurang dari 1 meter tetap dihitung minimal 1 meter.
 */
export function calculateChargedDtfMeters(params: {
  dtfSize: DtfSizeCode;
  totalPrints: number;
  vendor: Vendor;
  customLayouts?: DtfLayoutRequirement[];
}): number {
  const { dtfSize, totalPrints, vendor, customLayouts } = params;
  const standardLengthCm =
    toSafeNum(vendor?.lengthCm, 100) > 0 ? toSafeNum(vendor.lengthCm, 100) : 100;
  const rollWidthCm =
    toSafeNum(vendor?.widthCm, 58) > 0 ? toSafeNum(vendor.widthCm, 58) : 58;

  if (Array.isArray(customLayouts) && customLayouts.length > 0) {
    let totalNeededCm = 0;
    for (const item of customLayouts) {
      const qty = toSafeNum(item?.qty, 0);
      const widthCm = toSafeNum(item?.widthCm, 0);
      const heightCm = toSafeNum(item?.heightCm, 0);
      if (qty <= 0 || widthCm <= 0 || heightCm <= 0) continue;

      const w = Math.min(widthCm, heightCm);
      const h = Math.max(widthCm, heightCm);
      const perRow = Math.max(1, Math.floor(rollWidthCm / Math.max(1, w)));
      const rowsNeeded = Math.ceil(qty / perRow);
      totalNeededCm += rowsNeeded * h;
    }
    if (totalNeededCm <= 0) return 0;
    return Math.max(1, Math.ceil(totalNeededCm / standardLengthCm));
  }

  const safePrints = Math.max(0, Math.floor(toSafeNum(totalPrints, 0)));
  if (safePrints <= 0) return 0;

  const lengthPerPrint = ESTIMATED_LENGTH_CM_PER_PCS[dtfSize] ?? 30;
  const totalCm = safePrints * lengthPerPrint;
  return Math.max(1, Math.ceil(totalCm / standardLengthCm));
}

export function calculateItemPricing(params: {
  product: Product;
  size: SizeCode;
  qty: number;
  dtfItem: DtfPriceItem;
  designPositions?: number;
  config?: PricingConfig;
  extraCost?: number;
}): OrderPricingSnapshot {
  const {
    product,
    size,
    qty,
    dtfItem,
    designPositions = 1,
    config = DEFAULT_PRICING_CONFIG,
    extraCost = 0,
  } = params;

  const safeQty = normalizePositiveInt(qty, 1);
  const safePositions = normalizePositiveInt(designPositions, 1);
  const wholesaleMinQty = normalizePositiveInt(
    config?.wholesaleMinQty,
    DEFAULT_WHOLESALE_MIN_QTY
  );
  const priceMode = resolvePriceMode(safeQty, wholesaleMinQty);

  const retailShirt = Math.max(0, toSafeNum(product?.retailPrice, 0));
  const wholesaleShirt = Math.max(0, toSafeNum(product?.wholesalePrice, 0));
  const shirtBasePrice = priceMode === 'GROSIR' ? wholesaleShirt : retailShirt;
  const sizeSurcharge = getSizeSurcharge(
    size,
    product,
    config?.sizeSurcharges ?? DEFAULT_SIZE_SURCHARGES
  );
  const shirtUnitPrice = shirtBasePrice + sizeSurcharge;

  const retailDtf = Math.max(0, toSafeNum(dtfItem?.retailPrice, 0));
  const wholesaleDtf = Math.max(0, toSafeNum(dtfItem?.wholesalePrice, 0));
  const baseDtfUnitPrice = priceMode === 'GROSIR' ? wholesaleDtf : retailDtf;
  const dtfUnitPrice = baseDtfUnitPrice * safePositions;

  const unitSellPrice = shirtUnitPrice + dtfUnitPrice;
  const shirtSubtotal = shirtUnitPrice * safeQty;
  const dtfSubtotal = dtfUnitPrice * safeQty;
  const safeExtraCost = Math.max(0, toSafeNum(extraCost, 0));
  const totalSellPrice = shirtSubtotal + dtfSubtotal + safeExtraCost;

  return {
    priceMode,
    shirtBasePrice,
    sizeSurcharge,
    shirtUnitPrice,
    dtfUnitPrice,
    unitSellPrice,
    shirtSubtotal,
    dtfSubtotal,
    extraCost: safeExtraCost,
    totalSellPrice,
  };
}

export function calculateItemHppAndProfit(params: {
  product: Product;
  size: SizeCode;
  qty: number;
  dtfItem: DtfPriceItem;
  designPositions?: number;
  vendor: Vendor;
  pricing: OrderPricingSnapshot;
  config?: PricingConfig;
  extraHppTotal?: number;
  customLayouts?: DtfLayoutRequirement[];
}): OrderHppSnapshot {
  const {
    product,
    size,
    qty,
    dtfItem,
    designPositions = 1,
    vendor,
    pricing,
    config = DEFAULT_PRICING_CONFIG,
    extraHppTotal = 0,
    customLayouts,
  } = params;

  const safeQty = normalizePositiveInt(qty, 1);
  const safePositions = normalizePositiveInt(designPositions, 1);
  const sizeSurcharge = getSizeSurcharge(
    size,
    product,
    config?.sizeSurcharges ?? DEFAULT_SIZE_SURCHARGES
  );

  // Basis HPP kaos internal menggunakan harga grosir bahan + surcharge size
  const shirtWholesaleBase = Math.max(0, toSafeNum(product?.wholesalePrice, 0));
  const shirtHppTotal = (shirtWholesaleBase + sizeSurcharge) * safeQty;

  const dtfMetersCharged = calculateChargedDtfMeters({
    dtfSize: dtfItem.code,
    totalPrints: safeQty * safePositions,
    vendor,
    customLayouts,
  });

  const vendorPricePerMeter = Math.max(0, toSafeNum(vendor?.pricePerMeter, 0));
  const dtfHppTotal =
    typeof dtfItem?.vendorHppPerPcs === 'number' &&
    Number.isFinite(dtfItem.vendorHppPerPcs) &&
    !customLayouts
      ? Math.max(0, dtfItem.vendorHppPerPcs) * safePositions * safeQty
      : dtfMetersCharged * vendorPricePerMeter;

  const safeExtraHpp = Math.max(0, toSafeNum(extraHppTotal, 0));
  const totalHpp = shirtHppTotal + dtfHppTotal + safeExtraHpp;
  const safeSellPrice = toSafeNum(pricing?.totalSellPrice, 0);
  const estimatedProfit = safeSellPrice - totalHpp;
  const marginPercent = computeMarginPercent(estimatedProfit, safeSellPrice);

  return {
    vendorId: vendor?.id ?? 'VND-MAIN',
    vendorName: vendor?.name ?? 'Vendor DTF Utama',
    vendorPricePerMeter,
    dtfMetersCharged,
    shirtHppTotal,
    dtfHppTotal,
    extraHppTotal: safeExtraHpp,
    totalHpp,
    estimatedProfit,
    marginPercent,
  };
}

export function buildOrderItem(params: {
  id?: string;
  product: Product;
  color: string;
  size: SizeCode;
  qty: number;
  dtfItem: DtfPriceItem;
  designPositions?: number;
  vendor: Vendor;
  config?: PricingConfig;
  notes?: string;
  extraCost?: number;
  extraHppTotal?: number;
  customLayouts?: DtfLayoutRequirement[];
}): OrderItem {
  const {
    id,
    product,
    color,
    size,
    qty,
    dtfItem,
    designPositions = 1,
    vendor,
    config = DEFAULT_PRICING_CONFIG,
    notes,
    extraCost = 0,
    extraHppTotal = 0,
    customLayouts,
  } = params;

  const safeQty = normalizePositiveInt(qty, 1);
  const safePositions = normalizePositiveInt(designPositions, 1);

  const pricing = calculateItemPricing({
    product,
    size,
    qty: safeQty,
    dtfItem,
    designPositions: safePositions,
    config,
    extraCost,
  });

  const hpp = calculateItemHppAndProfit({
    product,
    size,
    qty: safeQty,
    dtfItem,
    designPositions: safePositions,
    vendor,
    pricing,
    config,
    extraHppTotal,
    customLayouts,
  });

  return {
    id: id ?? `ITM-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    productId: product.id,
    productName: product.name,
    color,
    size,
    qty: safeQty,
    dtfSize: dtfItem.code,
    dtfLabel: dtfItem.label,
    designPositions: safePositions,
    notes: notes?.trim() || undefined,
    pricing,
    hpp,
  };
}

export function finalizeOrderRecord(params: {
  id?: string;
  customerName: string;
  customerPhone?: string;
  items: OrderItem[];
  fulfillment: FulfillmentInfo;
  notes?: string;
  status?: OrderStatus;
  verification?: OrderDoubleVerification;
  whatsappDesignSent?: boolean;
  nowIso?: string;
}): OrderRecord {
  const {
    id = generateKaosLabOrderId(),
    customerName,
    customerPhone,
    items,
    fulfillment,
    notes,
    status = 'NEW',
    verification = {
      notaChecked: false,
      noRevisionConfirmed: false,
    },
    whatsappDesignSent = false,
    nowIso = new Date().toISOString(),
  } = params;

  const safeItems = Array.isArray(items) ? items : [];
  const totalSellPrice = safeItems.reduce(
    (sum, item) => sum + toSafeNum(item?.pricing?.totalSellPrice, 0),
    0
  );
  const totalHpp = safeItems.reduce(
    (sum, item) => sum + toSafeNum(item?.hpp?.totalHpp, 0),
    0
  );
  const estimatedProfit = totalSellPrice - totalHpp;
  const marginPercent = computeMarginPercent(estimatedProfit, totalSellPrice);

  return {
    id,
    customerName: customerName.trim() || 'Customer Umum',
    customerPhone: customerPhone?.trim() || undefined,
    items: safeItems,
    notes: notes?.trim() || undefined,
    whatsappDesignSent,
    fulfillment,
    status,
    verification,
    totalSellPrice,
    totalHpp,
    estimatedProfit,
    marginPercent,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

// ==========================================
// 4. DOUBLE VERIFICATION & REKOMENDASI STOK
// ==========================================

export function canStartProduction(order: OrderRecord): boolean {
  return (
    order.status !== 'CANCELLED' &&
    Boolean(order.verification?.notaChecked) &&
    Boolean(order.verification?.noRevisionConfirmed)
  );
}

export function getStockPurchaseRecommendations(params: {
  items: OrderItem[];
  stocks: StockItem[];
}): StockPurchaseRecommendation[] {
  const { items, stocks } = params;
  const safeItems = Array.isArray(items) ? items : [];
  const safeStocks = Array.isArray(stocks) ? stocks : [];

  const requiredMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      color: string;
      size: SizeCode;
      requiredQty: number;
    }
  >();

  for (const item of safeItems) {
    const cleanColor = String(item.color ?? '').trim();
    const key = buildVariantKey(item.productId, cleanColor, item.size);
    const qty = Math.max(0, toSafeNum(item.qty, 0));
    const existing = requiredMap.get(key);
    if (existing) {
      existing.requiredQty += qty;
    } else {
      requiredMap.set(key, {
        productId: item.productId,
        productName: item.productName,
        color: cleanColor,
        size: item.size,
        requiredQty: qty,
      });
    }
  }

  const stockTotalsMap = new Map<string, number>();
  for (const stock of safeStocks) {
    const key = buildVariantKey(stock.productId, stock.color, stock.size);
    const prev = stockTotalsMap.get(key) ?? 0;
    stockTotalsMap.set(key, prev + Math.max(0, toSafeNum(stock.quantity, 0)));
  }

  const recommendations: StockPurchaseRecommendation[] = [];

  for (const [key, req] of requiredMap.entries()) {
    const matchedStock = stockTotalsMap.get(key) ?? 0;
    const shortageQty = Math.max(0, req.requiredQty - matchedStock);
    if (shortageQty > 0) {
      recommendations.push({
        productId: req.productId,
        productName: req.productName,
        color: req.color,
        size: req.size,
        requiredQty: req.requiredQty,
        currentStock: matchedStock,
        shortageQty,
      });
    }
  }

  return recommendations;
}

// ==========================================
// 5. FORMAT PESAN WHATSAPP ORDER & DESAIN
// ==========================================

export function formatOrderWhatsAppMessage(order: OrderRecord): string {
  const safeItems = Array.isArray(order.items) ? order.items : [];
  const lines: string[] = [
    'Halo KaosLab, saya mau konfirmasi order:',
    `Order ID: ${order.id}`,
    `Nama: ${order.customerName}`,
  ];

  if (order.customerPhone) {
    lines.push(`No. WA: ${order.customerPhone}`);
  }

  lines.push('Rincian Item:');
  safeItems.forEach((item, index) => {
    lines.push(
      `${index + 1}. ${item.productName} | ${item.color} | Size ${item.size} | ${item.qty} pcs | DTF ${item.dtfLabel} (${item.designPositions}x) — ${formatRupiah(item.pricing.totalSellPrice)}`
    );
  });

  if (order.fulfillment?.type === 'DELIVERY') {
    const courierPart = order.fulfillment.courier
      ? ` (${order.fulfillment.courier})`
      : '';
    const notePart = order.fulfillment.deliveryNotes
      ? ` - ${order.fulfillment.deliveryNotes}`
      : '';
    lines.push(`Fulfillment: DELIVERY${courierPart}${notePart}`);
  } else {
    const pickupPart = order.fulfillment?.pickupNotes
      ? ` (${order.fulfillment.pickupNotes})`
      : '';
    lines.push(`Fulfillment: PICKUP${pickupPart}`);
  }

  if (order.notes) {
    lines.push(`Catatan: ${order.notes}`);
  }

  lines.push(`TOTAL PEMBAYARAN: ${formatRupiah(order.totalSellPrice)}`);
  lines.push('');
  lines.push('File desain mentah akan saya kirimkan di chat WhatsApp ini.');

  return lines.join('\n');
}
