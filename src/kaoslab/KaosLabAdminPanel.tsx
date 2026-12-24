import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_SIZES,
  DEFAULT_COLORS,
  formatRupiah,
} from '../kaoslab/KaoslabPricing';
import {
  deleteProductFromSupabase,
  syncPricingConfigToSupabase,
  syncProductToSupabase,
} from './kaoslabsupabaseSync';
import type {
  PricingConfig,
  Product,
  SizeCode,
  SleeveType,
} from '../../types';

export interface KaosLabAdminPanelProps {
  products: Product[];
  onChangeProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  pricingConfig: PricingConfig;
  onChangePricingConfig: React.Dispatch<React.SetStateAction<PricingConfig>>;
  operatorName?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

const PND_ADMIN = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
};

const PRODUCTS_LOCAL_KEY = 'kaoslab_products_v1';
const PRICING_CONFIG_LOCAL_KEY = 'kaoslab_pricing_config_v1';
const DELETED_PRODUCTS_LOCAL_KEY = 'kaoslab_deleted_product_ids_v1';

let memoryFallbackProducts: Product[] | null = null;
let memoryFallbackPricingConfig: PricingConfig | null = null;

function readDeletedProductIds(): Set<string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DELETED_PRODUCTS_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(
            parsed.filter((item): item is string => typeof item === 'string')
          );
        }
      }
    }
  } catch {
    // Abaikan error baca daftar ID terhapus
  }
  return new Set<string>();
}

function writeDeletedProductIds(ids: Set<string>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        DELETED_PRODUCTS_LOCAL_KEY,
        JSON.stringify(Array.from(ids))
      );
    }
  } catch {
    // Abaikan error tulis daftar ID terhapus
  }
}

function filterOutDeletedProducts(
  items: Product[],
  deletedIds: Set<string>
): Product[] {
  if (!Array.isArray(items) || deletedIds.size === 0) {
    return Array.isArray(items) ? items : [];
  }
  return items.filter((p) => !deletedIds.has(p.id));
}

function normalizeSizeSurcharges(
  base: PricingConfig['sizeSurcharges'],
  override?: Partial<PricingConfig['sizeSurcharges']>
): PricingConfig['sizeSurcharges'] {
  const result = {} as PricingConfig['sizeSurcharges'];
  for (const sz of ALL_SIZES) {
    const raw = override?.[sz] ?? base?.[sz] ?? 0;
    const num = Number(raw);
    result[sz] = Number.isFinite(num) && num >= 0 ? num : 0;
  }
  return result;
}

function readLocalProducts(deletedIds: Set<string>): Product[] | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PRODUCTS_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const cleaned = filterOutDeletedProducts(
            parsed as Product[],
            deletedIds
          );
          memoryFallbackProducts = cleaned;
          return cleaned;
        }
      }
    }
  } catch {
    // Abaikan error baca localStorage
  }
  return memoryFallbackProducts;
}

function writeLocalProducts(items: Product[]): void {
  memoryFallbackProducts = items;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRODUCTS_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error tulis localStorage
  }
}

function readLocalPricingConfig(fallback: PricingConfig): PricingConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PRICING_CONFIG_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const obj = parsed as Partial<PricingConfig>;
          memoryFallbackPricingConfig = {
            ...fallback,
            ...obj,
            wholesaleMinQty: Number.isFinite(Number(obj.wholesaleMinQty))
              ? Number(obj.wholesaleMinQty)
              : fallback.wholesaleMinQty,
            sizeSurcharges: normalizeSizeSurcharges(
              fallback.sizeSurcharges,
              obj.sizeSurcharges
            ),
          };
          return memoryFallbackPricingConfig;
        }
      }
    }
  } catch {
    // Abaikan error baca localStorage
  }
  return {
    ...fallback,
    sizeSurcharges: normalizeSizeSurcharges(fallback.sizeSurcharges),
  };
}

function writeLocalPricingConfig(cfg: PricingConfig): void {
  memoryFallbackPricingConfig = cfg;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRICING_CONFIG_LOCAL_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Abaikan error tulis localStorage
  }
}

function parseNum(input: string, fallback = 0): number {
  const cleaned = input.replace(/[^\d-]/g, '');
  const n = Number(cleaned);
  return Number.isNaN(n) ? fallback : n;
}

export default function KaosLabAdminPanel({
  products,
  onChangeProducts,
  pricingConfig,
  onChangePricingConfig,
  operatorName = 'Admin KaosLab',
  supabaseUrl,
  supabaseAnonKey,
}: KaosLabAdminPanelProps) {
  const deletedIdsRef = useRef<Set<string>>(readDeletedProductIds());

  const [localProducts, setLocalProducts] = useState<Product[]>(() => {
    const deletedSet = deletedIdsRef.current;
    const fromStorage = readLocalProducts(deletedSet);
    if (fromStorage !== null) {
      return fromStorage;
    }
    if (Array.isArray(products)) {
      const cleaned = filterOutDeletedProducts(products, deletedSet);
      writeLocalProducts(cleaned);
      return cleaned;
    }
    return [];
  });

  const [localConfig, setLocalConfig] = useState<PricingConfig>(() =>
    readLocalPricingConfig(pricingConfig)
  );

  const [statusMessage, setStatusMessage] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const latestProductsRef = useRef<Product[]>(localProducts);
  const latestConfigRef = useRef<PricingConfig>(localConfig);

  useEffect(() => {
    latestProductsRef.current = localProducts;
  }, [localProducts]);

  useEffect(() => {
    latestConfigRef.current = localConfig;
  }, [localConfig]);

  useEffect(() => {
    if (Array.isArray(products)) {
      const cleaned = filterOutDeletedProducts(products, deletedIdsRef.current);
      latestProductsRef.current = cleaned;
      setLocalProducts(cleaned);
      writeLocalProducts(cleaned);
    }
  }, [products]);

  useEffect(() => {
    if (pricingConfig && typeof pricingConfig === 'object') {
      const merged: PricingConfig = {
        ...latestConfigRef.current,
        ...pricingConfig,
        sizeSurcharges: normalizeSizeSurcharges(
          latestConfigRef.current.sizeSurcharges,
          pricingConfig.sizeSurcharges
        ),
      };
      latestConfigRef.current = merged;
      setLocalConfig(merged);
      writeLocalPricingConfig(merged);
    }
  }, [pricingConfig]);

  const commitProducts = useCallback(
    (next: Product[]) => {
      const cleaned = filterOutDeletedProducts(next, deletedIdsRef.current);
      latestProductsRef.current = cleaned;
      setLocalProducts(cleaned);
      writeLocalProducts(cleaned);
      onChangeProducts(cleaned);
    },
    [onChangeProducts]
  );

  const commitPricingConfig = useCallback(
    (next: PricingConfig) => {
      latestConfigRef.current = next;
      setLocalConfig(next);
      writeLocalPricingConfig(next);
      onChangePricingConfig(next);
    },
    [onChangePricingConfig]
  );

  const activeProductList = localProducts;

  const [selectedProductId, setSelectedProductId] = useState<string>(
    () => activeProductList[0]?.id ?? 'PRD-24SP'
  );
  const selectedProduct = useMemo(
    () =>
      activeProductList.find((p) => p.id === selectedProductId) ??
      activeProductList[0],
    [activeProductList, selectedProductId]
  );

  const [editProdName, setEditProdName] = useState<string>(
    selectedProduct?.name ?? ''
  );
  const [editProdCategory, setEditProdCategory] = useState<string>(
    selectedProduct?.category ?? 'Kaos Custom / DTF'
  );
  const [editProdFabric, setEditProdFabric] = useState<string>(
    selectedProduct?.fabric ?? ''
  );
  const [editProdModel, setEditProdModel] = useState<string>(
    selectedProduct?.model ?? 'Regular Fit'
  );
  const [editProdBrand, setEditProdBrand] = useState<string>(
    selectedProduct?.brand ?? 'KaosLab'
  );
  const [editProdSleeve, setEditProdSleeve] = useState<SleeveType>(
    selectedProduct?.sleeve ?? 'Pendek'
  );
  const [editProdImageUrl, setEditProdImageUrl] = useState<string>(
    selectedProduct?.imageUrl ?? ''
  );
  const [editProdDesc, setEditProdDesc] = useState<string>(
    selectedProduct?.description ?? ''
  );
  const [retailInput, setRetailInput] = useState<string>(
    String(selectedProduct?.retailPrice ?? 50000)
  );
  const [wholesaleInput, setWholesaleInput] = useState<string>(
    String(selectedProduct?.wholesalePrice ?? 47000)
  );

  const [minQtyInput, setMinQtyInput] = useState<string>(
    String(localConfig.wholesaleMinQty)
  );
  const [selectedSurchargeSize, setSelectedSurchargeSize] =
    useState<SizeCode>('2XL');
  const [surchargeInput, setSurchargeInput] = useState<string>(
    String(localConfig.sizeSurcharges['2XL'] ?? 5000)
  );

  const [newProdName, setNewProdName] = useState<string>('');
  const [newProdFabric, setNewProdFabric] = useState<string>(
    'Cotton Combed 24s'
  );
  const [newProdBrand, setNewProdBrand] = useState<string>('Premium');
  const [newProdSleeve, setNewProdSleeve] = useState<SleeveType>('Pendek');
  const [newProdRetail, setNewProdRetail] = useState<string>('50000');
  const [newProdWholesale, setNewProdWholesale] = useState<string>('47000');

  const syncOpts = useMemo(
    () => ({ supabaseUrl, supabaseAnonKey, operatorName }),
    [supabaseUrl, supabaseAnonKey, operatorName]
  );

  useEffect(() => {
    if (
      activeProductList.length > 0 &&
      !activeProductList.some((p) => p.id === selectedProductId)
    ) {
      setSelectedProductId(activeProductList[0].id);
    } else if (activeProductList.length === 0) {
      setSelectedProductId('');
    }
  }, [activeProductList, selectedProductId]);

  useEffect(() => {
    if (selectedProduct) {
      setEditProdName(selectedProduct.name);
      setEditProdCategory(selectedProduct.category);
      setEditProdFabric(selectedProduct.fabric);
      setEditProdModel(selectedProduct.model);
      setEditProdBrand(selectedProduct.brand);
      setEditProdSleeve(selectedProduct.sleeve);
      setEditProdImageUrl(selectedProduct.imageUrl ?? '');
      setEditProdDesc(selectedProduct.description ?? '');
      setRetailInput(String(selectedProduct.retailPrice));
      setWholesaleInput(String(selectedProduct.wholesalePrice));
    } else {
      setEditProdName('');
      setRetailInput('50000');
      setWholesaleInput('47000');
    }
  }, [selectedProduct?.id]);

  useEffect(() => {
    setMinQtyInput(String(localConfig.wholesaleMinQty));
  }, [localConfig.wholesaleMinQty]);

  useEffect(() => {
    setSurchargeInput(
      String(localConfig.sizeSurcharges[selectedSurchargeSize] ?? 0)
    );
  }, [localConfig.sizeSurcharges, selectedSurchargeSize]);

  const updateProductById = useCallback(
    async (productId: string, updater: (p: Product) => Product) => {
      const currentList = latestProductsRef.current;
      const target = currentList.find((p) => p.id === productId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const updatedItem: Product = {
        ...updater(target),
        updatedAt: nowIso,
      };

      const nextList = currentList.map((p) =>
        p.id === productId ? updatedItem : p
      );
      commitProducts(nextList);

      setIsSaving(true);
      try {
        await syncProductToSupabase(updatedItem, syncOpts);
        setStatusMessage(`Tersimpan ke lokal & cloud: ${updatedItem.name}`);
      } catch {
        setStatusMessage(
          `Tersimpan di lokal (${updatedItem.name}), sinkron cloud tertunda.`
        );
      } finally {
        setIsSaving(false);
      }
    },
    [commitProducts, syncOpts]
  );

  const handleSaveProductDetails = useCallback(() => {
    if (!selectedProduct) return;
    const cleanName = editProdName.trim();
    if (!cleanName) {
      window.alert('Validasi: Nama produk tidak boleh kosong.');
      return;
    }

    const nextRetail = Math.max(
      0,
      parseNum(retailInput, selectedProduct.retailPrice)
    );
    const nextWholesale = Math.max(
      0,
      parseNum(wholesaleInput, selectedProduct.wholesalePrice)
    );

    const nextName = cleanName;
    const nextCategory = editProdCategory.trim() || selectedProduct.category;
    const nextFabric = editProdFabric.trim() || selectedProduct.fabric;
    const nextModel = editProdModel.trim() || selectedProduct.model;
    const nextBrand = editProdBrand.trim() || selectedProduct.brand;
    const nextImageUrl = editProdImageUrl.trim() || undefined;
    const nextDesc = editProdDesc.trim() || undefined;

    setEditProdName(nextName);
    setRetailInput(String(nextRetail));
    setWholesaleInput(String(nextWholesale));

    void updateProductById(selectedProduct.id, (p) => ({
      ...p,
      name: nextName,
      category: nextCategory,
      fabric: nextFabric,
      model: nextModel,
      brand: nextBrand,
      sleeve: editProdSleeve,
      imageUrl: nextImageUrl,
      description: nextDesc,
      retailPrice: nextRetail,
      wholesalePrice: nextWholesale,
    }));
    window.alert(`Tersimpan: Detail & harga ${nextName} diperbarui.`);
  }, [
    selectedProduct,
    editProdName,
    retailInput,
    wholesaleInput,
    updateProductById,
    editProdCategory,
    editProdFabric,
    editProdModel,
    editProdBrand,
    editProdSleeve,
    editProdImageUrl,
    editProdDesc,
  ]);

  const handleToggleProductSize = useCallback(
    (size: SizeCode) => {
      if (!selectedProduct) return;
      const baseSizes = Array.isArray(selectedProduct.availableSizes)
        ? selectedProduct.availableSizes
        : ALL_SIZES;
      const exists = baseSizes.includes(size);
      const nextSizes = exists
        ? baseSizes.filter((s) => s !== size)
        : [...baseSizes, size];

      if (nextSizes.length === 0) {
        window.alert('Validasi: Minimal harus ada 1 ukuran tersedia.');
        return;
      }

      void updateProductById(selectedProduct.id, (p) => ({
        ...p,
        availableSizes: ALL_SIZES.filter((s) => nextSizes.includes(s)),
      }));
    },
    [selectedProduct, updateProductById]
  );

  const handleToggleProductColor = useCallback(
    (color: string) => {
      if (!selectedProduct) return;
      const currentColors = selectedProduct.colors ?? DEFAULT_COLORS;
      const exists = currentColors.includes(color);
      const nextColors = exists
        ? currentColors.filter((c) => c !== color)
        : [...currentColors, color];

      if (nextColors.length === 0) {
        window.alert('Validasi: Minimal harus ada 1 warna tersedia.');
        return;
      }

      void updateProductById(selectedProduct.id, (p) => ({
        ...p,
        colors: nextColors,
      }));
    },
    [selectedProduct, updateProductById]
  );

  const handleToggleProductActive = useCallback(
    (productId: string) => {
      void updateProductById(productId, (p) => ({
        ...p,
        isActive: !p.isActive,
      }));
    },
    [updateProductById]
  );

  const handleDeleteProduct = useCallback(
    (product: Product) => {
      const currentList = latestProductsRef.current;
      const confirmed = window.confirm(
        `Hapus "${product.name}" dari katalog?`
      );
      if (!confirmed) return;

      deletedIdsRef.current.add(product.id);
      writeDeletedProductIds(deletedIdsRef.current);

      const remaining = currentList.filter((p) => p.id !== product.id);
      commitProducts(remaining);

      if (selectedProductId === product.id) {
        setSelectedProductId(remaining[0]?.id ?? '');
      }

      setStatusMessage(`Produk "${product.name}" dihapus.`);
      void deleteProductFromSupabase(product.id, syncOpts).catch(() => {
        setStatusMessage(
          `Produk "${product.name}" dihapus di lokal; hapus cloud tertunda.`
        );
      });
    },
    [commitProducts, selectedProductId, syncOpts]
  );

  const handleAddProduct = useCallback(async () => {
    const cleanName = newProdName.trim();
    if (!cleanName) {
      window.alert('Validasi: Nama produk kaos wajib diisi.');
      return;
    }
    const retail = Math.max(0, parseNum(newProdRetail, 50000));
    const wholesale = Math.max(0, parseNum(newProdWholesale, 47000));
    const id = `PRD-${Date.now().toString().slice(-5)}`;
    const nowIso = new Date().toISOString();

    if (deletedIdsRef.current.has(id)) {
      deletedIdsRef.current.delete(id);
      writeDeletedProductIds(deletedIdsRef.current);
    }

    const created: Product = {
      id,
      name: cleanName,
      category: 'Kaos Custom / DTF',
      fabric: newProdFabric.trim() || 'Cotton Combed 24s',
      model: 'Regular Fit',
      sleeve: newProdSleeve,
      brand: newProdBrand.trim() || 'KaosLab',
      retailPrice: retail,
      wholesalePrice: wholesale,
      isActive: true,
      availableSizes: ALL_SIZES,
      colors: DEFAULT_COLORS,
      description: `${cleanName} (${newProdSleeve})`,
      updatedAt: nowIso,
    };

    const nextList = [created, ...latestProductsRef.current];
    commitProducts(nextList);
    setSelectedProductId(id);
    setNewProdName('');

    setIsSaving(true);
    try {
      await syncProductToSupabase(created, syncOpts);
      setStatusMessage(`Produk "${created.name}" tersimpan ke lokal & cloud.`);
    } catch {
      setStatusMessage(
        `Produk "${created.name}" tersimpan di lokal; sinkron cloud tertunda.`
      );
    } finally {
      setIsSaving(false);
    }

    window.alert(`Produk Ditambahkan: ${created.name} aktif di katalog.`);
  }, [
    newProdName,
    newProdRetail,
    newProdWholesale,
    newProdFabric,
    newProdSleeve,
    newProdBrand,
    commitProducts,
    syncOpts,
  ]);

  const handleSaveWholesaleMinQty = useCallback(async () => {
    const currentCfg = latestConfigRef.current;
    const nextMin = Math.max(
      1,
      parseNum(minQtyInput, currentCfg.wholesaleMinQty)
    );
    const nextConfig: PricingConfig = {
      ...currentCfg,
      wholesaleMinQty: nextMin,
    };
    setMinQtyInput(String(nextMin));
    commitPricingConfig(nextConfig);

    setIsSaving(true);
    try {
      await syncPricingConfigToSupabase(nextConfig, syncOpts);
      setStatusMessage(`Batas minimal grosir (${nextMin} pcs) tersimpan.`);
    } catch {
      setStatusMessage(
        `Batas minimal grosir (${nextMin} pcs) tersimpan di lokal.`
      );
    } finally {
      setIsSaving(false);
    }
    window.alert(`Tersimpan: Batas minimal grosir diubah ke ${nextMin} pcs.`);
  }, [minQtyInput, commitPricingConfig, syncOpts]);

  const handleSaveSizeSurcharge = useCallback(async () => {
    const currentCfg = latestConfigRef.current;
    const nextFee = Math.max(
      0,
      parseNum(
        surchargeInput,
        currentCfg.sizeSurcharges[selectedSurchargeSize] ?? 0
      )
    );
    const nextConfig: PricingConfig = {
      ...currentCfg,
      sizeSurcharges: {
        ...currentCfg.sizeSurcharges,
        [selectedSurchargeSize]: nextFee,
      },
    };
    setSurchargeInput(String(nextFee));
    commitPricingConfig(nextConfig);

    setIsSaving(true);
    try {
      await syncPricingConfigToSupabase(nextConfig, syncOpts);
      setStatusMessage(
        `Surcharge size ${selectedSurchargeSize} (${formatRupiah(nextFee)}) tersimpan.`
      );
    } catch {
      setStatusMessage(
        `Surcharge size ${selectedSurchargeSize} tersimpan di lokal.`
      );
    } finally {
      setIsSaving(false);
    }
    window.alert(
      `Tersimpan: Biaya tambahan size ${selectedSurchargeSize} diubah ke ${formatRupiah(nextFee)}.`
    );
  }, [
    surchargeInput,
    selectedSurchargeSize,
    commitPricingConfig,
    syncOpts,
  ]);

  const allColorOptions = useMemo(() => {
    const merged = [
      ...DEFAULT_COLORS,
      ...(selectedProduct?.colors ?? []),
    ];
    return Array.from(new Set(merged));
  }, [selectedProduct?.colors]);

  return (
    <div
      className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
      style={{
        backgroundColor: PND_ADMIN.white,
        borderColor: PND_ADMIN.border,
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PND_ADMIN.navy }}
          >
            Produk &amp; Harga
          </h2>
          <p className="text-xs mt-0.5" style={{ color: '#475569' }}>
            Harga eceran/grosir, batas grosir ({localConfig.wholesaleMinQty}{' '}
            pcs), dan surcharge ukuran.
          </p>
        </div>

        {(isSaving || statusMessage) && (
          <span
            className="text-[11px] font-bold px-2.5 py-1 rounded-full border"
            style={{
              backgroundColor: PND_ADMIN.navySoft,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          >
            {isSaving ? 'Menyimpan...' : statusMessage}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span
          className="text-xs font-bold"
          style={{ color: PND_ADMIN.navy }}
        >
          1. Pilih Produk Aktif
        </span>
        <span className="text-[11px]" style={{ color: '#475569' }}>
          Klik produk di bawah untuk mengubah detail, harga, ukuran, atau warna.
        </span>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {activeProductList.length === 0 ? (
            <span className="text-xs" style={{ color: '#64748B' }}>
              Belum ada produk di katalog. Tambahkan produk baru di bagian 5.
            </span>
          ) : (
            activeProductList.map((p) => {
              const active = p.id === selectedProduct?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedProductId(p.id)}
                  className="px-3.5 py-2 rounded-full text-xs font-extrabold border shrink-0 cursor-pointer transition"
                  style={{
                    backgroundColor: active
                      ? PND_ADMIN.navy
                      : PND_ADMIN.navySoft,
                    borderColor: active ? PND_ADMIN.navy : PND_ADMIN.border,
                    color: active ? PND_ADMIN.white : PND_ADMIN.navy,
                  }}
                >
                  {p.name}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* EDIT DETAIL PRODUK */}
      {selectedProduct && (
        <div
          className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
          style={{
            backgroundColor: PND_ADMIN.canvas,
            borderColor: PND_ADMIN.border,
          }}
        >
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-edit-prod-name"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              2. Nama Produk
            </label>
            <input
              id="kaoslab-edit-prod-name"
              type="text"
              value={editProdName}
              onChange={(e) => setEditProdName(e.target.value)}
              placeholder="Contoh: Cotton Combed 24s"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor="kaoslab-edit-retail"
                className="text-xs font-bold"
                style={{ color: PND_ADMIN.navy }}
              >
                Harga Eceran (Rp)
              </label>
              <input
                id="kaoslab-edit-retail"
                type="text"
                inputMode="numeric"
                value={retailInput}
                onChange={(e) => setRetailInput(e.target.value)}
                placeholder="Contoh: 50000"
                className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
                style={{
                  backgroundColor: PND_ADMIN.white,
                  borderColor: PND_ADMIN.border,
                  color: PND_ADMIN.navy,
                }}
              />
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <label
                htmlFor="kaoslab-edit-wholesale"
                className="text-xs font-bold"
                style={{ color: PND_ADMIN.navy }}
              >
                Harga Grosir (Rp)
              </label>
              <input
                id="kaoslab-edit-wholesale"
                type="text"
                inputMode="numeric"
                value={wholesaleInput}
                onChange={(e) => setWholesaleInput(e.target.value)}
                placeholder="Contoh: 47000"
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
            <span
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Ukuran Tersedia
            </span>
            <div className="flex flex-wrap gap-2">
              {ALL_SIZES.map((sz) => {
                const enabled = Boolean(
                  selectedProduct.availableSizes.includes(sz)
                );
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => handleToggleProductSize(sz)}
                    className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer transition"
                    style={{
                      backgroundColor: enabled
                        ? PND_ADMIN.pink
                        : PND_ADMIN.white,
                      borderColor: enabled ? PND_ADMIN.pink : PND_ADMIN.border,
                      color: enabled ? PND_ADMIN.white : PND_ADMIN.navy,
                    }}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Warna Tersedia
            </span>
            <div className="flex flex-wrap gap-2">
              {allColorOptions.map((col) => {
                const enabled = (
                  selectedProduct.colors ?? DEFAULT_COLORS
                ).includes(col);
                return (
                  <button
                    key={col}
                    type="button"
                    aria-pressed={enabled}
                    onClick={() => handleToggleProductColor(col)}
                    className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer transition"
                    style={{
                      backgroundColor: enabled
                        ? PND_ADMIN.navy
                        : PND_ADMIN.white,
                      borderColor: enabled ? PND_ADMIN.navy : PND_ADMIN.border,
                      color: enabled ? PND_ADMIN.white : PND_ADMIN.navy,
                    }}
                  >
                    {enabled ? col : `+ ${col}`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveProductDetails}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer"
              style={{
                backgroundColor: PND_ADMIN.navySoft,
                borderColor: PND_ADMIN.navy,
                color: PND_ADMIN.navy,
              }}
            >
              Simpan Produk
            </button>

            <button
              type="button"
              onClick={() => handleToggleProductActive(selectedProduct.id)}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer"
              style={{
                backgroundColor: PND_ADMIN.navySoft,
                borderColor: PND_ADMIN.navy,
                color: PND_ADMIN.navy,
              }}
            >
              {selectedProduct.isActive ? 'Nonaktifkan' : 'Aktifkan'}
            </button>

            <button
              type="button"
              onClick={() => handleDeleteProduct(selectedProduct)}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer"
              style={{
                backgroundColor: PND_ADMIN.pinkSoft,
                borderColor: PND_ADMIN.pinkDark,
                color: PND_ADMIN.pinkDark,
              }}
            >
              Hapus
            </button>
          </div>
        </div>
      )}

      {/* GROSIR & SURCHARGE */}
      <div
        className="rounded-2xl p-3.5 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_ADMIN.canvas,
          borderColor: PND_ADMIN.border,
        }}
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-min-qty"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            3. Batas Minimal Grosir (pcs)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="kaoslab-min-qty"
              type="text"
              inputMode="numeric"
              value={minQtyInput}
              onChange={(e) => setMinQtyInput(e.target.value)}
              placeholder="Contoh: 12"
              className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <button
              type="button"
              onClick={() => void handleSaveWholesaleMinQty()}
              className="px-3.5 py-2.5 rounded-xl text-xs font-extrabold border shrink-0 cursor-pointer"
              style={{
                backgroundColor: PND_ADMIN.navySoft,
                borderColor: PND_ADMIN.navy,
                color: PND_ADMIN.navy,
              }}
            >
              Simpan Batas
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 pt-1">
          <span
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            4. Surcharge per Ukuran
          </span>
          <div className="flex flex-wrap gap-2">
            {ALL_SIZES.map((sz) => {
              const active = sz === selectedSurchargeSize;
              return (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedSurchargeSize(sz)}
                  className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer transition"
                  style={{
                    backgroundColor: active ? PND_ADMIN.pink : PND_ADMIN.white,
                    borderColor: active ? PND_ADMIN.pink : PND_ADMIN.border,
                    color: active ? PND_ADMIN.white : PND_ADMIN.navy,
                  }}
                >
                  {sz}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-surcharge-input"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            Biaya Tambahan Size {selectedSurchargeSize} (Rp)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="kaoslab-surcharge-input"
              type="text"
              inputMode="numeric"
              value={surchargeInput}
              onChange={(e) => setSurchargeInput(e.target.value)}
              placeholder="Contoh: 5000"
              className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
            <button
              type="button"
              onClick={() => void handleSaveSizeSurcharge()}
              className="px-3.5 py-2.5 rounded-xl text-xs font-extrabold border shrink-0 cursor-pointer"
              style={{
                backgroundColor: PND_ADMIN.navySoft,
                borderColor: PND_ADMIN.navy,
                color: PND_ADMIN.navy,
              }}
            >
              Simpan Surcharge
            </button>
          </div>
        </div>
      </div>

      {/* TAMBAH PRODUK BARU */}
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
          5. Tambah Produk Baru
        </span>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-new-prod-name"
            className="text-xs font-bold"
            style={{ color: PND_ADMIN.navy }}
          >
            Nama Produk Baru
          </label>
          <input
            id="kaoslab-new-prod-name"
            type="text"
            value={newProdName}
            onChange={(e) => setNewProdName(e.target.value)}
            placeholder="Contoh: Cotton Combed 30s Oversize"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_ADMIN.white,
              borderColor: PND_ADMIN.border,
              color: PND_ADMIN.navy,
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-new-prod-fabric"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Bahan Kain
            </label>
            <input
              id="kaoslab-new-prod-fabric"
              type="text"
              value={newProdFabric}
              onChange={(e) => setNewProdFabric(e.target.value)}
              placeholder="Contoh: Cotton Combed 24s"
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
              htmlFor="kaoslab-new-prod-brand"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Brand / Seri
            </label>
            <input
              id="kaoslab-new-prod-brand"
              type="text"
              value={newProdBrand}
              onChange={(e) => setNewProdBrand(e.target.value)}
              placeholder="Contoh: Premium"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="kaoslab-new-prod-retail"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Harga Eceran (Rp)
            </label>
            <input
              id="kaoslab-new-prod-retail"
              type="text"
              inputMode="numeric"
              value={newProdRetail}
              onChange={(e) => setNewProdRetail(e.target.value)}
              placeholder="Contoh: 50000"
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
              htmlFor="kaoslab-new-prod-wholesale"
              className="text-xs font-bold"
              style={{ color: PND_ADMIN.navy }}
            >
              Harga Grosir (Rp)
            </label>
            <input
              id="kaoslab-new-prod-wholesale"
              type="text"
              inputMode="numeric"
              value={newProdWholesale}
              onChange={(e) => setNewProdWholesale(e.target.value)}
              placeholder="Contoh: 47000"
              className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PND_ADMIN.white,
                borderColor: PND_ADMIN.border,
                color: PND_ADMIN.navy,
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-0.5">
          <button
            type="button"
            onClick={() =>
              setNewProdSleeve((prev) =>
                prev === 'Pendek' ? 'Panjang' : 'Pendek'
              )
            }
            className="px-3.5 py-2.5 rounded-xl text-xs font-extrabold border cursor-pointer"
            style={{
              backgroundColor: PND_ADMIN.navySoft,
              borderColor: PND_ADMIN.navy,
              color: PND_ADMIN.navy,
            }}
          >
            Lengan: {newProdSleeve}
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleAddProduct()}
            className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: PND_ADMIN.pink }}
          >
            {isSaving ? 'Menyimpan...' : '+ Tambah Produk'}
          </button>
        </div>
      </div>
    </div>
  );
}
