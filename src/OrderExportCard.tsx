import { useCallback, useMemo, useState } from 'react';
import { formatRupiah } from './kaoslab/KaoslabPricing';
import type { OrderRecord } from '../types';
import {
  exportOrdersToPdf,
  shareOrdersCsvReport,
  summarizeOrdersReport,
} from './orderExport';

export interface OrderExportCardProps {
  orders: OrderRecord[];
  operatorName?: string;
  includeFinancials?: boolean;
  brandName?: string;
}

type ExportFormat = 'CSV' | 'PDF';
type ExportResult = { ok: true; uri?: string } | { ok: false; reason: string };

const PND_EXPORT = {
  white: '#FFFFFF',
  navy: '#0F1E3A',
  navyMuted: '#475569',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
};

export function OrderExportCard({
  orders,
  operatorName = 'Owner KaosLab',
  includeFinancials = true,
  brandName = 'KAOSLAB',
}: OrderExportCardProps) {
  const [busyFormat, setBusyFormat] = useState<ExportFormat | null>(null);

  const safeOrders = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders]
  );

  const summary = useMemo(
    () => summarizeOrdersReport(safeOrders),
    [safeOrders]
  );

  const cancelledCount = useMemo(
    () => safeOrders.filter((o) => o.status === 'CANCEL').length,
    [safeOrders]
  );

  const runExport = useCallback(
    async (params: {
      format: ExportFormat;
      emptyMessage: string;
      action: () => Promise<ExportResult>;
    }) => {
      if (busyFormat !== null) return;
      if (safeOrders.length === 0) {
        window.alert(`Data Kosong: ${params.emptyMessage}`);
        return;
      }

      setBusyFormat(params.format);
      try {
        await params.action().catch(() => ({ ok: false, reason: '' }));
      } catch {
        // Sembunyikan error ekspor pada perangkat
      } finally {
        setBusyFormat(null);
      }
    },
    [busyFormat, safeOrders.length]
  );

  const handleExportCsv = useCallback(
    () =>
      runExport({
        format: 'CSV',
        emptyMessage: 'Belum ada order untuk direkap ke CSV.',
        action: () => shareOrdersCsvReport(safeOrders),
      }),
    [runExport, safeOrders]
  );

  const handleExportPdf = useCallback(
    () =>
      runExport({
        format: 'PDF',
        emptyMessage: 'Belum ada order untuk direkap ke PDF.',
        action: () =>
          exportOrdersToPdf({
            orders: safeOrders,
            brandName,
            generatedBy: operatorName,
            includeFinancials,
          }),
      }),
    [runExport, safeOrders, brandName, operatorName, includeFinancials]
  );

  const isDisabled = busyFormat !== null;

  return (
    <div
      className="w-full min-w-0 rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
      style={{
        backgroundColor: PND_EXPORT.white,
        borderColor: PND_EXPORT.border,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="w-8 h-8 rounded-[11px] flex items-center justify-center text-sm shrink-0"
            style={{ backgroundColor: PND_EXPORT.pinkSoft }}
          >
            📊
          </span>
          <h3
            className="text-sm sm:text-base font-extrabold truncate"
            style={{ color: PND_EXPORT.navy }}
          >
            Rekap Laporan CSV &amp; PDF
          </h3>
        </div>

        <span
          className="text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0 truncate"
          style={{
            backgroundColor: PND_EXPORT.navySoft,
            color: PND_EXPORT.navy,
          }}
        >
          {summary.totalOrders} Order • {summary.totalPcs} Pcs
        </span>
      </div>

      <p className="text-xs" style={{ color: PND_EXPORT.navyMuted }}>
        Total Tagihan: {formatRupiah(summary.totalSellPrice)}
        {includeFinancials
          ? ` • Profit: ${formatRupiah(summary.totalProfit)}`
          : ''}
        {cancelledCount > 0 ? ` • Batal: ${cancelledCount}` : ''}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => {
            void handleExportCsv().catch(() => undefined);
          }}
          className="py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold border flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          style={{
            backgroundColor: PND_EXPORT.white,
            borderColor: PND_EXPORT.navy,
            color: PND_EXPORT.navy,
          }}
        >
          {busyFormat === 'CSV' ? (
            <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
          ) : (
            <span className="truncate">📑 Export CSV</span>
          )}
        </button>

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => {
            void handleExportPdf().catch(() => undefined);
          }}
          className="py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: PND_EXPORT.pink }}
        >
          {busyFormat === 'PDF' ? (
            <span className="inline-block w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
          ) : (
            <span className="truncate">📄 Export PDF</span>
          )}
        </button>
      </div>
    </div>
  );
}

export default OrderExportCard;
