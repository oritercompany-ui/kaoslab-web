import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  const [selectedProductId, setSelectedProductId] = useState<string>(
    products[0]?.id ?? 'PRD-24SP'
  );
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? products[0],
    [products, selectedProductId]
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
    String(pricingConfig.wholesaleMinQty)
  );
  const [selectedSurchargeSize, setSelectedSurchargeSize] =
    useState<SizeCode>('2XL');
  const [surchargeInput, setSurchargeInput] = useState<string>(
    String(pricingConfig.sizeSurcharges['2XL'] ?? 5000)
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
      products.length > 0 &&
      !products.some((p) => p.id === selectedProductId)
    ) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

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
    }
  }, [selectedProduct]);

  useEffect(() => {
    setMinQtyInput(String(pricingConfig.wholesaleMinQty));
  }, [pricingConfig.wholesaleMinQty]);

  useEffect(() => {
    setSurchargeInput(
      String(pricingConfig.sizeSurcharges[selectedSurchargeSize] ?? 0)
    );
  }, [pricingConfig.sizeSurcharges, selectedSurchargeSize]);

  const updateProductById = useCallback(
    (productId: string, updater: (p: Product) => Product) => {
      const target = products.find((p) => p.id === productId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const updatedItem: Product = {
        ...updater(target),
        updatedAt: nowIso,
      };

      onChangeProducts((prev) =>
        prev.map((p) => (p.id === productId ? updatedItem : p))
      );
      void syncProductToSupabase(updatedItem, syncOpts);
    },
    [products, onChangeProducts, syncOpts]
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

    updateProductById(selectedProduct.id, (p) => ({
      ...p,
      name: cleanName,
      category: editProdCategory.trim() || p.category,
      fabric: editProdFabric.trim() || p.fabric,
      model: editProdModel.trim() || p.model,
      brand: editProdBrand.trim() || p.brand,
      sleeve: editProdSleeve,
      imageUrl: editProdImageUrl.trim() || undefined,
      description: editProdDesc.trim() || undefined,
      retailPrice: nextRetail,
      wholesalePrice: nextWholesale,
    }));
    window.alert(`Tersimpan: Detail & harga ${cleanName} diperbarui.`);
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
      const exists = selectedProduct.availableSizes.includes(size);
      const nextSizes = exists
        ? selectedProduct.availableSizes.filter((s) => s !== size)
        : [...selectedProduct.availableSizes, size];

      if (nextSizes.length === 0) {
        window.alert('Validasi: Minimal harus ada 1 ukuran tersedia.');
        return;
      }

      updateProductById(selectedProduct.id, (p) => ({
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

      updateProductById(selectedProduct.id, (p) => ({
        ...p,
        colors: nextColors,
      }));
    },
    [selectedProduct, updateProductById]
  );

  const handleToggleProductActive = useCallback(
    (productId: string) => {
      updateProductById(productId, (p) => ({
        ...p,
        isActive: !p.isActive,
      }));
    },
    [updateProductById]
  );

  const handleDeleteProduct = useCallback(
    (product: Product) => {
      if (products.length <= 1) {
        window.alert('Info: Minimal harus tersisa 1 produk di katalog.');
        return;
      }
      const confirmed = window.confirm(
        `Hapus "${product.name}" dari katalog?`
      );
      if (!confirmed) return;

      const remaining = products.filter((p) => p.id !== product.id);
      onChangeProducts(remaining);
      void deleteProductFromSupabase(product.id, syncOpts);
      if (selectedProductId === product.id && remaining[0]) {
        setSelectedProductId(remaining[0].id);
      }
    },
    [products, onChangeProducts, selectedProductId, syncOpts]
  );

  const handleAddProduct = useCallback(() => {
    const cleanName = newProdName.trim();
    if (!cleanName) {
      window.alert('Validasi: Nama produk kaos wajib diisi.');
      return;
    }
    const retail = Math.max(0, parseNum(newProdRetail, 50000));
    const wholesale = Math.max(0, parseNum(newProdWholesale, 47000));
    const id = `PRD-${Date.now().toString().slice(-5)}`;
    const nowIso = new Date().toISOString();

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

    onChangeProducts((prev) => [created, ...prev]);
    void syncProductToSupabase(created, syncOpts);
    setSelectedProductId(id);
    setNewProdName('');
    window.alert(`Produk Ditambahkan: ${created.name} aktif di katalog.`);
  }, [
    newProdName,
    newProdRetail,
    newProdWholesale,
    newProdFabric,
    newProdSleeve,
    newProdBrand,
    onChangeProducts,
    syncOpts,
  ]);

  const handleSaveWholesaleMinQty = useCallback(() => {
    const nextMin = Math.max(
      1,
      parseNum(minQtyInput, pricingConfig.wholesaleMinQty)
    );
    const nextConfig: PricingConfig = {
      ...pricingConfig,
      wholesaleMinQty: nextMin,
    };
    onChangePricingConfig(nextConfig);
    void syncPricingConfigToSupabase(nextConfig, syncOpts);
    window.alert(`Tersimpan: Batas minimal grosir diubah ke ${nextMin} pcs.`);
  }, [minQtyInput, pricingConfig, onChangePricingConfig, syncOpts]);

  const handleSaveSizeSurcharge = useCallback(() => {
    const nextFee = Math.max(
      0,
      parseNum(
        surchargeInput,
        pricingConfig.sizeSurcharges[selectedSurchargeSize] ?? 0
      )
    );
    const nextConfig: PricingConfig = {
      ...pricingConfig,
      sizeSurcharges: {
        ...pricingConfig.sizeSurcharges,
        [selectedSurchargeSize]: nextFee,
      },
    };
    onChangePricingConfig(nextConfig);
    void syncPricingConfigToSupabase(nextConfig, syncOpts);
    window.alert(
      `Tersimpan: Biaya tambahan size ${selectedSurchargeSize} diubah ke ${formatRupiah(nextFee)}.`
    );
  }, [
    surchargeInput,
    pricingConfig,
    selectedSurchargeSize,
    onChangePricingConfig,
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
      <div>
        <h2
          className="text-sm sm:text-base font-extrabold"
          style={{ color: PND_ADMIN.navy }}
        >
          Produk &amp; Harga
        </h2>
        <p className="text-xs mt-0.5" style={{ color: '#475569' }}>
          Harga eceran/grosir, batas grosir ({pricingConfig.wholesaleMinQty}{' '}
          pcs), dan surcharge ukuran.
        </p>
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
          {products.map((p) => {
            const active = p.id === selectedProduct?.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedProductId(p.id)}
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
      </div>

      {/* EDIT DETAIL PRODUK */}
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
                selectedProduct?.availableSizes.includes(sz)
              );
              return (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => handleToggleProductSize(sz)}
                  className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer transition"
                  style={{
                    backgroundColor: enabled ? PND_ADMIN.pink : PND_ADMIN.white,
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
                selectedProduct?.colors ?? DEFAULT_COLORS
              ).includes(col);
              return (
                <button
                  key={col}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() => handleToggleProductColor(col)}
                  className="px-3 py-1.5 rounded-full text-xs font-extrabold border cursor-pointer transition"
                  style={{
                    backgroundColor: enabled ? PND_ADMIN.navy : PND_ADMIN.white,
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

          {selectedProduct && (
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
          )}

          {selectedProduct && (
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
          )}
        </div>
      </div>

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
              onClick={handleSaveWholesaleMinQty}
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
              onClick={handleSaveSizeSurcharge}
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
            onClick={handleAddProduct}
            className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer"
            style={{ backgroundColor: PND_ADMIN.pink }}
          >
            + Tambah Produk
          </button>
        </div>
      </div>
    </div>
  );
}
