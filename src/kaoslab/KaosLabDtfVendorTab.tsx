import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  calculateChargedDtfMeters,
  formatRupiah,
} from './KaoslabPricing';
import {
  pullDtfVendorDataFromSupabase,
  syncDtfPriceToSupabase,
  syncPricingConfigToSupabase,
  syncVendorToSupabase,
} from './kaoslabsupabaseSync';
import type {
  DtfPriceItem,
  DtfSizeCode,
  PricingConfig,
  Vendor,
} from '../../types';

export interface KaosLabDtfVendorTabProps {
  dtfPrices: DtfPriceItem[];
  onChangeDtfPrices: (next: DtfPriceItem[]) => void;

  vendors: Vendor[];
  onChangeVendors: (next: Vendor[]) => void;

  pricingConfig: PricingConfig;
  onChangePricingConfig: (next: PricingConfig) => void;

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
  border: '#DCE3EE',
};

function parseNum(input: string, fallback = 0): number {
  const cleaned = input.replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? fallback : n;
}

export default function KaosLabDtfVendorTab({
  dtfPrices,
  onChangeDtfPrices,
  vendors,
  onChangeVendors,
  pricingConfig,
  onChangePricingConfig,
  operatorName = 'Admin KaosLab',
  supabaseUrl,
  supabaseAnonKey,
}: KaosLabDtfVendorTabProps) {
  const [selectedDtfCode, setSelectedDtfCode] = useState<DtfSizeCode>('A4');

  useEffect(() => {
    if (dtfPrices.length > 0 && !dtfPrices.some((d) => d.code === selectedDtfCode)) {
      setSelectedDtfCode(dtfPrices[0].code);
    }
  }, [dtfPrices, selectedDtfCode]);

  const selectedDtf = useMemo(
    () => dtfPrices.find((d) => d.code === selectedDtfCode) ?? dtfPrices[0],
    [dtfPrices, selectedDtfCode]
  );

  const [dtfRetailInput, setDtfRetailInput] = useState<string>(
    String(selectedDtf?.retailPrice ?? 20000)
  );
  const [dtfWholesaleInput, setDtfWholesaleInput] = useState<string>(
    String(selectedDtf?.wholesalePrice ?? 18000)
  );
  const [dtfVendorHppInput, setDtfVendorHppInput] = useState<string>(
    String(selectedDtf?.vendorHppPerPcs ?? 0)
  );

  // Kalkulator Layout DTF Kustom (cm x cm)
  const [layoutWidthCm, setLayoutWidthCm] = useState<string>('30');
  const [layoutHeightCm, setLayoutHeightCm] = useState<string>('40');
  const [layoutQty, setLayoutQty] = useState<string>('5');

  const activeVendor = useMemo(
    () =>
      vendors.find((v) => v.id === pricingConfig.activeVendorId) ?? vendors[0],
    [vendors, pricingConfig.activeVendorId]
  );

  const [vendorPriceInput, setVendorPriceInput] = useState<string>(
    String(activeVendor?.pricePerMeter ?? 28000)
  );
  const [newVendorName, setNewVendorName] = useState<string>('');
  const [newVendorPrice, setNewVendorPrice] = useState<string>('28000');
  const [newVendorWidth, setNewVendorWidth] = useState<string>('58');
  const [newVendorLength, setNewVendorLength] = useState<string>('100');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const syncOpts = useMemo(
    () => ({ supabaseUrl, supabaseAnonKey, operatorName }),
    [supabaseUrl, supabaseAnonKey, operatorName]
  );

  useEffect(() => {
    if (selectedDtf) {
      setDtfRetailInput(String(selectedDtf.retailPrice));
      setDtfWholesaleInput(String(selectedDtf.wholesalePrice));
      setDtfVendorHppInput(String(selectedDtf.vendorHppPerPcs ?? 0));
    }
  }, [selectedDtf]);

  useEffect(() => {
    if (activeVendor) {
      setVendorPriceInput(String(activeVendor.pricePerMeter));
    }
  }, [activeVendor]);

  const handlePullFromSupabase = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const { dtfPrices: remoteDtf, vendors: remoteVendors } =
        await pullDtfVendorDataFromSupabase(syncOpts);
      if (remoteDtf && remoteDtf.length > 0) {
        onChangeDtfPrices(remoteDtf);
      }
      if (remoteVendors && remoteVendors.length > 0) {
        onChangeVendors(remoteVendors);
      }
      if (
        (remoteDtf && remoteDtf.length > 0) ||
        (remoteVendors && remoteVendors.length > 0)
      ) {
        window.alert(
          'Sinkron Berhasil: Data tarif DTF & vendor ditarik dari Supabase.'
        );
      } else {
        window.alert(
          'Info: Belum ada data DTF/vendor di Supabase atau key belum diatur.'
        );
      }
    } catch (err) {
      window.alert(
        `Gagal Tarik DB: ${
          err instanceof Error ? err.message : 'Terjadi kesalahan sinkronisasi.'
        }`
      );
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, syncOpts, onChangeDtfPrices, onChangeVendors]);

  const layoutComparison = useMemo(() => {
    const w = Math.max(1, parseNum(layoutWidthCm, 30));
    const h = Math.max(1, parseNum(layoutHeightCm, 40));
    const q = Math.max(1, parseNum(layoutQty, 1));

    return vendors
      .filter((v) => v.isActive)
      .map((v) => {
        const meters = calculateChargedDtfMeters({
          dtfSize: selectedDtfCode,
          totalPrints: q,
          vendor: v,
          customLayouts: [{ widthCm: w, heightCm: h, qty: q }],
        });
        const cost = meters * v.pricePerMeter;
        return { vendor: v, meters, cost };
      });
  }, [vendors, selectedDtfCode, layoutWidthCm, layoutHeightCm, layoutQty]);

  const handleSaveDtfPricing = useCallback(() => {
    if (!selectedDtf) return;
    const nextRetail = Math.max(
      0,
      parseNum(dtfRetailInput, selectedDtf.retailPrice)
    );
    const nextWholesale = Math.max(
      0,
      parseNum(dtfWholesaleInput, selectedDtf.wholesalePrice)
    );
    const nextHpp = Math.max(
      0,
      parseNum(dtfVendorHppInput, selectedDtf.vendorHppPerPcs ?? 0)
    );

    const updatedItem: DtfPriceItem = {
      ...selectedDtf,
      retailPrice: nextRetail,
      wholesalePrice: nextWholesale,
      vendorHppPerPcs: nextHpp,
      updatedAt: new Date().toISOString(),
    };

    onChangeDtfPrices(
      dtfPrices.map((d) => (d.code === selectedDtf.code ? updatedItem : d))
    );
    void syncDtfPriceToSupabase(updatedItem, syncOpts);
    window.alert(
      `Tersimpan: Tarif DTF ${selectedDtf.code} diperbarui & disinkronkan.`
    );
  }, [
    selectedDtf,
    dtfRetailInput,
    dtfWholesaleInput,
    dtfVendorHppInput,
    onChangeDtfPrices,
    dtfPrices,
    syncOpts,
  ]);

  const handleSaveActiveVendorPrice = useCallback(() => {
    if (!activeVendor) return;
    const nextPrice = Math.max(
      0,
      parseNum(vendorPriceInput, activeVendor.pricePerMeter)
    );
    const updatedVendor: Vendor = {
      ...activeVendor,
      pricePerMeter: nextPrice,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    onChangeVendors(
      vendors.map((v) => (v.id === activeVendor.id ? updatedVendor : v))
    );
    void syncVendorToSupabase(updatedVendor, syncOpts);
    window.alert(
      `Tersimpan: Tarif ${activeVendor.name} diperbarui ke ${formatRupiah(nextPrice)}/m.`
    );
  }, [activeVendor, vendorPriceInput, onChangeVendors, vendors, syncOpts]);

  const handleAddVendor = useCallback(() => {
    const cleanName = newVendorName.trim();
    if (!cleanName) {
      window.alert('Validasi: Nama vendor DTF wajib diisi.');
      return;
    }
    const pricePerMeter = Math.max(0, parseNum(newVendorPrice, 28000));
    const widthCm = Math.max(1, parseNum(newVendorWidth, 58));
    const lengthCm = Math.max(1, parseNum(newVendorLength, 100));
    const id = `VND-${Date.now().toString().slice(-5)}`;

    const created: Vendor = {
      id,
      name: cleanName,
      pricePerMeter,
      widthCm,
      lengthCm,
      isActive: true,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    const nextConfig: PricingConfig = {
      ...pricingConfig,
      activeVendorId: id,
    };

    onChangeVendors([...vendors, created]);
    onChangePricingConfig(nextConfig);
    void syncVendorToSupabase(created, syncOpts);
    void syncPricingConfigToSupabase(nextConfig, syncOpts);
    setNewVendorName('');
    window.alert(
      `Vendor Ditambahkan: ${cleanName} aktif dipilih & disinkronkan.`
    );
  }, [
    newVendorName,
    newVendorPrice,
    newVendorWidth,
    newVendorLength,
    onChangeVendors,
    vendors,
    onChangePricingConfig,
    pricingConfig,
    syncOpts,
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
            DTF &amp; Multi-Vendor
          </h2>
          <p className="text-xs mt-0.5" style={{ color: PND_ADMIN.navyMuted }}>
            Tarif DTF ({selectedDtf?.code ?? selectedDtfCode}) &amp; simulasi
            meteran vendor aktif.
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

      {/* TARIF DTF */}
      <div
        className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
            1. Tarif Ukuran DTF
          </span>
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Pilih ukuran cetak lalu atur harga eceran, grosir, dan HPP vendor per pcs.
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {dtfPrices.map((d) => {
            const active = d.code === selectedDtf?.code;
            return (
              <button
                key={d.code}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedDtfCode(d.code)}
                className="px-3.5 py-2 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: active ? PND_ADMIN.pink : PND_ADMIN.white,
                  borderColor: active ? PND_ADMIN.pink : PND_ADMIN.border,
                  color: active ? PND_ADMIN.white : PND_ADMIN.navy,
                }}
              >
                {d.code}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-dtf-retail"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Harga Eceran (Rp)
            </label>
            <input
              id="kaoslab-dtf-retail"
              type="text"
              inputMode="numeric"
              value={dtfRetailInput}
              onChange={(e) => setDtfRetailInput(e.target.value)}
              placeholder="Contoh: 20000"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-dtf-wholesale"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Harga Grosir (Rp)
            </label>
            <input
              id="kaoslab-dtf-wholesale"
              type="text"
              inputMode="numeric"
              value={dtfWholesaleInput}
              onChange={(e) => setDtfWholesaleInput(e.target.value)}
              placeholder="Contoh: 18000"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-dtf-hpp"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              HPP Vendor / Pcs (Rp)
            </label>
            <input
              id="kaoslab-dtf-hpp"
              type="text"
              inputMode="numeric"
              value={dtfVendorHppInput}
              onChange={(e) => setDtfVendorHppInput(e.target.value)}
              placeholder="Contoh: 12000"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveDtfPricing}
          className="px-4 py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer self-start"
          style={{
            backgroundColor: PND_ADMIN.navySoft,
            borderColor: PND_ADMIN.navy,
            color: PND_ADMIN.navy,
          }}
        >
          Simpan Tarif DTF
        </button>
      </div>

      {/* KALKULATOR LAYOUT DTF */}
      <div
        className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <div className="flex flex-col gap-0.5">
          <span
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            2. Kalkulator Layout DTF (cm x cm)
          </span>
          <span className="text-[11px]" style={{ color: PND_ADMIN.navyMuted }}>
            Hitung estimasi kebutuhan meteran dan biaya cetak per vendor aktif.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-layout-w"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Lebar Desain (cm)
            </label>
            <input
              id="kaoslab-layout-w"
              type="text"
              inputMode="numeric"
              value={layoutWidthCm}
              onChange={(e) => setLayoutWidthCm(e.target.value)}
              placeholder="Contoh: 30"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-layout-h"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Tinggi Desain (cm)
            </label>
            <input
              id="kaoslab-layout-h"
              type="text"
              inputMode="numeric"
              value={layoutHeightCm}
              onChange={(e) => setLayoutHeightCm(e.target.value)}
              placeholder="Contoh: 40"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-layout-qty"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Jumlah Cetak (Qty)
            </label>
            <input
              id="kaoslab-layout-qty"
              type="text"
              inputMode="numeric"
              value={layoutQty}
              onChange={(e) => setLayoutQty(e.target.value)}
              placeholder="Contoh: 5"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          {layoutComparison.map(({ vendor, meters, cost }) => (
            <div
              key={vendor.id}
              className="rounded-xl px-3 py-2 border text-xs font-semibold"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            >
              {vendor.name}: {meters.toFixed(2)} m • {formatRupiah(cost)}
            </div>
          ))}
        </div>
      </div>

      {/* VENDOR AKTIF & TAMBAH VENDOR */}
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
          3. Vendor Aktif
        </span>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {vendors.map((v) => {
            const selected = v.id === activeVendor?.id;
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  const nextConfig = {
                    ...pricingConfig,
                    activeVendorId: v.id,
                  };
                  onChangePricingConfig(nextConfig);
                  void syncPricingConfigToSupabase(nextConfig, syncOpts);
                }}
                className="px-3.5 py-2 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: selected ? PND_ADMIN.navy : PND_ADMIN.navySoft,
                  borderColor: selected ? PND_ADMIN.navy : PND_ADMIN.border,
                  color: selected ? PND_ADMIN.white : PND_ADMIN.navy,
                }}
              >
                {v.name}
              </button>
            );
          })}
        </div>

        {activeVendor && (
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-active-vendor-price"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Tarif {activeVendor.name} per Meter (Rp)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="kaoslab-active-vendor-price"
                type="text"
                inputMode="numeric"
                value={vendorPriceInput}
                onChange={(e) => setVendorPriceInput(e.target.value)}
                placeholder="Contoh: 28000"
                className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
                style={{
                  backgroundColor: PND_ADMIN.white,
                  borderColor: PND_ADMIN.border,
                  color: PND_ADMIN.navy,
                }}
              />
              <button
                type="button"
                onClick={handleSaveActiveVendorPrice}
                className="px-3.5 py-2.5 rounded-xl text-xs font-extrabold border shrink-0 cursor-pointer"
                style={{
                  backgroundColor: PND_ADMIN.navySoft,
                  borderColor: PND_ADMIN.navy,
                  color: PND_ADMIN.navy,
                }}
              >
                Simpan Tarif
              </button>
            </div>
          </div>
        )}

        <span
          className="text-xs font-bold pt-1"
          style={{ color: PND_ADMIN.navy }}
        >
          4. Tambah Vendor DTF Baru
        </span>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-new-vendor-name"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            Nama Vendor
          </label>
          <input
            id="kaoslab-new-vendor-name"
            type="text"
            value={newVendorName}
            onChange={(e) => setNewVendorName(e.target.value)}
            placeholder="Contoh: Vendor DTF Cirebon"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-new-vendor-price"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Harga / Meter (Rp)
            </label>
            <input
              id="kaoslab-new-vendor-price"
              type="text"
              inputMode="numeric"
              value={newVendorPrice}
              onChange={(e) => setNewVendorPrice(e.target.value)}
              placeholder="Contoh: 28000"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-new-vendor-w"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Lebar Roll (cm)
            </label>
            <input
              id="kaoslab-new-vendor-w"
              type="text"
              inputMode="numeric"
              value={newVendorWidth}
              onChange={(e) => setNewVendorWidth(e.target.value)}
              placeholder="Contoh: 58"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-new-vendor-l"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Panjang Roll (cm)
            </label>
            <input
              id="kaoslab-new-vendor-l"
              type="text"
              inputMode="numeric"
              value={newVendorLength}
              onChange={(e) => setNewVendorLength(e.target.value)}
              placeholder="Contoh: 100"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleAddVendor}
          className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer mt-1"
          style={{ backgroundColor: PND_ADMIN.pink }}
        >
          + Tambah Vendor
        </button>
      </div>
    </div>
  );
}
