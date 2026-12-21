import {
  resolveSupabaseFinanceConfig,
  type SupabaseFinanceConfig,
} from './financeExportPdf';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
} from '../../types';

function buildHeaders(anonKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${anonKey}`,
    apikey: anonKey,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=representation',
  };
}

function buildDeleteHeaders(anonKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${anonKey}`,
    apikey: anonKey,
    'Content-Type': 'application/json',
    Prefer: 'return=minimal',
  };
}

function normalizeBrandFilter(brandName: string): string {
  return encodeURIComponent(brandName.trim());
}

export async function upsertCashExpenseToSupabase(params: {
  record: CashExpenseRecord;
  brandName: string;
  config?: SupabaseFinanceConfig;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const { url, anonKey } = resolveSupabaseFinanceConfig(params.config);
  if (!url || !anonKey) return false;

  try {
    const res = await fetch(`${url}/rest/v1/finance_cash_expenses`, {
      method: 'POST',
      headers: buildHeaders(anonKey),
      body: JSON.stringify({
        id: params.record.id,
        brand_name: params.brandName,
        category: params.record.category,
        description: params.record.description,
        amount: params.record.amount,
        expense_date: params.record.expenseDate,
        receipt_name: params.record.receiptProof?.name ?? null,
        receipt_uri: params.record.receiptProof?.uri ?? null,
        physical_name: params.record.physicalProof?.name ?? null,
        physical_uri: params.record.physicalProof?.uri ?? null,
        created_by: params.record.createdBy ?? null,
        created_at: params.record.createdAt,
        updated_at: params.record.updatedAt,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteCashExpenseFromSupabase(params: {
  id: string;
  brandName?: string;
  config?: SupabaseFinanceConfig;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const { url, anonKey } = resolveSupabaseFinanceConfig(params.config);
  if (!url || !anonKey || !params.id.trim()) return false;

  try {
    const idFilter = `id=eq.${encodeURIComponent(params.id.trim())}`;
    const trimmedBrand = params.brandName?.trim();
    const brandFilter = trimmedBrand
      ? `&brand_name=eq.${normalizeBrandFilter(trimmedBrand)}`
      : '';
    const res = await fetch(
      `${url}/rest/v1/finance_cash_expenses?${idFilter}${brandFilter}`,
      {
        method: 'DELETE',
        headers: buildDeleteHeaders(anonKey),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function upsertDebtReceivableToSupabase(params: {
  record: DebtReceivableRecord;
  brandName: string;
  config?: SupabaseFinanceConfig;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const { url, anonKey } = resolveSupabaseFinanceConfig(params.config);
  if (!url || !anonKey) return false;

  try {
    const res = await fetch(`${url}/rest/v1/finance_debts_receivables`, {
      method: 'POST',
      headers: buildHeaders(anonKey),
      body: JSON.stringify({
        id: params.record.id,
        brand_name: params.brandName,
        type: params.record.type,
        party_name: params.record.partyName,
        party_phone: params.record.partyPhone ?? null,
        reference_order_id: params.record.referenceOrderId ?? null,
        description: params.record.description,
        total_amount: params.record.totalAmount,
        paid_amount: params.record.paidAmount,
        remaining_amount: params.record.remainingAmount,
        due_date: params.record.dueDate ?? null,
        status: params.record.status,
        created_by: params.record.createdBy ?? null,
        created_at: params.record.createdAt,
        updated_at: params.record.updatedAt,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteDebtReceivableFromSupabase(params: {
  id: string;
  brandName?: string;
  config?: SupabaseFinanceConfig;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  const { url, anonKey } = resolveSupabaseFinanceConfig(params.config);
  if (!url || !anonKey || !params.id.trim()) return false;

  try {
    const idFilter = `id=eq.${encodeURIComponent(params.id.trim())}`;
    const trimmedBrand = params.brandName?.trim();
    const brandFilter = trimmedBrand
      ? `&brand_name=eq.${normalizeBrandFilter(trimmedBrand)}`
      : '';
    const res = await fetch(
      `${url}/rest/v1/finance_debts_receivables?${idFilter}${brandFilter}`,
      {
        method: 'DELETE',
        headers: buildDeleteHeaders(anonKey),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchFinanceTablesFromSupabase(params: {
  brandName: string;
  config?: SupabaseFinanceConfig;
}): Promise<{
  expenses: CashExpenseRecord[];
  debts: DebtReceivableRecord[];
} | null> {
  if (typeof fetch !== 'function') return null;
  const { url, anonKey } = resolveSupabaseFinanceConfig(params.config);
  if (!url || !anonKey) return null;

  try {
    const brandFilter = normalizeBrandFilter(params.brandName);
    const [expRes, debtRes] = await Promise.all([
      fetch(
        `${url}/rest/v1/finance_cash_expenses?brand_name=eq.${brandFilter}&order=created_at.desc`,
        {
          headers: {
            Authorization: `Bearer ${anonKey}`,
            apikey: anonKey,
          },
        }
      ),
      fetch(
        `${url}/rest/v1/finance_debts_receivables?brand_name=eq.${brandFilter}&order=created_at.desc`,
        {
          headers: {
            Authorization: `Bearer ${anonKey}`,
            apikey: anonKey,
          },
        }
      ),
    ]);

    if (!expRes.ok && !debtRes.ok) return null;

    const expRows: Array<Record<string, unknown>> = expRes.ok
      ? await expRes.json()
      : [];
    const debtRows: Array<Record<string, unknown>> = debtRes.ok
      ? await debtRes.json()
      : [];

    const expenses: CashExpenseRecord[] = expRows.map((row) => ({
      id: String(row.id ?? ''),
      category: String(
        row.category ?? 'OVERHEAD'
      ) as CashExpenseRecord['category'],
      description: String(row.description ?? ''),
      amount: Number(row.amount) || 0,
      expenseDate: String(row.expense_date ?? ''),
      receiptProof: row.receipt_uri
        ? {
            uri: String(row.receipt_uri),
            name: String(row.receipt_name ?? 'nota'),
            uploadedAt: String(row.created_at ?? new Date().toISOString()),
          }
        : null,
      physicalProof: row.physical_uri
        ? {
            uri: String(row.physical_uri),
            name: String(row.physical_name ?? 'bukti-fisik'),
            uploadedAt: String(row.created_at ?? new Date().toISOString()),
          }
        : null,
      createdAt: String(row.created_at ?? new Date().toISOString()),
      updatedAt: String(row.updated_at ?? new Date().toISOString()),
      createdBy: row.created_by ? String(row.created_by) : undefined,
    }));

    const debts: DebtReceivableRecord[] = debtRows.map((row) => ({
      id: String(row.id ?? ''),
      type: String(row.type ?? 'PIUTANG') as DebtReceivableRecord['type'],
      partyName: String(row.party_name ?? ''),
      partyPhone: row.party_phone ? String(row.party_phone) : undefined,
      referenceOrderId: row.reference_order_id
        ? String(row.reference_order_id)
        : undefined,
      description: String(row.description ?? ''),
      totalAmount: Number(row.total_amount) || 0,
      paidAmount: Number(row.paid_amount) || 0,
      remainingAmount: Number(row.remaining_amount) || 0,
      dueDate: row.due_date ? String(row.due_date) : undefined,
      status: String(
        row.status ?? 'BELUM_LUNAS'
      ) as DebtReceivableRecord['status'],
      createdAt: String(row.created_at ?? new Date().toISOString()),
      updatedAt: String(row.updated_at ?? new Date().toISOString()),
      createdBy: row.created_by ? String(row.created_by) : undefined,
    }));

    return { expenses, debts };
  } catch {
    return null;
  }
}
