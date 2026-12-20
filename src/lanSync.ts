import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  DtfPriceItem,
  OrderRecord,
  PriceChangeLog,
  PricingConfig,
  Product,
  StockItem,
  Vendor,
} from '../types';

const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : {};

export const SUPABASE_PROJECT_URL =
  env.VITE_SUPABASE_URL?.trim() || 'https://mfxtizboeobniczwxahw.supabase.co';

export const SUPABASE_ANON_KEY =
  env.VITE_SUPABASE_ANON_KEY?.trim() ||
  'sb_publishable_ULWFr85B1-UtrStIql9A2Q_57Ob-5SS';

const DEFAULT_ROOM_ID = env.VITE_KAOSLAB_ROOM_ID?.trim() || 'kaoslab-wifi';
const DEFAULT_POLL_INTERVAL_MS = 5000;
const REQUEST_TIMEOUT_MS = 7000;
const MAX_PENDING_QUEUE_SIZE = 150;

export type LanConnectionStatus =
  | 'CONNECTED'
  | 'CONNECTING'
  | 'OFFLINE'
  | 'ERROR';

export interface LanStaffAccount {
  id: string;
  name: string;
  username?: string;
  role: 'OWNER' | 'STAFF';
  pin: string;
  isActive: boolean;
  canManageStock?: boolean;
  canUpdateOrderStatus?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KaosLabLanSnapshot {
  roomId?: string;
  orders?: OrderRecord[];
  deletedOrderIds?: string[];
  staffAccounts?: LanStaffAccount[];
  deletedAccountIds?: string[];
  cashExpenses?: CashExpenseRecord[];
  debtsReceivables?: DebtReceivableRecord[];
  products?: Product[];
  dtfPrices?: DtfPriceItem[];
  vendors?: Vendor[];
  pricingConfig?: PricingConfig | null;
  stocks?: StockItem[];
  priceLogs?: PriceChangeLog[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface KaosLabLanSyncConfig {
  enabled: boolean;
  serverUrl: string;
  roomId: string;
  deviceId: string;
  operatorName: string;
  pollIntervalMs?: number;
}

export interface KaosLabLanSyncCallbacks {
  onSnapshotReceived?: (snapshot: KaosLabLanSnapshot) => void;
  onStaffSyncedRemote?: (
    staffAccounts: LanStaffAccount[],
    actor?: string
  ) => void;
  onOrderCreatedRemote?: (order: OrderRecord, actor?: string) => void;
  onOrderUpdatedRemote?: (order: OrderRecord, actor?: string) => void;
  onOrderDeletedRemote?: (orderId: string, actor?: string) => void;
  onFinanceSyncedRemote?: (
    payload: {
      cashExpenses?: CashExpenseRecord[];
      debtsReceivables?: DebtReceivableRecord[];
    },
    actor?: string
  ) => void;
  onConnectionChange?: (status: LanConnectionStatus, detail?: string) => void;
}

type PendingSyncTask =
  | { kind: 'ORDER_UPSERT'; order: OrderRecord; isDeleted: boolean }
  | { kind: 'ORDER_DELETE'; orderId: string }
  | {
      kind: 'ROOM_PATCH';
      patchFields: Record<string, unknown>;
      updatedBy?: string;
      updatedAt?: string;
    };

function toTimestamp(iso?: string): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function mergeByLatest<
  T extends { id?: string; updatedAt?: string; createdAt?: string },
>(currentList: T[], incomingList: T[]): T[] {
  const map = new Map<string, T>();

  for (const item of currentList) {
    if (item?.id) {
      map.set(item.id, item);
    }
  }

  for (const inc of incomingList) {
    if (!inc?.id) continue;
    const existing = map.get(inc.id);
    if (!existing) {
      map.set(inc.id, inc);
      continue;
    }
    const incTime = toTimestamp(inc.updatedAt || inc.createdAt);
    const curTime = toTimestamp(existing.updatedAt || existing.createdAt);
    if (incTime > curTime) {
      map.set(inc.id, { ...existing, ...inc });
    }
  }

  return Array.from(map.values());
}

export function mergeOrdersByLatest(
  currentOrders: OrderRecord[],
  incomingOrders: OrderRecord[]
): OrderRecord[] {
  return mergeByLatest(currentOrders, incomingOrders).sort(
    (a, b) =>
      toTimestamp(b.updatedAt || b.createdAt) -
      toTimestamp(a.updatedAt || a.createdAt)
  );
}

export function mergeStaffAccountsByLatest(
  currentAccounts: LanStaffAccount[],
  incomingAccounts: LanStaffAccount[]
): LanStaffAccount[] {
  return mergeByLatest(currentAccounts, incomingAccounts);
}

export function mergeCashExpensesByLatest(
  currentExpenses: CashExpenseRecord[],
  incomingExpenses: CashExpenseRecord[]
): CashExpenseRecord[] {
  return mergeByLatest(currentExpenses, incomingExpenses).sort(
    (a, b) =>
      toTimestamp(b.updatedAt || b.createdAt) -
      toTimestamp(a.updatedAt || a.createdAt)
  );
}

export function mergeDebtsReceivablesByLatest(
  currentItems: DebtReceivableRecord[],
  incomingItems: DebtReceivableRecord[]
): DebtReceivableRecord[] {
  return mergeByLatest(currentItems, incomingItems).sort(
    (a, b) =>
      toTimestamp(b.updatedAt || b.createdAt) -
      toTimestamp(a.updatedAt || a.createdAt)
  );
}

function resolveSupabaseUrl(serverUrl?: string): string {
  const trimmed = (serverUrl || '').trim().replace(/\/+$/, '');
  if (trimmed.startsWith('https://') && trimmed.includes('supabase.co')) {
    return trimmed;
  }
  return SUPABASE_PROJECT_URL;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Supabase HTTP ${res.status}`);
    }
    return res;
  } finally {
    window.clearTimeout(timer);
  }
}

export class KaosLabLanSyncClient {
  private config: KaosLabLanSyncConfig;
  private callbacks: KaosLabLanSyncCallbacks;
  private pollTimer: number | null = null;
  private isPolling = false;
  private isFlushingQueue = false;
  private disposed = false;
  private pendingQueue: PendingSyncTask[] = [];
  private lastRoomStateSig = '';
  private notifiedDeletedOrderIds = new Set<string>();

  constructor(
    config: KaosLabLanSyncConfig,
    callbacks: KaosLabLanSyncCallbacks = {}
  ) {
    this.config = {
      pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
      ...config,
    };
    this.callbacks = callbacks;
  }

  private getRoomId(): string {
    return (this.config.roomId || '').trim() || DEFAULT_ROOM_ID;
  }

  private getHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  private hasValidKey(): boolean {
    const key = SUPABASE_ANON_KEY.trim();
    return Boolean(
      key &&
        key !== 'TEMPEL_ANON_PUBLIC_KEY_DI_SINI' &&
        !key.includes('TEMPEL_')
    );
  }

  private enqueueTask(task: PendingSyncTask): void {
    this.pendingQueue.push(task);
    if (this.pendingQueue.length > MAX_PENDING_QUEUE_SIZE) {
      this.pendingQueue.shift();
    }
  }

  private async flushPendingQueue(): Promise<void> {
    if (
      this.disposed ||
      !this.config.enabled ||
      !this.hasValidKey() ||
      this.isFlushingQueue ||
      this.pendingQueue.length === 0
    ) {
      return;
    }

    this.isFlushingQueue = true;
    const batch = [...this.pendingQueue];
    this.pendingQueue = [];

    try {
      for (const task of batch) {
        if (task.kind === 'ORDER_UPSERT') {
          await this.sendOrderUpsert(task.order, task.isDeleted);
        } else if (task.kind === 'ORDER_DELETE') {
          await this.sendOrderDelete(task.orderId);
        } else if (task.kind === 'ROOM_PATCH') {
          await this.sendRoomPatch(
            task.patchFields,
            task.updatedBy,
            task.updatedAt
          );
        }
      }
    } catch {
      this.pendingQueue = [...batch, ...this.pendingQueue].slice(
        -MAX_PENDING_QUEUE_SIZE
      );
    } finally {
      this.isFlushingQueue = false;
    }
  }

  public updateConfig(next: Partial<KaosLabLanSyncConfig>): void {
    const prevEnabled = this.config.enabled;
    const prevPoll = this.config.pollIntervalMs;
    this.config = { ...this.config, ...next };

    if (!this.config.enabled) {
      this.disconnect();
      this.callbacks.onConnectionChange?.('OFFLINE', 'Cloud Sync dimatikan');
      return;
    }

    if (!this.disposed && !prevEnabled) {
      this.connect();
    } else if (!this.disposed) {
      void this.pullSnapshotHttp({ silentOnError: true });
      if (prevPoll !== this.config.pollIntervalMs) {
        this.startPolling();
      }
    }
  }

  public connect(): void {
    if (this.disposed) return;
    if (!this.config.enabled) {
      this.callbacks.onConnectionChange?.('OFFLINE', 'Cloud Sync tidak aktif');
      return;
    }
    if (!this.hasValidKey()) {
      this.callbacks.onConnectionChange?.(
        'ERROR',
        'Isi VITE_SUPABASE_ANON_KEY atau SUPABASE_ANON_KEY di lanSync.ts terlebih dahulu'
      );
      return;
    }

    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    this.callbacks.onConnectionChange?.(
      'CONNECTING',
      `Menghubungkan ke ${baseUrl}...`
    );

    void this.pullSnapshotHttp({ silentOnError: false });
    this.startPolling();
  }

  private startPolling(): void {
    this.stopPolling();
    const interval = Math.max(
      3000,
      this.config.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
    );
    this.pollTimer = window.setInterval(() => {
      if (this.disposed || !this.config.enabled || this.isPolling) return;
      void this.pullSnapshotHttp({ silentOnError: true });
    }, interval);
  }

  private stopPolling(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public disconnect(): void {
    this.stopPolling();
  }

  public dispose(): void {
    this.disposed = true;
    this.disconnect();
  }

  public async pullSnapshotHttp(options?: {
    silentOnError?: boolean;
  }): Promise<KaosLabLanSnapshot | null> {
    if (!this.config.enabled || this.isPolling) return null;
    if (!this.hasValidKey()) return null;

    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    const roomId = this.getRoomId();

    this.isPolling = true;
    try {
      const ordersUrl = `${baseUrl}/rest/v1/kaoslab_orders?room_id=eq.${encodeURIComponent(
        roomId
      )}&select=id,payload,is_deleted,updated_by,updated_at&order=updated_at.desc`;

      const stateUrl = `${baseUrl}/rest/v1/kaoslab_room_state?room_id=eq.${encodeURIComponent(
        roomId
      )}&select=*`;

      const [ordersRes, stateRes] = await Promise.all([
        fetchWithTimeout(
          ordersUrl,
          { method: 'GET', headers: this.getHeaders() },
          REQUEST_TIMEOUT_MS
        ),
        fetchWithTimeout(
          stateUrl,
          { method: 'GET', headers: this.getHeaders() },
          REQUEST_TIMEOUT_MS
        ),
      ]);

      const orderRows = (await ordersRes.json()) as Array<{
        id: string;
        payload: OrderRecord;
        is_deleted?: boolean;
        updated_by?: string;
        updated_at?: string;
      }>;

      const stateRows = (await stateRes.json()) as Array<{
        room_id: string;
        staff_accounts?: LanStaffAccount[];
        cash_expenses?: CashExpenseRecord[];
        debts_receivables?: DebtReceivableRecord[];
        products?: Product[];
        dtf_prices?: DtfPriceItem[];
        vendors?: Vendor[];
        pricing_config?: PricingConfig | null;
        stocks?: StockItem[];
        price_logs?: PriceChangeLog[];
        updated_by?: string;
        updated_at?: string;
      }>;

      const activeOrders: OrderRecord[] = [];
      const deletedOrderIds: string[] = [];
      let latestActor = '';

      for (const row of orderRows) {
        if (row.is_deleted) {
          if (row.id) {
            deletedOrderIds.push(row.id);
            if (!this.notifiedDeletedOrderIds.has(row.id)) {
              this.notifiedDeletedOrderIds.add(row.id);
              this.callbacks.onOrderDeletedRemote?.(row.id, row.updated_by);
            }
          }
          continue;
        }
        if (row.payload) {
          this.notifiedDeletedOrderIds.delete(row.id);
          activeOrders.push({
            ...row.payload,
            updatedAt:
              row.payload.updatedAt || row.updated_at || new Date().toISOString(),
          });
          if (!latestActor && row.updated_by) {
            latestActor = row.updated_by;
          }
        }
      }

      const roomState = stateRows[0];
      const actor = latestActor || roomState?.updated_by;
      const snapshot: KaosLabLanSnapshot = {
        roomId,
        orders: activeOrders,
        deletedOrderIds,
        staffAccounts: roomState?.staff_accounts ?? [],
        cashExpenses: roomState?.cash_expenses ?? [],
        debtsReceivables: roomState?.debts_receivables ?? [],
        products: roomState?.products ?? [],
        dtfPrices: roomState?.dtf_prices ?? [],
        vendors: roomState?.vendors ?? [],
        pricingConfig: roomState?.pricing_config ?? null,
        stocks: roomState?.stocks ?? [],
        priceLogs: roomState?.price_logs ?? [],
        updatedAt: roomState?.updated_at || new Date().toISOString(),
        updatedBy: actor,
      };

      if (!this.disposed) {
        this.callbacks.onConnectionChange?.(
          'CONNECTED',
          `Supabase Aktif (${activeOrders.length} order)`
        );
        this.callbacks.onSnapshotReceived?.(snapshot);

        const stateSig = JSON.stringify({
          staff: snapshot.staffAccounts,
          expenses: snapshot.cashExpenses,
          debts: snapshot.debtsReceivables,
        });
        if (stateSig !== this.lastRoomStateSig) {
          this.lastRoomStateSig = stateSig;
          if (snapshot.staffAccounts && snapshot.staffAccounts.length > 0) {
            this.callbacks.onStaffSyncedRemote?.(snapshot.staffAccounts, actor);
          }
          if (
            (snapshot.cashExpenses && snapshot.cashExpenses.length > 0) ||
            (snapshot.debtsReceivables && snapshot.debtsReceivables.length > 0)
          ) {
            this.callbacks.onFinanceSyncedRemote?.(
              {
                cashExpenses: snapshot.cashExpenses,
                debtsReceivables: snapshot.debtsReceivables,
              },
              actor
            );
          }
        }
      }

      await this.flushPendingQueue();
      return snapshot;
    } catch (err) {
      if (!this.disposed && !options?.silentOnError) {
        const msg =
          err instanceof Error ? err.message : 'Gagal terhubung ke Supabase';
        this.callbacks.onConnectionChange?.('OFFLINE', msg);
      }
      return null;
    } finally {
      this.isPolling = false;
    }
  }

  private async sendOrderUpsert(
    order: OrderRecord,
    isDeleted = false
  ): Promise<void> {
    if (!this.config.enabled || !this.hasValidKey() || !order?.id) return;
    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    const roomId = this.getRoomId();
    const nowIso = order.updatedAt || new Date().toISOString();
    const stampedOrder: OrderRecord = { ...order, updatedAt: nowIso };

    await fetchWithTimeout(
      `${baseUrl}/rest/v1/kaoslab_orders?on_conflict=id`,
      {
        method: 'POST',
        headers: this.getHeaders({
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          id: stampedOrder.id,
          room_id: roomId,
          customer_name: stampedOrder.customerName || 'Konsumen',
          status: stampedOrder.status || 'FIXED',
          is_deleted: isDeleted,
          payload: stampedOrder,
          updated_by: this.config.operatorName,
          updated_at: nowIso,
        }),
      },
      REQUEST_TIMEOUT_MS
    );
  }

  private async sendRoomPatch(
    patchFields: Record<string, unknown>,
    updatedBy?: string,
    updatedAt?: string
  ): Promise<void> {
    if (!this.config.enabled || !this.hasValidKey()) return;
    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    const roomId = this.getRoomId();
    const nowIso = updatedAt || new Date().toISOString();

    await fetchWithTimeout(
      `${baseUrl}/rest/v1/kaoslab_room_state?on_conflict=room_id`,
      {
        method: 'POST',
        headers: this.getHeaders({
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          room_id: roomId,
          ...patchFields,
          updated_by: updatedBy || this.config.operatorName,
          updated_at: nowIso,
        }),
      },
      REQUEST_TIMEOUT_MS
    );
  }

  private async sendOrderDelete(orderId: string): Promise<void> {
    if (!this.config.enabled || !this.hasValidKey() || !orderId) return;
    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    const roomId = this.getRoomId();
    const nowIso = new Date().toISOString();
    this.notifiedDeletedOrderIds.add(orderId);

    await fetchWithTimeout(
      `${baseUrl}/rest/v1/kaoslab_orders?on_conflict=id`,
      {
        method: 'POST',
        headers: this.getHeaders({
          Prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify({
          id: orderId,
          room_id: roomId,
          is_deleted: true,
          updated_by: this.config.operatorName,
          updated_at: nowIso,
        }),
      },
      REQUEST_TIMEOUT_MS
    );
  }

  public async publishFullSnapshot(snapshot: KaosLabLanSnapshot): Promise<void> {
    if (!this.config.enabled || !this.hasValidKey()) return;
    const baseUrl = resolveSupabaseUrl(this.config.serverUrl);
    const roomId = this.getRoomId();
    const nowIso = snapshot.updatedAt || new Date().toISOString();
    const actor = snapshot.updatedBy || this.config.operatorName;

    const roomFields: Record<string, unknown> = {};
    if (snapshot.staffAccounts !== undefined) {
      roomFields.staff_accounts = snapshot.staffAccounts;
    }
    if (snapshot.cashExpenses !== undefined) {
      roomFields.cash_expenses = snapshot.cashExpenses;
    }
    if (snapshot.debtsReceivables !== undefined) {
      roomFields.debts_receivables = snapshot.debtsReceivables;
    }
    if (snapshot.products !== undefined) {
      roomFields.products = snapshot.products;
    }
    if (snapshot.dtfPrices !== undefined) {
      roomFields.dtf_prices = snapshot.dtfPrices;
    }
    if (snapshot.vendors !== undefined) {
      roomFields.vendors = snapshot.vendors;
    }
    if (snapshot.pricingConfig !== undefined) {
      roomFields.pricing_config = snapshot.pricingConfig;
    }
    if (snapshot.stocks !== undefined) {
      roomFields.stocks = snapshot.stocks;
    }
    if (snapshot.priceLogs !== undefined) {
      roomFields.price_logs = snapshot.priceLogs;
    }

    try {
      const deletedSet = new Set(snapshot.deletedOrderIds ?? []);
      const activeOrders = (snapshot.orders ?? []).filter(
        (ord) => ord?.id && !deletedSet.has(ord.id)
      );

      if (activeOrders.length > 0) {
        const rows = activeOrders.map((ord) => ({
          id: ord.id,
          room_id: roomId,
          customer_name: ord.customerName || 'Konsumen',
          status: ord.status || 'FIXED',
          is_deleted: false,
          payload: { ...ord, updatedAt: ord.updatedAt || nowIso },
          updated_by: actor,
          updated_at: ord.updatedAt || nowIso,
        }));
        await fetchWithTimeout(
          `${baseUrl}/rest/v1/kaoslab_orders?on_conflict=id`,
          {
            method: 'POST',
            headers: this.getHeaders({
              Prefer: 'resolution=merge-duplicates,return=minimal',
            }),
            body: JSON.stringify(rows),
          },
          REQUEST_TIMEOUT_MS
        );
      }

      if (deletedSet.size > 0) {
        const deletedRows = Array.from(deletedSet).map((id) => ({
          id,
          room_id: roomId,
          is_deleted: true,
          updated_by: actor,
          updated_at: nowIso,
        }));
        await fetchWithTimeout(
          `${baseUrl}/rest/v1/kaoslab_orders?on_conflict=id`,
          {
            method: 'POST',
            headers: this.getHeaders({
              Prefer: 'resolution=merge-duplicates,return=minimal',
            }),
            body: JSON.stringify(deletedRows),
          },
          REQUEST_TIMEOUT_MS
        );
      }

      await this.sendRoomPatch(roomFields, actor, nowIso);
    } catch {
      if (Array.isArray(snapshot.orders)) {
        for (const ord of snapshot.orders) {
          this.enqueueTask({
            kind: 'ORDER_UPSERT',
            order: ord,
            isDeleted: false,
          });
        }
      }
      this.enqueueTask({
        kind: 'ROOM_PATCH',
        patchFields: roomFields,
        updatedBy: actor,
        updatedAt: nowIso,
      });
    }
  }

  public async publishStaffAccounts(
    staffAccounts: LanStaffAccount[]
  ): Promise<void> {
    const fields = { staff_accounts: staffAccounts };
    try {
      await this.sendRoomPatch(fields, this.config.operatorName);
    } catch {
      this.enqueueTask({
        kind: 'ROOM_PATCH',
        patchFields: fields,
        updatedBy: this.config.operatorName,
      });
    }
  }

  public async publishOrderCreated(order: OrderRecord): Promise<void> {
    this.notifiedDeletedOrderIds.delete(order.id);
    try {
      await this.sendOrderUpsert(order, false);
    } catch {
      this.enqueueTask({ kind: 'ORDER_UPSERT', order, isDeleted: false });
    }
  }

  public async publishOrderUpdated(order: OrderRecord): Promise<void> {
    this.notifiedDeletedOrderIds.delete(order.id);
    try {
      await this.sendOrderUpsert(order, false);
    } catch {
      this.enqueueTask({ kind: 'ORDER_UPSERT', order, isDeleted: false });
    }
  }

  public async publishOrderDeleted(orderId: string): Promise<void> {
    try {
      await this.sendOrderDelete(orderId);
    } catch {
      this.enqueueTask({ kind: 'ORDER_DELETE', orderId });
    }
  }

  public async publishFinanceState(payload: {
    cashExpenses?: CashExpenseRecord[];
    debtsReceivables?: DebtReceivableRecord[];
  }): Promise<void> {
    const fields: Record<string, unknown> = {};
    if (payload.cashExpenses !== undefined) {
      fields.cash_expenses = payload.cashExpenses;
    }
    if (payload.debtsReceivables !== undefined) {
      fields.debts_receivables = payload.debtsReceivables;
    }
    try {
      await this.sendRoomPatch(fields, this.config.operatorName);
    } catch {
      this.enqueueTask({
        kind: 'ROOM_PATCH',
        patchFields: fields,
        updatedBy: this.config.operatorName,
      });
    }
  }
}
