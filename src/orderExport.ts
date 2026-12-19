import { formatRupiah } from './kaoslab/KaoslabPricing';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  OrderRecord,
  ProfitLossBreakdown,
} from '../types';
import defaultLogoAsset from './assets/kaoslab.png';

export { exportOrdersToPdf as exportOrdersReportPdf };

export interface OrdersReportSummary {
  totalOrders: number;
  activeOrders: number;
  cancelledOrders: number;
  totalPcs: number;
  totalSellPrice: number;
  totalProfit: number;
  totalPaid: number;
  totalRemaining: number;
  avgMarginPercent: number;
}

export interface FinanceReportParams {
  orders: OrderRecord[];
  cashExpenses: CashExpenseRecord[];
  debtsReceivables: DebtReceivableRecord[];
  profitLoss?: ProfitLossBreakdown;
  brandName?: string;
  generatedBy?: string;
  logoUri?: string;
  shareAfterSave?: boolean;
}

export type ExportFileResult =
  | { ok: true; uri: string }
  | { ok: false; reason: string };

interface OrderPaymentLike {
  status?: string;
  dpAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
}

interface OrderComputedMetrics {
  totalPcs: number;
  sellPrice: number;
  profit: number;
  marginPercent: number;
  statusLabel: string;
  paidAmount: number;
  remainingAmount: number;
}

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  BELANJA_KAOS: 'Belanja Kaos',
  BELANJA_DTF: 'Belanja Cetak DTF',
  BAHAN_PENOLONG_UTENSIL: 'Bahan Penolong / Utensil',
  EKSPEDISI_OPERASIONAL: 'Ekspedisi Operasional',
  OVERHEAD: 'Overhead',
};

function getExpenseCategoryLabel(category: string): string {
  return EXPENSE_CATEGORY_LABELS[category] ?? category;
}

function resolveOrderDisplayStatus(ord: OrderRecord): string {
  if (ord.isDraft || ord.status === 'DRAFT') return 'DRAFT';
  return ord.status || 'PENDING';
}

function toSafeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function safeRupiah(value: unknown): string {
  return formatRupiah(toSafeNumber(value, 0));
}

function sanitizeFilePrefix(prefix: string): string {
  const cleaned = prefix
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'kaoslab-rekap-order';
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  const escaped = sanitized.replace(/"/g, '""');
  return `"${escaped}"`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function resolveAssetLogoUri(
  logoUri?: string | null
): Promise<string | undefined> {
  if (typeof logoUri === 'string') {
    const trimmed = logoUri.trim();
    if (trimmed && trimmed !== 'null' && trimmed !== 'undefined') {
      return trimmed;
    }
  }
  return typeof defaultLogoAsset === 'string' && defaultLogoAsset.trim()
    ? defaultLogoAsset
    : undefined;
}


function extractPaymentSummary(
  ord: OrderRecord,
  sellPrice: number
): {
  statusLabel: string;
  paidAmount: number;
  remainingAmount: number;
} {
  const rawPayment = (ord as OrderRecord & { payment?: OrderPaymentLike })
    .payment;
  if (!rawPayment || typeof rawPayment !== 'object') {
    const paidFallback = Math.max(
      0,
      Math.min(sellPrice, toSafeNumber(ord.paidAmount, 0))
    );
    const remFallback =
      ord.remainingBalance !== undefined
        ? Math.max(
            0,
            toSafeNumber(ord.remainingBalance, sellPrice - paidFallback)
          )
        : Math.max(0, sellPrice - paidFallback);
    const statusFallback =
      sellPrice > 0 && remFallback === 0
        ? 'LUNAS'
        : paidFallback > 0
          ? 'DP'
          : 'BELUM_BAYAR';
    return {
      statusLabel: statusFallback,
      paidAmount: paidFallback,
      remainingAmount: remFallback,
    };
  }

  const paidAmount =
    rawPayment.status === 'LUNAS'
      ? sellPrice
      : Math.max(
          0,
          Math.min(
            sellPrice,
            toSafeNumber(
              rawPayment.paidAmount ?? rawPayment.dpAmount ?? ord.paidAmount,
              0
            )
          )
        );

  const remainingAmount =
    rawPayment.remainingAmount !== undefined
      ? Math.max(
          0,
          toSafeNumber(rawPayment.remainingAmount, sellPrice - paidAmount)
        )
      : ord.remainingBalance !== undefined
        ? Math.max(
            0,
            toSafeNumber(ord.remainingBalance, sellPrice - paidAmount)
          )
        : Math.max(0, sellPrice - paidAmount);

  const statusLabel =
    rawPayment.status === 'LUNAS' || (sellPrice > 0 && remainingAmount === 0)
      ? 'LUNAS'
      : rawPayment.status === 'DP' || paidAmount > 0
        ? 'DP'
        : 'BELUM_BAYAR';

  return { statusLabel, paidAmount, remainingAmount };
}

function computeOrderMetrics(ord: OrderRecord): OrderComputedMetrics {
  const items = Array.isArray(ord.items) ? ord.items : [];
  const totalPcs = items.reduce(
    (sum, item) => sum + toSafeNumber(item?.qty, 0),
    0
  );
  const sellPrice = toSafeNumber(ord.totalSellPrice, 0);
  const hpp = toSafeNumber(ord.totalHpp, 0);
  const profit =
    ord.estimatedProfit !== undefined && ord.estimatedProfit !== null
      ? toSafeNumber(ord.estimatedProfit, sellPrice - hpp)
      : sellPrice - hpp;
  const marginPercent = sellPrice > 0 ? (profit / sellPrice) * 100 : 0;
  const payment = extractPaymentSummary(ord, sellPrice);

  return {
    totalPcs,
    sellPrice,
    profit,
    marginPercent,
    statusLabel: payment.statusLabel,
    paidAmount: payment.paidAmount,
    remainingAmount: payment.remainingAmount,
  };
}

export function summarizeOrdersReport(
  orders: OrderRecord[]
): OrdersReportSummary {
  const safeOrders = Array.isArray(orders) ? orders : [];
  let activeOrders = 0;
  let cancelledOrders = 0;
  let totalPcs = 0;
  let totalSellPrice = 0;
  let totalProfit = 0;
  let totalPaid = 0;
  let totalRemaining = 0;

  for (const ord of safeOrders) {
    const displayStatus = resolveOrderDisplayStatus(ord);
    if (displayStatus === 'CANCEL' || displayStatus === 'CANCELLED') {
      cancelledOrders += 1;
      continue;
    }

    activeOrders += 1;
    const m = computeOrderMetrics(ord);
    totalPcs += m.totalPcs;
    totalSellPrice += m.sellPrice;
    totalProfit += m.profit;
    totalPaid += m.paidAmount;
    totalRemaining += m.remainingAmount;
  }

  const avgMarginPercent =
    totalSellPrice > 0 ? (totalProfit / totalSellPrice) * 100 : 0;

  return {
    totalOrders: safeOrders.length,
    activeOrders,
    cancelledOrders,
    totalPcs,
    totalSellPrice,
    totalProfit,
    totalPaid,
    totalRemaining,
    avgMarginPercent,
  };
}

export function exportOrdersToCsv(
  orders: OrderRecord[],
  options?: { includeFinancials?: boolean }
): string {
  const includeFinancials = options?.includeFinancials ?? true;
  const headers = [
    'Order ID',
    'Tanggal Buat',
    'Customer',
    'No HP',
    'Status Produksi',
    'Status Bayar',
    'Terbayar (Rp)',
    'Sisa Bayar (Rp)',
    'Fulfillment',
    'Kurir / Resi',
    'Total Pcs',
    'Rincian Item',
    'Total Harga Jual (Rp)',
    ...(includeFinancials
      ? ['Estimasi Profit (Rp)', 'Margin (%)']
      : []),
  ];

  const rows = (orders ?? []).map((ord) => {
    const displayStatus = resolveOrderDisplayStatus(ord);
    const items = Array.isArray(ord.items) ? ord.items : [];
    const m = computeOrderMetrics(ord);

    const itemsSummary = items
      .map(
        (i) =>
          `${i.productName} (${i.color}, ${i.size}) x${toSafeNumber(
            i.qty,
            0
          )} [DTF ${i.dtfLabel}]`
      )
      .join(' | ');

    const fulfillmentType = ord.fulfillment?.type ?? 'PICKUP';
    const courierInfo =
      fulfillmentType === 'DELIVERY'
        ? [ord.fulfillment?.courier, ord.fulfillment?.trackingNumber]
            .filter(Boolean)
            .join(' / ')
        : 'PICKUP';

    return [
      ord.id,
      ord.orderDate || ord.createdAt,
      ord.customerName,
      ord.customerPhone ?? '',
      displayStatus,
      m.statusLabel,
      m.paidAmount,
      m.remainingAmount,
      fulfillmentType,
      courierInfo,
      m.totalPcs,
      itemsSummary,
      m.sellPrice,
      ...(includeFinancials
        ? [m.profit, m.marginPercent.toFixed(1)]
        : []),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
}

function downloadTextFileInBrowser(
  content: string,
  fileName: string,
  mimeType: string
): ExportFileResult {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: false,
      reason: 'Ekspor file hanya tersedia di lingkungan browser.',
    };
  }

  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.setAttribute('download', fileName);
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, uri: fileName };
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error ? err.message : 'Gagal mengunduh file ekspor.',
    };
  }
}

async function writeAndShareCsv(
  csvContent: string,
  fileName: string,
  title: string
): Promise<ExportFileResult> {
  if (
    typeof navigator !== 'undefined' &&
    typeof File !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([csvContent], fileName, {
        type: 'text/csv;charset=utf-8;',
      });
      const canShare =
        typeof navigator.canShare !== 'function' ||
        navigator.canShare({ files: [file] });
      if (canShare) {
        await navigator.share({ title, files: [file] });
        return { ok: true, uri: fileName };
      }
    } catch (shareErr) {
      if (shareErr instanceof Error && shareErr.name === 'AbortError') {
        return { ok: false, reason: 'Berbagi file dibatalkan.' };
      }
    }
  }

  return downloadTextFileInBrowser(
    csvContent,
    fileName,
    'text/csv;charset=utf-8;'
  );
}

export async function shareOrdersCsvReport(
  orders: OrderRecord[],
  filePrefix = 'kaoslab-rekap-order',
  options?: { includeFinancials?: boolean }
): Promise<ExportFileResult> {
  try {
    const csvContent = exportOrdersToCsv(orders, options);
    const stamp = new Date().toISOString().slice(0, 10);
    const safePrefix = sanitizeFilePrefix(filePrefix);
    const fileName = `${safePrefix}-${stamp}.csv`;
    return await writeAndShareCsv(
      csvContent,
      fileName,
      'Simpan / Bagikan Rekap CSV'
    );
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal mengekspor rekap CSV.',
    };
  }
}

export async function exportSingleOrderCsv(
  order: OrderRecord,
  options?: { includeFinancials?: boolean }
): Promise<ExportFileResult> {
  try {
    const csvContent = exportOrdersToCsv([order], options);
    const safeId = sanitizeFilePrefix(order.id || 'order');
    const fileName = `kaoslab-order-${safeId}.csv`;
    return await writeAndShareCsv(
      csvContent,
      fileName,
      'Simpan / Bagikan CSV Order'
    );
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal mengekspor CSV order.',
    };
  }
}


function wrapReportHtml(params: {
  brandName: string;
  titleBadge: string;
  subtitle: string;
  metaRightHtml: string;
  bodyHtml: string;
  footerLeft: string;
  footerRight: string;
  logoUri?: string;
}): string {
  const {
    brandName,
    titleBadge,
    subtitle,
    metaRightHtml,
    bodyHtml,
    footerLeft,
    footerRight,
    logoUri,
  } = params;

    const resolvedSrc = logoUri || '/kaoslab-logo.png'; // atau import aset kamu
    const logoHtml = resolvedSrc
    ? `<img src="${escapeHtml(resolvedSrc)}" alt="${escapeHtml(
        brandName
      )} Logo" class="logo-img" />`
    : `<div class="logo-fallback">KL</div>`;


  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(brandName)} - ${escapeHtml(titleBadge)}</title>
        <style>
          *, *::before, *::after { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0F1E3A;
            background: #FFFFFF;
            padding: 28px;
            margin: 0;
            font-size: 11.5px;
            line-height: 1.45;
          }
          .report-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-bottom: 16px;
            margin-bottom: 20px;
            border-bottom: 2px solid #0F1E3A;
            gap: 16px;
          }
          .brand-wrap {
            display: flex;
            align-items: center;
            gap: 14px;
          }
          .logo-box {
            width: 54px;
            height: 54px;
            border-radius: 14px;
            border: 1.5px solid #E2E8F0;
            background: #FFFFFF;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            flex-shrink: 0;
          }
          .logo-img {
            width: 46px;
            height: 46px;
            object-fit: contain;
          }
          .logo-fallback {
            font-size: 18px;
            font-weight: 800;
            color: #0F1E3A;
          }
          .brand-title {
            font-size: 20px;
            font-weight: 800;
            letter-spacing: 0.5px;
            color: #0F1E3A;
          }
          .brand-title span {
            color: #EC4899;
          }
          .brand-subtitle {
            font-size: 11px;
            color: #475569;
            margin-top: 2px;
          }
          .meta-box {
            text-align: right;
            font-size: 10.5px;
            color: #475569;
            line-height: 1.55;
          }
          .meta-box strong {
            color: #0F1E3A;
          }
          .section-title {
            font-size: 12px;
            font-weight: 800;
            color: #0F1E3A;
            margin: 18px 0 8px;
            text-transform: uppercase;
            letter-spacing: 0.4px;
          }
          .kpi-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            margin-bottom: 20px;
          }
          .kpi-card {
            flex: 1;
            min-width: 130px;
            background: #F8FAFC;
            border: 1px solid #E2E8F0;
            border-top: 3px solid #0F1E3A;
            border-radius: 10px;
            padding: 11px 13px;
          }
          .kpi-card.accent-pink {
            border-top-color: #EC4899;
            background: #FDF2F8;
          }
          .kpi-label {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #64748B;
          }
          .kpi-value {
            font-size: 15px;
            font-weight: 800;
            color: #0F1E3A;
            margin-top: 4px;
          }
          .kpi-value.pink-text {
            color: #BE185D;
          }
          .kpi-sub {
            font-size: 10px;
            color: #475569;
            margin-top: 3px;
          }
          .invoice-box {
            border: 1px solid #E2E8F0;
            border-radius: 12px;
            padding: 14px 16px;
            background: #F8FAFC;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            gap: 16px;
          }
          .invoice-summary-table {
            width: 320px;
            margin-left: auto;
            margin-top: 8px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            border: 1px solid #E2E8F0;
            border-radius: 10px;
            overflow: hidden;
            margin-bottom: 14px;
          }
          thead th {
            background: #0F1E3A;
            color: #FFFFFF;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            padding: 9px 10px;
            text-align: left;
            border-bottom: 2px solid #EC4899;
          }
          thead th.num {
            text-align: right;
          }
          tbody td {
            padding: 9px 10px;
            border-bottom: 1px solid #E2E8F0;
            vertical-align: top;
            font-size: 10.5px;
          }
          tbody tr:nth-child(even) td {
            background: #FAFBFD;
          }
          tbody tr.row-cancelled td {
            opacity: 0.65;
            background: #FFF5F7;
          }
          .order-id {
            font-weight: 800;
            color: #0F1E3A;
          }
          .customer-name {
            font-weight: 700;
            color: #0F1E3A;
          }
          .item-line {
            margin-bottom: 2px;
          }
          .item-name {
            font-weight: 700;
            color: #0F1E3A;
          }
          .dtf-tag {
            display: inline-block;
            background: #EEF2F8;
            color: #0F1E3A;
            font-size: 9.5px;
            font-weight: 700;
            padding: 1px 5px;
            border-radius: 4px;
          }
          .status-badge {
            display: inline-block;
            font-size: 9.5px;
            font-weight: 800;
            padding: 2px 7px;
            border-radius: 999px;
            letter-spacing: 0.3px;
          }
          .status-active {
            background: #EEF2F8;
            color: #0F1E3A;
          }
          .status-cancel {
            background: #FCE7F3;
            color: #BE185D;
          }
          .pay-badge {
            display: inline-block;
            font-size: 9px;
            font-weight: 700;
            padding: 1px 6px;
            border-radius: 4px;
          }
          .pay-lunas {
            background: #DCFCE7;
            color: #166534;
          }
          .pay-dp {
            background: #FCE7F3;
            color: #BE185D;
          }
          .pay-unpaid {
            background: #F1F5F9;
            color: #475569;
          }
          .num {
            text-align: right;
            white-space: nowrap;
          }
          .money-main {
            font-weight: 800;
            color: #0F1E3A;
            font-size: 11px;
          }
          .money-profit {
            font-weight: 800;
            color: #BE185D;
            font-size: 11px;
          }
          .sub-meta {
            font-size: 9.5px;
            color: #64748B;
            margin-top: 1px;
          }
          .empty-row {
            text-align: center;
            padding: 24px;
            color: #64748B;
            font-style: italic;
          }
          .report-footer {
            margin-top: 16px;
            padding-top: 10px;
            border-top: 1px solid #E2E8F0;
            display: flex;
            justify-content: space-between;
            font-size: 9.5px;
            color: #64748B;
          }
        </style>
      </head>
      <body>
        <div class="report-header">
          <div class="brand-wrap">
            <div class="logo-box">${logoHtml}</div>
            <div>
              <div class="brand-title">${escapeHtml(
                brandName
              )} <span>${escapeHtml(titleBadge)}</span></div>
              <div class="brand-subtitle">${escapeHtml(subtitle)}</div>
            </div>
          </div>
          <div class="meta-box">${metaRightHtml}</div>
        </div>

        ${bodyHtml}

        <div class="report-footer">
          <span>${escapeHtml(footerLeft)}</span>
          <span>${escapeHtml(footerRight)}</span>
        </div>
      </body>
    </html>
  `;
}

function buildOrdersTableRowsHtml(
  orders: OrderRecord[],
  includeFinancials: boolean
): string {
  if (!Array.isArray(orders) || orders.length === 0) {
    return `<tr><td colspan="${
      includeFinancials ? 6 : 5
    }" class="empty-row">Belum ada data order untuk ditampilkan pada laporan.</td></tr>`;
  }

  return orders
    .map((ord) => {
      const displayStatus = resolveOrderDisplayStatus(ord);
      const isCancelled =
        displayStatus === 'CANCEL' || displayStatus === 'CANCELLED';
      const items = Array.isArray(ord.items) ? ord.items : [];
      const m = computeOrderMetrics(ord);
      const margin = `${m.marginPercent.toFixed(1)}%`;

      const itemsText = items
        .map(
          (i) =>
            `<div class="item-line"><span class="item-name">${escapeHtml(
              i.productName
            )}</span> &middot; ${escapeHtml(i.color)} &middot; Size ${escapeHtml(
              i.size
            )} &middot; <strong>${toSafeNumber(
              i.qty,
              0
            )} pcs</strong> <span class="dtf-tag">DTF ${escapeHtml(
              i.dtfLabel
            )}</span></div>`
        )
        .join('');

      const fulfillmentType = ord.fulfillment?.type ?? 'PICKUP';
      const fulfillmentText =
        fulfillmentType === 'DELIVERY'
          ? `DELIVERY${
              ord.fulfillment?.courier
                ? ` &middot; ${escapeHtml(ord.fulfillment.courier)}`
                : ''
            }${
              ord.fulfillment?.trackingNumber
                ? `<div class="sub-meta">Resi: ${escapeHtml(
                    ord.fulfillment.trackingNumber
                  )}</div>`
                : ''
            }`
          : 'PICKUP';

      const paymentBadgeClass =
        m.statusLabel === 'LUNAS'
          ? 'pay-lunas'
          : m.statusLabel === 'DP'
            ? 'pay-dp'
            : 'pay-unpaid';

      return `
        <tr class="${isCancelled ? 'row-cancelled' : ''}">
          <td>
            <div class="order-id">${escapeHtml(ord.id)}</div>
            <div class="sub-meta">${escapeHtml(
              ord.orderDate || ord.createdAt?.slice(0, 10) || '-'
            )}</div>
          </td>
          <td>
            <div class="customer-name">${escapeHtml(ord.customerName)}</div>
            <div class="sub-meta">${escapeHtml(ord.customerPhone ?? '-')}</div>
          </td>
          <td>
            ${itemsText || '<span class="sub-meta">-</span>'}
            <div class="sub-meta" style="margin-top: 4px;">Subtotal: <strong>${
              m.totalPcs
            } pcs</strong></div>
          </td>
          <td>
            <span class="status-badge ${
              isCancelled ? 'status-cancel' : 'status-active'
            }">${escapeHtml(displayStatus)}</span>
            <div style="margin-top: 5px;">
              <span class="pay-badge ${paymentBadgeClass}">${escapeHtml(
                m.statusLabel
              )}</span>
            </div>
            <div class="sub-meta" style="margin-top: 4px;">${fulfillmentText}</div>
          </td>
          <td class="num">
            <div class="money-main">${safeRupiah(m.sellPrice)}</div>
            <div class="sub-meta">Bayar: ${safeRupiah(m.paidAmount)}</div>
            <div class="sub-meta">Sisa: ${safeRupiah(m.remainingAmount)}</div>
          </td>
          ${
            includeFinancials
              ? `<td class="num">
                   <div class="money-profit">${safeRupiah(m.profit)}</div>
                   <div class="sub-meta">Margin ${margin}</div>
                 </td>`
              : ''
          }
        </tr>
      `;
    })
    .join('');
}

export function buildOrdersReportHtml(params: {
  orders: OrderRecord[];
  brandName?: string;
  generatedBy?: string;
  includeFinancials?: boolean;
  logoUri?: string;
}): string {
  const {
    orders,
    brandName = 'KAOSLAB',
    generatedBy = 'Owner KaosLab',
    includeFinancials = true,
    logoUri,
  } = params;

  const safeOrders = Array.isArray(orders) ? orders : [];
  const summary = summarizeOrdersReport(safeOrders);
  const printedAt = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const bodyHtml = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Penjualan</div>
        <div class="kpi-value">${safeRupiah(summary.totalSellPrice)}</div>
        <div class="kpi-sub">${summary.activeOrders} order aktif &middot; ${
          summary.totalPcs
        } pcs</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Pembayaran Masuk</div>
        <div class="kpi-value">${safeRupiah(summary.totalPaid)}</div>
        <div class="kpi-sub">Sisa tagihan: ${safeRupiah(
          summary.totalRemaining
        )}</div>
      </div>

      ${
        includeFinancials
          ? `
      <div class="kpi-card accent-pink">
        <div class="kpi-label">Estimasi Profit</div>
        <div class="kpi-value pink-text">${safeRupiah(summary.totalProfit)}</div>
        <div class="kpi-sub">Margin rata-rata ${summary.avgMarginPercent.toFixed(
          1
        )}%</div>
      </div>
      `
          : ''
      }
    </div>

    <div class="section-title">Rincian Daftar Order</div>
    <table>
      <thead>
        <tr>
          <th>Order &amp; Tanggal</th>
          <th>Customer</th>
          <th>Detail Item &amp; DTF</th>
          <th>Status, Bayar &amp; Kirim</th>
          <th class="num">Tagihan</th>
          ${
            includeFinancials
              ? `<th class="num">Estimasi Profit</th>`
              : ''
          }
        </tr>
      </thead>
      <tbody>
        ${buildOrdersTableRowsHtml(safeOrders, includeFinancials)}
      </tbody>
    </table>
  `;

  return wrapReportHtml({
    brandName,
    titleBadge: 'REPORT',
    subtitle:
      'Rekapitulasi Order, Status Pembayaran, Pengiriman & Ringkasan Keuangan',
    metaRightHtml: `
      <div>Operator: <strong>${escapeHtml(generatedBy)}</strong></div>
      <div>Dicetak: <strong>${escapeHtml(printedAt)}</strong></div>
      <div>Aktif: <strong>${summary.activeOrders}</strong> (${
        summary.totalPcs
      } pcs) &middot; Batal: <strong>${summary.cancelledOrders}</strong></div>
    `,
    bodyHtml,
    footerLeft: `${brandName} &middot; Dokumen Rekap Operasional`,
    footerRight: `Total tercatat: ${summary.totalOrders} order`,
    logoUri,
  });
}

function extractFulfillmentAddress(
  fulfillment: OrderRecord['fulfillment'] | undefined
): string {
  if (!fulfillment || typeof fulfillment !== 'object') return '';
  const f = fulfillment as unknown as Record<string, unknown>;
  const raw =
    f.address ?? f.shippingAddress ?? f.destinationAddress ?? f.deliveryAddress;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function buildCustomerOrderInvoiceHtml(params: {
  order: OrderRecord;
  brandName?: string;
  logoUri?: string;
}): string {
  const { order, brandName = 'KAOSLAB', logoUri } = params;
  const items = Array.isArray(order.items) ? order.items : [];
  const metrics = computeOrderMetrics(order);
  const displayStatus = resolveOrderDisplayStatus(order);
  const orderDateText =
    order.orderDate || order.createdAt?.slice(0, 10) || '-';
  const printedAt = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const fulfillmentType = order.fulfillment?.type ?? 'PICKUP';
  const fulfillmentAddress = extractFulfillmentAddress(order.fulfillment);
  const fulfillmentDetail =
    fulfillmentType === 'DELIVERY'
      ? `Pengiriman (${escapeHtml(order.fulfillment?.courier || 'Kurir')})${
          order.fulfillment?.trackingNumber
            ? ` &middot; Resi: <strong>${escapeHtml(
                order.fulfillment.trackingNumber
              )}</strong>`
            : ''
        }${
          fulfillmentAddress
            ? `<div class="sub-meta">${escapeHtml(fulfillmentAddress)}</div>`
            : ''
        }`
      : 'Ambil Langsung di Studio (PICKUP)';

  const paymentBadgeClass =
    metrics.statusLabel === 'LUNAS'
      ? 'pay-lunas'
      : metrics.statusLabel === 'DP'
        ? 'pay-dp'
        : 'pay-unpaid';

  const itemRowsHtml =
    items.length > 0
      ? items
          .map((item, idx) => {
            const qty = toSafeNumber(item?.qty, 0);
            const itemSubtotal = toSafeNumber(
              item?.pricing?.totalSellPrice,
              qty > 0 && metrics.sellPrice > 0 && metrics.totalPcs > 0
                ? (metrics.sellPrice / metrics.totalPcs) * qty
                : 0
            );
            const unitPrice = qty > 0 ? itemSubtotal / qty : itemSubtotal;
            return `
              <tr>
                <td>${idx + 1}</td>
                <td>
                  <div class="item-name">${escapeHtml(item.productName)}</div>
                  <div class="sub-meta">Warna: ${escapeHtml(
                    item.color || '-'
                  )} &middot; Size: ${escapeHtml(
                    item.size || '-'
                  )} &middot; <span class="dtf-tag">DTF ${escapeHtml(
                    item.dtfLabel || '-'
                  )}</span></div>
                </td>
                <td class="num"><strong>${qty}</strong> pcs</td>
                <td class="num">${safeRupiah(unitPrice)}</td>
                <td class="num"><strong>${safeRupiah(itemSubtotal)}</strong></td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="5" class="empty-row">Tidak ada rincian item pada invoice.</td></tr>`;

  const bodyHtml = `
    <div class="invoice-box">
      <div>
        <div class="kpi-label">Ditagihkan Kepada</div>
        <div class="customer-name" style="font-size: 13px; margin-top: 3px;">${escapeHtml(
          order.customerName || 'Konsumen'
        )}</div>
        <div class="sub-meta">No. HP / WA: ${escapeHtml(
          order.customerPhone || '-'
        )}</div>
        <div class="sub-meta" style="margin-top: 6px;">Pengambilan / Kirim: ${fulfillmentDetail}</div>
      </div>

      <div style="text-align: right;">
        <div class="kpi-label">No. Invoice / Order</div>
        <div class="order-id" style="font-size: 13px; margin-top: 3px;">${escapeHtml(
          order.id
        )}</div>
        <div class="sub-meta">Tanggal Order: ${escapeHtml(orderDateText)}</div>
        <div style="margin-top: 6px;">
          <span class="status-badge status-active">${escapeHtml(
            displayStatus
          )}</span>
          <span class="pay-badge ${paymentBadgeClass}" style="margin-left: 4px;">${escapeHtml(
            metrics.statusLabel
          )}</span>
        </div>
      </div>
    </div>

    <div class="section-title">Rincian Pesanan</div>
    <table>
      <thead>
        <tr>
          <th style="width: 38px;">No</th>
          <th>Produk &amp; Detail Sablon</th>
          <th class="num">Qty</th>
          <th class="num">Harga Satuan</th>
          <th class="num">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
      </tbody>
    </table>

    <table class="invoice-summary-table">
      <tbody>
        <tr>
          <td>Total Kuantitas</td>
          <td class="num"><strong>${metrics.totalPcs} pcs</strong></td>
        </tr>
        <tr>
          <td>Total Tagihan</td>
          <td class="num"><strong class="money-main">${safeRupiah(
            metrics.sellPrice
          )}</strong></td>
        </tr>
        <tr>
          <td>Sudah Dibayar</td>
          <td class="num">${safeRupiah(metrics.paidAmount)}</td>
        </tr>
        <tr>
          <td><strong>Sisa Pembayaran</strong></td>
          <td class="num"><strong class="money-profit">${safeRupiah(
            metrics.remainingAmount
          )}</strong></td>
        </tr>
      </tbody>
    </table>
  `;

  return wrapReportHtml({
    brandName,
    titleBadge: 'INVOICE',
    subtitle: 'Faktur Tagihan Pesanan Konsumen',
    metaRightHtml: `
      <div>Invoice: <strong>${escapeHtml(order.id)}</strong></div>
      <div>Tanggal Order: <strong>${escapeHtml(orderDateText)}</strong></div>
      <div>Terbit: <strong>${escapeHtml(printedAt)}</strong></div>
    `,
    bodyHtml,
    footerLeft: `${brandName} &middot; Invoice Resmi Konsumen`,
    footerRight: `Status Bayar: ${metrics.statusLabel}`,
    logoUri,
  });
}

async function renderHtmlToSavedPdf(params: {
  html: string;
  fileName: string;
  fallbackError: string;
}): Promise<ExportFileResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: false,
      reason: 'Ekspor PDF hanya tersedia di browser.',
    };
  }

  const printWindow = window.open('', '_blank');
  if (printWindow) {
    try {
      printWindow.opener = null;
      printWindow.document.open();
      printWindow.document.write(params.html);
      printWindow.document.close();

      const triggerPrint = () => {
        try {
          printWindow.focus();
          printWindow.print();
        } catch {
          // Abaikan jika gagal memicu print otomatis
        }
      };

      if (printWindow.document.readyState === 'complete') {
        window.setTimeout(triggerPrint, 250);
      } else {
        printWindow.addEventListener('load', () => {
          window.setTimeout(triggerPrint, 200);
        });
        window.setTimeout(triggerPrint, 600);
      }

      return { ok: true, uri: params.fileName };
    } catch {
      try {
        printWindow.close();
      } catch {
        // Abaikan
      }
    }
  }

  try {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    const frameDoc = iframe.contentDocument ?? frameWin?.document;
    if (!frameWin || !frameDoc) {
      document.body.removeChild(iframe);
      return {
        ok: false,
        reason:
          'Pop-up diblokir browser. Izinkan pop-up untuk mencetak atau menyimpan PDF.',
      };
    }

    frameDoc.open();
    frameDoc.write(params.html);
    frameDoc.close();

    window.setTimeout(() => {
      try {
        frameWin.focus();
        frameWin.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1000);
      }
    }, 300);

    return { ok: true, uri: params.fileName };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : params.fallbackError,
    };
  }
}


export async function exportOrdersToPdf(params: {
  orders: OrderRecord[];
  brandName?: string;
  generatedBy?: string;
  includeFinancials?: boolean;
  logoUri?: string;
  shareAfterSave?: boolean;
}): Promise<ExportFileResult> {
  try {
    const resolvedLogoUri = await resolveAssetLogoUri(params.logoUri);
    const html = buildOrdersReportHtml({
      ...params,
      logoUri: resolvedLogoUri,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    const safeBrand = sanitizeFilePrefix(
      params.brandName ?? 'kaoslab'
    ).toLowerCase();

    return await renderHtmlToSavedPdf({
      html,
      fileName: `${safeBrand}-rekap-${stamp}.pdf`,
      fallbackError: 'Gagal membuat file PDF laporan order.',
    });
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal ekspor PDF order.',
    };
  }
}

export async function exportSingleOrderPdf(params: {
  order: OrderRecord;
  brandName?: string;
  generatedBy?: string;
  includeFinancials?: boolean;
  logoUri?: string;
  shareAfterSave?: boolean;
}): Promise<ExportFileResult> {
  try {
    const resolvedLogoUri = await resolveAssetLogoUri(params.logoUri);
    const safeId = sanitizeFilePrefix(params.order.id || 'order');
    const html = buildCustomerOrderInvoiceHtml({
      order: params.order,
      brandName: params.brandName,
      logoUri: resolvedLogoUri,
    });

    return await renderHtmlToSavedPdf({
      html,
      fileName: `kaoslab-invoice-${safeId}.pdf`,
      fallbackError: 'Gagal membuat file PDF invoice order.',
    });
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error ? err.message : 'Gagal ekspor PDF invoice order.',
    };
  }
}


function computeFinanceTotals(params: FinanceReportParams) {
  const salesTurnover =
    params.profitLoss?.salesTurnover ??
    (params.orders ?? [])
      .filter((o) => resolveOrderDisplayStatus(o) !== 'CANCEL' && !o.isDraft)
      .reduce((sum, o) => sum + toSafeNumber(o.totalSellPrice, 0), 0);

  const shirtShoppingTotal =
    params.profitLoss?.shirtShoppingTotal ??
    (params.cashExpenses ?? [])
      .filter((e) => e.category === 'BELANJA_KAOS')
      .reduce((sum, e) => sum + toSafeNumber(e.amount, 0), 0);

  const dtfShoppingTotal =
    params.profitLoss?.dtfShoppingTotal ??
    (params.cashExpenses ?? [])
      .filter((e) => e.category === 'BELANJA_DTF')
      .reduce((sum, e) => sum + toSafeNumber(e.amount, 0), 0);

  const otherAndOverheadTotal =
    params.profitLoss?.otherAndOverheadTotal ??
    (params.cashExpenses ?? [])
      .filter(
        (e) => e.category !== 'BELANJA_KAOS' && e.category !== 'BELANJA_DTF'
      )
      .reduce((sum, e) => sum + toSafeNumber(e.amount, 0), 0);

  const netProfitActual =
    params.profitLoss?.netProfitActual ??
    salesTurnover -
      (shirtShoppingTotal + dtfShoppingTotal + otherAndOverheadTotal);

  return {
    salesTurnover,
    shirtShoppingTotal,
    dtfShoppingTotal,
    otherAndOverheadTotal,
    netProfitActual,
  };
}

export async function exportFinanceToCsv(
  params: FinanceReportParams
): Promise<ExportFileResult> {
  try {
    const totals = computeFinanceTotals(params);
    const headers = [
      'Bagian',
      'ID / Tanggal',
      'Kategori / Jenis',
      'Pihak / Keterangan',
      'Bukti Nota & Fisik',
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
        totals.salesTurnover,
      ],
      [
        'LABA_RUGI',
        '2',
        '2. Riwayat Belanja Kaos Polos',
        'Riwayat Belanja Kaos Polos',
        '-',
        'TERCATAT',
        -totals.shirtShoppingTotal,
      ],
      [
        'LABA_RUGI',
        '3',
        '3. Riwayat Belanja Cetak DTF',
        'Riwayat Belanja Cetak DTF',
        '-',
        'TERCATAT',
        -totals.dtfShoppingTotal,
      ],
      [
        'LABA_RUGI',
        '4',
        '4. Pengeluaran Lainnya & Overhead',
        'Bahan Penolong / Utensil, Ekspedisi & Overhead',
        '-',
        'TERCATAT',
        -totals.otherAndOverheadTotal,
      ],
      [
        'LABA_RUGI',
        '5',
        'Laba Bersih Aktual',
        'Omset dikurangi seluruh pengeluaran',
        '-',
        'RINGKASAN',
        totals.netProfitActual,
      ],
      ...(params.cashExpenses ?? []).map((exp) => {
        const notaLabel =
          exp.receiptProof?.name || (exp.receiptProof ? 'Ada' : '-');
        const fisikLabel =
          exp.physicalProof?.name || (exp.physicalProof ? 'Ada' : '-');
        return [
          'KAS_KELUAR',
          exp.expenseDate || exp.createdAt?.slice(0, 10) || exp.id,
          getExpenseCategoryLabel(exp.category),
          exp.description,
          `Nota: ${notaLabel} | Fisik: ${fisikLabel}`,
          'TERCATAT',
          toSafeNumber(exp.amount, 0),
        ];
      }),
      ...(params.orders ?? []).map((ord) => {
        const qtySum =
          ord.items?.reduce((s, it) => s + toSafeNumber(it?.qty, 0), 0) ?? 0;
        const paid = toSafeNumber(ord.payment?.paidAmount ?? ord.paidAmount, 0);
        const total = toSafeNumber(ord.totalSellPrice, 0);
        const rem = Math.max(0, total - paid);
        const st = resolveOrderDisplayStatus(ord);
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
        `Total: ${toSafeNumber(d.totalAmount, 0)} | Terbayar: ${toSafeNumber(
          d.paidAmount,
          0
        )}`,
        d.status,
        toSafeNumber(d.remainingAmount, 0),
      ]),
    ];

    const csvContent = `\uFEFF${[
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ].join('\r\n')}`;

    const stamp = new Date().toISOString().slice(0, 10);
    const safeBrand = sanitizeFilePrefix(
      params.brandName ?? 'kaoslab'
    ).toLowerCase();
    const fileName = `${safeBrand}-finance-${stamp}.csv`;
    return await writeAndShareCsv(
      csvContent,
      fileName,
      'Simpan / Bagikan Rekap Keuangan CSV'
    );
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal ekspor CSV finance.',
    };
  }
}

export async function exportFinanceToPdf(
  params: FinanceReportParams
): Promise<ExportFileResult> {
  try {
    const resolvedLogoUri = await resolveAssetLogoUri(params.logoUri);
    const totals = computeFinanceTotals(params);
    const brandName = params.brandName || 'KAOSLAB';
    const generatedBy = params.generatedBy || 'Owner KaosLab';
    const printedAt = new Date().toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    const expenseRows = (params.cashExpenses ?? [])
      .map((exp) => {
        const notaLabel =
          exp.receiptProof?.name || (exp.receiptProof ? 'Ada' : '-');
        const fisikLabel =
          exp.physicalProof?.name || (exp.physicalProof ? 'Ada' : '-');
        return `
      <tr>
        <td>${escapeHtml(
          exp.expenseDate || exp.createdAt?.slice(0, 10) || '-'
        )}</td>
        <td>${escapeHtml(getExpenseCategoryLabel(exp.category))}</td>
        <td>
          <div>${escapeHtml(exp.description)}</div>
          <div class="sub-meta">Nota: ${escapeHtml(
            notaLabel
          )} &middot; Fisik: ${escapeHtml(fisikLabel)}</div>
        </td>
        <td class="num"><strong>${safeRupiah(exp.amount)}</strong></td>
      </tr>
    `;
      })
      .join('');

    const orderHistoryRows = (params.orders ?? [])
      .map((ord) => {
        const qtySum =
          ord.items?.reduce((s, it) => s + toSafeNumber(it?.qty, 0), 0) ?? 0;
        const paid = toSafeNumber(ord.payment?.paidAmount ?? ord.paidAmount, 0);
        const total = toSafeNumber(ord.totalSellPrice, 0);
        const rem = Math.max(0, total - paid);
        const st = resolveOrderDisplayStatus(ord);
        return `
      <tr>
        <td>
          <div class="order-id">${escapeHtml(ord.id)}</div>
          <div class="sub-meta">${escapeHtml(
            ord.orderDate || ord.createdAt?.slice(0, 10) || '-'
          )}</div>
        </td>
        <td>
          <div class="customer-name">${escapeHtml(ord.customerName)}</div>
          <div class="sub-meta">HP: ${escapeHtml(ord.customerPhone || '-')}</div>
        </td>
        <td>${escapeHtml(st)}</td>
        <td class="num">${qtySum} pcs</td>
        <td class="num">
          <div class="money-main">${safeRupiah(total)}</div>
          <div class="sub-meta">Masuk: ${safeRupiah(
            paid
          )} &middot; Sisa: ${safeRupiah(rem)}</div>
        </td>
      </tr>
    `;
      })
      .join('');

    const debtRows = (params.debtsReceivables ?? [])
      .map(
        (d) => `
      <tr>
        <td>${escapeHtml(d.type)}</td>
        <td>
          <div class="customer-name">${escapeHtml(d.partyName)}</div>
          <div class="sub-meta">${escapeHtml(d.partyPhone || '-')}</div>
        </td>
        <td>
          <div>${escapeHtml(d.description)}</div>
          <div class="sub-meta">Total: ${safeRupiah(
            d.totalAmount
          )} &middot; Terbayar: ${safeRupiah(d.paidAmount)}</div>
        </td>
        <td>${escapeHtml(d.status)}</td>
        <td class="num"><strong>${safeRupiah(d.remainingAmount)}</strong></td>
      </tr>
    `
      )
      .join('');

    const bodyHtml = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">1. Omset Penjualan</div>
        <div class="kpi-value">${safeRupiah(totals.salesTurnover)}</div>
        <div class="kpi-sub">Order aktif non-draft</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">2–3. Kaos &amp; DTF</div>
        <div class="kpi-value">${safeRupiah(
          totals.shirtShoppingTotal + totals.dtfShoppingTotal
        )}</div>
        <div class="kpi-sub">Kaos ${safeRupiah(
          totals.shirtShoppingTotal
        )} &middot; DTF ${safeRupiah(totals.dtfShoppingTotal)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">4. Lainnya &amp; Overhead</div>
        <div class="kpi-value">${safeRupiah(totals.otherAndOverheadTotal)}</div>
        <div class="kpi-sub">Bahan penolong, kirim &amp; overhead</div>
      </div>
      <div class="kpi-card accent-pink">
        <div class="kpi-label">Laba Bersih Aktual</div>
        <div class="kpi-value pink-text">${safeRupiah(
          totals.netProfitActual
        )}</div>
        <div class="kpi-sub">Omset dikurangi seluruh pengeluaran</div>
      </div>
    </div>

    <div class="section-title">Ringkasan Laba Rugi</div>
    <table>
      <thead>
        <tr>
          <th>Tahapan</th>
          <th class="num">Nominal</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1. Omset Penjualan</td>
          <td class="num"><strong>${safeRupiah(totals.salesTurnover)}</strong></td>
        </tr>
        <tr>
          <td>2. Riwayat Belanja Kaos Polos</td>
          <td class="num">- ${safeRupiah(totals.shirtShoppingTotal)}</td>
        </tr>
        <tr>
          <td>3. Riwayat Belanja Cetak DTF</td>
          <td class="num">- ${safeRupiah(totals.dtfShoppingTotal)}</td>
        </tr>
        <tr>
          <td>4. Pengeluaran Lainnya &amp; Overhead</td>
          <td class="num">- ${safeRupiah(totals.otherAndOverheadTotal)}</td>
        </tr>
        <tr>
          <td><strong>Laba Bersih Aktual</strong></td>
          <td class="num"><strong class="money-profit">${safeRupiah(
            totals.netProfitActual
          )}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="section-title">Kas Keluar (${
      (params.cashExpenses ?? []).length
    })</div>
    <table>
      <thead>
        <tr>
          <th>Tanggal</th>
          <th>Kategori</th>
          <th>Keterangan &amp; Bukti</th>
          <th class="num">Nominal</th>
        </tr>
      </thead>
      <tbody>
        ${
          expenseRows ||
          `<tr><td colspan="4" class="empty-row">Belum ada pengeluaran kas.</td></tr>`
        }
      </tbody>
    </table>

    <div class="section-title">Riwayat Order Lengkap (${
      (params.orders ?? []).length
    })</div>
    <table>
      <thead>
        <tr>
          <th>Order &amp; Tanggal</th>
          <th>Pelanggan</th>
          <th>Status</th>
          <th class="num">Qty</th>
          <th class="num">Tagihan</th>
        </tr>
      </thead>
      <tbody>
        ${
          orderHistoryRows ||
          `<tr><td colspan="5" class="empty-row">Belum ada riwayat order.</td></tr>`
        }
      </tbody>
    </table>

    <div class="section-title">Hutang &amp; Piutang (${
      (params.debtsReceivables ?? []).length
    })</div>
    <table>
      <thead>
        <tr>
          <th>Jenis</th>
          <th>Pihak</th>
          <th>Keterangan</th>
          <th>Status</th>
          <th class="num">Sisa</th>
        </tr>
      </thead>
      <tbody>
        ${
          debtRows ||
          `<tr><td colspan="5" class="empty-row">Belum ada data hutang atau piutang.</td></tr>`
        }
      </tbody>
    </table>
  `;

    const html = wrapReportHtml({
      brandName,
      titleBadge: 'FINANCE',
      subtitle:
        'Laporan Kas Keluar, Laba Rugi, Riwayat Order & Hutang/Piutang',
      metaRightHtml: `
      <div>Operator: <strong>${escapeHtml(generatedBy)}</strong></div>
      <div>Dicetak: <strong>${escapeHtml(printedAt)}</strong></div>
    `,
      bodyHtml,
      footerLeft: `${brandName} &middot; Dokumen Laporan Keuangan`,
      footerRight: `Laba bersih: ${safeRupiah(totals.netProfitActual)}`,
      logoUri: resolvedLogoUri,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const safeBrand = sanitizeFilePrefix(brandName).toLowerCase();

    return await renderHtmlToSavedPdf({
      html,
      fileName: `${safeBrand}-finance-${stamp}.pdf`,
      fallbackError: 'Gagal membuat PDF finance.',
    });
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal ekspor PDF finance.',
    };
  }
}

export function normalizeCustomerWhatsAppNumber(rawPhone?: string): string {
  if (!rawPhone) return '';
  let digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return digits.length >= 9 && digits.length <= 16 ? digits : '';
}

function buildOrderWhatsAppMessage(params: {
  order?: Partial<OrderRecord>;
  brandName: string;
}): string {
  const { order: ord, brandName } = params;
  const lines = [
    `Halo ${
      ord?.customerName?.trim() || 'Kak'
    }, konfirmasi order di *${brandName}*:`,
    ord?.id ? `Order ID: *${ord.id}*` : '',
    ord?.status ? `Status: *${resolveOrderDisplayStatus(ord as OrderRecord)}*` : '',
    ...(ord?.items ?? []).map(
      (it, idx) =>
        `${idx + 1}. ${it.productName} (${it.color}, ${it.size}) x${toSafeNumber(
          it.qty,
          0
        )} — DTF ${it.dtfLabel} (${safeRupiah(it.pricing?.totalSellPrice)})`
    ),
    typeof ord?.totalSellPrice === 'number'
      ? `Total Tagihan: *${safeRupiah(ord.totalSellPrice)}*`
      : '',
  ];
  return lines.filter(Boolean).join('\n');
}

export async function sendOrderToCustomerWhatsApp(params: {
  rawPhone?: string;
  order?: Partial<OrderRecord>;
  customMessage?: string;
  brandName?: string;
}): Promise<{ ok: boolean; phone?: string; reason?: string }> {
  try {
    if (typeof window === 'undefined') {
      return { ok: false, reason: 'WhatsApp hanya tersedia di browser.' };
    }

    const phone = normalizeCustomerWhatsAppNumber(params.rawPhone);
    if (!phone) {
      return { ok: false, reason: 'Nomor WhatsApp konsumen belum valid.' };
    }

    const brand = params.brandName || 'KAOSLAB';
    const text =
      params.customMessage ||
      buildOrderWhatsAppMessage({ order: params.order, brandName: brand });

    const waWebUrl = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
    const opened = window.open(waWebUrl, '_blank', 'noopener,noreferrer');
    if (!opened) {
      return {
        ok: false,
        reason:
          'Pop-up WhatsApp diblokir browser. Izinkan pop-up untuk membuka WhatsApp.',
      };
    }

    return { ok: true, phone };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Gagal membuka WhatsApp.',
    };
  }
}

export async function openWhatsAppChat(
  phoneDigits: string,
  messageText?: string
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cleanPhone = String(phoneDigits || '').replace(/[^\d]/g, '');
  if (!cleanPhone) return false;
  const query = messageText ? `?text=${encodeURIComponent(messageText)}` : '';
  const url = `https://wa.me/${cleanPhone}${query}`;
  try {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    return Boolean(opened);
  } catch {
    return false;
  }
}
