import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  canStartProduction,
  formatRupiah,
} from '../kaoslab/KaoslabPricing';
import {
  exportOrdersReportPdf,
  exportSingleOrderCsv,
  exportSingleOrderPdf,
  sendOrderToCustomerWhatsApp,
  shareOrdersCsvReport,
  summarizeOrdersReport,
} from '../orderExport';
import type { OrderRecord, OrderStatus } from '../../types';

export type OrderStatusValue = OrderStatus;
export type OrderListFilter = 'ALL' | OrderStatusValue;

export interface OrderListScreenProps {
  orders: OrderRecord[];
  isAdmin?: boolean;
  operatorName?: string;
  brandName?: string;
  onSelectOrder?: (order: OrderRecord) => void;
  onEditOrder?: (order: OrderRecord) => void;
  onDeleteOrder?: (orderId: string) => void;
  onUpdateOrderStatus?: (
    orderId: string,
    nextStatus: OrderStatusValue
  ) => void;
  onNavigateCreateOrder?: () => void;
}

type ExportResult = { ok: true; uri: string } | { ok: false; reason: string };

const ORDER_STATUS_OPTIONS: readonly OrderStatusValue[] = [
  'DRAFT',
  'NEW',
  'SUKSES',
  'CANCEL',
];

const PALETTE = {
  white: '#FFFFFF',
  canvas: '#F4F7FB',
  navy: '#0F1E3A',
  navyCard: '#152A50',
  navyAccent: '#234076',
  navyMuted: '#52607A',
  navySoft: '#E9EEF6',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkBright: '#F472B6',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  border: '#DCE3EE',
  successBg: '#DCFCE7',
  successText: '#166534',
  warningBg: '#FEF3C7',
  warningText: '#92400E',
  dangerBg: '#FEE2E2',
  dangerText: '#B91C1C',
};

function normalizeStatus(
  rawStatus: unknown,
  isDraftFlag?: unknown
): OrderStatusValue {
  if (Boolean(isDraftFlag)) return 'DRAFT';
  const upper = String(rawStatus ?? '')
    .trim()
    .toUpperCase();
  if (upper === 'DRAFT') return 'DRAFT';
  if (upper === 'NEW' || upper === 'FIXED') return 'NEW';
  if (
    upper === 'SUKSES' ||
    upper === 'DONE' ||
    upper === 'COMPLETED' ||
    upper === 'FINISHED' ||
    upper === 'SELESAI'
  ) {
    return 'SUKSES';
  }
  if (upper === 'CANCEL' || upper === 'CANCELLED' || upper === 'BATAL') {
    return 'CANCEL';
  }
  return 'NEW';
}

function pickStr(
  obj: object | undefined,
  keys: string[],
  fallback = ''
): string {
  if (!obj || typeof obj !== 'object') return fallback;
  const map = obj as Record<string, unknown>;
  for (const key of keys) {
    const val = map[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === 'number' && !Number.isNaN(val)) {
      return String(val);
    }
  }
  return fallback;
}

function pickNum(obj: object | undefined, keys: string[], fallback = 0): number {
  if (!obj || typeof obj !== 'object') return fallback;
  const map = obj as Record<string, unknown>;
  for (const key of keys) {
    const val = map[key];
    if (typeof val === 'number' && !Number.isNaN(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return fallback;
}

function formatTimeFromRaw(rawValue?: string): string {
  if (!rawValue) return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';

  // Jika hanya tanggal YYYY-MM-DD tanpa komponen jam, jangan mengarang jam
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return '';
  }

  // Tangkap pola jam langsung bila ada (misal "15:21" atau "15:21:05")
  const explicitTimeMatch = trimmed.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (explicitTimeMatch) {
    const hh = explicitTimeMatch[1].padStart(2, '0');
    const mm = explicitTimeMatch[2];
    return `${hh}:${mm}`;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';

  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}

function getOrderTimeDisplay(order: OrderRecord): string {
  const ext = order as OrderRecord & {
    orderTime?: string;
    createdTime?: string;
    updatedAt?: string;
    orderDate?: string;
  };
  return (
    formatTimeFromRaw(ext.orderTime) ||
    formatTimeFromRaw(ext.createdTime) ||
    formatTimeFromRaw(ext.orderDate) ||
    formatTimeFromRaw(order.createdAt) ||
    formatTimeFromRaw(ext.updatedAt) ||
    ''
  );
}

function getOrderCreatorAccount(
  order: OrderRecord,
  fallbackOperatorName: string
): string {
  return (
    pickStr(order, [
      'createdBy',
      'creatorName',
      'accountName',
      'authorName',
      'operatorName',
      'staffName',
      'userName',
    ]) || fallbackOperatorName
  );
}

type OrderItemRow = OrderRecord['items'][number] & {
  sleeve?: string;
  customSleeveName?: string;
  dtfSides?: Array<{
    position?: string;
    printSizeLabel?: string;
    dtfCode?: string;
    unitPrice?: number;
  }>;
  dtfSize?: string;
  pricing?: {
    totalSellPrice?: number;
    unitSellPrice?: number;
  };
};

function formatSleeveDisplay(item: OrderItemRow): string {
  if (item.sleeve === 'CUSTOM') {
    return item.customSleeveName?.trim() || 'Lengan Custom';
  }
  return item.sleeve || 'Pendek';
}

function formatDtfDisplay(item: OrderItemRow): string {
  if (Array.isArray(item.dtfSides) && item.dtfSides.length > 0) {
    return item.dtfSides
      .map((s) => {
        const pricePart =
          typeof s.unitPrice === 'number' && s.unitPrice > 0
            ? ` (${formatRupiah(s.unitPrice)})`
            : '';
        return `${s.position ?? 'DTF'} [${
          s.printSizeLabel || s.dtfCode || 'DTF'
        }]${pricePart}`;
      })
      .join(', ');
  }
  return item.dtfLabel || item.dtfSize || 'Tanpa DTF';
}

type ShirtBlockLike = {
  sizeQuantities?: Record<string, number>;
};

function getOrderQty(order: OrderRecord): number {
  const fromItems = (order.items ?? []).reduce(
    (sum, item) => sum + pickNum(item, ['qty'], 0),
    0
  );
  if (fromItems > 0) return fromItems;

  const blocks = (order as OrderRecord & { shirtBlocks?: ShirtBlockLike[] })
    .shirtBlocks;
  return (blocks ?? []).reduce((sum, blk) => {
    const blkQty = Object.values(blk.sizeQuantities ?? {}).reduce(
      (s, v) => (typeof v === 'number' && v > 0 ? s + v : s),
      0
    );
    return sum + blkQty;
  }, 0);
}

type PaymentLike = {
  paidAmount?: number;
  method?: string;
  deadlineDate?: string;
};

function getOrderPaymentInfo(order: OrderRecord): {
  total: number;
  paid: number;
  remaining: number;
  label: 'LUNAS' | 'DP' | 'BELUM BAYAR';
  methodText: string;
} {
  const extOrder = order as OrderRecord & {
    payment?: PaymentLike;
    paymentMethod?: string;
  };
  const total = pickNum(order, ['totalSellPrice'], 0);
  const paidFromPayment = pickNum(extOrder.payment, ['paidAmount'], -1);
  const paidFromOrder = pickNum(order, ['paidAmount'], 0);
  const rawPaid = paidFromPayment >= 0 ? paidFromPayment : paidFromOrder;
  const paid = Math.max(0, Math.min(total, rawPaid));

  const explicitRem = pickNum(order, ['remainingBalance'], -1);
  const remaining =
    explicitRem >= 0 ? Math.max(0, explicitRem) : Math.max(0, total - paid);

  const label: 'LUNAS' | 'DP' | 'BELUM BAYAR' =
    total > 0 && remaining === 0 ? 'LUNAS' : paid > 0 ? 'DP' : 'BELUM BAYAR';

  const methodText =
    pickStr(extOrder.payment, ['method']) ||
    pickStr(extOrder, ['paymentMethod']) ||
    'Belum dipilih';

  return { total, paid, remaining, label, methodText };
}

export default function OrderListScreen({
  orders,
  isAdmin = false,
  operatorName = 'Staff KaosLab',
  brandName = 'KAOSLAB',
  onSelectOrder,
  onEditOrder,
  onDeleteOrder,
  onUpdateOrderStatus,
  onNavigateCreateOrder,
}: OrderListScreenProps) {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<OrderListFilter>('ALL');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [localStatusOverrides, setLocalStatusOverrides] = useState<
    Record<string, OrderStatusValue>
  >({});

  const isOwner = Boolean(isAdmin);

  const safeOrders = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders]
  );

  useEffect(() => {
    setLocalStatusOverrides((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const ord of safeOrders) {
        if (
          next[ord.id] &&
          normalizeStatus(ord.status, ord.isDraft) === next[ord.id]
        ) {
          delete next[ord.id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [safeOrders]);

  const resolvedOrders = useMemo(
    () =>
      safeOrders.map((ord) => {
        const overridden = localStatusOverrides[ord.id];
        if (!overridden) return ord;
        return {
          ...ord,
          status: overridden,
          isDraft: overridden === 'DRAFT',
        };
      }),
    [safeOrders, localStatusOverrides]
  );

  const orderEntries = useMemo(
    () =>
      resolvedOrders.map((ord) => ({
        order: ord,
        status: normalizeStatus(ord.status, ord.isDraft),
        creatorAccount: getOrderCreatorAccount(ord, operatorName),
      })),
    [resolvedOrders, operatorName]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderEntries.filter(({ order: ord, status, creatorAccount }) => {
      if (statusFilter !== 'ALL' && status !== statusFilter) {
        return false;
      }
      if (!q) return true;

      const itemNames = (ord.items ?? [])
        .map((i) => {
          const row = i as OrderItemRow;
          return [
            pickStr(row, ['productName', 'name']),
            pickStr(row, ['color']),
            formatSleeveDisplay(row),
            pickStr(row, ['size']),
            formatDtfDisplay(row),
          ]
            .filter(Boolean)
            .join(' ');
        })
        .join(' ')
        .toLowerCase();

      return (
        String(ord.id).toLowerCase().includes(q) ||
        String(ord.customerName ?? '')
          .toLowerCase()
          .includes(q) ||
        String(ord.customerPhone ?? '')
          .toLowerCase()
          .includes(q) ||
        creatorAccount.toLowerCase().includes(q) ||
        itemNames.includes(q)
      );
    });
  }, [orderEntries, searchQuery, statusFilter]);

  const filteredOrders = useMemo(
    () => filteredEntries.map((e) => e.order),
    [filteredEntries]
  );

  const summary = useMemo(
    () => summarizeOrdersReport(filteredOrders),
    [filteredOrders]
  );

  const runExport = useCallback(
    async (params: {
      key: string;
      errorTitle: string;
      dialogTitle: string;
      action: () => Promise<ExportResult>;
    }) => {
      if (busyKey) return;
      setBusyKey(params.key);
      try {
        const res = await params.action();
        if (res.ok === false) {
          window.alert(`${params.errorTitle}: ${res.reason}`);
          return;
        }
        window.alert(`Berhasil Diekspor\n${params.dialogTitle}: ${res.uri}`);
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey]
  );

  const handleExportAllPdf = useCallback(
    () =>
      runExport({
        key: 'ALL_PDF',
        errorTitle: 'Gagal Ekspor PDF',
        dialogTitle: 'Rekap Semua Order (PDF)',
        action: () =>
          exportOrdersReportPdf({
            orders: filteredOrders,
            brandName,
            generatedBy: operatorName,
            includeFinancials: isOwner,
          }),
      }),
    [runExport, filteredOrders, brandName, operatorName, isOwner]
  );

  const handleExportAllCsv = useCallback(
    () =>
      runExport({
        key: 'ALL_CSV',
        errorTitle: 'Gagal Ekspor CSV',
        dialogTitle: 'Rekap Semua Order (CSV)',
        action: () => shareOrdersCsvReport(filteredOrders, 'kaoslab-orders'),
      }),
    [runExport, filteredOrders]
  );

  const handleExportSinglePdf = useCallback(
    (order: OrderRecord) =>
      runExport({
        key: `PDF_${order.id}`,
        errorTitle: 'Gagal Ekspor PDF Order',
        dialogTitle: `Order ${order.id} (PDF)`,
        action: () =>
          exportSingleOrderPdf({
            order,
            brandName,
            generatedBy: operatorName,
            includeFinancials: isOwner,
          }),
      }),
    [runExport, brandName, operatorName, isOwner]
  );

  const handleExportSingleCsv = useCallback(
    (order: OrderRecord) =>
      runExport({
        key: `CSV_${order.id}`,
        errorTitle: 'Gagal Ekspor CSV Order',
        dialogTitle: `Order ${order.id} (CSV)`,
        action: () => exportSingleOrderCsv(order),
      }),
    [runExport]
  );

  const handleSendWaCustomer = useCallback(
    async (order: OrderRecord) => {
      if (!order.customerPhone) {
        window.alert(
          `Nomor WA Belum Diisi: Order ${order.id} belum memiliki nomor WhatsApp konsumen.`
        );
        return;
      }
      const res = await sendOrderToCustomerWhatsApp({
        rawPhone: order.customerPhone,
        order,
        brandName,
      });
      if (!res.ok) {
        window.alert(
          `Gagal Membuka WhatsApp: ${
            res.reason || 'Periksa kembali nomor WhatsApp konsumen.'
          }`
        );
      }
    },
    [brandName]
  );

  const handleStatusButtonPress = useCallback(
    (
      order: OrderRecord,
      currentStatus: OrderStatusValue,
      targetStatus: OrderStatusValue
    ) => {
      if (!isOwner) {
        window.alert(
          'Akses Khusus Owner: Hanya Owner yang dapat mengubah status orderan.'
        );
        return;
      }
      if (currentStatus === targetStatus) return;

      setLocalStatusOverrides((prev) => ({
        ...prev,
        [order.id]: targetStatus,
      }));
      onUpdateOrderStatus?.(order.id, targetStatus);
    },
    [isOwner, onUpdateOrderStatus]
  );

  const handleConfirmDelete = useCallback(
    (order: OrderRecord) => {
      if (!onDeleteOrder || !order?.id) return;
      const confirmed = window.confirm(
        `Yakin ingin menghapus order ${order.id} (${
          order.customerName || 'Konsumen Umum'
        })?`
      );
      if (!confirmed) return;

      setLocalStatusOverrides((prev) => {
        if (!(order.id in prev)) return prev;
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      onDeleteOrder(order.id);
    },
    [onDeleteOrder]
  );

  const filterChips: { key: OrderListFilter; label: string }[] = [
    { key: 'ALL', label: `Semua (${orderEntries.length})` },
    ...ORDER_STATUS_OPTIONS.map((st) => ({
      key: st,
      label: `${st} (${orderEntries.filter((e) => e.status === st).length})`,
    })),
  ];

  return (
    <div className="w-full flex flex-col gap-3.5">
      {/* HERO HEADER */}
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3.5"
        style={{
          backgroundColor: PALETTE.navy,
          borderColor: PALETTE.navyAccent,
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-3 py-1 rounded-full tracking-wide"
            style={{
              backgroundColor: PALETTE.navyAccent,
              color: PALETTE.white,
            }}
          >
            <span>📋</span>
            <span>ORDER BOARD</span>
          </span>

          {onNavigateCreateOrder && (
            <button
              type="button"
              onClick={onNavigateCreateOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer"
              style={{ backgroundColor: PALETTE.pink }}
            >
              <span>+</span>
              <span>Order Baru</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div
            className="rounded-2xl p-3.5"
            style={{ backgroundColor: PALETTE.navyCard }}
          >
            <div
              className="text-[11px] font-semibold"
              style={{ color: PALETTE.navySoft }}
            >
              Order Tampil
            </div>
            <div
              className="text-lg sm:text-xl font-extrabold mt-0.5"
              style={{ color: PALETTE.white }}
            >
              {filteredEntries.length} • {summary.totalPcs} pcs
            </div>
          </div>

          <div
            className="rounded-2xl p-3.5"
            style={{ backgroundColor: PALETTE.pinkSoft }}
          >
            <div
              className="text-[11px] font-bold"
              style={{ color: PALETTE.pinkDark }}
            >
              Total Omset
            </div>
            <div
              className="text-lg sm:text-xl font-extrabold mt-0.5"
              style={{ color: PALETTE.navy }}
            >
              {formatRupiah(summary.totalSellPrice)}
            </div>
          </div>
        </div>
      </div>

      {/* FILTER, PENCARIAN & EKSPOR */}
      <div
        className="w-full rounded-[22px] p-4 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <div
          className="flex items-center gap-2 rounded-2xl px-3.5 py-2.5 border"
          style={{
            backgroundColor: PALETTE.canvas,
            borderColor: PALETTE.border,
          }}
        >
          <span className="text-sm">🔍</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari ID, konsumen, akun pembuat, kaos, atau DTF..."
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm outline-none"
            style={{ color: PALETTE.navy }}
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-bold px-1.5 cursor-pointer"
              style={{ color: PALETTE.navyMuted }}
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {filterChips.map((chip) => {
            const active = statusFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setStatusFilter(chip.key)}
                className="px-3.5 py-2 rounded-full text-xs font-bold border shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: active ? PALETTE.pink : PALETTE.canvas,
                  borderColor: active ? PALETTE.pink : PALETTE.border,
                  color: active ? PALETTE.white : PALETTE.navy,
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => void handleExportAllPdf()}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold border cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
              color: PALETTE.pinkDark,
            }}
          >
            <span>📄</span>
            <span className="truncate">
              {busyKey === 'ALL_PDF' ? 'Menyusun...' : 'Ekspor PDF'}
            </span>
          </button>

          <button
            type="button"
            disabled={Boolean(busyKey)}
            onClick={() => void handleExportAllCsv()}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold border cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          >
            <span>📊</span>
            <span className="truncate">
              {busyKey === 'ALL_CSV' ? 'Menyusun...' : 'Ekspor CSV'}
            </span>
          </button>
        </div>
      </div>

      {/* LIST ORDER */}
      {filteredEntries.length === 0 ? (
        <div
          className="w-full rounded-[22px] p-8 border flex flex-col items-center justify-center text-center gap-1.5"
          style={{
            backgroundColor: PALETTE.white,
            borderColor: PALETTE.border,
          }}
        >
          <span className="text-xl">📭</span>
          <div
            className="text-sm font-extrabold"
            style={{ color: PALETTE.navy }}
          >
            Belum Ada Order Cocok
          </div>
          <div className="text-xs" style={{ color: PALETTE.navyMuted }}>
            Coba ganti filter status atau kata kunci pencarian.
          </div>
        </div>
      ) : (
        <div className="w-full flex flex-col gap-3">
          {filteredEntries.map(
            ({ order, status: currentStatus, creatorAccount }) => {
              const extOrder = order as OrderRecord & {
                payment?: PaymentLike;
                fulfillment?: {
                  type?: string;
                  date?: string;
                  deadline?: string;
                  dueDate?: string;
                  address?: string;
                };
                notes?: string;
                note?: string;
                deadline?: string;
                dueDate?: string;
                orderDate?: string;
              };
              const qty = getOrderQty(order);
              const pay = getOrderPaymentInfo(order);
              const verified = canStartProduction(order);
              const isCancelled = currentStatus === 'CANCEL';
              const isSuccess = currentStatus === 'SUKSES';
              const items = (order.items ?? []) as OrderItemRow[];
              const fulfillmentType =
                pickStr(extOrder.fulfillment, ['type']) || 'PICKUP';
              const fulfillmentDate =
                pickStr(extOrder.payment, ['deadlineDate']) ||
                pickStr(extOrder.fulfillment, ['date', 'deadline', 'dueDate']) ||
                pickStr(extOrder, ['deadline', 'dueDate']);
              const displayDate =
                pickStr(extOrder, ['orderDate']) ||
                pickStr(order, ['createdAt']).slice(0, 10) ||
                '-';
              const displayTime = getOrderTimeDisplay(order);

              const payBadgeStyle =
                pay.label === 'LUNAS'
                  ? { bg: PALETTE.successBg, fg: PALETTE.successText }
                  : pay.label === 'DP'
                    ? { bg: PALETTE.warningBg, fg: PALETTE.warningText }
                    : { bg: PALETTE.pinkSoft, fg: PALETTE.pinkDark };

              const statusBadgeStyle = isCancelled
                ? { bg: PALETTE.dangerBg, fg: PALETTE.dangerText }
                : isSuccess
                  ? { bg: PALETTE.successBg, fg: PALETTE.successText }
                  : { bg: PALETTE.navySoft, fg: PALETTE.navy };

              return (
                <div
                  key={order.id}
                  onClick={() => onSelectOrder?.(order)}
                  className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3 cursor-pointer transition hover:shadow-sm"
                  style={{
                    backgroundColor: PALETTE.white,
                    borderColor: PALETTE.border,
                  }}
                >
                  {/* ID & BADGES */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px]"
                      style={{ backgroundColor: PALETTE.pinkSoft }}
                    >
                      <span
                        className="text-xs font-extrabold"
                        style={{ color: PALETTE.pinkDark }}
                      >
                        #{order.id}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="text-[11px] font-extrabold px-2.5 py-1 rounded-full"
                        style={{
                          backgroundColor: payBadgeStyle.bg,
                          color: payBadgeStyle.fg,
                        }}
                      >
                        {pay.label}
                      </span>

                      <span
                        className="text-[11px] font-extrabold px-2.5 py-1 rounded-full"
                        style={{
                          backgroundColor: statusBadgeStyle.bg,
                          color: statusBadgeStyle.fg,
                        }}
                      >
                        {currentStatus}
                      </span>
                    </div>
                  </div>

                  {/* KONSUMEN & AKUN */}
                  <div className="flex flex-col gap-1.5">
                    <div
                      className="text-base font-extrabold truncate"
                      style={{ color: PALETTE.navy }}
                    >
                      {order.customerName || 'Konsumen Umum'}
                    </div>

                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: PALETTE.pinkDark }}
                    >
                      Akun: {creatorAccount} • {displayDate}
                      {displayTime ? ` • ${displayTime}` : ''}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span
                        className="text-xs font-semibold px-2.5 py-1 rounded-[10px]"
                        style={{
                          backgroundColor: PALETTE.canvas,
                          color: PALETTE.navyMuted,
                        }}
                      >
                        📞 {order.customerPhone || 'No. WA kosong'}
                      </span>

                      <span
                        className="text-xs font-semibold px-2.5 py-1 rounded-[10px]"
                        style={{
                          backgroundColor: PALETTE.canvas,
                          color: PALETTE.navyMuted,
                        }}
                      >
                        {fulfillmentType === 'DELIVERY' ? '🚚' : '📦'}{' '}
                        {fulfillmentType}
                      </span>

                      <span
                        className="text-xs font-bold px-2.5 py-1 rounded-[10px]"
                        style={{
                          backgroundColor: verified
                            ? PALETTE.successBg
                            : PALETTE.pinkSoft,
                          color: verified
                            ? PALETTE.successText
                            : PALETTE.pinkDark,
                        }}
                      >
                        {verified ? '✅ Siap Produksi' : '⏳ Cek Pembayaran'}
                      </span>
                    </div>

                    {fulfillmentDate ? (
                      <div
                        className="text-xs font-bold"
                        style={{ color: PALETTE.pinkDark }}
                      >
                        📅 Deadline: {fulfillmentDate}
                      </div>
                    ) : null}
                  </div>

                  {/* STATUS SELECTOR */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="rounded-2xl p-3 border flex flex-col gap-2"
                    style={{
                      backgroundColor: PALETTE.canvas,
                      borderColor: PALETTE.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-extrabold"
                        style={{ color: PALETTE.navy }}
                      >
                        Ubah Status
                      </span>
                      {!isOwner && (
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: PALETTE.pinkDark }}
                        >
                          Khusus Owner
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {ORDER_STATUS_OPTIONS.map((stOption) => {
                        const isCurrent = currentStatus === stOption;
                        const isDanger = stOption === 'CANCEL';
                        return (
                          <button
                            key={stOption}
                            type="button"
                            disabled={!isOwner}
                            onClick={() =>
                              handleStatusButtonPress(
                                order,
                                currentStatus,
                                stOption
                              )
                            }
                            className="py-2 px-2 rounded-xl text-[11px] font-extrabold border cursor-pointer disabled:opacity-55 truncate"
                            style={{
                              backgroundColor: isCurrent
                                ? isDanger
                                  ? PALETTE.dangerText
                                  : PALETTE.navy
                                : PALETTE.white,
                              borderColor: isCurrent
                                ? isDanger
                                  ? PALETTE.dangerText
                                  : PALETTE.navy
                                : PALETTE.border,
                              color: isCurrent
                                ? PALETTE.white
                                : isDanger
                                  ? PALETTE.dangerText
                                  : PALETTE.navy,
                            }}
                          >
                            {stOption}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* RINCIAN ITEM */}
                  {items.length > 0 && (
                    <div
                      className="rounded-2xl p-3 border flex flex-col gap-1.5"
                      style={{
                        backgroundColor: PALETTE.canvas,
                        borderColor: PALETTE.border,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <span
                          className="text-xs font-extrabold"
                          style={{ color: PALETTE.navy }}
                        >
                          Rincian Item
                        </span>
                        <span
                          className="text-[11px] font-bold"
                          style={{ color: PALETTE.navyMuted }}
                        >
                          {items.length} jenis • {qty} pcs
                        </span>
                      </div>

                      {items.map((item, idx) => {
                        const itemName =
                          pickStr(item, ['productName', 'name']) ||
                          'Kaos Polos';
                        const colorText = pickStr(item, ['color']) || '-';
                        const sleeveText = formatSleeveDisplay(item);
                        const sizeText = pickStr(item, ['size']) || '-';
                        const itemQty = pickNum(item, ['qty'], 0);
                        const dtfText = formatDtfDisplay(item);
                        const itemPrice = pickNum(
                          item.pricing,
                          ['totalSellPrice', 'unitSellPrice'],
                          pickNum(item, ['totalSellPrice', 'unitSellPrice'], 0)
                        );

                        return (
                          <div
                            key={`${order.id}-item-${idx}`}
                            className={`flex flex-col gap-0.5 ${
                              idx > 0 ? 'pt-2 border-t' : ''
                            }`}
                            style={{ borderColor: PALETTE.border }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-xs font-bold truncate"
                                style={{ color: PALETTE.navy }}
                              >
                                {itemName} • {colorText} • {sleeveText}
                              </span>
                              <span
                                className="text-xs font-extrabold shrink-0"
                                style={{ color: PALETTE.navy }}
                              >
                                {itemQty} pcs
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className="truncate"
                                style={{ color: PALETTE.navyMuted }}
                              >
                                Size {sizeText} • {dtfText}
                              </span>
                              <span
                                className="font-bold shrink-0"
                                style={{ color: PALETTE.pinkDark }}
                              >
                                {formatRupiah(itemPrice)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* RINGKASAN PEMBAYARAN & CATATAN */}
                  <div
                    className="rounded-2xl p-3 border flex flex-col gap-1.5"
                    style={{
                      backgroundColor: PALETTE.canvas,
                      borderColor: PALETTE.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="font-semibold"
                        style={{ color: PALETTE.navyMuted }}
                      >
                        Total Tagihan ({pay.methodText})
                      </span>
                      <span
                        className="font-extrabold"
                        style={{ color: PALETTE.navy }}
                      >
                        {formatRupiah(pay.total)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="font-semibold"
                        style={{ color: PALETTE.navyMuted }}
                      >
                        Terbayar / DP
                      </span>
                      <span
                        className="font-bold"
                        style={{ color: PALETTE.successText }}
                      >
                        {formatRupiah(pay.paid)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="font-semibold"
                        style={{ color: PALETTE.navyMuted }}
                      >
                        Sisa Tagihan
                      </span>
                      <span
                        className="font-extrabold"
                        style={{
                          color:
                            pay.remaining > 0
                              ? PALETTE.pinkDark
                              : PALETTE.successText,
                        }}
                      >
                        {formatRupiah(pay.remaining)}
                      </span>
                    </div>

                    {(pickStr(extOrder, ['notes', 'note']) ||
                      pickStr(extOrder.fulfillment, ['address'])) && (
                      <div
                        className="pt-1.5 mt-0.5 border-t text-[11px] flex flex-col gap-0.5"
                        style={{
                          borderColor: PALETTE.border,
                          color: PALETTE.navyMuted,
                        }}
                      >
                        {pickStr(extOrder.fulfillment, ['address']) ? (
                          <div>
                            📍 Kirim: {pickStr(extOrder.fulfillment, ['address'])}
                          </div>
                        ) : null}
                        {pickStr(extOrder, ['notes', 'note']) ? (
                          <div>
                            📝 Catatan: {pickStr(extOrder, ['notes', 'note'])}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* AKSI ORDER */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-2 flex-wrap pt-0.5"
                  >
                    {onEditOrder && (
                      <button
                        type="button"
                        onClick={() => onEditOrder(order)}
                        className="flex-1 min-w-[76px] py-2 px-3 rounded-xl text-xs font-extrabold border cursor-pointer"
                        style={{
                          backgroundColor: PALETTE.navySoft,
                          borderColor: PALETTE.border,
                          color: PALETTE.navy,
                        }}
                      >
                        ✏️ Edit
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleExportSinglePdf(order)}
                      className="py-2 px-3 rounded-xl text-xs font-extrabold border cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: PALETTE.pinkSoft,
                        borderColor: PALETTE.pinkBorder,
                        color: PALETTE.pinkDark,
                      }}
                    >
                      {busyKey === `PDF_${order.id}` ? '...' : '📄 PDF'}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleExportSingleCsv(order)}
                      className="py-2 px-3 rounded-xl text-xs font-extrabold border cursor-pointer disabled:opacity-60"
                      style={{
                        backgroundColor: PALETTE.navySoft,
                        borderColor: PALETTE.border,
                        color: PALETTE.navy,
                      }}
                    >
                      {busyKey === `CSV_${order.id}` ? '...' : '📊 CSV'}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSendWaCustomer(order)}
                      className="py-2 px-3 rounded-xl text-xs font-extrabold cursor-pointer"
                      style={{
                        backgroundColor: PALETTE.successBg,
                        color: PALETTE.successText,
                      }}
                    >
                      💬 WA
                    </button>

                    {onDeleteOrder && (
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(order)}
                        aria-label={`Hapus order ${order.id}`}
                        className="py-2 px-3 rounded-xl text-xs font-extrabold cursor-pointer"
                        style={{
                          backgroundColor: PALETTE.dangerBg,
                          color: PALETTE.dangerText,
                        }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              );
            }
          )}
        </div>
      )}
    </div>
  );
}
