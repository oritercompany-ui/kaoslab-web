import { useCallback, useEffect, useMemo, useState } from 'react';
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

export interface KaosLabStockTabProps {
  products: Product[];
  stocks: StockItem[];
  onChangeStocks: (next: StockItem[]) => void;
  orders: OrderRecord[];
  activeOrderItemsForStockCheck?: OrderItem[];
  operatorName?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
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

function parseNum(input: string, fallback = 0): number {
  const cleaned = input.replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? fallback : n;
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
}: KaosLabStockTabProps) {
  const [stockProdId, setStockProdId] = useState<string>(
    products[0]?.id ?? 'PRD-24SP'
  );
  const [stockColor, setStockColor] = useState<string>(DEFAULT_COLORS[0]);
  const [stockSize, setStockSize] = useState<SizeCode>('L');
  const [stockDeltaInput, setStockDeltaInput] = useState<string>('5');
  const [purchaseUnitPriceInput, setPurchaseUnitPriceInput] =
    useState<string>('0');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const syncOpts = useMemo(
    () => ({ supabaseUrl, supabaseAnonKey, operatorName }),
    [supabaseUrl, supabaseAnonKey, operatorName]
  );

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === stockProdId)) {
      setStockProdId(products[0].id);
    }
  }, [products, stockProdId]);

  const stockProduct = useMemo(
    () => products.find((p) => p.id === stockProdId) ?? products[0],
    [products, stockProdId]
  );

  useEffect(() => {
    const colors = stockProduct?.colors ?? DEFAULT_COLORS;
    if (!colors.includes(stockColor)) {
      setStockColor(colors[0] ?? DEFAULT_COLORS[0]);
    }
  }, [stockProduct, stockColor]);

  const handlePullFromSupabase = useCallback(async () => {
    setIsSyncing(true);
    try {
      const { stocks: remoteStocks } = await pullStockDataFromSupabase(syncOpts);
      if (remoteStocks && remoteStocks.length > 0) {
        const normalized = remoteStocks.map((row) => {
          const r = row as unknown as Record<string, unknown>;
          return {
            ...row,
            productId: String(r.productId ?? r.product_id ?? ''),
            productName: String(
              r.productName ?? r.skuLabel ?? r.sku_label ?? r.id ?? 'Produk'
            ),
            color: String(r.color ?? r.colorName ?? r.color_name ?? 'Hitam'),
            size: (r.size ?? r.sizeCode ?? r.size_code ?? 'L') as SizeCode,
            quantity: Number(r.quantity ?? r.qtyOnHand ?? r.qty_on_hand ?? 0),
          };
        });
        onChangeStocks(normalized);
        window.alert(
          `Sinkron Berhasil: ${normalized.length} data stok ditarik dari Supabase.`
        );
      } else {
        window.alert(
          'Info: Belum ada data stok di Supabase atau key belum diatur.'
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [syncOpts, onChangeStocks]);

  const financialSummary = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'CANCEL');
    const totalSales = activeOrders.reduce(
      (acc, o) => acc + o.totalSellPrice,
      0
    );
    const totalHpp = activeOrders.reduce(
      (acc, o) => acc + (o.totalHpp ?? 0),
      0
    );
    const totalProfit = totalSales - totalHpp;
    const avgMargin = totalSales > 0 ? (totalProfit / totalSales) * 100 : 0;
    return { totalSales, totalHpp, totalProfit, avgMargin };
  }, [orders]);

  const stockRecommendations = useMemo(
    () =>
      getStockPurchaseRecommendations({
        items: activeOrderItemsForStockCheck,
        stocks,
      }),
    [activeOrderItemsForStockCheck, stocks]
  );

  const handleAdjustStock = useCallback(() => {
    if (!stockProduct) return;
    const cleanColor = stockColor.trim() || DEFAULT_COLORS[0];
    const delta = parseNum(stockDeltaInput, 0);
    if (delta === 0) {
      window.alert(
        'Validasi: Masukkan jumlah perubahan stok (bukan 0).'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const idx = stocks.findIndex(
      (s) =>
        s.productId === stockProduct.id &&
        s.color.trim().toLowerCase() === cleanColor.toLowerCase() &&
        s.size === stockSize
    );

    let targetStock: StockItem;
    let nextStocks: StockItem[];

    if (idx >= 0) {
      const current = stocks[idx];
      const nextQty = Math.max(0, current.quantity + delta);
      targetStock = {
        ...current,
        quantity: nextQty,
        updatedAt: nowIso,
      };
      nextStocks = stocks.map((item, i) => (i === idx ? targetStock : item));
    } else {
      const nextQty = Math.max(0, delta);
      targetStock = {
        id: `STK-${Date.now().toString().slice(-5)}`,
        productId: stockProduct.id,
        productName: stockProduct.name,
        color: cleanColor,
        size: stockSize,
        quantity: nextQty,
        updatedAt: nowIso,
      };
      nextStocks = [targetStock, ...stocks];
    }

    onChangeStocks(nextStocks);
    void syncStockItemToSupabase(
      {
        ...targetStock,
        skuLabel: `${stockProduct.name} (${cleanColor} ${stockSize})`,
        qtyOnHand: targetStock.quantity,
      } as unknown as StockItem,
      syncOpts
    );

    if (delta > 0) {
      const unitPrice = Math.max(0, parseNum(purchaseUnitPriceInput, 0));
      void syncStockPurchaseToSupabase(
        {
          id: `PUR-${Date.now().toString().slice(-6)}`,
          stockId: targetStock.id,
          productId: stockProduct.id,
          itemName: `${stockProduct.name} (${cleanColor} ${stockSize})`,
          sizeCode: stockSize,
          colorName: cleanColor,
          qtyBought: delta,
          unitPrice,
          purchasedAt: nowIso,
          createdBy: operatorName,
        },
        syncOpts
      );
    }

    window.alert(
      `Stok Diperbarui: ${stockProduct.name} (${cleanColor}, ${stockSize}) disesuaikan & disinkronkan.`
    );
  }, [
    stockProduct,
    stockColor,
    stockDeltaInput,
    stocks,
    stockSize,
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
            Omzet: {formatRupiah(financialSummary.totalSales)} • HPP:{' '}
            {formatRupiah(financialSummary.totalHpp)} • Profit:{' '}
            {formatRupiah(financialSummary.totalProfit)} (
            {financialSummary.avgMargin.toFixed(1)}%)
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
        className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <span
          className="text-xs font-bold"
          style={{ color: PND_ADMIN.navy }}
        >
          Pilih Produk Stok
        </span>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {products.map((p) => {
            const active = p.id === stockProduct?.id;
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
          <input
            type="text"
            value={stockColor}
            onChange={(e) => setStockColor(e.target.value)}
            placeholder="Warna"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
          <input
            type="text"
            value={stockSize}
            onChange={(e) =>
              setStockSize((e.target.value.toUpperCase() as SizeCode) || 'L')
            }
            placeholder="Size"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
          <input
            type="text"
            inputMode="numeric"
            value={stockDeltaInput}
            onChange={(e) => setStockDeltaInput(e.target.value)}
            placeholder="+/- Qty"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
        </div>

        <input
          type="text"
          inputMode="numeric"
          value={purchaseUnitPriceInput}
          onChange={(e) => setPurchaseUnitPriceInput(e.target.value)}
          placeholder="Harga beli satuan (Rp) — opsional saat tambah stok"
          className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
          style={{
            backgroundColor: PND_ADMIN.white,
            borderColor: PND_ADMIN.border,
            color: PND_ADMIN.navy,
          }}
        />

        <button
          type="button"
          onClick={handleAdjustStock}
          className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer mt-1"
          style={{ backgroundColor: PND_ADMIN.pink }}
        >
          Update Stok
        </button>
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
              className="rounded-2xl p-3 border flex flex-col gap-0.5"
              style={{
                backgroundColor: PND_ADMIN.pinkSoft,
                borderColor: PND_ADMIN.border,
              }}
            >
              <div
                className="text-xs font-extrabold"
                style={{ color: PND_ADMIN.pinkDark }}
              >
                {rec.productName} • {rec.color || '-'} • Size {rec.size}
              </div>
              <div className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
                Butuh {rec.requiredQty} pcs • Stok {rec.currentStock} pcs •
                Kurang {rec.shortageQty} pcs
              </div>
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
              className="rounded-2xl p-3 border flex flex-col gap-0.5"
              style={{
                backgroundColor: PND_ADMIN.canvas,
                borderColor: PND_ADMIN.border,
              }}
            >
              <div
                className="text-xs font-extrabold"
                style={{ color: PND_ADMIN.navy }}
              >
                {st.productName} • {st.color} • Size {st.size}
              </div>
              <div className="text-xs" style={{ color: PND_ADMIN.navyMuted }}>
                Jumlah: {st.quantity} pcs
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
