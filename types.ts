// ==========================================
// 1. TIPE DASAR, UKURAN, DTF & PEMBAYARAN
// ==========================================

export type PriceMode = 'RETAIL' | 'GROSIR';

export type BaseSizeCode = 'S' | 'M' | 'L' | 'XL';
export type ExtendedSizeCode = '2XL' | '3XL' | '4XL' | '5XL' | '6XL';
export type SizeCode = BaseSizeCode | ExtendedSizeCode;

export type DtfSizeCode = 'LOGO' | 'A5' | 'A4' | 'A3' | 'A2' | 'CUSTOM';

export type SleeveType = 'Pendek' | 'Panjang' | 'CUSTOM';

export type PaymentMethod = 'TRANSFER' | 'TUNAI' | 'QRIS';

export type PaymentPresetMode = 'MANUAL' | 'DP_65' | 'FULL_100';

export type SizeSurchargeMap = Record<SizeCode, number>;

export type SizeQuantityForm = Partial<Record<SizeCode, number>>;

// ==========================================
// 2. STATUS ORDER, PENGIRIMAN & KEUANGAN
// ==========================================

export type ExpenseCategory =
  | 'BELANJA_KAOS'
  | 'BELANJA_DTF'
  | 'BAHAN_PENOLONG_UTENSIL'
  | 'EKSPEDISI_OPERASIONAL'
  | 'OVERHEAD';

export type DebtReceivableType = 'PIUTANG' | 'HUTANG';

export type DebtReceivableStatus = 'BELUM_LUNAS' | 'LUNAS';

export type FulfillmentType = 'DELIVERY' | 'PICKUP';

export type ShipmentStatus =
  | 'PENDING'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'READY_FOR_PICKUP'
  | 'PICKED_UP_BY_CUSTOMER';

export type OrderStatus = 'DRAFT' | 'NEW' | 'SUKSES' | 'CANCEL';

export type OrderRecordStatus = OrderStatus | 'CANCELLED';

// ==========================================
// 3. ENTITAS PRODUK, DTF, VENDOR & KONFIGURASI
// ==========================================

export interface UploadedAssetProof {
  uri: string;
  name?: string;
  mimeType?: string;
  uploadedAt: string;
  file?: File;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  fabric: string;
  gramasi?: string;
  model: string;
  sleeve: SleeveType;
  customSleeveName?: string;
  brand: string;
  retailPrice: number;
  wholesalePrice: number;
  shirtHppPerPcs?: number;
  isActive: boolean;
  availableSizes: SizeCode[];
  sizeSurcharges?: Partial<SizeSurchargeMap>;
  colors?: string[];
  imageUrl?: string;
  description?: string;
  updatedAt?: string;
}

export interface DtfPriceItem {
  code: DtfSizeCode;
  label: string;
  referenceArea?: string;
  retailPrice: number;
  wholesalePrice: number;
  vendorHppPerPcs?: number;
  isActive: boolean;
  updatedAt?: string;
}

export interface Vendor {
  id: string;
  name: string;
  isActive: boolean;
  pricePerMeter: number;
  widthCm: number;
  lengthCm: number;
  notes?: string;
  updatedAt: string;
}

export interface DtfLayoutRequirement {
  widthCm: number;
  heightCm: number;
  qty: number;
}

export interface PricingConfig {
  wholesaleMinQty: number;
  sizeSurcharges: SizeSurchargeMap;
  activeVendorId: string;
  defaultExtraCostPerOrder?: number;
  defaultDpPercent?: number;
  customFabrics?: string[];
  customGramasiOptions?: string[];
  customSleeveOptions?: string[];
  customPrintPositions?: string[];
  customPrintSizes?: string[];
}

// ==========================================
// 4. ENTITAS ORDER & KALKULASI HARGA / HPP
// ==========================================

export interface DtfSideItem {
  id: string;
  position: string;
  printSizeLabel: string;
  dtfCode?: DtfSizeCode;
  sideNotes?: string;
  unitPrice?: number;
  customPrice?: number;
}

export interface ShirtOrderBlock {
  id: string;
  productId?: string;
  productName: string;
  fabric: string;
  gramasi: string;
  sleeve: SleeveType;
  customSleeveName?: string;
  color: string;
  sizeQuantities: SizeQuantityForm;
  dtfSides: DtfSideItem[];
  blockNotes?: string;
  customShirtPrice?: number;
  subtotal: number;
}

export interface OrderPaymentCard {
  method: PaymentMethod;
  presetMode: PaymentPresetMode;
  deadlineDate: string;
  paidAmount: number;
  totalBill: number;
  remainingBalance: number;
  paymentNotes?: string;
  isSettled: boolean;
}

export interface OrderPricingSnapshot {
  priceMode: PriceMode;
  shirtBasePrice: number;
  sizeSurcharge: number;
  shirtUnitPrice: number;
  dtfUnitPrice: number;
  unitSellPrice: number;
  shirtSubtotal: number;
  dtfSubtotal: number;
  extraCost: number;
  totalSellPrice: number;
}

export interface OrderHppSnapshot {
  vendorId: string;
  vendorName: string;
  vendorPricePerMeter: number;
  dtfMetersCharged: number;
  shirtHppTotal: number;
  dtfHppTotal: number;
  extraHppTotal: number;
  totalHpp: number;
  estimatedProfit: number;
  marginPercent: number;
}

export interface FulfillmentInfo {
  type: FulfillmentType;
  courier?: string;
  trackingNumber?: string;
  deliveryNotes?: string;
  shipmentStatus?: ShipmentStatus;
  pickupNotes?: string;
}

export interface OrderDoubleVerification {
  notaChecked: boolean;
  noRevisionConfirmed: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  fabric?: string;
  gramasi?: string;
  sleeve?: SleeveType;
  customSleeveName?: string;
  color: string;
  size: SizeCode;
  qty: number;
  dtfSize: DtfSizeCode;
  dtfLabel: string;
  designPositions: number;
  dtfSides?: DtfSideItem[];
  notes?: string;
  pricing: OrderPricingSnapshot;
  hpp: OrderHppSnapshot;
}

export interface OrderRecord {
  id: string;
  customerName: string;
  customerPhone?: string;
  orderDate?: string;
  isDraft?: boolean;
  shirtBlocks?: ShirtOrderBlock[];
  mockup?: UploadedAssetProof | null;
  payment?: OrderPaymentCard;
  paidAmount?: number;
  remainingBalance?: number;
  items: OrderItem[];
  notes?: string;
  whatsappDesignSent?: boolean;
  fulfillment: FulfillmentInfo;
  status: OrderRecordStatus;
  verification: OrderDoubleVerification;
  stockDeducted?: boolean;
  stockDeductedAt?: string;
  cancelledAt?: string;
  totalSellPrice: number;
  totalHpp?: number;
  estimatedProfit?: number;
  marginPercent?: number;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// 5. KEUANGAN, STOK & LOG PERUBAHAN
// ==========================================

export interface CashExpenseRecord {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expenseDate: string;
  receiptProof?: UploadedAssetProof | null;
  physicalProof?: UploadedAssetProof | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface DebtReceivableRecord {
  id: string;
  type: DebtReceivableType;
  partyName: string;
  partyPhone?: string;
  referenceOrderId?: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate?: string;
  status: DebtReceivableStatus;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface ProfitLossBreakdown {
  salesTurnover: number;
  shirtShoppingTotal: number;
  dtfShoppingTotal: number;
  otherAndOverheadTotal: number;
  netProfitActual: number;
}

export interface StockItem {
  id: string;
  productId: string;
  productName: string;
  fabric?: string;
  gramasi?: string;
  sleeve?: SleeveType;
  customSleeveName?: string;
  color: string;
  size: SizeCode;
  quantity: number;
  updatedAt: string;
}

export interface StockPurchaseRecommendation {
  productId: string;
  productName: string;
  color: string;
  size: SizeCode;
  requiredQty: number;
  currentStock: number;
  shortageQty: number;
}

export type PriceChangeTargetType =
  | 'PRODUCT'
  | 'DTF'
  | 'VENDOR'
  | 'WHOLESALE_MIN_QTY'
  | 'SIZE_SURCHARGE'
  | 'CASH_EXPENSE'
  | 'DEBT_RECEIVABLE';

export interface PriceChangeLog {
  id: string;
  targetType: PriceChangeTargetType;
  targetId: string;
  targetName: string;
  field: string;
  oldValue: string | number;
  newValue: string | number;
  changedAt: string;
  changedBy?: string;
}

export type OrderExportResult =
  | { ok: true; uri?: string }
  | { ok: false; reason: string };
