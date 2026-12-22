import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const DTF_LOCAL_KEY = 'kaoslab_dtf_prices_v1';
const VENDOR_LOCAL_KEY = 'kaoslab_vendors_v1';
const CONFIG_LOCAL_KEY = 'kaoslab_pricing_config_v1';

let memoryFallbackDtf: DtfPriceItem[] = [];
let memoryFallbackVendors: Vendor[] = [];
let memoryFallbackConfig: PricingConfig | null = null;

function resolveSupabaseConfig(
  supabaseUrl?: string,
  supabaseAnonKey?: string
): { url?: string; anonKey?: string } {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_URL ?? '')
      : '';
  const envKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '')
      : '';

  const url = (supabaseUrl || envUrl).trim().replace(/\/+$/, '');
  const anonKey = (supabaseAnonKey || envKey).trim();

  return {
    url: url || undefined,
    anonKey: anonKey || undefined,
  };
}

function readLocalDtf(): DtfPriceItem[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DTF_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryFallbackDtf = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
  return memoryFallbackDtf;
}

function writeLocalDtf(items: DtfPriceItem[]): void {
  memoryFallbackDtf = items;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DTF_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
}

function readLocalVendors(): Vendor[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(VENDOR_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryFallbackVendors = parsed;
          return parsed;
        }
      }
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
  return memoryFallbackVendors;
}

function writeLocalVendors(items: Vendor[]): void {
  memoryFallbackVendors = items;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(VENDOR_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
}

function readLocalConfig(fallback: PricingConfig): PricingConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CONFIG_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          memoryFallbackConfig = parsed as PricingConfig;
          return memoryFallbackConfig;
        }
      }
    }
  } catch {
    // Abaikan error penyimpanan browser
  }
  return memoryFallbackConfig ?? fallback;
}

function writeLocalConfig(cfg: PricingConfig): void {
  memoryFallbackConfig = cfg;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CONFIG_LOCAL_KEY, JSON.stringify(cfg));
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
  const [statusBanner, setStatusBanner] = useState<string>('');

  const [localDtfPrices, setLocalDtfPrices] = useState<DtfPriceItem[]>(() => {
    if (Array.isArray(dtfPrices) && dtfPrices.length > 0) return dtfPrices;
    return readLocalDtf();
  });

  const [localVendors, setLocalVendors] = useState<Vendor[]>(() => {
    if (Array.isArray(vendors) && vendors.length > 0) return vendors;
    return readLocalVendors();
  });

  const [localConfig, setLocalConfig] = useState<PricingConfig>(() =>
    readLocalConfig(pricingConfig)
  );

  const latestDtfRef = useRef<DtfPriceItem[]>(localDtfPrices);
  const latestVendorsRef = useRef<Vendor[]>(localVendors);
  const latestConfigRef = useRef<PricingConfig>(localConfig);

  useEffect(() => {
    latestDtfRef.current = localDtfPrices;
  }, [localDtfPrices]);

  useEffect(() => {
    latestVendorsRef.current = localVendors;
  }, [localVendors]);

  useEffect(() => {
    latestConfigRef.current = localConfig;
  }, [localConfig]);

  useEffect(() => {
    if (Array.isArray(dtfPrices) && dtfPrices.length > 0) {
      latestDtfRef.current = dtfPrices;
      setLocalDtfPrices(dtfPrices);
      writeLocalDtf(dtfPrices);
    }
  }, [dtfPrices]);

  useEffect(() => {
    if (Array.isArray(vendors) && vendors.length > 0) {
      latestVendorsRef.current = vendors;
      setLocalVendors(vendors);
      writeLocalVendors(vendors);
    }
  }, [vendors]);

  useEffect(() => {
    if (pricingConfig && typeof pricingConfig === 'object') {
      latestConfigRef.current = pricingConfig;
      setLocalConfig(pricingConfig);
      writeLocalConfig(pricingConfig);
    }
  }, [pricingConfig]);

  const commitDtfPrices = useCallback(
    (next: DtfPriceItem[]) => {
      latestDtfRef.current = next;
      setLocalDtfPrices(next);
      writeLocalDtf(next);
      onChangeDtfPrices(next);
    },
    [onChangeDtfPrices]
  );

  const commitVendors = useCallback(
    (next: Vendor[]) => {
      latestVendorsRef.current = next;
      setLocalVendors(next);
      writeLocalVendors(next);
      onChangeVendors(next);
    },
    [onChangeVendors]
  );

  const commitPricingConfig = useCallback(
    (next: PricingConfig) => {
      latestConfigRef.current = next;
      setLocalConfig(next);
      writeLocalConfig(next);
      onChangePricingConfig(next);
    },
    [onChangePricingConfig]
  );

  useEffect(() => {
    if (
      localDtfPrices.length > 0 &&
      !localDtfPrices.some((d) => d.code === selectedDtfCode)
    ) {
      setSelectedDtfCode(localDtfPrices[0].code);
    }
  }, [localDtfPrices, selectedDtfCode]);

  const selectedDtf = useMemo(
    () =>
      localDtfPrices.find((d) => d.code === selectedDtfCode) ??
      localDtfPrices[0],
    [localDtfPrices, selectedDtfCode]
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
      localVendors.find((v) => v.id === localConfig.activeVendorId) ??
      localVendors[0],
    [localVendors, localConfig.activeVendorId]
  );

  const [vendorPriceInput, setVendorPriceInput] = useState<string>(
    String(activeVendor?.pricePerMeter ?? 28000)
  );
  const [newVendorName, setNewVendorName] = useState<string>('');
  const [newVendorPrice, setNewVendorPrice] = useState<string>('28000');
  const [newVendorWidth, setNewVendorWidth] = useState<string>('58');
  const [newVendorLength, setNewVendorLength] = useState<string>('100');
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const resolvedSb = useMemo(
    () => resolveSupabaseConfig(supabaseUrl, supabaseAnonKey),
    [supabaseUrl, supabaseAnonKey]
  );

  const syncOpts = useMemo(
    () => ({
      supabaseUrl: resolvedSb.url,
      supabaseAnonKey: resolvedSb.anonKey,
      operatorName,
    }),
    [resolvedSb.url, resolvedSb.anonKey, operatorName]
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

  // Load awal otomatis dari Supabase saat komponen mount
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { dtfPrices: remoteDtf, vendors: remoteVendors } =
          await pullDtfVendorDataFromSupabase(syncOpts);
        if (!active) return;

        let loadedCount = 0;
        if (Array.isArray(remoteDtf) && remoteDtf.length > 0) {
          commitDtfPrices(remoteDtf);
          loadedCount += remoteDtf.length;
        }
        if (Array.isArray(remoteVendors) && remoteVendors.length > 0) {
          commitVendors(remoteVendors);
          loadedCount += remoteVendors.length;
        }

        if (loadedCount > 0) {
          setStatusBanner(
            `Terhubung ke Supabase: ${remoteDtf?.length ?? 0} tarif DTF & ${remoteVendors?.length ?? 0} vendor dimuat.`
          );
        } else {
          if (latestDtfRef.current.length > 0) {
            onChangeDtfPrices(latestDtfRef.current);
          }
          if (latestVendorsRef.current.length > 0) {
            onChangeVendors(latestVendorsRef.current);
          }
        }
      } catch {
        if (!active) return;
        if (latestDtfRef.current.length > 0) {
          onChangeDtfPrices(latestDtfRef.current);
        }
        if (latestVendorsRef.current.length > 0) {
          onChangeVendors(latestVendorsRef.current);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncOpts.supabaseUrl, syncOpts.supabaseAnonKey]);

  const handlePullFromSupabase = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setStatusBanner('Menarik tarif DTF & data vendor dari Supabase...');
    try {
      const { dtfPrices: remoteDtf, vendors: remoteVendors } =
        await pullDtfVendorDataFromSupabase(syncOpts);
      if (remoteDtf && remoteDtf.length > 0) {
        commitDtfPrices(remoteDtf);
      }
      if (remoteVendors && remoteVendors.length > 0) {
        commitVendors(remoteVendors);
      }
      if (
        (remoteDtf && remoteDtf.length > 0) ||
        (remoteVendors && remoteVendors.length > 0)
      ) {
        setStatusBanner(
          `Sinkron berhasil: ${remoteDtf?.length ?? 0} tarif DTF & ${remoteVendors?.length ?? 0} vendor dimuat dari Supabase.`
        );
      } else {
        setStatusBanner(
          'Belum ada data DTF/vendor di Supabase atau konfigurasi key belum diatur.'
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
  }, [isSyncing, syncOpts, commitDtfPrices, commitVendors]);

  const layoutComparison = useMemo(() => {
    const w = Math.max(1, parseNum(layoutWidthCm, 30));
    const h = Math.max(1, parseNum(layoutHeightCm, 40));
    const q = Math.max(1, parseNum(layoutQty, 1));

    return localVendors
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
  }, [localVendors, selectedDtfCode, layoutWidthCm, layoutHeightCm, layoutQty]);

  const handleSaveDtfPricing = useCallback(async () => {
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

    const nextList = latestDtfRef.current.map((d) =>
      d.code === selectedDtf.code ? updatedItem : d
    );
    commitDtfPrices(nextList);
    setStatusBanner(`Menyimpan tarif DTF ${selectedDtf.code} ke Supabase...`);

    try {
      await syncDtfPriceToSupabase(updatedItem, syncOpts);
      setStatusBanner(
        `Tersimpan di Supabase: Tarif DTF ${selectedDtf.code} (Eceran ${formatRupiah(nextRetail)} • Grosir ${formatRupiah(nextWholesale)} • HPP ${formatRupiah(nextHpp)}).`
      );
    } catch (err) {
      setStatusBanner(
        `Tarif DTF ${selectedDtf.code} tersimpan lokal, gagal sync Supabase: ${
          err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
        }`
      );
    }
  }, [
    selectedDtf,
    dtfRetailInput,
    dtfWholesaleInput,
    dtfVendorHppInput,
    commitDtfPrices,
    syncOpts,
  ]);

  const handleSaveActiveVendorPrice = useCallback(async () => {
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

    const nextList = latestVendorsRef.current.map((v) =>
      v.id === activeVendor.id ? updatedVendor : v
    );
    commitVendors(nextList);
    setStatusBanner(`Menyimpan tarif ${activeVendor.name} ke Supabase...`);

    try {
      await syncVendorToSupabase(updatedVendor, syncOpts);
      setStatusBanner(
        `Tersimpan di Supabase: Tarif ${activeVendor.name} diperbarui ke ${formatRupiah(nextPrice)}/m.`
      );
    } catch (err) {
      setStatusBanner(
        `Tarif ${activeVendor.name} tersimpan lokal, gagal sync Supabase: ${
          err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
        }`
      );
    }
  }, [activeVendor, vendorPriceInput, commitVendors, syncOpts]);

  const handleSelectVendor = useCallback(
    async (vendorId: string) => {
      const nextConfig: PricingConfig = {
        ...latestConfigRef.current,
        activeVendorId: vendorId,
      };
      commitPricingConfig(nextConfig);
      const chosen = latestVendorsRef.current.find((v) => v.id === vendorId);
      setStatusBanner(
        `Vendor aktif: ${chosen?.name ?? vendorId}. Menyimpan preferensi...`
      );
      try {
        await syncPricingConfigToSupabase(nextConfig, syncOpts);
        setStatusBanner(
          `Vendor aktif tersimpan: ${chosen?.name ?? vendorId}.`
        );
      } catch {
        setStatusBanner(
          `Vendor aktif dipilih lokal: ${chosen?.name ?? vendorId}.`
        );
      }
    },
    [commitPricingConfig, syncOpts]
  );

  const handleAddVendor = useCallback(async () => {
    const cleanName = newVendorName.trim();
    if (!cleanName) {
      setStatusBanner('Validasi: Nama vendor DTF wajib diisi.');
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
      ...latestConfigRef.current,
      activeVendorId: id,
    };

    commitVendors([...latestVendorsRef.current, created]);
    commitPricingConfig(nextConfig);
    setNewVendorName('');
    setStatusBanner(`Menyimpan vendor baru "${cleanName}" ke Supabase...`);

    try {
      await Promise.all([
        syncVendorToSupabase(created, syncOpts),
        syncPricingConfigToSupabase(nextConfig, syncOpts),
      ]);
      setStatusBanner(
        `Tersimpan di Supabase: Vendor "${cleanName}" (${formatRupiah(pricePerMeter)}/m, ${widthCm}×${lengthCm} cm) aktif dipilih.`
      );
    } catch (err) {
      setStatusBanner(
        `Vendor "${cleanName}" tersimpan lokal, gagal sync Supabase: ${
          err instanceof Error ? err.message : 'Kesalahan jaringan/DB.'
        }`
      );
    }
  }, [
    newVendorName,
    newVendorPrice,
    newVendorWidth,
    newVendorLength,
    commitVendors,
    commitPricingConfig,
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
            Pilih ukuran cetak lalu atur harga eceran, grosir, dan HPP vendor per
            pcs.
          </span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {localDtfPrices.map((d) => {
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
          onClick={() => void handleSaveDtfPricing()}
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
          <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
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
        <span className="text-xs font-bold" style={{ color: PND_ADMIN.navy }}>
          3. Vendor Aktif
        </span>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {localVendors.map((v) => {
            const selected = v.id === activeVendor?.id;
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={selected}
                onClick={() => void handleSelectVendor(v.id)}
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
                onClick={() => void handleSaveActiveVendorPrice()}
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
          onClick={() => void handleAddVendor()}
          className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer mt-1"
          style={{ backgroundColor: PND_ADMIN.pink }}
        >
          + Tambah Vendor
        </button>
      </div>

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
