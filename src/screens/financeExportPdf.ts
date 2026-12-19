import kaoslabLogoUrl from '../../src/assets/kaoslab.png';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  DebtReceivableType,
  ExpenseCategory,
  OrderRecord,
  ProfitLossBreakdown,
} from '../../types';

export const DEFAULT_SUPABASE_URL = 'https://mfxtizboeobniczwxahw.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_ULWFr85B1-UtrStIql9A2Q_57Ob-5SS';

export interface SupabaseFinanceConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseBucket?: string;
  supabaseTable?: string;
}

export interface FinanceActiveFormSnapshot {
  categoryLabel: string;
  description: string;
  amount: number;
  receiptName: string;
  physicalName: string;
  debtType: DebtReceivableType;
  partyName: string;
  partyPhone: string;
  debtDescription: string;
  debtTotalAmount: number;
  debtPaidAmount: number;
  debtRemainingAmount: number;
}

export interface ExportFinancePdfParams {
  brandName: string;
  operatorName: string;
  categoryLabels?: Partial<Record<ExpenseCategory, string>>;
  activeForm?: FinanceActiveFormSnapshot;
  profitLoss: ProfitLossBreakdown;
  expenses: CashExpenseRecord[];
  orders: OrderRecord[];
  debtsReceivables: DebtReceivableRecord[];
  totalPiutang: number;
  totalHutang: number;
  supabaseConfig?: SupabaseFinanceConfig;
}

export interface FinanceExportResult {
  ok: boolean;
  fileUri?: string;
  publicUrl?: string;
  syncedSupabase?: boolean;
  reason?: string;
}

const DEFAULT_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  BELANJA_KAOS: 'Belanja Kaos',
  BELANJA_DTF: 'Belanja Cetak DTF',
  BAHAN_PENOLONG_UTENSIL: 'Bahan Penolong / Utensil',
  EKSPEDISI_OPERASIONAL: 'Ekspedisi Operasional',
  OVERHEAD: 'Overhead',
};

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function logFinanceTerminalError(
  scope: string,
  err: unknown,
  extra?: Record<string, unknown>
): string {
  const errObj =
    err && typeof err === 'object'
      ? (err as { code?: unknown; message?: unknown; stack?: unknown })
      : null;
  const code = errObj?.code ? ` code=${String(errObj.code)}` : '';
  const message =
    typeof errObj?.message === 'string'
      ? errObj.message
      : err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : JSON.stringify(err ?? 'Unknown error');
  const stack = typeof errObj?.stack === 'string' ? `\n${errObj.stack}` : '';
  const meta = extra ? ` | meta=${JSON.stringify(extra)}` : '';

  console.error(
    `[FINANCE_EXPORT_ERR][${scope}]${code} ${message}${meta}${stack}`
  );
  return message;
}

function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBase64ToBinary(cleanBase64: string): string {
  if (typeof globalThis.atob === 'function') {
    return globalThis.atob(cleanBase64);
  }

  let output = '';
  let i = 0;
  while (i < cleanBase64.length) {
    const c1 = BASE64_CHARS.indexOf(cleanBase64.charAt(i++));
    const c2 = BASE64_CHARS.indexOf(cleanBase64.charAt(i++));
    const c3 = BASE64_CHARS.indexOf(cleanBase64.charAt(i++));
    const c4 = BASE64_CHARS.indexOf(cleanBase64.charAt(i++));
    if (c1 < 0 || c2 < 0) break;

    const chr1 = (c1 << 2) | (c2 >> 4);
    output += String.fromCharCode(chr1);

    if (c3 >= 0 && cleanBase64.charAt(i - 2) !== '=') {
      const chr2 = ((c2 & 15) << 4) | (c3 >> 2);
      output += String.fromCharCode(chr2);
    }
    if (c4 >= 0 && cleanBase64.charAt(i - 1) !== '=') {
      const chr3 = ((c3 & 3) << 6) | c4;
      output += String.fromCharCode(chr3);
    }
  }
  return output;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const binary = decodeBase64ToBinary(clean);
  const len = binary.length;
  const buffer = new ArrayBuffer(len);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < len; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  return '';
}

function utf8ToBase64(text: string): string | undefined {
  if (typeof globalThis.btoa !== 'function') return undefined;
  try {
    if (typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(text);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      return globalThis.btoa(binary);
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function readEnvValue(key: string): string {
  const metaEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, unknown>)
      : undefined;
  const viteVal = metaEnv?.[key];
  if (typeof viteVal === 'string' && viteVal.trim()) {
    return viteVal.trim();
  }

  const globalEnv = (
    globalThis as unknown as { __KAOSLAB_ENV__?: Record<string, unknown> }
  ).__KAOSLAB_ENV__;
  const globalVal = globalEnv?.[key];
  if (typeof globalVal === 'string' && globalVal.trim()) {
    return globalVal.trim();
  }

  return '';
}

export function resolveSupabaseFinanceConfig(params?: SupabaseFinanceConfig): {
  url: string;
  anonKey: string;
  bucket: string;
  table: string;
} {
  const url = (
    params?.supabaseUrl ||
    readEnvValue('VITE_SUPABASE_URL') ||
    readEnvValue('EXPO_PUBLIC_SUPABASE_URL') ||
    DEFAULT_SUPABASE_URL
  )
    .trim()
    .replace(/\/+$/, '');

  const anonKey = (
    params?.supabaseAnonKey ||
    readEnvValue('VITE_SUPABASE_ANON_KEY') ||
    readEnvValue('EXPO_PUBLIC_SUPABASE_ANON_KEY') ||
    DEFAULT_SUPABASE_ANON_KEY
  ).trim();

  const bucket = (
    params?.supabaseBucket ||
    readEnvValue('VITE_SUPABASE_FINANCE_BUCKET') ||
    readEnvValue('EXPO_PUBLIC_SUPABASE_FINANCE_BUCKET') ||
    'finance-exports'
  ).trim();

  const table = (
    params?.supabaseTable ||
    readEnvValue('VITE_SUPABASE_FINANCE_TABLE') ||
    readEnvValue('EXPO_PUBLIC_SUPABASE_FINANCE_TABLE') ||
    'finance_exports'
  ).trim();

  return { url, anonKey, bucket, table };
}

async function resolveLocalLogoDataUri(): Promise<string | undefined> {
  if (!kaoslabLogoUrl || typeof kaoslabLogoUrl !== 'string') {
    return undefined;
  }
  if (kaoslabLogoUrl.startsWith('data:')) {
    return kaoslabLogoUrl;
  }
  if (typeof fetch !== 'function') {
    return kaoslabLogoUrl;
  }

  try {
    const res = await fetch(kaoslabLogoUrl);
    if (!res.ok) return kaoslabLogoUrl;
    const blob = await res.blob();
    const buf = await blob.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    if (!b64) return kaoslabLogoUrl;
    const mime = blob.type || 'image/png';
    return `data:${mime};base64,${b64}`;
  } catch (err) {
    logFinanceTerminalError('RESOLVE_LOCAL_LOGO', err);
    return kaoslabLogoUrl;
  }
}

export async function copyToReadableShareUri(
  sourceUri: string,
  fileName: string,
  fallbackBase64?: string,
  mimeType = 'application/pdf'
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return sourceUri || fileName;
  }

  try {
    let blob: Blob | null = null;
    if (fallbackBase64) {
      const buffer = base64ToArrayBuffer(fallbackBase64);
      blob = new Blob([buffer], { type: mimeType });
    } else if (sourceUri) {
      const res = await fetch(sourceUri);
      if (res.ok) {
        blob = await res.blob();
      }
    }

    if (!blob) {
      return sourceUri || fileName;
    }

    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.setAttribute('download', fileName);
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    return fileName;
  } catch (err) {
    logFinanceTerminalError('COPY_SHARE_URI', err, { sourceUri, fileName });
    return sourceUri || fileName;
  }
}

export async function syncFinanceFileToSupabase(params: {
  fileUri: string;
  fileName: string;
  mimeType: string;
  format: 'PDF' | 'CSV';
  brandName: string;
  operatorName: string;
  profitLoss: ProfitLossBreakdown;
  expensesCount: number;
  ordersCount: number;
  debtsCount: number;
  totalPiutang: number;
  totalHutang: number;
  supabaseConfig?: SupabaseFinanceConfig;
  rawBase64?: string;
}): Promise<{ synced: boolean; publicUrl?: string }> {
  const { url, anonKey, bucket, table } = resolveSupabaseFinanceConfig(
    params.supabaseConfig
  );
  if (!url || !anonKey) {
    logFinanceTerminalError('SUPABASE_CONFIG', 'URL atau Anon Key kosong');
    return { synced: false };
  }

  let publicUrl: string | undefined;

  try {
    let binaryBody: ArrayBuffer | string | null = null;
    if (params.rawBase64) {
      binaryBody = base64ToArrayBuffer(params.rawBase64);
    } else if (params.fileUri) {
      const res = await fetch(params.fileUri);
      if (res.ok) {
        binaryBody = await res.arrayBuffer();
      }
    }

    if (binaryBody) {
      const objectPath = `${params.brandName.toLowerCase()}/${new Date()
        .toISOString()
        .slice(0, 10)}/${params.fileName}`;

      const uploadRes = await fetch(
        `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${anonKey}`,
            apikey: anonKey,
            'Content-Type': params.mimeType,
            'x-upsert': 'true',
          },
          body: binaryBody,
        }
      );

      if (uploadRes.ok) {
        publicUrl = `${url}/storage/v1/object/public/${encodeURIComponent(
          bucket
        )}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
      } else {
        const errText = await uploadRes.text().catch(() => '');
        logFinanceTerminalError(
          'SUPABASE_STORAGE_UPLOAD',
          errText || `HTTP ${uploadRes.status}`,
          { status: uploadRes.status, bucket, objectPath }
        );
      }
    }
  } catch (err) {
    logFinanceTerminalError('SUPABASE_STORAGE_FETCH', err, {
      bucket,
      fileName: params.fileName,
    });
  }

  try {
    const insertRes = await fetch(
      `${url}/rest/v1/${encodeURIComponent(table)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${anonKey}`,
          apikey: anonKey,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          brand_name: params.brandName,
          operator_name: params.operatorName,
          format: params.format,
          file_name: params.fileName,
          file_url: publicUrl ?? null,
          sales_turnover: params.profitLoss.salesTurnover,
          shirt_shopping_total: params.profitLoss.shirtShoppingTotal,
          dtf_shopping_total: params.profitLoss.dtfShoppingTotal,
          other_overhead_total: params.profitLoss.otherAndOverheadTotal,
          net_profit_actual: params.profitLoss.netProfitActual,
          expenses_count: params.expensesCount,
          orders_count: params.ordersCount,
          debts_count: params.debtsCount,
          total_piutang: params.totalPiutang,
          total_hutang: params.totalHutang,
          exported_at: new Date().toISOString(),
        }),
      }
    );

    if (insertRes.ok || publicUrl) {
      return { synced: true, publicUrl };
    }

    const errText = await insertRes.text().catch(() => '');
    logFinanceTerminalError(
      'SUPABASE_TABLE_INSERT',
      errText || `HTTP ${insertRes.status}`,
      { status: insertRes.status, table }
    );
  } catch (err) {
    logFinanceTerminalError('SUPABASE_TABLE_FETCH', err, { table });
  }

  return { synced: Boolean(publicUrl), publicUrl };
}

function buildFinancePdfHtml(params: {
  brandName: string;
  operatorName: string;
  printedAt: string;
  logoUri?: string;
  categoryLabels: Record<ExpenseCategory, string>;
  profitLoss: ProfitLossBreakdown;
  expenses: CashExpenseRecord[];
  orders: OrderRecord[];
  debtsReceivables: DebtReceivableRecord[];
  totalPiutang: number;
  totalHutang: number;
}): string {
  const {
    brandName,
    operatorName,
    printedAt,
    logoUri,
    categoryLabels,
    profitLoss,
    expenses,
    orders,
    debtsReceivables,
    totalPiutang,
    totalHutang,
  } = params;

  const logoHtml = logoUri
    ? `<img src="${escapeHtml(logoUri)}" alt="${escapeHtml(
        brandName
      )}" style="width:44px;height:44px;object-fit:contain;" />`
    : `<div style="font-weight:800;font-size:16px;color:#0F1E3A;">KL</div>`;

  const expenseRowsHtml = expenses
    .map((exp) => {
      const catLabel = categoryLabels[exp.category] ?? exp.category;
      const nota = exp.receiptProof?.name || (exp.receiptProof ? 'Ada' : '-');
      const fisik =
        exp.physicalProof?.name || (exp.physicalProof ? 'Ada' : '-');
      return `
        <tr>
          <td>${escapeHtml(
            exp.expenseDate || exp.createdAt?.slice(0, 10) || '-'
          )}</td>
          <td>${escapeHtml(catLabel)}</td>
          <td>
            <div><strong>${escapeHtml(exp.description)}</strong></div>
            <div class="sub">Nota: ${escapeHtml(nota)} · Fisik: ${escapeHtml(
              fisik
            )}</div>
          </td>
          <td class="num"><strong>${escapeHtml(
            formatRupiah(exp.amount)
          )}</strong></td>
        </tr>
      `;
    })
    .join('');

  const orderRowsHtml = orders
    .map((ord) => {
      const qtySum =
        ord.items?.reduce((s, it) => s + (Number(it.qty) || 0), 0) ?? 0;
      const paid = Number(ord.payment?.paidAmount ?? ord.paidAmount ?? 0);
      const total = Number(ord.totalSellPrice) || 0;
      const rem = Math.max(0, total - paid);
      const statusText =
        ord.isDraft || ord.status === 'DRAFT' ? 'DRAFT' : ord.status;
      return `
        <tr>
          <td>
            <div><strong>${escapeHtml(ord.id)}</strong></div>
            <div class="sub">${escapeHtml(
              ord.orderDate || ord.createdAt?.slice(0, 10) || '-'
            )}</div>
          </td>
          <td>
            <div><strong>${escapeHtml(ord.customerName)}</strong></div>
            <div class="sub">HP: ${escapeHtml(ord.customerPhone || '-')}</div>
          </td>
          <td>${escapeHtml(statusText)}</td>
          <td class="num">${qtySum} pcs</td>
          <td class="num">
            <div><strong>${escapeHtml(formatRupiah(total))}</strong></div>
            <div class="sub">Masuk: ${escapeHtml(
              formatRupiah(paid)
            )} · Sisa: ${escapeHtml(formatRupiah(rem))}</div>
          </td>
        </tr>
      `;
    })
    .join('');

  const debtRowsHtml = debtsReceivables
    .map(
      (d) => `
        <tr>
          <td><strong>${escapeHtml(d.type)}</strong></td>
          <td>
            <div><strong>${escapeHtml(d.partyName)}</strong></div>
            <div class="sub">HP: ${escapeHtml(d.partyPhone || '-')}</div>
          </td>
          <td>
            <div>${escapeHtml(d.description)}</div>
            <div class="sub">Total: ${escapeHtml(
              formatRupiah(d.totalAmount)
            )} · Terbayar: ${escapeHtml(formatRupiah(d.paidAmount))}</div>
          </td>
          <td>${escapeHtml(d.status)}</td>
          <td class="num"><strong>${escapeHtml(
            formatRupiah(d.remainingAmount)
          )}</strong></td>
        </tr>
      `
    )
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(brandName)} - Finance Report</title>
        <style>
          *, *::before, *::after { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0F1E3A;
            background: #FFFFFF;
            padding: 24px;
            margin: 0;
            font-size: 11px;
            line-height: 1.45;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #0F1E3A;
            padding-bottom: 14px;
            margin-bottom: 16px;
            gap: 12px;
          }
          .brand { display: flex; align-items: center; gap: 12px; }
          .logo-box {
            width: 52px;
            height: 52px;
            border-radius: 12px;
            border: 1px solid #DCE3EE;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
          }
          .title { font-size: 18px; font-weight: 800; color: #0F1E3A; }
          .title span { color: #EC4899; }
          .sub { font-size: 10px; color: #475569; }
          .meta { text-align: right; font-size: 10px; color: #475569; }
          .section {
            font-size: 11.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            margin: 16px 0 8px;
            color: #0F1E3A;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            border: 1px solid #DCE3EE;
            margin-bottom: 14px;
          }
          th {
            background: #0F1E3A;
            color: #FFFFFF;
            font-size: 9.5px;
            text-transform: uppercase;
            padding: 8px 9px;
            text-align: left;
            border-bottom: 2px solid #EC4899;
          }
          th.num, td.num { text-align: right; }
          td {
            padding: 8px 9px;
            border-bottom: 1px solid #E2E8F0;
            vertical-align: top;
            font-size: 10px;
          }
          .empty {
            text-align: center;
            color: #64748B;
            font-style: italic;
            padding: 14px;
          }
          .profit { color: #BE185D; font-weight: 800; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">
            <div class="logo-box">${logoHtml}</div>
            <div>
              <div class="title">${escapeHtml(brandName)} <span>FINANCE PDF</span></div>
              <div class="sub">Laporan Keuangan ${escapeHtml(brandName)}</div>
            </div>
          </div>
          <div class="meta">
            <div>Operator: <strong>${escapeHtml(operatorName)}</strong></div>
            <div>Dicetak: <strong>${escapeHtml(printedAt)}</strong></div>
          </div>
        </div>

        <div class="section">1. Ringkasan Laba Rugi</div>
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
              <td class="num"><strong>${escapeHtml(
                formatRupiah(profitLoss.salesTurnover)
              )}</strong></td>
            </tr>
            <tr>
              <td>2. Riwayat Belanja Kaos Polos</td>
              <td class="num">- ${escapeHtml(
                formatRupiah(profitLoss.shirtShoppingTotal)
              )}</td>
            </tr>
            <tr>
              <td>3. Riwayat Belanja Cetak DTF</td>
              <td class="num">- ${escapeHtml(
                formatRupiah(profitLoss.dtfShoppingTotal)
              )}</td>
            </tr>
            <tr>
              <td>4. Pengeluaran Lainnya &amp; Overhead</td>
              <td class="num">- ${escapeHtml(
                formatRupiah(profitLoss.otherAndOverheadTotal)
              )}</td>
            </tr>
            <tr>
              <td><strong>Laba Bersih Aktual</strong></td>
              <td class="num"><span class="profit">${escapeHtml(
                formatRupiah(profitLoss.netProfitActual)
              )}</span></td>
            </tr>
          </tbody>
        </table>

        <div class="section">2. Riwayat Kas Keluar (${expenses.length})</div>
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
              expenseRowsHtml ||
              `<tr><td colspan="4" class="empty">Belum ada riwayat kas keluar tersimpan.</td></tr>`
            }
          </tbody>
        </table>

        <div class="section">3. Riwayat Order Lengkap (${orders.length})</div>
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
              orderRowsHtml ||
              `<tr><td colspan="5" class="empty">Belum ada riwayat order.</td></tr>`
            }
          </tbody>
        </table>

        <div class="section">4. Hutang &amp; Piutang (Piutang: ${escapeHtml(
          formatRupiah(totalPiutang)
        )} · Hutang: ${escapeHtml(formatRupiah(totalHutang))})</div>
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
              debtRowsHtml ||
              `<tr><td colspan="5" class="empty">Belum ada catatan hutang atau piutang.</td></tr>`
            }
          </tbody>
        </table>
      </body>
    </html>
  `;
}

function waitForImagesInDoc(doc: Document, timeoutMs = 700): Promise<void> {
  const imgs = Array.from(doc.images || []);
  if (imgs.length === 0) return Promise.resolve();

  const pending = imgs.filter((img) => !img.complete);
  if (pending.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    let remaining = pending.length;
    const onOne = () => {
      remaining -= 1;
      if (remaining <= 0) done();
    };

    pending.forEach((img) => {
      img.addEventListener('load', onOne, { once: true });
      img.addEventListener('error', onOne, { once: true });
    });

    window.setTimeout(done, timeoutMs);
  });
}

function printHtmlViaIframe(html: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.body) {
      resolve(false);
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    let finished = false;
    const cleanup = (ok: boolean) => {
      if (finished) return;
      finished = true;
      window.setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
      resolve(ok);
    };

    try {
      const frameWin = iframe.contentWindow;
      const frameDoc = iframe.contentDocument ?? frameWin?.document;
      if (!frameWin || !frameDoc) {
        cleanup(false);
        return;
      }

      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();

      window.setTimeout(async () => {
        try {
          await waitForImagesInDoc(frameDoc, 700);
          frameWin.focus();
          frameWin.print();
          cleanup(true);
        } catch {
          cleanup(false);
        }
      }, 120);
    } catch {
      cleanup(false);
    }
  });
}

export async function exportFinancePdf(
  params: ExportFinancePdfParams
): Promise<FinanceExportResult> {
  if (typeof window === 'undefined') {
    const reason = logFinanceTerminalError(
      'BROWSER_ENV_MISSING',
      'window tidak tersedia di lingkungan non-browser'
    );
    return { ok: false, reason };
  }

  const mergedLabels: Record<ExpenseCategory, string> = {
    ...DEFAULT_CATEGORY_LABELS,
    ...params.categoryLabels,
  };
  const printedAt = new Date().toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const logoUri = await resolveLocalLogoDataUri();

  const html = buildFinancePdfHtml({
    brandName: params.brandName,
    operatorName: params.operatorName,
    printedAt,
    logoUri,
    categoryLabels: mergedLabels,
    profitLoss: params.profitLoss,
    expenses: params.expenses,
    orders: params.orders,
    debtsReceivables: params.debtsReceivables,
    totalPiutang: params.totalPiutang,
    totalHutang: params.totalHutang,
  });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `kaoslab-finance-${stamp}.pdf`;

  const printed = await printHtmlViaIframe(html);
  if (!printed) {
    const reason = logFinanceTerminalError(
      'PRINT_IFRAME',
      'Gagal membuka konteks cetak laporan pada iframe'
    );
    return {
      ok: false,
      reason: `Gagal menyiapkan pratinjau cetak laporan: ${reason}`,
    };
  }

  const htmlBase64 = utf8ToBase64(html);

  const syncRes = await syncFinanceFileToSupabase({
    fileUri: '',
    fileName: fileName.replace(/\.pdf$/i, '.html'),
    mimeType: 'text/html;charset=utf-8',
    format: 'PDF',
    brandName: params.brandName,
    operatorName: params.operatorName,
    profitLoss: params.profitLoss,
    expensesCount: params.expenses.length,
    ordersCount: params.orders.length,
    debtsCount: params.debtsReceivables.length,
    totalPiutang: params.totalPiutang,
    totalHutang: params.totalHutang,
    supabaseConfig: params.supabaseConfig,
    rawBase64: htmlBase64,
  });

  return {
    ok: true,
    fileUri: fileName,
    publicUrl: syncRes.publicUrl,
    syncedSupabase: syncRes.synced,
  };
}
