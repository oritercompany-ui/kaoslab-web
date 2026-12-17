import { exportFinanceToCsv } from '../orderExport';
import {
  syncFinanceFileToSupabase,
  type FinanceExportResult,
  type SupabaseFinanceConfig,
} from './financeExportPdf';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  OrderRecord,
  ProfitLossBreakdown,
} from '../../types';

export interface ExportFinanceCsvParams {
  brandName: string;
  operatorName: string;
  profitLoss: ProfitLossBreakdown;
  expenses: CashExpenseRecord[];
  orders: OrderRecord[];
  debtsReceivables: DebtReceivableRecord[];
  totalPiutang: number;
  totalHutang: number;
  supabaseConfig?: SupabaseFinanceConfig;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

function buildFinanceCsvPayload(params: ExportFinanceCsvParams): string {
  const headers = [
    'Bagian',
    'ID / Tanggal',
    'Kategori / Jenis',
    'Pihak / Keterangan',
    'Bukti / Status',
    'Status',
    'Nominal (Rp)',
  ];

  const rows: Array<Array<unknown>> = [
    [
      'LABA_RUGI',
      '1',
      '1. Omset Penjualan',
      'Omset Penjualan (Order aktif non-draft)',
      '-',
      'AKTIF',
      params.profitLoss.salesTurnover,
    ],
    [
      'LABA_RUGI',
      '2',
      '2. Riwayat Belanja Kaos Polos',
      'Riwayat Belanja Kaos Polos',
      '-',
      'TERCATAT',
      -params.profitLoss.shirtShoppingTotal,
    ],
    [
      'LABA_RUGI',
      '3',
      '3. Riwayat Belanja Cetak DTF',
      'Riwayat Belanja Cetak DTF',
      '-',
      'TERCATAT',
      -params.profitLoss.dtfShoppingTotal,
    ],
    [
      'LABA_RUGI',
      '4',
      '4. Pengeluaran Lainnya & Overhead',
      'Bahan Penolong / Utensil, Ekspedisi & Overhead',
      '-',
      'TERCATAT',
      -params.profitLoss.otherAndOverheadTotal,
    ],
    [
      'LABA_RUGI',
      '5',
      'Laba Bersih Aktual',
      'Omset dikurangi seluruh pengeluaran',
      '-',
      'RINGKASAN',
      params.profitLoss.netProfitActual,
    ],
    ...(params.expenses ?? []).map((exp) => [
      'KAS_KELUAR',
      exp.expenseDate || exp.createdAt?.slice(0, 10) || exp.id,
      exp.category,
      exp.description,
      `Nota: ${exp.receiptProof?.name || (exp.receiptProof ? 'Ada' : '-')} | Fisik: ${
        exp.physicalProof?.name || (exp.physicalProof ? 'Ada' : '-')
      }`,
      'TERCATAT',
      Number(exp.amount) || 0,
    ]),
    ...(params.orders ?? []).map((ord) => {
      const qtySum =
        ord.items?.reduce((s, it) => s + (Number(it.qty) || 0), 0) ?? 0;
      const paid = Number(ord.payment?.paidAmount ?? ord.paidAmount ?? 0);
      const total = Number(ord.totalSellPrice) || 0;
      const rem = Math.max(0, total - paid);
      const st =
        ord.isDraft || ord.status === 'DRAFT' ? 'DRAFT' : ord.status;
      return [
        'RIWAYAT_ORDER',
        `${ord.id} (${ord.orderDate || ord.createdAt?.slice(0, 10) || '-'})`,
        `Order ${st}`,
        `${ord.customerName} (${ord.customerPhone || '-'}) · ${qtySum} pcs`,
        `Masuk: ${paid} | Sisa: ${rem}`,
        st,
        total,
      ];
    }),
    ...(params.debtsReceivables ?? []).map((d) => [
      'HUTANG_PIUTANG',
      d.dueDate || d.createdAt?.slice(0, 10) || d.id,
      d.type,
      `${d.partyName} (${d.partyPhone || '-'}) - ${d.description}`,
      `Total: ${Number(d.totalAmount) || 0} | Terbayar: ${
        Number(d.paidAmount) || 0
      }`,
      d.status,
      Number(d.remainingAmount) || 0,
    ]),
  ];

  return `\uFEFF${[
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n')}`;
}

export async function exportFinanceCsv(
  params: ExportFinanceCsvParams
): Promise<FinanceExportResult> {
  const res = await exportFinanceToCsv({
    orders: params.orders,
    cashExpenses: params.expenses,
    debtsReceivables: params.debtsReceivables,
    profitLoss: params.profitLoss,
    brandName: params.brandName,
    generatedBy: params.operatorName,
  });

  if (res.ok === false) {
    return { ok: false, reason: res.reason };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `kaoslab-finance-${stamp}.csv`;
  const csvContent = buildFinanceCsvPayload(params);
  const csvBase64 =
    typeof globalThis.btoa === 'function'
      ? globalThis.btoa(unescape(encodeURIComponent(csvContent)))
      : undefined;

  const syncRes = await syncFinanceFileToSupabase({
    fileUri: '',
    fileName,
    mimeType: 'text/csv;charset=utf-8',
    format: 'CSV',
    brandName: params.brandName,
    operatorName: params.operatorName,
    profitLoss: params.profitLoss,
    expensesCount: params.expenses.length,
    ordersCount: params.orders.length,
    debtsCount: params.debtsReceivables.length,
    totalPiutang: params.totalPiutang,
    totalHutang: params.totalHutang,
    supabaseConfig: params.supabaseConfig,
    rawBase64: csvBase64,
  });

  return {
    ok: true,
    fileUri: res.uri || fileName,
    publicUrl: syncRes.publicUrl,
    syncedSupabase: syncRes.synced,
  };
}
