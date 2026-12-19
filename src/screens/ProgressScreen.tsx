import { useCallback, useEffect, useMemo, useState } from 'react';
import type { OrderRecord, OrderStatus, SizeCode } from '../../types';

export type DtfProductionStageId =
  | 'ORDER_MASUK'
  | 'ANTRIAN_DESAIN'
  | 'ACC_DESAIN'
  | 'ANTRIAN_PRINT'
  | 'PRINTING_POWDERING'
  | 'CUTTING_FILM'
  | 'PERSIAPAN_BAHAN'
  | 'HEAT_PRESS'
  | 'PEELING_FINISHING'
  | 'QUALITY_CONTROL'
  | 'PACKING_PELUNASAN'
  | 'SIAP_KIRIM_AMBIL'
  | 'SELESAI';

export type DtfPhaseKey =
  | 'ALL'
  | 'PRA_PRODUKSI'
  | 'CETAK_DTF'
  | 'PENGEPRESAN'
  | 'PASCA_PRODUKSI';

export interface DtfStageDefinition {
  id: DtfProductionStageId;
  phase: Exclude<DtfPhaseKey, 'ALL'>;
  phaseTitle: string;
  label: string;
  description: string;
  progress: number;
}

export const DTF_PRODUCTION_STAGES: readonly DtfStageDefinition[] = [
  // 1. Tahap Pra-Produksi (Admin & Desain)
  {
    id: 'ORDER_MASUK',
    phase: 'PRA_PRODUKSI',
    phaseTitle: '1. Pra-Produksi (Admin & Desain)',
    label: 'Order Masuk / Menunggu Pembayaran',
    description:
      'Pesanan tercatat dan menunggu konfirmasi DP atau pelunasan.',
    progress: 8,
  },
  {
    id: 'ANTRIAN_DESAIN',
    phase: 'PRA_PRODUKSI',
    phaseTitle: '1. Pra-Produksi (Admin & Desain)',
    label: 'Antrean Desain & Layouting',
    description:
      'Tim desain memeriksa resolusi file, mengatur ukuran cetak, membuat mockup, dan menyusun tata letak (layouting) di kertas film.',
    progress: 16,
  },
  {
    id: 'ACC_DESAIN',
    phase: 'PRA_PRODUKSI',
    phaseTitle: '1. Pra-Produksi (Admin & Desain)',
    label: 'ACC Desain / Revisi',
    description:
      'Pelanggan menyetujui mockup final sebelum masuk ke antrean mesin cetak.',
    progress: 25,
  },

  // 2. Tahap Produksi Cetak DTF
  {
    id: 'ANTRIAN_PRINT',
    phase: 'CETAK_DTF',
    phaseTitle: '2. Produksi Cetak DTF',
    label: 'Antrean Print',
    description: 'File siap cetak masuk ke jadwal produksi mesin.',
    progress: 33,
  },
  {
    id: 'PRINTING_POWDERING',
    phase: 'CETAK_DTF',
    phaseTitle: '2. Produksi Cetak DTF',
    label: 'Proses Printing & Powdering',
    description:
      'Desain dicetak ke atas PET film, ditaburi bubuk perekat (hot melt powder), lalu masuk ke tahap pengeringan/pemanasan awal (curing).',
    progress: 42,
  },
  {
    id: 'CUTTING_FILM',
    phase: 'CETAK_DTF',
    phaseTitle: '2. Produksi Cetak DTF',
    label: 'Cutting Film',
    description:
      'Lembaran PET film yang sudah matang dipotong per desain sesuai ukuran masing-masing baju.',
    progress: 50,
  },

  // 3. Tahap Pengepresan (Transfer ke Baju)
  {
    id: 'PERSIAPAN_BAHAN',
    phase: 'PENGEPRESAN',
    phaseTitle: '3. Pengepresan (Transfer ke Baju)',
    label: 'Persiapan Bahan / Kaos',
    description:
      'Penyiapan stok kaos polos sesuai ukuran dan warna pesanan (atau penerimaan kaos dari pelanggan).',
    progress: 58,
  },
  {
    id: 'HEAT_PRESS',
    phase: 'PENGEPRESAN',
    phaseTitle: '3. Pengepresan (Transfer ke Baju)',
    label: 'Proses Heat Press',
    description:
      'Penempelan desain dari PET film ke permukaan kaos menggunakan mesin heat press dengan suhu dan tekanan tertentu.',
    progress: 67,
  },
  {
    id: 'PEELING_FINISHING',
    phase: 'PENGEPRESAN',
    phaseTitle: '3. Pengepresan (Transfer ke Baju)',
    label: 'Peeling & Finishing (Post-Press)',
    description:
      'Pengelupasan lapisan film (saat panas atau dingin sesuai jenis film), dilanjutkan pengepresan ulang sebentar agar tinta menyatu kuat dengan serat kain.',
    progress: 75,
  },

  // 4. Tahap Pasca-Produksi & Pengiriman
  {
    id: 'QUALITY_CONTROL',
    phase: 'PASCA_PRODUKSI',
    phaseTitle: '4. Pasca-Produksi & Pengiriman',
    label: 'Quality Control (QC)',
    description:
      'Pemeriksaan ketajaman warna, posisi sablon, daya rekat, serta kebersihan kaos dari noda.',
    progress: 83,
  },
  {
    id: 'PACKING_PELUNASAN',
    phase: 'PASCA_PRODUKSI',
    phaseTitle: '4. Pasca-Produksi & Pengiriman',
    label: 'Packing & Pelunasan',
    description:
      'Kaos dilipat, dikemas plastik/label, dan admin mengonfirmasi pelunasan sisa tagihan (jika sistem DP).',
    progress: 92,
  },
  {
    id: 'SIAP_KIRIM_AMBIL',
    phase: 'PASCA_PRODUKSI',
    phaseTitle: '4. Pasca-Produksi & Pengiriman',
    label: 'Siap Diambil / Dikirim',
    description:
      'Pesanan siap diambil di workshop atau sudah diserahkan ke kurir beserta nomor resi.',
    progress: 96,
  },
  {
    id: 'SELESAI',
    phase: 'PASCA_PRODUKSI',
    phaseTitle: '4. Pasca-Produksi & Pengiriman',
    label: 'Selesai',
    description: 'Barang telah diterima oleh pelanggan.',
    progress: 100,
  },
];

const STAGE_STORAGE_KEY = '@kaoslab_order_production_stages_v1';

const ALL_SIZES: readonly SizeCode[] = [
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

const PALETTE = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  ink: '#0F172A',
  muted: '#475569',
  border: '#DCE3EE',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  navy: '#0F1E3A',
  navySoft: '#EEF2F8',
  navyBorder: '#C3CFE2',
  green: '#059669',
  greenSoft: '#ECFDF5',
  greenBorder: '#A7F3D0',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  amberBorder: '#FDE68A',
  rose: '#E11D48',
  roseSoft: '#FFF1F2',
  roseBorder: '#FECDD3',
};

export interface ProgreesScreenProps {
  orders: OrderRecord[];
  onUpdateOrderStatus?: (orderId: string, nextStatus: OrderStatus) => void;
  onUpdateOrderStage?: (
    orderId: string,
    nextStage: DtfProductionStageId
  ) => void;
  onSelectOrder?: (order: OrderRecord) => void;
  brandName?: string;
}

function getStageMeta(stageId: DtfProductionStageId): DtfStageDefinition {
  return (
    DTF_PRODUCTION_STAGES.find((s) => s.id === stageId) ??
    DTF_PRODUCTION_STAGES[0]
  );
}

function inferDefaultStageFromOrder(order: OrderRecord): DtfProductionStageId {
  const st = String(order.status ?? '').toUpperCase();
  if (st === 'SUKSES' || st === 'DONE' || st === 'COMPLETED') {
    return 'SELESAI';
  }
  if (st === 'DRAFT') {
    return 'ORDER_MASUK';
  }
  return 'ANTRIAN_DESAIN';
}

function getOrderTotalQty(order: OrderRecord): number {
  if (Array.isArray(order.shirtBlocks) && order.shirtBlocks.length > 0) {
    return order.shirtBlocks.reduce((sum, blk) => {
      const q = ALL_SIZES.reduce(
        (acc, sz) =>
          acc + Math.max(0, Math.floor(Number(blk.sizeQuantities?.[sz] ?? 0))),
        0
      );
      return sum + q;
    }, 0);
  }
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items.reduce(
      (sum, it) => sum + Math.max(0, Math.floor(Number(it.qty || 0))),
      0
    );
  }
  return 0;
}

function getOrderProductSummary(order: OrderRecord): string {
  if (Array.isArray(order.shirtBlocks) && order.shirtBlocks.length > 0) {
    return order.shirtBlocks
      .map((blk) => `${blk.productName || 'Kaos'} (${blk.color || '-'})`)
      .join(', ');
  }
  if (Array.isArray(order.items) && order.items.length > 0) {
    return Array.from(new Set(order.items.map((it) => it.productName))).join(
      ', '
    );
  }
  return '-';
}

export default function ProgreesScreen({
  orders,
  onUpdateOrderStatus,
  onUpdateOrderStage,
  onSelectOrder,
  brandName = 'KAOSLAB',
}: ProgreesScreenProps) {
  const [phaseFilter, setPhaseFilter] = useState<DtfPhaseKey>('ALL');
  const [stageFilter, setStageFilter] = useState<DtfProductionStageId | 'ALL'>(
    'ALL'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [stageMap, setStageMap] = useState<
    Record<string, DtfProductionStageId>
  >(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STAGE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return parsed as Record<string, DtfProductionStageId>;
          }
        }
      }
    } catch {
      // Abaikan error storage
    }
    return {};
  });

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          STAGE_STORAGE_KEY,
          JSON.stringify(stageMap)
        );
      }
    } catch {
      // Abaikan error storage
    }
  }, [stageMap]);

  const resolveOrderStage = useCallback(
    (ord: OrderRecord): DtfProductionStageId => {
      const fromRecord = (ord as OrderRecord & { productionStage?: string })
        .productionStage;
      if (
        fromRecord &&
        DTF_PRODUCTION_STAGES.some((s) => s.id === fromRecord)
      ) {
        return fromRecord as DtfProductionStageId;
      }
      if (stageMap[ord.id]) {
        return stageMap[ord.id];
      }
      return inferDefaultStageFromOrder(ord);
    },
    [stageMap]
  );

  const handleStageChange = useCallback(
    (ord: OrderRecord, nextStage: DtfProductionStageId) => {
      setStageMap((prev) => ({ ...prev, [ord.id]: nextStage }));
      onUpdateOrderStage?.(ord.id, nextStage);

      if (onUpdateOrderStatus) {
        if (nextStage === 'SELESAI' && ord.status !== 'SUKSES') {
          onUpdateOrderStatus(ord.id, 'SUKSES');
        } else if (nextStage !== 'SELESAI' && ord.status === 'SUKSES') {
          onUpdateOrderStatus(ord.id, 'NEW');
        }
      }
    },
    [onUpdateOrderStage, onUpdateOrderStatus]
  );

  const phaseSummary = useMemo(() => {
    const counts: Record<DtfPhaseKey, number> = {
      ALL: orders.length,
      PRA_PRODUKSI: 0,
      CETAK_DTF: 0,
      PENGEPRESAN: 0,
      PASCA_PRODUKSI: 0,
    };
    let totalActivePcs = 0;
    let inProductionCount = 0;
    let completedCount = 0;

    for (const ord of orders) {
      const stg = getStageMeta(resolveOrderStage(ord));
      counts[stg.phase] += 1;
      const isDone = stg.id === 'SELESAI' || ord.status === 'SUKSES';
      const isCancelled = ord.status === 'CANCEL';

      if (isDone) {
        completedCount += 1;
      } else if (!isCancelled) {
        inProductionCount += 1;
      }

      if (!isCancelled) {
        totalActivePcs += getOrderTotalQty(ord);
      }
    }

    return { counts, totalActivePcs, inProductionCount, completedCount };
  }, [orders, resolveOrderStage]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((ord) => {
      const stg = getStageMeta(resolveOrderStage(ord));
      if (phaseFilter !== 'ALL' && stg.phase !== phaseFilter) return false;
      if (stageFilter !== 'ALL' && stg.id !== stageFilter) return false;
      if (!q) return true;
      const productText = getOrderProductSummary(ord).toLowerCase();
      return (
        ord.id.toLowerCase().includes(q) ||
        (ord.customerName || '').toLowerCase().includes(q) ||
        (ord.customerPhone || '').toLowerCase().includes(q) ||
        productText.includes(q) ||
        stg.label.toLowerCase().includes(q)
      );
    });
  }, [orders, phaseFilter, stageFilter, searchQuery, resolveOrderStage]);

  const phaseTabs: { key: DtfPhaseKey; label: string }[] = [
    { key: 'ALL', label: `Semua (${phaseSummary.counts.ALL})` },
    {
      key: 'PRA_PRODUKSI',
      label: `1. Pra-Produksi (${phaseSummary.counts.PRA_PRODUKSI})`,
    },
    {
      key: 'CETAK_DTF',
      label: `2. Cetak DTF (${phaseSummary.counts.CETAK_DTF})`,
    },
    {
      key: 'PENGEPRESAN',
      label: `3. Heat Press (${phaseSummary.counts.PENGEPRESAN})`,
    },
    {
      key: 'PASCA_PRODUKSI',
      label: `4. QC & Kirim (${phaseSummary.counts.PASCA_PRODUKSI})`,
    },
  ];

  const availableStageOptions = useMemo(() => {
    if (phaseFilter === 'ALL') return DTF_PRODUCTION_STAGES;
    return DTF_PRODUCTION_STAGES.filter((s) => s.phase === phaseFilter);
  }, [phaseFilter]);

  return (
    <div
      className="w-full min-w-0 max-w-full overflow-x-clip px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-4"
      style={{ backgroundColor: PALETTE.canvas, color: PALETTE.navy }}
    >
      {/* KARTU HEADER & RINGKASAN KPI */}
      <section
        className="rounded-2xl border p-4 sm:p-5 shadow-xs flex flex-col gap-4"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border mb-1.5"
              style={{
                backgroundColor: PALETTE.pinkSoft,
                borderColor: PALETTE.pinkBorder,
                color: PALETTE.pinkDark,
              }}
            >
              ALUR PRODUKSI DTF • {brandName}
            </span>
            <h1
              className="text-lg sm:text-2xl font-extrabold tracking-tight"
              style={{ color: PALETTE.navy }}
            >
              Progres Produksi Pesanan
            </h1>
            <p className="text-xs mt-0.5" style={{ color: PALETTE.muted }}>
              Pantau dan perbarui posisi tiap order dari pra-produksi hingga selesai.
            </p>
          </div>

          <div
            className="self-start sm:self-auto px-3.5 py-2 rounded-xl border text-xs font-extrabold shrink-0"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.navyBorder,
              color: PALETTE.navy,
            }}
          >
            Total Aktif: {phaseSummary.totalActivePcs} pcs
          </div>
        </div>

        {/* 3 MINI KPI BOX */}
        <div className="grid grid-cols-3 gap-2.5">
          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
            }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.muted }}
            >
              Total Order
            </div>
            <div
              className="text-base sm:text-xl font-black mt-0.5"
              style={{ color: PALETTE.navy }}
            >
              {orders.length}
            </div>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
            }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.pinkDark }}
            >
              Sedang Proses
            </div>
            <div
              className="text-base sm:text-xl font-black mt-0.5"
              style={{ color: PALETTE.pinkDark }}
            >
              {phaseSummary.inProductionCount}
            </div>
          </div>

          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: PALETTE.greenSoft,
              borderColor: PALETTE.greenBorder,
            }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.green }}
            >
              Selesai
            </div>
            <div
              className="text-base sm:text-xl font-black mt-0.5"
              style={{ color: PALETTE.green }}
            >
              {phaseSummary.completedCount}
            </div>
          </div>
        </div>

        {/* PENCARIAN & FILTER TAHAP */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari ID order, nama konsumen, produk, atau tahap..."
            className="sm:col-span-7 w-full min-w-0 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.ink,
            }}
          />

          <select
            aria-label="Filter tahap spesifik"
            value={stageFilter}
            onChange={(e) =>
              setStageFilter(e.target.value as DtfProductionStageId | 'ALL')
            }
            className="sm:col-span-5 w-full min-w-0 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-bold outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15 cursor-pointer"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          >
            <option value="ALL">Semua 13 Tahap Produksi</option>
            {availableStageOptions.map((st, i) => (
              <option key={st.id} value={st.id}>
                {i + 1}. {st.label}
              </option>
            ))}
          </select>
        </div>

        {/* FILTER FASE PILL */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {phaseTabs.map((tab) => {
            const active = phaseFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setPhaseFilter(tab.key);
                  setStageFilter('ALL');
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border cursor-pointer transition shrink-0"
                style={{
                  backgroundColor: active ? PALETTE.navy : PALETTE.white,
                  borderColor: active ? PALETTE.navy : PALETTE.border,
                  color: active ? PALETTE.white : PALETTE.muted,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* DAFTAR KARTU PROGRES ORDER */}
      <section className="flex flex-col gap-3">
        {filteredOrders.length === 0 ? (
          <div
            className="rounded-2xl border p-8 text-center shadow-xs"
            style={{
              backgroundColor: PALETTE.white,
              borderColor: PALETTE.border,
            }}
          >
            <p
              className="text-sm font-extrabold"
              style={{ color: PALETTE.navy }}
            >
              Tidak ada order pada tahap ini
            </p>
            <p className="text-xs mt-1" style={{ color: PALETTE.muted }}>
              Ubah filter fase, tahap produksi, atau kata kunci pencarian.
            </p>
          </div>
        ) : (
          filteredOrders.map((ord) => {
            const currentStageId = resolveOrderStage(ord);
            const stage = getStageMeta(currentStageId);
            const stageIndex = DTF_PRODUCTION_STAGES.findIndex(
              (s) => s.id === stage.id
            );
            const nextStage =
              stageIndex >= 0 && stageIndex < DTF_PRODUCTION_STAGES.length - 1
                ? DTF_PRODUCTION_STAGES[stageIndex + 1]
                : null;
            const totalQty = getOrderTotalQty(ord);
            const productSummary = getOrderProductSummary(ord);
            const deadline = ord.payment?.deadlineDate || '-';
            const isDone = stage.id === 'SELESAI' || ord.status === 'SUKSES';
            const isCancelled = ord.status === 'CANCEL';

            const badgeBg = isCancelled
              ? PALETTE.roseSoft
              : isDone
                ? PALETTE.greenSoft
                : PALETTE.pinkSoft;
            const badgeBorder = isCancelled
              ? PALETTE.roseBorder
              : isDone
                ? PALETTE.greenBorder
                : PALETTE.pinkBorder;
            const badgeColor = isCancelled
              ? PALETTE.rose
              : isDone
                ? PALETTE.green
                : PALETTE.pinkDark;

            return (
              <article
                key={ord.id}
                className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3.5 shadow-xs min-w-0"
                style={{
                  backgroundColor: PALETTE.white,
                  borderColor: PALETTE.border,
                }}
              >
                {/* HEADER KARTU */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-xs sm:text-sm font-black"
                        style={{ color: PALETTE.navy }}
                      >
                        {ord.id}
                      </span>
                      <span
                        className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border"
                        style={{
                          backgroundColor: badgeBg,
                          borderColor: badgeBorder,
                          color: badgeColor,
                        }}
                      >
                        {stageIndex + 1}/13 • {stage.label}
                      </span>
                    </div>

                    <h2
                      className="text-sm sm:text-base font-extrabold mt-1 truncate"
                      style={{ color: PALETTE.ink }}
                    >
                      {ord.customerName || 'Tanpa Nama'}
                    </h2>
                    <p
                      className="text-xs truncate mt-0.5"
                      style={{ color: PALETTE.muted }}
                    >
                      {productSummary}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className="text-sm sm:text-base font-black"
                      style={{ color: PALETTE.pinkDark }}
                    >
                      {totalQty} pcs
                    </div>
                    <div
                      className="text-[11px] font-semibold mt-0.5"
                      style={{ color: PALETTE.muted }}
                    >
                      Deadline: {deadline}
                    </div>
                  </div>
                </div>

                {/* DETAIL FASE & DESKRIPSI */}
                <div
                  className="rounded-xl border p-3 flex flex-col gap-1"
                  style={{
                    backgroundColor: PALETTE.canvas,
                    borderColor: PALETTE.border,
                  }}
                >
                  <div
                    className="text-xs font-extrabold"
                    style={{ color: PALETTE.navy }}
                  >
                    {stage.phaseTitle}
                  </div>
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: PALETTE.muted }}
                  >
                    {stage.description}
                  </p>
                </div>

                {/* PROGRESS BAR */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span style={{ color: PALETTE.muted }}>
                      Progres Produksi
                    </span>
                    <span style={{ color: badgeColor }}>
                      {isCancelled ? 'Batal' : `${stage.progress}%`}
                    </span>
                  </div>
                  <div
                    className="w-full h-2.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: PALETTE.navySoft }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${isCancelled ? 0 : stage.progress}%`,
                        backgroundColor: isCancelled
                          ? PALETTE.rose
                          : isDone
                            ? PALETTE.green
                            : PALETTE.pink,
                      }}
                    />
                  </div>
                </div>

                {/* AKSI TAHAP & DETAIL */}
                <div
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t"
                  style={{ borderColor: PALETTE.border }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    {onSelectOrder ? (
                      <button
                        type="button"
                        onClick={() => onSelectOrder(ord)}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition hover:opacity-90"
                        style={{
                          backgroundColor: PALETTE.navySoft,
                          borderColor: PALETTE.navyBorder,
                          color: PALETTE.navy,
                        }}
                      >
                        Detail / Edit Order
                      </button>
                    ) : (
                      <span
                        className="text-xs font-medium"
                        style={{ color: PALETTE.muted }}
                      >
                        Tanggal Order: {ord.orderDate}
                      </span>
                    )}

                    {!isCancelled && nextStage && (
                      <button
                        type="button"
                        onClick={() => handleStageChange(ord, nextStage.id)}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition hover:opacity-95"
                        style={{
                          backgroundColor: PALETTE.pink,
                          color: PALETTE.white,
                        }}
                      >
                        Lanjut: {nextStage.label} →
                      </button>
                    )}
                  </div>

                  <select
                    aria-label={`Tahap produksi ${ord.id}`}
                    value={currentStageId}
                    onChange={(e) =>
                      handleStageChange(
                        ord,
                        e.target.value as DtfProductionStageId
                      )
                    }
                    className="w-full sm:w-auto min-w-0 rounded-xl border px-3 py-2 text-xs font-bold outline-none transition focus:border-pink-500 focus:ring-2 focus:ring-pink-500/15 cursor-pointer"
                    style={{
                      backgroundColor: PALETTE.white,
                      borderColor: PALETTE.border,
                      color: PALETTE.navy,
                    }}
                  >
                    {DTF_PRODUCTION_STAGES.map((st, i) => (
                      <option key={st.id} value={st.id}>
                        {i + 1}. {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
