import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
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
  const [stockColor, setStockColor] = useState<string>('');
  const [stockSize, setStockSize] = useState<string>('');
  const [stockDeltaInput, setStockDeltaInput] = useState<string>('');
  const [purchaseUnitPriceInput, setPurchaseUnitPriceInput] =
    useState<string>('');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string>('');

  const latestStocksRef = useRef<StockItem[]>(stocks);
  useEffect(() => {
    latestStocksRef.current = stocks;
  }, [stocks]);

  const syncOpts = useMemo(
    () => ({ supabaseUrl, supabaseAnonKey, operatorName }),
    [supabaseUrl, supabaseAnonKey, operatorName]
  );

  const stockProduct = useMemo(
    () => products.find((p) => p.id === stockProdId) ?? products[0],
    [products, stockProdId]
  );

  const handlePullFromSupabase = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setStatusBanner('Menarik data stok dari Supabase...');
    try {
      const { stocks: remoteStocks } = await pullStockDataFromSupabase(syncOpts);
      if (remoteStocks && remoteStocks.length > 0) {
        const normalized: StockItem[] = remoteStocks.map((row) => {
          const r = row as unknown as Record<string, unknown>;
          return {
            ...row,
            productId: String(r.productId ?? r.product_id ?? ''),
            productName: String(
              r.productName ?? r.skuLabel ?? r.sku_label ?? r.id ?? 'Produk'
            ),
            color: String(r.color ?? r.colorName ?? r.color_name ?? 'Hitam'),
            size: normalizeSizeCode(
              String(r.size ?? r.sizeCode ?? r.size_code ?? 'L')
            ),
            quantity: Number(r.quantity ?? r.qtyOnHand ?? r.qty_on_hand ?? 0),
          };
        });
        latestStocksRef.current = normalized;
        onChangeStocks(normalized);
        setStatusBanner(
          `Sinkron berhasil: ${normalized.length} data stok dimuat dari database.`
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
  }, [isSyncing, syncOpts, onChangeStocks]);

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
        stocks,
      }),
    [activeOrderItemsForStockCheck, stocks]
  );

  const handleSendToOrderScreen = useCallback(
    (payload: StockToOrderPayload) => {
      if (onSendStockToOrderScreen) {
        onSendStockToOrderScreen(payload);
        return;
      }
      setStatusBanner(
        `Siap dikirim ke OrderScreen: ${payload.productName} (${payload.color}, ${payload.size}) x${payload.qty} pcs.`
      );
    },
    [onSendStockToOrderScreen]
  );

  const handleAdjustStock = useCallback(async () => {
    const targetProduct = stockProduct;
    if (!targetProduct) {
      setStatusBanner('Validasi: Pilih produk stok terlebih dahulu.');
      return;
    }

    const cleanColor = stockColor.trim() || DEFAULT_COLORS[0] || 'Hitam';
    const cleanSize = normalizeSizeCode(stockSize || 'L');
    const delta = parseNum(stockDeltaInput, 0);
    if (delta === 0) {
      setStatusBanner(
        'Validasi: Isi jumlah perubahan stok (misalnya 5 atau -2).'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const currentList = latestStocksRef.current;
    const idx = currentList.findIndex(
      (s) =>
        s.productId === targetProduct.id &&
        s.color.trim().toLowerCase() === cleanColor.toLowerCase() &&
        s.size === cleanSize
    );

    let targetStock: StockItem;
    let nextStocks: StockItem[];

    if (idx >= 0) {
      const current = currentList[idx];
      const nextQty = Math.max(0, current.quantity + delta);
      targetStock = {
        ...current,
        quantity: nextQty,
        updatedAt: nowIso,
      };
      nextStocks = currentList.map((item, i) =>
        i === idx ? targetStock : item
      );
    } else {
      const nextQty = Math.max(0, delta);
      targetStock = {
        id: `STK-${Date.now().toString().slice(-5)}`,
        productId: targetProduct.id,
        productName: targetProduct.name,
        color: cleanColor,
        size: cleanSize,
        quantity: nextQty,
        updatedAt: nowIso,
      };
      nextStocks = [targetStock, ...currentList];
    }

    // Update state lokal & parent secara sinkron dulu agar tidak hilang saat re-render
    latestStocksRef.current = nextStocks;
    onChangeStocks(nextStocks);

    setStockColor('');
    setStockSize('');
    setStockDeltaInput('');
    const unitPrice = Math.max(0, parseNum(purchaseUnitPriceInput, 0));
    setPurchaseUnitPriceInput('');

    setStatusBanner(
      `Tersimpan lokal: ${targetProduct.name} (${cleanColor}, ${cleanSize}) = ${targetStock.quantity} pcs. Menyinkronkan ke DB...`
    );

    try {
      await syncStockItemToSupabase(
        {
          ...targetStock,
          skuLabel: `${targetProduct.name} (${cleanColor} ${cleanSize})`,
          qtyOnHand: targetStock.quantity,
        } as unknown as StockItem,
        syncOpts
      );

      if (delta > 0) {
        await syncStockPurchaseToSupabase(
          {
            id: `PUR-${Date.now().toString().slice(-6)}`,
            stockId: targetStock.id,
            productId: targetProduct.id,
            itemName: `${targetProduct.name} (${cleanColor} ${cleanSize})`,
            sizeCode: cleanSize,
            colorName: cleanColor,
            qtyBought: delta,
            unitPrice,
            purchasedAt: nowIso,
            createdBy: operatorName,
          },
          syncOpts
        );
      }

      setStatusBanner(
        `Stok tersimpan & tersinkron: ${targetProduct.name} (${cleanColor}, ${cleanSize}) • Total ${targetStock.quantity} pcs.`
      );
    } catch (err) {
      setStatusBanner(
        `Stok tersimpan lokal (${targetStock.quantity} pcs), namun sync DB gagal: ${
          err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
        }`
      );
    }
  }, [
    stockProduct,
    stockColor,
    stockSize,
    stockDeltaInput,
    onChangeStocks,
    syncOpts,
    purchaseUnitPriceInput,
    operatorName,
  ]);

  return (
    <div
      className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
      style={{
        backgroundColor: PND_ADMIN.white,
        borderColor: PND_ADMIN.border,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PND_ADMIN.navy }}
          >
            Stok &amp; Rekap Penjualan
          </h2>
          <p className="text-xs mt-0.5" style={{ color: PND_ADMIN.navyMuted }}>
            Omzet: {formatRupiah(salesSummary.totalSales)} •{' '}
            {salesSummary.activeCount} order aktif
          </p>
        </div>

        <button
          type="button"
          disabled={isSyncing}
          onClick={() => void handlePullFromSupabase()}
          className="px-3.5 py-2 rounded-xl text-xs font-extrabold border shrink-0 cursor-pointer disabled:opacity-60"
          style={{
            backgroundColor: PND_ADMIN.navySoft,
            borderColor: PND_ADMIN.navy,
            color: PND_ADMIN.navy,
          }}
        >
          {isSyncing ? 'Sync...' : 'Tarik DB'}
        </button>
      </div>

      {/* FORM PENYESUAIAN STOK */}
      <div
        className="rounded-2xl p-3.5 border flex flex-col gap-3"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
            1. Pilih Produk Stok
          </span>
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Klik salah satu produk kaos/item untuk menentukan stok yang akan
            diatur atau dikirim ke order.
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {products.map((p) => {
            const active = p.id === stockProdId;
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-color"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              2. Warna Kain / Item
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
              Nama warna stok sesuai varian.
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-size"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              3. Ukuran (Size)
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
              <option value="">-- Pilih ukuran --</option>
              {SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  Size {sz}
                </option>
              ))}
            </select>
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Pilihan ukuran S sampai 6XL.
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-stock-delta"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              4. Perubahan Jumlah (+/- Qty)
            </label>
            <input
              id="kaoslab-stock-delta"
              type="text"
              inputMode="numeric"
              value={stockDeltaInput}
              onChange={(e) => setStockDeltaInput(e.target.value)}
              placeholder="Contoh: 10 atau -3"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
              Positif untuk tambah stok, minus untuk kurangi.
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-stock-unit-price"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            5. Harga Beli Satuan (Rp)
          </label>
          <input
            id="kaoslab-stock-unit-price"
            type="text"
            inputMode="numeric"
            value={purchaseUnitPriceInput}
            onChange={(e) => setPurchaseUnitPriceInput(e.target.value)}
            placeholder="Contoh: 28000 (opsional saat tambah stok)"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Dicatat sebagai riwayat pembelian stok saat jumlah stok ditambah.
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 mt-1">
          <button
            type="button"
            onClick={() => void handleAdjustStock()}
            className="flex-1 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer"
            style={{ backgroundColor: PND_ADMIN.pink }}
          >
            Update Stok
          </button>
          <button
            type="button"
            onClick={() =>
              handleSendToOrderScreen({
                productId: stockProduct?.id ?? stockProdId,
                productName: stockProduct?.name ?? 'Produk',
                color: stockColor.trim() || DEFAULT_COLORS[0] || 'Hitam',
                size: normalizeSizeCode(stockSize || 'L'),
                qty: Math.max(1, Math.abs(parseNum(stockDeltaInput, 1))),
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

      {/* DAFTAR STOK TERSIMPAN */}
      <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
        Daftar Stok Tersimpan ({stocks.length})
      </span>
      {stocks.length === 0 ? (
        <p className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
          Belum ada data stok.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {stocks.map((st) => (
            <div
              key={st.id}
              className="rounded-2xl p-3 border flex items-center justify-between gap-2"
              style={{
                backgroundColor: PND_ADMIN.canvas,
                borderColor: PND_ADMIN.border,
              }}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div
                  className="text-xs font-extrabold truncate"
                  style={{ color: PND_ADMIN.navy }}
                >
                  {st.productName} • {st.color} • Size {st.size}
                </div>
                <div className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
                  Jumlah: {st.quantity} pcs
                </div>
              </div>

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
                  })
                }
                className="px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer"
                style={{
                  backgroundColor: PND_ADMIN.navySoft,
                  color: PND_ADMIN.navy,
                }}
              >
                Pakai di Order
              </button>
            </div>
          ))}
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
