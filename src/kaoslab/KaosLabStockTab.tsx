import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Send, Trash2, X } from 'lucide-react';
import {
  DEFAULT_COLORS,
  formatRupiah,
  getStockPurchaseRecommendations,
} from '../kaoslab/KaoslabPricing';
import {
  pullStockDataFromSupabase,
  syncStockItemToSupabase,
  syncStockPurchaseToSupabase,
} from './kaoslabsupabaseSync';
import type {
  OrderItem,
  OrderRecord,
  Product,
  SizeCode,
  StockItem,
} from '../../types';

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
}

export interface KaosLabStockTabProps {
  products: Product[];
  stocks: StockItem[];
  onChangeStocks: (next: StockItem[]) => void;
  orders: OrderRecord[];
  activeOrderItemsForStockCheck?: OrderItem[];
  operatorName?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  onSendStockToOrderScreen?: (payload: StockToOrderPayload) => void;
}

type StockEntry = StockItem & {
  shirtType?: string;
  unitPrice?: number;
};

const PND_ADMIN = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navyMuted: '#475569',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
  warnBg: '#FEF2F2',
  warnText: '#B91C1C',
  okBg: '#DCFCE7',
  okText: '#15803D',
};

const SIZE_OPTIONS = [
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
  '4XL',
  '5XL',
  '6XL',
] as const satisfies readonly SizeCode[];

const STOCK_LOCAL_KEY = 'kaoslab_stock_entries_v2';
let memoryFallbackStocks: StockEntry[] = [];

function resolveSupabaseConfig(
  supabaseUrl?: string,
  supabaseAnonKey?: string
): { url: string; anonKey: string } {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_URL ?? '')
      : '';
  const envKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
      : '';

  return {
    url: (supabaseUrl || envUrl).trim().replace(/\/+$/, ''),
    anonKey: (supabaseAnonKey || envKey).trim(),
  };
}

function readLocalStocks(): StockEntry[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STOCK_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryFallbackStocks = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // Fallback ke memori jika localStorage tidak tersedia
  }
  return memoryFallbackStocks;
}

function writeLocalStocks(items: StockEntry[]): void {
  memoryFallbackStocks = items;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STOCK_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
}

function parseNum(input: string, fallback = 0): number {
  const cleaned = input.replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? fallback : n;
}

function normalizeSizeCode(raw: string): SizeCode {
  const upper = raw.trim().toUpperCase();
  const matched = SIZE_OPTIONS.find((sz) => sz === upper);
  return matched ?? 'L';
}

function resolveShirtType(product?: Product, rawType?: string): string {
  const cleanRaw = String(rawType ?? '').trim();
  if (cleanRaw) return cleanRaw;
  if (product) {
    const p = product as unknown as Record<string, unknown>;
    const candidate = String(
      p.category ?? p.type ?? p.fabric ?? p.shirtType ?? ''
    ).trim();
    if (candidate) return candidate;
  }
  return 'Kaos Reguler';
}

function mapRemoteStocksToEntries(remoteStocks: StockItem[]): StockEntry[] {
  return remoteStocks.map((row) => {
    const r = row as unknown as Record<string, unknown>;
    return {
      ...row,
      productId: String(r.productId ?? r.product_id ?? ''),
      productName: String(
        r.productName ?? r.skuLabel ?? r.sku_label ?? r.id ?? 'Produk'
      ),
      shirtType: String(
        r.shirtType ?? r.shirt_type ?? r.category ?? 'Kaos Reguler'
      ),
      color: String(r.color ?? r.colorName ?? r.color_name ?? 'Hitam'),
      size: normalizeSizeCode(String(r.size ?? r.sizeCode ?? r.size_code ?? 'L')),
      quantity: Number(r.quantity ?? r.qtyOnHand ?? r.qty_on_hand ?? 0),
      unitPrice: Number(r.unitPrice ?? r.unit_price ?? 0),
    };
  });
}

async function deleteStockFromSupabaseDirect(
  stockId: string,
  url: string,
  anonKey: string
): Promise<boolean> {
  if (!url || !anonKey) return false;
  const tables = ['kaoslab_stocks', 'stocks', 'stock_items'];
  for (const table of tables) {
    try {
      const res = await fetch(
        `${url}/rest/v1/${table}?id=eq.${encodeURIComponent(stockId)}`,
        {
          method: 'DELETE',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
        }
      );
      if (res.ok) return true;
    } catch {
      // Coba nama tabel berikutnya jika belum cocok
    }
  }
  return false;
}

export default function KaosLabStockTab({
  products,
  stocks,
  onChangeStocks,
  orders,
  activeOrderItemsForStockCheck = [],
  operatorName = 'Admin KaosLab',
  supabaseUrl,
  supabaseAnonKey,
  onSendStockToOrderScreen,
}: KaosLabStockTabProps) {
  const [stockProdId, setStockProdId] = useState<string>('');
  const [shirtTypeInput, setShirtTypeInput] = useState<string>('');
  const [stockColor, setStockColor] = useState<string>('');
  const [stockSize, setStockSize] = useState<string>('');
  const [stockDeltaInput, setStockDeltaInput] = useState<string>('');
  const [purchaseUnitPriceInput, setPurchaseUnitPriceInput] =
    useState<string>('');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');
  const [stockAlertNotice, setStockAlertNotice] = useState<string>('');

  // State CRUD Edit pada item list stok
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [editShirtType, setEditShirtType] = useState<string>('');
  const [editColor, setEditColor] = useState<string>('');
  const [editSize, setEditSize] = useState<SizeCode>('L');
  const [editQtyInput, setEditQtyInput] = useState<string>('0');
  const [editPriceInput, setEditPriceInput] = useState<string>('0');

  const [localStocks, setLocalStocks] = useState<StockEntry[]>(() => {
    if (Array.isArray(stocks) && stocks.length > 0) {
      return stocks as StockEntry[];
    }
    return readLocalStocks();
  });

  const latestStocksRef = useRef<StockEntry[]>(localStocks);
  useEffect(() => {
    latestStocksRef.current = localStocks;
  }, [localStocks]);

  const resolvedSb = useMemo(
    () => resolveSupabaseConfig(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey]
  );

  const syncOpts = useMemo(
    () => ({
      supabaseUrl: resolvedSb.url || undefined,
      supabaseAnonKey: resolvedSb.anonKey || undefined,
      operatorName,
    }),
    [resolvedSb.url, resolvedSb.anonKey, operatorName]
  );

  const commitStocks = useCallback(
    (nextList: StockEntry[]) => {
      latestStocksRef.current = nextList;
      setLocalStocks(nextList);
      writeLocalStocks(nextList);
      onChangeStocks(nextList);
    },
    [onChangeStocks]
  );

  const persistStockItemToSupabase = useCallback(
    async (item: StockEntry, deltaQty?: number, purchasedAtIso?: string) => {
      await syncStockItemToSupabase(
        {
          ...item,
          shirtType: item.shirtType || 'Kaos Reguler',
          unitPrice: Number(item.unitPrice) || 0,
          skuLabel: `${item.productName} - ${item.shirtType || 'Kaos Reguler'} (${item.color} ${item.size})`,
          qtyOnHand: item.quantity,
        } as unknown as StockItem,
        syncOpts
      );

      if (typeof deltaQty === 'number' && deltaQty > 0) {
        await syncStockPurchaseToSupabase(
          {
            id: `PUR-${Date.now().toString().slice(-6)}`,
            stockId: item.id,
            productId: item.id,
            itemName: `${item.productName} - ${item.shirtType || 'Kaos Reguler'} (${item.color} ${item.size})`,
            sizeCode: item.size,
            colorName: item.color,
            qtyBought: deltaQty,
            unitPrice: Number(item.unitPrice) || 0,
            purchasedAt: purchasedAtIso || new Date().toISOString(),
            createdBy: operatorName,
          },
          syncOpts
        );
      }
    },
    [syncOpts, operatorName]
  );

  // Load awal otomatis dari Supabase saat komponen mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { stocks: remoteStocks } =
          await pullStockDataFromSupabase(syncOpts);
        if (!active) return;
        if (Array.isArray(remoteStocks) && remoteStocks.length > 0) {
          const normalized = mapRemoteStocksToEntries(remoteStocks);
          commitStocks(normalized);
          setStatusBanner(
            `Terhubung ke Supabase: ${normalized.length} data stok dimuat.`
          );
        } else if (latestStocksRef.current.length > 0) {
          onChangeStocks(latestStocksRef.current);
        }
      } catch {
        if (!active) return;
        if (latestStocksRef.current.length > 0) {
          onChangeStocks(latestStocksRef.current);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncOpts.supabaseUrl, syncOpts.supabaseAnonKey]);

  useEffect(() => {
    if (Array.isArray(stocks) && stocks.length > 0) {
      latestStocksRef.current = stocks as StockEntry[];
      setLocalStocks(stocks as StockEntry[]);
      writeLocalStocks(stocks as StockEntry[]);
    }
  }, [stocks]);

  const stockProduct = useMemo(
    () => products.find((p) => p.id === stockProdId) ?? products[0],
    [products, stockProdId]
  );

  const effectiveShirtType = useMemo(
    () => resolveShirtType(stockProduct, shirtTypeInput),
    [stockProduct, shirtTypeInput]
  );

  const selectedColor = useMemo(
    () => stockColor.trim() || DEFAULT_COLORS[0] || 'Hitam',
    [stockColor]
  );

  const selectedSize = useMemo(
    () => normalizeSizeCode(stockSize || 'L'),
    [stockSize]
  );

  const matchedSelectedStock = useMemo(() => {
    if (!stockProduct) return null;
    return (
      localStocks.find(
        (s) =>
          s.productId === stockProduct.id &&
          s.color.trim().toLowerCase() === selectedColor.toLowerCase() &&
          s.size === selectedSize
      ) ?? null
    );
  }, [localStocks, stockProduct, selectedColor, selectedSize]);

  const selectedStockQty = matchedSelectedStock?.quantity ?? 0;

  useEffect(() => {
    if (!stockProduct) return;
    if (selectedStockQty <= 0) {
      setStockAlertNotice(
        `Stok kosong: ${stockProduct.name} (${effectiveShirtType}) • Warna ${selectedColor} • Size ${selectedSize} (0 pcs).`
      );
    } else {
      setStockAlertNotice('');
    }
  }, [
    stockProduct,
    effectiveShirtType,
    selectedColor,
    selectedSize,
    selectedStockQty,
  ]);

  const handlePullFromSupabase = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setStatusBanner('Menarik data stok dari Supabase...');
    try {
      const { stocks: remoteStocks } = await pullStockDataFromSupabase(syncOpts);
      if (remoteStocks && remoteStocks.length > 0) {
        const normalized = mapRemoteStocksToEntries(remoteStocks);
        commitStocks(normalized);
        setStatusBanner(
          `Sinkron berhasil: ${normalized.length} data stok dimuat dari Supabase.`
        );
      } else {
        setStatusBanner(
          'Belum ada data stok di Supabase atau konfigurasi key belum diatur.'
        );
      }
    } catch (err) {
      setStatusBanner(
        `Gagal tarik DB: ${
          err instanceof Error ? err.message : 'Terjadi kesalahan sinkronisasi.'
        }`
      );
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, syncOpts, commitStocks]);

  useEffect(() => {
    if (
      stockProdId &&
      products.length > 0 &&
      !products.some((p) => p.id === stockProdId)
    ) {
      setStockProdId('');
    }
  }, [products, stockProdId]);

  const salesSummary = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'CANCEL');
    const totalSales = activeOrders.reduce(
      (acc, o) => acc + (Number(o.totalSellPrice) || 0),
      0
    );
    return {
      activeCount: activeOrders.length,
      totalSales,
    };
  }, [orders]);

  const stockRecommendations = useMemo(
    () =>
      getStockPurchaseRecommendations({
        items: activeOrderItemsForStockCheck,
        stocks: localStocks,
      }),
    [activeOrderItemsForStockCheck, localStocks]
  );

  const handleSendToOrderScreen = useCallback(
    (payload: StockToOrderPayload) => {
      const matched =
        localStocks.find(
          (s) =>
            (payload.stockId && s.id === payload.stockId) ||
            (s.productId === payload.productId &&
              s.color.trim().toLowerCase() ===
                payload.color.trim().toLowerCase() &&
              s.size === payload.size)
        ) ?? null;

      const availableStock = matched ? matched.quantity : 0;
      const isOutOfStock = availableStock <= 0 || payload.qty > availableStock;

      const enrichedPayload: StockToOrderPayload = {
        ...payload,
        availableStock,
        isOutOfStock,
        unitPrice: matched?.unitPrice ?? payload.unitPrice ?? 0,
      };

      if (availableStock <= 0) {
        const msg = `Pemberitahuan Order: Stok ${payload.productName} (${payload.color}, Size ${payload.size}) KOSONG (0 pcs)!`;
        setStockAlertNotice(msg);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kaoslab:stock-alert', {
              detail: { ...enrichedPayload, message: msg },
            })
          );
        }
      } else if (payload.qty > availableStock) {
        const msg = `Pemberitahuan Order: Qty ${payload.qty} pcs melebihi stok tersedia (${availableStock} pcs) untuk ${payload.productName} (${payload.color}, Size ${payload.size}).`;
        setStockAlertNotice(msg);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('kaoslab:stock-alert', {
              detail: { ...enrichedPayload, message: msg },
            })
          );
        }
      } else {
        setStockAlertNotice('');
      }

      if (onSendStockToOrderScreen) {
        onSendStockToOrderScreen(enrichedPayload);
        return;
      }

      setStatusBanner(
        availableStock <= 0
          ? `Stok KOSONG untuk ${payload.productName} (${payload.color}, ${payload.size}). Tetap diteruskan ke form order dengan peringatan.`
          : `Siap dikirim ke OrderScreen: ${payload.productName} (${payload.color}, ${payload.size}) x${payload.qty} pcs (Stok tersedia: ${availableStock} pcs).`
      );
    },
    [localStocks, onSendStockToOrderScreen]
  );

  // CREATE / UPDATE (Tambah ke list di bawah & simpan ke Supabase)
  const handleAdjustStock = useCallback(async () => {
    const targetProduct = stockProduct;
    if (!targetProduct) {
      setStatusBanner('Validasi: Pilih produk kaos terlebih dahulu.');
      return;
    }

    const cleanShirtType = resolveShirtType(targetProduct, shirtTypeInput);
    const cleanColor = stockColor.trim() || DEFAULT_COLORS[0] || 'Hitam';
    const cleanSize = normalizeSizeCode(stockSize || 'L');
    const delta = parseNum(stockDeltaInput, 0);
    if (delta === 0) {
      setStatusBanner(
        'Validasi: Isi jumlah stok (misalnya 10 untuk tambah atau -2 untuk kurang).'
      );
      return;
    }

    const inputPrice = Math.max(0, parseNum(purchaseUnitPriceInput, 0));
    const nowIso = new Date().toISOString();
    const currentList = latestStocksRef.current;

    const idx = currentList.findIndex(
      (s) =>
        s.productId === targetProduct.id &&
        (s.shirtType ?? '').trim().toLowerCase() ===
          cleanShirtType.toLowerCase() &&
        s.color.trim().toLowerCase() === cleanColor.toLowerCase() &&
        s.size === cleanSize
    );

    let targetStock: StockEntry;
    let nextStocks: StockEntry[];

    if (idx >= 0) {
      const current = currentList[idx];
      const nextQty = Math.max(0, current.quantity + delta);
      const nextUnitPrice =
        inputPrice > 0 ? inputPrice : Number(current.unitPrice ?? 0);
      targetStock = {
        ...current,
        shirtType: cleanShirtType,
        quantity: nextQty,
        unitPrice: nextUnitPrice,
        updatedAt: nowIso,
      };
      nextStocks = currentList.map((item, i) =>
        i === idx ? targetStock : item
      );
    } else {
      const nextQty = Math.max(0, delta);
      targetStock = {
        id: `STK-${Date.now().toString().slice(-5)}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        productId: targetProduct.id,
        productName: targetProduct.name,
        shirtType: cleanShirtType,
        color: cleanColor,
        size: cleanSize,
        quantity: nextQty,
        unitPrice: inputPrice,
        updatedAt: nowIso,
      };
      nextStocks = [...currentList, targetStock];
    }

    commitStocks(nextStocks);

    setStockColor('');
    setStockSize('');
    setStockDeltaInput('');
    setPurchaseUnitPriceInput('');

    setStatusBanner(
      `Menyimpan ke Supabase: ${targetStock.productName} (${targetStock.shirtType}) • ${targetStock.color} • Size ${targetStock.size} • ${targetStock.quantity} pcs...`
    );

    try {
      await persistStockItemToSupabase(targetStock, delta, nowIso);
      setStatusBanner(
        `Tersimpan di Supabase: ${targetStock.productName} (${targetStock.shirtType}) • ${targetStock.color} • Size ${targetStock.size} • ${formatRupiah(targetStock.unitPrice ?? 0)} • ${targetStock.quantity} pcs.`
      );
    } catch (err) {
      setStatusBanner(
        `Tersimpan lokal (${targetStock.quantity} pcs), gagal simpan ke Supabase: ${
          err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
        }`
      );
    }
  }, [
    stockProduct,
    shirtTypeInput,
    stockColor,
    stockSize,
    stockDeltaInput,
    purchaseUnitPriceInput,
    commitStocks,
    persistStockItemToSupabase,
  ]);

  const handleStartEditStock = useCallback((item: StockEntry) => {
    setEditingStockId(item.id);
    setEditShirtType(item.shirtType || 'Kaos Reguler');
    setEditColor(item.color || 'Hitam');
    setEditSize(normalizeSizeCode(item.size));
    setEditQtyInput(String(item.quantity ?? 0));
    setEditPriceInput(String(item.unitPrice ?? 0));
  }, []);

  const handleCancelEditStock = useCallback(() => {
    setEditingStockId(null);
  }, []);

  const handleSaveEditStock = useCallback(
    async (stockId: string) => {
      const cleanType = editShirtType.trim() || 'Kaos Reguler';
      const cleanColor = editColor.trim() || DEFAULT_COLORS[0] || 'Hitam';
      const cleanSize = normalizeSizeCode(editSize);
      const nextQty = Math.max(0, parseNum(editQtyInput, 0));
      const nextPrice = Math.max(0, parseNum(editPriceInput, 0));
      const nowIso = new Date().toISOString();

      let updatedItem: StockEntry | null = null;
      const nextStocks = latestStocksRef.current.map((item) => {
        if (item.id !== stockId) return item;
        updatedItem = {
          ...item,
          shirtType: cleanType,
          color: cleanColor,
          size: cleanSize,
          quantity: nextQty,
          unitPrice: nextPrice,
          updatedAt: nowIso,
        };
        return updatedItem;
      });

      commitStocks(nextStocks);
      setEditingStockId(null);

      if (updatedItem) {
        const itemRef = updatedItem as StockEntry;
        setStatusBanner(
          `Menyimpan perubahan ke Supabase: ${itemRef.productName} (${itemRef.shirtType})...`
        );
        try {
          await persistStockItemToSupabase(itemRef, undefined, nowIso);
          setStatusBanner(
            `Edit tersimpan di Supabase: ${itemRef.productName} (${itemRef.shirtType}) • ${itemRef.color} • Size ${itemRef.size} • ${formatRupiah(itemRef.unitPrice ?? 0)} • ${itemRef.quantity} pcs.`
          );
        } catch (err) {
          setStatusBanner(
            `Edit tersimpan lokal, gagal sync Supabase: ${
              err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
            }`
          );
        }
      }
    },
    [
      editShirtType,
      editColor,
      editSize,
      editQtyInput,
      editPriceInput,
      commitStocks,
      persistStockItemToSupabase,
    ]
  );

  const handleDeleteStock = useCallback(
    async (stockId: string) => {
      const target = latestStocksRef.current.find((s) => s.id === stockId);
      const nextStocks = latestStocksRef.current.filter((s) => s.id !== stockId);
      commitStocks(nextStocks);
      if (editingStockId === stockId) {
        setEditingStockId(null);
      }

      const deletedFromSb = await deleteStockFromSupabaseDirect(
        stockId,
        resolvedSb.url,
        resolvedSb.anonKey
      );

      setStatusBanner(
        target
          ? `Stok dihapus (${
              deletedFromSb ? 'tersinkron Supabase' : 'lokal'
            }): ${target.productName} (${target.shirtType ?? 'Kaos Reguler'}) • ${target.color} • Size ${target.size}.`
          : 'Item stok dihapus dari list.'
      );
    },
    [commitStocks, editingStockId, resolvedSb.url, resolvedSb.anonKey]
  );

  const handleClearAllStocks = useCallback(async () => {
    const previousList = [...latestStocksRef.current];
    commitStocks([]);
    setEditingStockId(null);
    setStockAlertNotice('');

    if (previousList.length > 0 && resolvedSb.url && resolvedSb.anonKey) {
      await Promise.allSettled(
        previousList.map((item) =>
          deleteStockFromSupabaseDirect(
            item.id,
            resolvedSb.url,
            resolvedSb.anonKey
          )
        )
      );
    }

    setStatusBanner('Semua data stok dikosongkan.');
  }, [commitStocks, resolvedSb.url, resolvedSb.anonKey]);

  const totalStockValue = useMemo(
    () =>
      localStocks.reduce(
        (sum, s) =>
          sum + (Number(s.quantity) || 0) * (Number(s.unitPrice) || 0),
        0
      ),
    [localStocks]
  );

  return (
    <div
      className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
      style={{
        backgroundColor: PND_ADMIN.white,
        borderColor: PND_ADMIN.border,
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0 flex-1">
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PND_ADMIN.navy }}
          >
            Stok &amp; Rekap Penjualan
          </h2>
          <p className="text-xs mt-0.5" style={{ color: PND_ADMIN.navyMuted }}>
            Omzet: {formatRupiah(salesSummary.totalSales)} •{' '}
            {salesSummary.activeCount} order aktif • Nilai Stok:{' '}
            {formatRupiah(totalStockValue)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleClearAllStocks()}
            className="px-3 py-2 rounded-xl text-xs font-extrabold border cursor-pointer"
            style={{
              backgroundColor: PND_ADMIN.warnBg,
              borderColor: PND_ADMIN.warnText,
              color: PND_ADMIN.warnText,
            }}
          >
            Kosongkan Stok
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handlePullFromSupabase()}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: PND_ADMIN.navySoft,
              borderColor: PND_ADMIN.navy,
              color: PND_ADMIN.navy,
            }}
          >
            {isSyncing ? 'Sync...' : 'Tarik DB'}
          </button>
        </div>
      </div>

      {/* PEMBERITAHUAN STOK KOSONG SAAT MASUK FORM ORDER */}
      {stockAlertNotice && (
        <div
          role="alert"
          className="rounded-xl px-3.5 py-2.5 text-xs font-extrabold border"
          style={{
            backgroundColor: PND_ADMIN.warnBg,
            borderColor: PND_ADMIN.warnText,
            color: PND_ADMIN.warnText,
          }}
        >
          {stockAlertNotice}
        </div>
      )}

      {/* FORM PENAMBAHAN STOK */}
      <div
        className="rounded-2xl p-3.5 border flex flex-col gap-3"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
            1. Pilih Nama Kaos
          </span>
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Klik nama kaos lalu isi jenisnya, warna, size, jumlah, dan harga.
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {products.map((p) => {
            const active = p.id === (stockProduct?.id ?? stockProdId);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStockProdId(p.id)}
                className="px-3.5 py-2 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: active ? PND_ADMIN.navy : PND_ADMIN.navySoft,
                  borderColor: active ? PND_ADMIN.navy : PND_ADMIN.border,
                  color: active ? PND_ADMIN.white : PND_ADMIN.navy,
                }}
              >
                {p.name}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-shirt-type"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              2. Jenis Kaos
            </label>
            <input
              id="kaoslab-shirt-type"
              type="text"
              value={shirtTypeInput}
              onChange={(e) => setShirtTypeInput(e.target.value)}
              placeholder="Contoh: Combed 24s / Oversize"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Jenis bahan atau potongan kaos.
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-color"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              3. Warna
            </label>
            <input
              id="kaoslab-stock-color"
              type="text"
              value={stockColor}
              onChange={(e) => setStockColor(e.target.value)}
              placeholder="Contoh: Hitam, Putih, Navy"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Nama warna kaos.
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-size"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              4. Size
            </label>
            <select
              id="kaoslab-stock-size"
              value={stockSize}
              onChange={(e) => setStockSize(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            >
              <option value="">-- Pilih size --</option>
              {SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  Size {sz}
                </option>
              ))}
            </select>
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Ukuran S sampai 6XL.
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-delta"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              5. Jumlah (+/- Qty)
            </label>
            <input
              id="kaoslab-stock-delta"
              type="text"
              inputMode="numeric"
              value={stockDeltaInput}
              onChange={(e) => setStockDeltaInput(e.target.value)}
              placeholder="Contoh: 12 atau -2"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Jumlah pcs yang ditambah/dikurangi.
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-stock-unit-price"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            6. Harga Satuan (Rp)
          </label>
          <input
            id="kaoslab-stock-unit-price"
            type="text"
            inputMode="numeric"
            value={purchaseUnitPriceInput}
            onChange={(e) => setPurchaseUnitPriceInput(e.target.value)}
            placeholder="Contoh: 35000"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Harga satuan kaos yang akan tampil di list stok di bawah.
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 mt-1">
          <button
            type="button"
            onClick={() => void handleAdjustStock()}
            className="flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: PND_ADMIN.pink }}
          >
            <Plus size={15} />
            Tambah / Update Stok ke List
          </button>
          <button
            type="button"
            onClick={() =>
              handleSendToOrderScreen({
                productId: stockProduct?.id ?? stockProdId,
                productName: stockProduct?.name ?? 'Produk',
                color: selectedColor,
                size: selectedSize,
                qty: Math.max(1, Math.abs(parseNum(stockDeltaInput, 1))),
                stockId: matchedSelectedStock?.id,
                unitPrice: Math.max(
                  0,
                  parseNum(
                    purchaseUnitPriceInput,
                    matchedSelectedStock?.unitPrice ?? 0
                  )
                ),
              })
            }
            className="py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            style={{
              backgroundColor: PND_ADMIN.navySoft,
              borderColor: PND_ADMIN.navy,
              color: PND_ADMIN.navy,
            }}
          >
            <Send size={14} />
            Kirim ke OrderScreen
          </button>
        </div>
      </div>

      {/* REKOMENDASI BELANJA STOK */}
      {stockRecommendations.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.pinkDark }}
          >
            Rekomendasi Belanja Stok ({stockRecommendations.length} item kurang)
          </span>
          {stockRecommendations.map((rec) => (
            <div
              key={`${rec.productId}-${rec.color}-${rec.size}`}
              className="rounded-2xl p-3 border flex items-center justify-between gap-2.5"
              style={{
                backgroundColor: PND_ADMIN.pinkSoft,
                borderColor: PND_ADMIN.border,
              }}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div
                  className="text-xs font-extrabold truncate"
                  style={{ color: PND_ADMIN.pinkDark }}
                >
                  {rec.productName} • {rec.color || '-'} • Size {rec.size}
                </div>
                <div className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
                  Butuh {rec.requiredQty} pcs • Stok {rec.currentStock} pcs •
                  Kurang {rec.shortageQty} pcs
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  handleSendToOrderScreen({
                    productId: rec.productId,
                    productName: rec.productName,
                    color: rec.color || DEFAULT_COLORS[0] || 'Hitam',
                    size: normalizeSizeCode(rec.size),
                    qty: Math.max(1, rec.shortageQty),
                  })
                }
                className="px-3 py-2 rounded-xl text-xs font-extrabold text-white flex items-center gap-1 shrink-0 cursor-pointer"
                style={{ backgroundColor: PND_ADMIN.navy }}
              >
                <Send size={13} />
                Kirim ke OrderScreen
              </button>
            </div>
          ))}
        </div>
      )}

      {/* LIST STOK KAOS BERURUTAN KE BAWAH + CRUD */}
      <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
        List Stok Kaos ({localStocks.length} item)
      </span>
      {localStocks.length === 0 ? (
        <p className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
          Stok kosong. Tambahkan stok kaos di form di atas agar masuk ke list.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {localStocks.map((st) => {
            const isEmpty = (Number(st.quantity) || 0) <= 0;
            const isEditing = editingStockId === st.id;
            const itemShirtType = st.shirtType || 'Kaos Reguler';
            const itemPrice = Number(st.unitPrice) || 0;

            return (
              <div
                key={st.id}
                className="rounded-2xl p-3 border flex flex-col gap-2.5"
                style={{
                  backgroundColor: isEmpty ? PND_ADMIN.warnBg : PND_ADMIN.canvas,
                  borderColor: isEmpty ? PND_ADMIN.warnText : PND_ADMIN.border,
                }}
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <div
                      className="text-xs font-extrabold"
                      style={{ color: PND_ADMIN.navy }}
                    >
                      Edit Stok: {st.productName}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={editShirtType}
                        onChange={(e) => setEditShirtType(e.target.value)}
                        placeholder="Jenis kaos"
                        className="rounded-xl px-3 py-2 text-xs border outline-none"
                        style={{
                          backgroundColor: PND_ADMIN.white,
                          borderColor: PND_ADMIN.border,
                          color: PND_ADMIN.navy,
                        }}
                      />
                      <input
                        type="text"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        placeholder="Warna"
                        className="rounded-xl px-3 py-2 text-xs border outline-none"
                        style={{
                          backgroundColor: PND_ADMIN.white,
                          borderColor: PND_ADMIN.border,
                          color: PND_ADMIN.navy,
                        }}
                      />
                      <select
                        value={editSize}
                        onChange={(e) =>
                          setEditSize(normalizeSizeCode(e.target.value))
                        }
                        className="rounded-xl px-3 py-2 text-xs border outline-none"
                        style={{
                          backgroundColor: PND_ADMIN.white,
                          borderColor: PND_ADMIN.border,
                          color: PND_ADMIN.navy,
                        }}
                      >
                        {SIZE_OPTIONS.map((sz) => (
                          <option key={sz} value={sz}>
                            Size {sz}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editQtyInput}
                          onChange={(e) => setEditQtyInput(e.target.value)}
                          placeholder="Qty"
                          className="rounded-xl px-2.5 py-2 text-xs border outline-none"
                          style={{
                            backgroundColor: PND_ADMIN.white,
                            borderColor: PND_ADMIN.border,
                            color: PND_ADMIN.navy,
                          }}
                        />
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editPriceInput}
                          onChange={(e) => setEditPriceInput(e.target.value)}
                          placeholder="Harga"
                          className="rounded-xl px-2.5 py-2 text-xs border outline-none"
                          style={{
                            backgroundColor: PND_ADMIN.white,
                            borderColor: PND_ADMIN.border,
                            color: PND_ADMIN.navy,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleCancelEditStock}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: PND_ADMIN.white,
                          borderColor: PND_ADMIN.border,
                          color: PND_ADMIN.navyMuted,
                        }}
                      >
                        <X size={13} />
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEditStock(st.id)}
                        className="px-3 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer"
                        style={{ backgroundColor: PND_ADMIN.pink }}
                      >
                        Simpan Edit
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="text-xs font-extrabold"
                          style={{ color: PND_ADMIN.navy }}
                        >
                          {st.productName} • Jenis: {itemShirtType}
                        </span>
                        <span
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: isEmpty
                              ? PND_ADMIN.warnBg
                              : PND_ADMIN.okBg,
                            color: isEmpty
                              ? PND_ADMIN.warnText
                              : PND_ADMIN.okText,
                          }}
                        >
                          {isEmpty ? 'STOK KOSONG' : `${st.quantity} PCS`}
                        </span>
                      </div>
                      <div
                        className="text-xs"
                        style={{ color: PND_ADMIN.navyMuted }}
                      >
                        Warna: <strong>{st.color}</strong> • Size:{' '}
                        <strong>{st.size}</strong> • Harga:{' '}
                        <strong>{formatRupiah(itemPrice)}</strong> / pcs • Total:{' '}
                        <strong>{formatRupiah(itemPrice * st.quantity)}</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleStartEditStock(st)}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: PND_ADMIN.white,
                          borderColor: PND_ADMIN.border,
                          color: PND_ADMIN.navy,
                        }}
                      >
                        <Pencil size={12} />
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteStock(st.id)}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 cursor-pointer"
                        style={{
                          backgroundColor: PND_ADMIN.warnBg,
                          borderColor: PND_ADMIN.warnText,
                          color: PND_ADMIN.warnText,
                        }}
                      >
                        <Trash2 size={12} />
                        Hapus
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleSendToOrderScreen({
                            productId: st.productId,
                            productName: st.productName,
                            color: st.color,
                            size: normalizeSizeCode(st.size),
                            qty: Math.max(1, st.quantity),
                            stockId: st.id,
                            unitPrice: itemPrice,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
                        style={{
                          backgroundColor: isEmpty
                            ? PND_ADMIN.warnText
                            : PND_ADMIN.navySoft,
                          color: isEmpty ? PND_ADMIN.white : PND_ADMIN.navy,
                        }}
                      >
                        Pakai di Order
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* STATUS SIMPAN / SINKRONISASI PALING BAWAH */}
      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl px-3.5 py-2.5 text-xs font-bold border"
          style={{
            backgroundColor: PND_ADMIN.navySoft,
            borderColor: PND_ADMIN.border,
            color: PND_ADMIN.navy,
          }}
        >
          {statusBanner}
        </div>
      )}
    </div>
  );
}
