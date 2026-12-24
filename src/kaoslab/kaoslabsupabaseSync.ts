import type {
  DtfPriceItem,
  PricingConfig,
  Product,
  StockItem,
  Vendor,
} from '../../types';

const DEFAULT_SUPABASE_URL = 'https://zslrzhxzrhtkvblzsvuw.supabase.co';

function readEnvAnonKey(): string {
  const metaEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : undefined;
  const fromVite =
    typeof metaEnv?.VITE_SUPABASE_ANON_KEY === 'string'
      ? metaEnv.VITE_SUPABASE_ANON_KEY
      : '';
  if (fromVite.trim()) return fromVite.trim();

  const fromExpoEnv =
    typeof metaEnv?.EXPO_PUBLIC_SUPABASE_ANON_KEY === 'string'
      ? metaEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY
      : '';
  if (fromExpoEnv.trim()) return fromExpoEnv.trim();

  if (typeof window !== 'undefined') {
    const winKey = (window as unknown as Record<string, unknown>)
      .__KAOSLAB_SUPABASE_ANON_KEY__;
    if (typeof winKey === 'string' && winKey.trim()) {
      return winKey.trim();
    }
  }

  return '';
}

const DEFAULT_SUPABASE_ANON_KEY = readEnvAnonKey();

export interface KaosLabSupabaseSyncOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  operatorName?: string;
}

export interface StockPurchasePayload {
  id: string;
  stockId?: string | null;
  productId?: string | null;
  vendorId?: string | null;
  itemName: string;
  sizeCode?: string | null;
  colorName?: string | null;
  qtyBought: number;
  unitPrice: number;
  purchasedAt?: string;
  notes?: string | null;
  createdBy?: string;
}

export interface PulledPricingData {
  products: Product[] | null;
  pricingConfig: PricingConfig | null;
}

export interface PulledDtfVendorData {
  dtfPrices: DtfPriceItem[] | null;
  vendors: Vendor[] | null;
}

export interface PulledStockData {
  stocks: StockItem[] | null;
}

function getHeaders(anonKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };
  if (anonKey) {
    headers.apikey = anonKey;
    headers.Authorization = `Bearer ${anonKey}`;
  }
  return headers;
}

function resolveEndpoint(options: KaosLabSupabaseSyncOptions): {
  baseUrl: string;
  anonKey: string;
} {
  return {
    baseUrl: (options.supabaseUrl || DEFAULT_SUPABASE_URL)
      .trim()
      .replace(/\/+$/, ''),
    anonKey: (
      options.supabaseAnonKey ||
      readEnvAnonKey() ||
      DEFAULT_SUPABASE_ANON_KEY
    ).trim(),
  };
}

// ==========================================
// 1. PRODUK & HARGA
// ==========================================

export async function syncProductToSupabase(
  product: Product,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const payload = {
    id: product.id,
    name: product.name,
    category: product.category,
    fabric: product.fabric,
    model: product.model,
    sleeve: product.sleeve,
    brand: product.brand,
    retail_price: product.retailPrice,
    wholesale_price: product.wholesalePrice,
    available_sizes: product.availableSizes,
    colors: product.colors ?? [],
    image_url: product.imageUrl ?? null,
    description: product.description ?? null,
    is_active: product.isActive,
    updated_by: options.operatorName ?? 'Admin KaosLab',
    updated_at: product.updatedAt || new Date().toISOString(),
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_products?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron produk ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function deleteProductFromSupabase(
  productId: string,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl || !productId) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_products?id=eq.${encodeURIComponent(productId)}`,
    {
      method: 'DELETE',
      headers: getHeaders(anonKey),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal hapus produk di Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function syncPricingConfigToSupabase(
  config: PricingConfig,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const payload = {
    id: 'default',
    wholesale_min_qty: config.wholesaleMinQty,
    size_surcharges: config.sizeSurcharges,
    active_vendor_id: config.activeVendorId || null,
    updated_by: options.operatorName ?? 'Admin KaosLab',
    updated_at: new Date().toISOString(),
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_pricing_config?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron konfigurasi harga ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function pullPricingDataFromSupabase(
  options: KaosLabSupabaseSyncOptions = {}
): Promise<PulledPricingData> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) {
    return { products: null, pricingConfig: null };
  }

  const headers = getHeaders(anonKey);
  let products: Product[] | null = null;
  let pricingConfig: PricingConfig | null = null;

  try {
    const prodRes = await fetch(
      `${baseUrl}/rest/v1/kaoslab_products?select=*&order=updated_at.desc`,
      { method: 'GET', headers }
    );
    if (prodRes.ok) {
      const rows = (await prodRes.json()) as Array<Record<string, unknown>>;
      products = rows.map((row) => ({
        id: String(row.id ?? ''),
        name: String(row.name ?? ''),
        category: String(row.category ?? 'Kaos Custom / DTF'),
        fabric: String(row.fabric ?? 'Cotton Combed 24s'),
        model: String(row.model ?? 'Regular Fit'),
        sleeve: row.sleeve === 'Panjang' ? 'Panjang' : 'Pendek',
        brand: String(row.brand ?? 'KaosLab'),
        retailPrice: Number(row.retail_price ?? 50000),
        wholesalePrice: Number(row.wholesale_price ?? 47000),
        availableSizes: Array.isArray(row.available_sizes)
          ? (row.available_sizes as Product['availableSizes'])
          : ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL'],
        colors: Array.isArray(row.colors)
          ? (row.colors as string[])
          : ['Hitam', 'Putih'],
        imageUrl: typeof row.image_url === 'string' ? row.image_url : undefined,
        description:
          typeof row.description === 'string' ? row.description : undefined,
        isActive: row.is_active !== false,
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
      }));
    }
  } catch {
    // Abaikan jika gagal tarik produk
  }

  try {
    const cfgRes = await fetch(
      `${baseUrl}/rest/v1/kaoslab_pricing_config?id=eq.default&select=*`,
      { method: 'GET', headers }
    );
    if (cfgRes.ok) {
      const cfgRows = (await cfgRes.json()) as Array<Record<string, unknown>>;
      const first = cfgRows[0];
      if (first) {
        pricingConfig = {
          wholesaleMinQty: Number(first.wholesale_min_qty ?? 12),
          sizeSurcharges:
            first.size_surcharges && typeof first.size_surcharges === 'object'
              ? (first.size_surcharges as PricingConfig['sizeSurcharges'])
              : ({} as PricingConfig['sizeSurcharges']),
          activeVendorId:
            typeof first.active_vendor_id === 'string'
              ? first.active_vendor_id
              : '',
        };
      }
    }
  } catch {
    // Abaikan jika gagal tarik config
  }

  return { products, pricingConfig };
}

// ==========================================
// 2. DTF & VENDOR
// ==========================================

export async function syncDtfPriceToSupabase(
  item: DtfPriceItem,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const raw = item as unknown as Record<string, unknown>;
  const payload = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `DTF-${item.code}`,
    code: item.code,
    label: String(raw.label ?? raw.name ?? item.code),
    unit: String(raw.unit ?? 'pcs'),
    price: Number(raw.price ?? item.retailPrice ?? 0),
    hpp_price: Number(raw.hpp_price ?? item.vendorHppPerPcs ?? 0),
    vendor_id: typeof raw.vendorId === 'string' ? raw.vendorId : null,
    is_active: raw.isActive !== false,
    updated_by: options.operatorName ?? 'Admin KaosLab',
    updated_at: item.updatedAt || new Date().toISOString(),
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_dtf_prices?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron tarif DTF ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function syncVendorToSupabase(
  vendor: Vendor,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const raw = vendor as unknown as Record<string, unknown>;
  const payload = {
    id: vendor.id,
    name: vendor.name,
    phone: typeof raw.phone === 'string' ? raw.phone : null,
    notes:
      typeof raw.notes === 'string'
        ? raw.notes
        : `Roll ${vendor.widthCm}x${vendor.lengthCm}cm • ${vendor.pricePerMeter}/m`,
    hpp_by_size:
      raw.hppBySize && typeof raw.hppBySize === 'object'
        ? raw.hppBySize
        : {
            pricePerMeter: vendor.pricePerMeter,
            widthCm: vendor.widthCm,
            lengthCm: vendor.lengthCm,
          },
    is_active: vendor.isActive !== false,
    updated_by: options.operatorName ?? 'Admin KaosLab',
    updated_at: new Date().toISOString(),
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_vendors?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron vendor ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function pullDtfVendorDataFromSupabase(
  options: KaosLabSupabaseSyncOptions = {}
): Promise<PulledDtfVendorData> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) {
    return { dtfPrices: null, vendors: null };
  }

  const headers = getHeaders(anonKey);
  let dtfPrices: DtfPriceItem[] | null = null;
  let vendors: Vendor[] | null = null;

  try {
    const dtfRes = await fetch(
      `${baseUrl}/rest/v1/kaoslab_dtf_prices?select=*&order=updated_at.desc`,
      { method: 'GET', headers }
    );
    if (dtfRes.ok) {
      const rows = (await dtfRes.json()) as Array<Record<string, unknown>>;
      dtfPrices = rows.map((row) => {
        const code = String(row.code ?? 'A4') as DtfPriceItem['code'];
        const priceVal = Number(row.price ?? 20000);
        const hppVal = Number(row.hpp_price ?? 0);
        return {
          id: String(row.id ?? `DTF-${code}`),
          code,
          label: String(row.label ?? `DTF ${code}`),
          retailPrice: priceVal,
          wholesalePrice: priceVal,
          vendorHppPerPcs: hppVal,
          isActive: row.is_active !== false,
          updatedAt: String(row.updated_at ?? new Date().toISOString()),
        } as unknown as DtfPriceItem;
      });
    }
  } catch {
    // Abaikan jika gagal tarik tarif DTF
  }

  try {
    const vendorRes = await fetch(
      `${baseUrl}/rest/v1/kaoslab_vendors?select=*&order=updated_at.desc`,
      { method: 'GET', headers }
    );
    if (vendorRes.ok) {
      const rows = (await vendorRes.json()) as Array<Record<string, unknown>>;
      vendors = rows.map((row) => {
        const hppObj =
          row.hpp_by_size && typeof row.hpp_by_size === 'object'
            ? (row.hpp_by_size as Record<string, unknown>)
            : {};
        return {
          id: String(row.id ?? ''),
          name: String(row.name ?? 'Vendor DTF'),
          phone: typeof row.phone === 'string' ? row.phone : undefined,
          notes: typeof row.notes === 'string' ? row.notes : undefined,
          pricePerMeter: Number(hppObj.pricePerMeter ?? 75000),
          widthCm: Number(hppObj.widthCm ?? 58),
          lengthCm: Number(hppObj.lengthCm ?? 100),
          isActive: row.is_active !== false,
        } as unknown as Vendor;
      });
    }
  } catch {
    // Abaikan jika gagal tarik vendor
  }

  return { dtfPrices, vendors };
}

// ==========================================
// 3. STOK & BELI
// ==========================================

function extractCleanProductNameFromSku(
  rawSku: string,
  fallbackId: string
): string {
  const trimmed = rawSku.trim();
  if (!trimmed) return fallbackId;
  const withoutVariantSuffix = trimmed.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return withoutVariantSuffix || trimmed;
}

export async function syncStockItemToSupabase(
  stock: StockItem,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const raw = stock as unknown as Record<string, unknown>;
  const rawProductId = raw.productId ?? raw.product_id;
  const cleanProductId =
    typeof rawProductId === 'string' && rawProductId.trim().length > 0
      ? rawProductId.trim()
      : null;

  const baseName = String(
    raw.productName ?? raw.name ?? raw.itemName ?? ''
  ).trim();
  const colorStr = String(
    raw.color ?? raw.colorName ?? raw.color_name ?? ''
  ).trim();
  const sizeStr = String(
    raw.size ?? raw.sizeCode ?? raw.size_code ?? ''
  ).trim();

  const skuLabel =
    typeof (raw.skuLabel ?? raw.sku_label) === 'string' &&
    String(raw.skuLabel ?? raw.sku_label).trim().length > 0
      ? String(raw.skuLabel ?? raw.sku_label).trim()
      : baseName
        ? `${baseName}${
            colorStr || sizeStr
              ? ` (${[colorStr, sizeStr].filter(Boolean).join(' ')})`
              : ''
          }`
        : stock.id;

  const qtyOnHand = Number(
    raw.qtyOnHand ??
      raw.qty_on_hand ??
      raw.quantity ??
      raw.qty ??
      raw.stock ??
      0
  );
  const minStockAlert = Number(
    raw.minStockAlert ?? raw.min_stock_alert ?? raw.minStock ?? 5
  );
  const unitCost = Number(
    raw.unitPrice ??
      raw.unit_price ??
      raw.unitCost ??
      raw.unit_cost ??
      raw.hpp ??
      raw.cost ??
      0
  );

  const payload = {
    id: stock.id,
    product_id: cleanProductId,
    sku_label: skuLabel,
    size_code: sizeStr || null,
    color_name: colorStr || null,
    qty_on_hand: Number.isNaN(qtyOnHand)
      ? 0
      : Math.max(0, Math.round(qtyOnHand)),
    min_stock_alert: Number.isNaN(minStockAlert)
      ? 5
      : Math.max(0, Math.round(minStockAlert)),
    unit_cost: Number.isNaN(unitCost) ? 0 : Math.max(0, Math.round(unitCost)),
    updated_by: options.operatorName ?? 'Admin KaosLab',
    updated_at: new Date().toISOString(),
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_stocks?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron stok ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function deleteStockItemFromSupabase(
  stockId: string,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl || !stockId) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_stocks?id=eq.${encodeURIComponent(stockId)}`,
    {
      method: 'DELETE',
      headers: getHeaders(anonKey),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal hapus stok di Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function syncStockPurchaseToSupabase(
  purchase: StockPurchasePayload,
  options: KaosLabSupabaseSyncOptions = {}
): Promise<boolean> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) return false;
  if (!anonKey) {
    throw new Error('Supabase anon key belum dikonfigurasi.');
  }

  const cleanProductId =
    typeof purchase.productId === 'string' &&
    purchase.productId.trim().length > 0
      ? purchase.productId.trim()
      : null;
  const cleanStockId =
    typeof purchase.stockId === 'string' && purchase.stockId.trim().length > 0
      ? purchase.stockId.trim()
      : null;

  const payload = {
    id: purchase.id,
    stock_id: cleanStockId,
    product_id: cleanProductId,
    vendor_id: purchase.vendorId ?? null,
    item_name: purchase.itemName,
    size_code: purchase.sizeCode ?? null,
    color_name: purchase.colorName ?? null,
    qty_bought: Math.max(1, Math.round(Number(purchase.qtyBought || 1))),
    unit_price: Math.max(0, Math.round(Number(purchase.unitPrice || 0))),
    purchased_at: purchase.purchasedAt ?? new Date().toISOString(),
    notes: purchase.notes ?? null,
    created_by: purchase.createdBy ?? options.operatorName ?? 'Admin KaosLab',
  };

  const res = await fetch(
    `${baseUrl}/rest/v1/kaoslab_stock_purchases?on_conflict=id`,
    {
      method: 'POST',
      headers: getHeaders(anonKey),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal sinkron pembelian stok ke Supabase (${res.status}): ${errText}`
    );
  }
  return true;
}

export async function pullStockDataFromSupabase(
  options: KaosLabSupabaseSyncOptions = {}
): Promise<PulledStockData> {
  const { baseUrl, anonKey } = resolveEndpoint(options);
  if (!baseUrl) {
    return { stocks: null };
  }

  try {
    const res = await fetch(
      `${baseUrl}/rest/v1/kaoslab_stocks?select=*&order=updated_at.desc`,
      {
        method: 'GET',
        headers: getHeaders(anonKey),
      }
    );
    if (!res.ok) return { stocks: null };

    const rows = (await res.json()) as Array<Record<string, unknown>>;
    const stocks = rows.map((row) => {
      const id = String(row.id ?? '');
      const rawSku = String(row.sku_label ?? id);
      const cleanProductName = extractCleanProductNameFromSku(rawSku, id);
      const qtyOnHand = Number(row.qty_on_hand ?? 0);
      const unitCost = Number(row.unit_cost ?? 0);
      const sizeStr = String(row.size_code ?? 'L');
      const colorStr = String(row.color_name ?? 'Hitam');

      return {
        id,
        productId:
          typeof row.product_id === 'string' && row.product_id.trim()
            ? row.product_id.trim()
            : undefined,
        productName: cleanProductName,
        skuLabel: rawSku,
        size: sizeStr,
        sizeCode: sizeStr,
        color: colorStr,
        colorName: colorStr,
        quantity: Number.isNaN(qtyOnHand) ? 0 : qtyOnHand,
        qtyOnHand: Number.isNaN(qtyOnHand) ? 0 : qtyOnHand,
        minStockAlert: Number(row.min_stock_alert ?? 5),
        unitPrice: Number.isNaN(unitCost) ? 0 : unitCost,
        unitCost: Number.isNaN(unitCost) ? 0 : unitCost,
      } as unknown as StockItem;
    });

    return { stocks };
  } catch {
    return { stocks: null };
  }
}
