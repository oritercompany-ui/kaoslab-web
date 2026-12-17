import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  OrderRecord,
} from '../types';

export type AuditModuleType = 'ORDER' | 'KAS_KELUAR' | 'HUTANG_PIUTANG';
export type AuditModuleFilter = 'ALL' | AuditModuleType;
export type AuditOrderStatus = 'DRAFT' | 'NEW' | 'SUKSES' | 'CANCEL';
export type AuditOrderStatusFilter = 'ALL' | AuditOrderStatus;

export type AuditActionType =
  | 'ORDER_CREATED'
  | 'ORDER_UPDATED'
  | 'ORDER_STATUS_CHANGED'
  | 'ORDER_DELETED'
  | 'EXPENSE_CREATED'
  | 'EXPENSE_UPDATED'
  | 'EXPENSE_DELETED'
  | 'DEBT_CREATED'
  | 'DEBT_SETTLED'
  | 'ORDER_SYNC'
  | 'EXPENSE_RECORD'
  | 'DEBT_RECEIVABLE_SYNC';

export interface AuditLogEntry {
  id: string;
  module: AuditModuleType;
  action: AuditActionType | string;
  referenceId: string;
  title: string;
  detail: string;
  amount?: number;
  statusTag?: string;
  actorName: string;
  timestamp: string;
}

export interface AuditLogProps {
  orders?: OrderRecord[];
  cashExpenses?: CashExpenseRecord[];
  debtsReceivables?: DebtReceivableRecord[];
  externalLogs?: AuditLogEntry[];
  operatorName?: string;
  brandName?: string;
  maxItems?: number;
  onSelectOrder?: (order: OrderRecord) => void;
}

const AUDIT_STORAGE_PREFIX = '@kaoslab_audit_log_v1:';
const fallbackAuditMemory = new Map<string, AuditLogEntry[]>();

type AuditListener = (brandKey: string, logs: AuditLogEntry[]) => void;
const auditListeners = new Set<AuditListener>();

export function subscribeAuditLogs(listener: AuditListener): () => void {
  auditListeners.add(listener);
  return () => {
    auditListeners.delete(listener);
  };
}

function notifyAuditListeners(
  brandName: string | undefined,
  logs: AuditLogEntry[]
) {
  const key = buildAuditStorageKey(brandName);
  for (const listener of auditListeners) {
    try {
      listener(key, logs);
    } catch {
      // Abaikan error listener individual
    }
  }
}

const ALLOWED_ORDER_STATUSES: readonly AuditOrderStatus[] = [
  'DRAFT',
  'NEW',
  'SUKSES',
  'CANCEL',
];

const ACTION_LABEL_MAP: Record<string, string> = {
  ORDER_CREATED: 'BUAT ORDER',
  ORDER_UPDATED: 'EDIT ORDER',
  ORDER_STATUS_CHANGED: 'UBAH STATUS',
  ORDER_DELETED: 'HAPUS ORDER',
  EXPENSE_CREATED: 'BUAT PENGELUARAN',
  EXPENSE_UPDATED: 'EDIT PENGELUARAN',
  EXPENSE_DELETED: 'HAPUS PENGELUARAN',
  DEBT_CREATED: 'CATAT HUTANG/PIUTANG',
  DEBT_SETTLED: 'LUNAS HUTANG/PIUTANG',
  ORDER_SYNC: 'DATA ORDER',
  EXPENSE_RECORD: 'DATA PENGELUARAN',
  DEBT_RECEIVABLE_SYNC: 'DATA HUTANG/PIUTANG',
};

const PALETTE = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navyMuted: '#475569',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
  successSoft: '#DCFCE7',
  successText: '#166534',
  dangerSoft: '#FEF2F2',
  dangerText: '#DC2626',
  warningSoft: '#FEF3C7',
  warningText: '#92400E',
};

export function buildAuditStorageKey(brandName?: string): string {
  const clean = String(brandName ?? 'KAOSLAB')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `${AUDIT_STORAGE_PREFIX}${clean || 'kaoslab'}`;
}

export async function loadAuditLogsFromStorage(
  brandName?: string
): Promise<AuditLogEntry[]> {
  const key = buildAuditStorageKey(brandName);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const list = parsed as AuditLogEntry[];
          fallbackAuditMemory.set(key, list);
          return list;
        }
      }
    }
  } catch {
    // Fallback ke memori
  }
  return fallbackAuditMemory.get(key) ?? [];
}

export async function saveAuditLogsToStorage(
  logs: readonly AuditLogEntry[],
  brandName?: string
): Promise<void> {
  const key = buildAuditStorageKey(brandName);
  const next = [...logs].slice(0, 400);
  fallbackAuditMemory.set(key, next);
  notifyAuditListeners(brandName, next);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Abaikan error penyimpanan agar UI tetap responsif
  }
}

export async function appendAuditLogEntry(params: {
  brandName?: string;
  module: AuditModuleType;
  action: AuditActionType | string;
  referenceId: string;
  title: string;
  detail: string;
  amount?: number;
  statusTag?: string;
  actorName?: string;
}): Promise<AuditLogEntry> {
  const actor = (params.actorName || 'KaosLab').trim() || 'KaosLab';
  const entry: AuditLogEntry = {
    id: `AUD-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`,
    module: params.module,
    action: params.action,
    referenceId: params.referenceId,
    title: params.title,
    detail: params.detail,
    amount: params.amount,
    statusTag: params.statusTag,
    actorName: actor,
    timestamp: new Date().toISOString(),
  };

  const current = await loadAuditLogsFromStorage(params.brandName);
  await saveAuditLogsToStorage([entry, ...current], params.brandName);
  return entry;
}

export function normalizeAuditOrderStatus(
  rawStatus: unknown,
  isDraftFlag?: unknown
): AuditOrderStatus {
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

function resolveActorName(record: unknown, fallbackName: string): string {
  if (record && typeof record === 'object') {
    const map = record as Record<string, unknown>;
    for (const key of [
      'updatedBy',
      'createdBy',
      'creatorName',
      'accountName',
      'authorName',
      'operatorName',
      'staffName',
      'userName',
    ]) {
      const val = map[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
    }
  }
  return fallbackName;
}

function resolveOptionalDateString(
  record: unknown,
  key: string
): string | undefined {
  if (!record || typeof record !== 'object') return undefined;
  const val = (record as Record<string, unknown>)[key];
  return typeof val === 'string' && val.trim().length > 0
    ? val.trim()
    : undefined;
}

function formatRupiah(amount?: number): string {
  if (amount === undefined || !Number.isFinite(amount)) return '-';
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatTimestampId(iso?: string): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AuditLog({
  orders = [],
  cashExpenses = [],
  debtsReceivables = [],
  externalLogs = [],
  operatorName = 'KaosLab',
  brandName = 'KAOSLAB',
  maxItems = 150,
  onSelectOrder,
}: AuditLogProps) {
  const [moduleFilter, setModuleFilter] = useState<AuditModuleFilter>('ALL');
  const [orderStatusFilter, setOrderStatusFilter] =
    useState<AuditOrderStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [persistedLogs, setPersistedLogs] = useState<AuditLogEntry[]>([]);

  const storageKey = useMemo(
    () => buildAuditStorageKey(brandName),
    [brandName]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      const loaded = await loadAuditLogsFromStorage(brandName);
      if (active) {
        setPersistedLogs(loaded);
      }
    })();

    const unsubscribe = subscribeAuditLogs((changedKey, nextLogs) => {
      if (changedKey === storageKey && active) {
        setPersistedLogs(nextLogs);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [brandName, storageKey]);

  const orderMap = useMemo(() => {
    const map = new Map<string, OrderRecord>();
    for (const ord of Array.isArray(orders) ? orders : []) {
      if (ord?.id) {
        map.set(ord.id, ord);
      }
    }
    return map;
  }, [orders]);

  const derivedEntries = useMemo<AuditLogEntry[]>(() => {
    const primaryLogs = [...externalLogs, ...persistedLogs];
    const recordedOrderIds = new Set(
      primaryLogs
        .filter((item) => item.module === 'ORDER')
        .map((item) => item.referenceId)
    );
    const recordedExpenseIds = new Set(
      primaryLogs
        .filter((item) => item.module === 'KAS_KELUAR')
        .map((item) => item.referenceId)
    );
    const recordedDebtIds = new Set(
      primaryLogs
        .filter((item) => item.module === 'HUTANG_PIUTANG')
        .map((item) => item.referenceId)
    );

    const fallbackList: AuditLogEntry[] = [];

    for (const ord of Array.isArray(orders) ? orders : []) {
      if (recordedOrderIds.has(ord.id)) continue;

      const extOrder = ord as OrderRecord & {
        isDraft?: boolean;
        fulfillment?: { type?: string };
      };
      const status = normalizeAuditOrderStatus(ord.status, extOrder.isDraft);
      const actor = resolveActorName(ord, operatorName);
      const itemCount = Array.isArray(ord.items) ? ord.items.length : 0;
      const fulfillment = extOrder.fulfillment?.type ?? 'PICKUP';
      const ts =
        resolveOptionalDateString(ord, 'createdAt') ||
        resolveOptionalDateString(ord, 'updatedAt') ||
        new Date().toISOString();

      fallbackList.push({
        id: `AUD-SNAP-ORD-${ord.id}`,
        module: 'ORDER',
        action: 'ORDER_CREATED',
        referenceId: ord.id,
        title: `${ord.id} • ${ord.customerName || 'Konsumen Umum'}`,
        detail: `Dibuat oleh ${actor} • ${itemCount} item • ${fulfillment}`,
        amount: Number(ord.totalSellPrice) || 0,
        statusTag: status,
        actorName: actor,
        timestamp: ts,
      });
    }

    for (const exp of Array.isArray(cashExpenses) ? cashExpenses : []) {
      if (recordedExpenseIds.has(exp.id)) continue;

      const actor = resolveActorName(exp, operatorName);
      const ts =
        resolveOptionalDateString(exp, 'createdAt') ||
        (exp.expenseDate
          ? `${exp.expenseDate}T00:00:00.000Z`
          : new Date().toISOString());

      fallbackList.push({
        id: `AUD-SNAP-EXP-${exp.id}`,
        module: 'KAS_KELUAR',
        action: 'EXPENSE_CREATED',
        referenceId: exp.id,
        title: `${exp.category} • ${exp.description}`,
        detail: `Dibuat oleh ${actor} • Tanggal ${exp.expenseDate || '-'}`,
        amount: Number(exp.amount) || 0,
        statusTag: exp.category,
        actorName: actor,
        timestamp: ts,
      });
    }

    for (const item of Array.isArray(debtsReceivables)
      ? debtsReceivables
      : []) {
      const refId = item.referenceOrderId || item.id;
      if (recordedDebtIds.has(refId) || recordedDebtIds.has(item.id)) continue;

      const actor = resolveActorName(item, operatorName);
      const ts =
        resolveOptionalDateString(item, 'createdAt') ||
        new Date().toISOString();
      const remaining = Number(item.remainingAmount) || 0;

      fallbackList.push({
        id: `AUD-SNAP-DEBT-${item.id}`,
        module: 'HUTANG_PIUTANG',
        action: 'DEBT_CREATED',
        referenceId: refId,
        title: `${item.type} • ${item.partyName}`,
        detail: `Dicatat oleh ${actor} • ${
          item.description || '-'
        } • Sisa: ${formatRupiah(remaining)}`,
        amount: Number(item.totalAmount) || 0,
        statusTag: item.status || (remaining === 0 ? 'LUNAS' : 'BELUM_LUNAS'),
        actorName: actor,
        timestamp: ts,
      });
    }

    const merged = [...primaryLogs, ...fallbackList];
    const dedupedById = new Map<string, AuditLogEntry>();
    for (const entry of merged) {
      if (!dedupedById.has(entry.id)) {
        dedupedById.set(entry.id, entry);
      }
    }

    return Array.from(dedupedById.values())
      .sort((a, b) => {
        const timeA = Date.parse(a.timestamp) || 0;
        const timeB = Date.parse(b.timestamp) || 0;
        return timeB - timeA;
      })
      .slice(0, maxItems);
  }, [
    orders,
    cashExpenses,
    debtsReceivables,
    externalLogs,
    persistedLogs,
    operatorName,
    maxItems,
  ]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return derivedEntries.filter((entry) => {
      if (moduleFilter !== 'ALL' && entry.module !== moduleFilter) {
        return false;
      }
      if (moduleFilter === 'ORDER' && orderStatusFilter !== 'ALL') {
        const normalized = normalizeAuditOrderStatus(entry.statusTag);
        if (normalized !== orderStatusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        entry.referenceId,
        entry.title,
        entry.detail,
        entry.actorName,
        entry.action,
        ACTION_LABEL_MAP[entry.action] ?? '',
        entry.statusTag ?? '',
        entry.module,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [derivedEntries, moduleFilter, orderStatusFilter, searchQuery]);

  const moduleCounts = useMemo(() => {
    return {
      ALL: derivedEntries.length,
      ORDER: derivedEntries.filter((e) => e.module === 'ORDER').length,
      KAS_KELUAR: derivedEntries.filter((e) => e.module === 'KAS_KELUAR')
        .length,
      HUTANG_PIUTANG: derivedEntries.filter(
        (e) => e.module === 'HUTANG_PIUTANG'
      ).length,
    };
  }, [derivedEntries]);

  const handleSelectEntry = useCallback(
    (entry: AuditLogEntry) => {
      if (entry.module !== 'ORDER' || !onSelectOrder) return;
      const found =
        orderMap.get(entry.referenceId) ??
        (entry.referenceId.startsWith('PIU-ORD-')
          ? orderMap.get(entry.referenceId.replace(/^PIU-ORD-/, ''))
          : undefined);
      if (found) {
        onSelectOrder(found);
      }
    },
    [orderMap, onSelectOrder]
  );

  const moduleTabs: { key: AuditModuleFilter; label: string; count: number }[] =
    [
      { key: 'ALL', label: 'ALL', count: moduleCounts.ALL },
      { key: 'ORDER', label: 'ORDER', count: moduleCounts.ORDER },
      {
        key: 'KAS_KELUAR',
        label: 'KAS KELUAR',
        count: moduleCounts.KAS_KELUAR,
      },
      {
        key: 'HUTANG_PIUTANG',
        label: 'HUTANG / PIUTANG',
        count: moduleCounts.HUTANG_PIUTANG,
      },
    ];

  return (
    <div className="w-full flex flex-col gap-3 pb-6">
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PALETTE.navy }}
          >
            Audit Log Aktivitas
          </h2>
          <span
            className="text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              color: PALETTE.pinkDark,
            }}
          >
            {filteredLogs.length} aktivitas
          </span>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: PALETTE.navyMuted }}>
          Rekam jejak pembuat order, ubah status order, hapus order, serta kas
          keluar &amp; hutang/piutang.
        </p>

        <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
          {moduleTabs.map((tab) => {
            const active = moduleFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setModuleFilter(tab.key);
                  if (tab.key !== 'ORDER') {
                    setOrderStatusFilter('ALL');
                  }
                }}
                className="px-3.5 py-2 rounded-full text-xs font-extrabold shrink-0 cursor-pointer transition"
                style={{
                  backgroundColor: active ? PALETTE.pink : PALETTE.navySoft,
                  color: active ? PALETTE.white : PALETTE.navy,
                }}
              >
                {tab.label} ({tab.count})
              </button>
            );
          })}
        </div>

        {moduleFilter === 'ORDER' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(['ALL', ...ALLOWED_ORDER_STATUSES] as const).map((st) => {
              const active = orderStatusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className="px-3 py-1.5 rounded-full text-[11px] font-extrabold border shrink-0 cursor-pointer transition"
                  style={{
                    backgroundColor: active ? PALETTE.navy : PALETTE.canvas,
                    borderColor: active ? PALETTE.navy : PALETTE.border,
                    color: active ? PALETTE.white : PALETTE.navy,
                  }}
                >
                  {st}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-1.5 pt-1">
          <label
            htmlFor="kaoslab-audit-search"
            className="text-xs font-bold"
            style={{ color: PALETTE.navy }}
          >
            Cari Akun / Aksi / ID Order
          </label>
          <input
            id="kaoslab-audit-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama akun, hapus order, ubah status, ID order..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
        </div>

        <div className="mt-2 flex flex-col gap-2">
          {filteredLogs.length === 0 ? (
            <p className="text-xs" style={{ color: PALETTE.navyMuted }}>
              Belum ada catatan audit yang cocok dengan filter saat ini.
            </p>
          ) : (
            filteredLogs.map((entry) => {
              const isDeleted =
                entry.action === 'ORDER_DELETED' ||
                entry.action === 'EXPENSE_DELETED' ||
                (entry.module === 'ORDER' &&
                  normalizeAuditOrderStatus(entry.statusTag) === 'CANCEL');
              const isStatusChanged = entry.action === 'ORDER_STATUS_CHANGED';
              const isSettled =
                entry.action === 'DEBT_SETTLED' ||
                (entry.module === 'HUTANG_PIUTANG' &&
                  String(entry.statusTag ?? '').toUpperCase() === 'LUNAS');

              const actionLabel =
                ACTION_LABEL_MAP[entry.action] || entry.action;

              const isClickableOrder =
                entry.module === 'ORDER' && Boolean(onSelectOrder);

              return (
                <div
                  key={entry.id}
                  onClick={() => handleSelectEntry(entry)}
                  className={`rounded-2xl p-3.5 border flex flex-col gap-1 transition ${
                    isClickableOrder ? 'cursor-pointer hover:shadow-sm' : ''
                  }`}
                  style={{
                    backgroundColor: PALETTE.canvas,
                    borderColor: PALETTE.border,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className="text-[11px] font-extrabold px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: isDeleted
                            ? PALETTE.dangerSoft
                            : isStatusChanged
                              ? PALETTE.warningSoft
                              : isSettled
                                ? PALETTE.successSoft
                                : PALETTE.navySoft,
                          color: isDeleted
                            ? PALETTE.dangerText
                            : isStatusChanged
                              ? PALETTE.warningText
                              : isSettled
                                ? PALETTE.successText
                                : PALETTE.navy,
                        }}
                      >
                        {actionLabel}
                      </span>

                      {entry.statusTag && (
                        <span
                          className="text-[11px] font-extrabold px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: PALETTE.pinkSoft,
                            color: PALETTE.pinkDark,
                          }}
                        >
                          {entry.statusTag}
                        </span>
                      )}
                    </div>

                    <span
                      className="text-xs font-extrabold shrink-0"
                      style={{ color: PALETTE.navy }}
                    >
                      {formatRupiah(entry.amount)}
                    </span>
                  </div>

                  <div
                    className="text-xs sm:text-sm font-extrabold mt-0.5 truncate"
                    style={{ color: PALETTE.navy }}
                  >
                    {entry.title}
                  </div>

                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: PALETTE.navyMuted }}
                  >
                    {entry.detail}
                  </p>

                  <div
                    className="text-xs font-bold mt-0.5"
                    style={{ color: PALETTE.navy }}
                  >
                    Pelaku: {entry.actorName} •{' '}
                    <span
                      className="font-normal"
                      style={{ color: PALETTE.navyMuted }}
                    >
                      {formatTimestampId(entry.timestamp)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
