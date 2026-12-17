import type { KaosLabUserAccount } from './src/authStaff';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  DtfPriceItem,
  OrderItem,
  OrderRecord,
  PriceChangeLog,
  PricingConfig,
  Product,
  StockItem,
  Vendor,
} from './types';

export interface LanSyncPersistedSettings {
  enabled: boolean;
  serverUrl: string;
  anonKey?: string;
  roomId?: string;
}

export interface KaosLabBackupPayload {
  version: number;
  exportedAt: string;
  pricingConfig: PricingConfig | null;
  products: Product[] | null;
  dtfPrices: DtfPriceItem[] | null;
  vendors: Vendor[] | null;
  orders: OrderRecord[] | null;
  cashExpenses: CashExpenseRecord[] | null;
  debtsReceivables: DebtReceivableRecord[] | null;
  stocks: StockItem[] | null;
  priceLogs: PriceChangeLog[] | null;
  userAccounts: KaosLabUserAccount[] | null;
  lanSettings: LanSyncPersistedSettings | null;
}

// ==========================================
// 1. STORAGE KEYS & ADAPTER INTERFACE
// ==========================================

export const STORAGE_KEYS = {
  PRICING_CONFIG: '@kaoslab/pricing_config_v1',
  PRODUCTS: '@kaoslab/products_v1',
  DTF_PRICES: '@kaoslab/dtf_prices_v1',
  VENDORS: '@kaoslab/vendors_v1',
  ORDERS: '@kaoslab/orders_v1',
  CASH_EXPENSES: '@kaoslab/cash_expenses_v1',
  DEBTS_RECEIVABLES: '@kaoslab/debts_receivables_v1',
  STOCKS: '@kaoslab/stocks_v1',
  PRICE_LOGS: '@kaoslab/price_logs_v1',
  USER_ACCOUNTS: '@kaoslab/user_accounts_v1',
  LAN_SETTINGS: '@kaoslab/lan_settings_v1',
} as const;

export const LAN_ROOM_DATA_KEYS = [
  STORAGE_KEYS.PRICING_CONFIG,
  STORAGE_KEYS.PRODUCTS,
  STORAGE_KEYS.DTF_PRICES,
  STORAGE_KEYS.VENDORS,
  STORAGE_KEYS.ORDERS,
  STORAGE_KEYS.CASH_EXPENSES,
  STORAGE_KEYS.DEBTS_RECEIVABLES,
  STORAGE_KEYS.STOCKS,
  STORAGE_KEYS.PRICE_LOGS,
  STORAGE_KEYS.USER_ACCOUNTS,
] as const;

export interface KeyValueStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys?(): Promise<readonly string[]>;
}

const memoryStore = new Map<string, string>();

const fallbackMemoryAdapter: KeyValueStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    return memoryStore.has(key) ? (memoryStore.get(key) ?? null) : null;
  },
  async setItem(key: string, value: string): Promise<void> {
    memoryStore.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    memoryStore.delete(key);
  },
  async getAllKeys(): Promise<readonly string[]> {
    return Array.from(memoryStore.keys());
  },
};

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const probeKey = '__kaoslab_ls_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createBrowserLocalStorageAdapter(): KeyValueStorageAdapter {
  return {
    async getItem(key: string): Promise<string | null> {
      const ls = getSafeLocalStorage();
      if (!ls) return fallbackMemoryAdapter.getItem(key);
      return ls.getItem(key);
    },
    async setItem(key: string, value: string): Promise<void> {
      const ls = getSafeLocalStorage();
      if (!ls) {
        await fallbackMemoryAdapter.setItem(key, value);
        return;
      }
      ls.setItem(key, value);
    },
    async removeItem(key: string): Promise<void> {
      const ls = getSafeLocalStorage();
      if (!ls) {
        await fallbackMemoryAdapter.removeItem(key);
        return;
      }
      ls.removeItem(key);
    },
    async getAllKeys(): Promise<readonly string[]> {
      const ls = getSafeLocalStorage();
      if (!ls) return fallbackMemoryAdapter.getAllKeys!();
      const keys: string[] = [];
      for (let i = 0; i < ls.length; i += 1) {
        const k = ls.key(i);
        if (k) keys.push(k);
      }
      return keys;
    },
  };
}

let activeAdapter: KeyValueStorageAdapter = createBrowserLocalStorageAdapter();

export function setStorageAdapter(adapter: KeyValueStorageAdapter): void {
  activeAdapter = adapter;
}

export function getStorageAdapter(): KeyValueStorageAdapter {
  return activeAdapter;
}

export function initBrowserStorage(): KeyValueStorageAdapter {
  const adapter = createBrowserLocalStorageAdapter();
  setStorageAdapter(adapter);
  return adapter;
}

// ==========================================
// 2. GENERIC JSON HELPERS
// ==========================================

function createUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await activeAdapter.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) {
      return fallback;
    }
    if (
      fallback !== null &&
      typeof fallback === 'object' &&
      !Array.isArray(fallback) &&
      (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    ) {
      return fallback;
    }
    return parsed as T;
  } catch (error) {
    console.warn(`[KaosLab Storage] Gagal membaca key "${key}":`, error);
    return fallback;
  }
}

export async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    const serialized = JSON.stringify(value);
    await activeAdapter.setItem(key, serialized);
  } catch (error) {
    console.error(`[KaosLab Storage] Gagal menyimpan key "${key}":`, error);
    throw error;
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await activeAdapter.removeItem(key);
  } catch (error) {
    console.error(`[KaosLab Storage] Gagal menghapus key "${key}":`, error);
    throw error;
  }
}

// ==========================================
// 3. STOCK RESTORE & ORDER MUTATION HELPERS
// ==========================================

export function restoreStockForItems(
  items: OrderItem[],
  stocks: StockItem[],
  nowIso: string = new Date().toISOString()
): StockItem[] {
  let nextStocks = [...stocks];

  for (const item of items) {
    const qtyToRestore = Math.max(0, Number(item.qty) || 0);
    if (qtyToRestore <= 0) continue;

    const normalizedColor = (item.color || '').trim().toLowerCase();
    const idx = nextStocks.findIndex(
      (s) =>
        s.productId === item.productId &&
        (s.color || '').trim().toLowerCase() === normalizedColor &&
        s.size === item.size
    );

    if (idx >= 0) {
      const current = nextStocks[idx];
      nextStocks[idx] = {
        ...current,
        quantity: (Number(current.quantity) || 0) + qtyToRestore,
        updatedAt: nowIso,
      };
    } else {
      nextStocks = [
        {
          id: createUniqueId('STK'),
          productId: item.productId,
          productName: item.productName,
          fabric: item.fabric,
          gramasi: item.gramasi,
          sleeve: item.sleeve,
          customSleeveName: item.customSleeveName,
          color: item.color,
          size: item.size,
          quantity: qtyToRestore,
          updatedAt: nowIso,
        },
        ...nextStocks,
      ];
    }
  }

  return nextStocks;
}

async function mutateOrderWithStockRestore(
  orderId: string,
  transformOrders: (orders: OrderRecord[], nowIso: string) => OrderRecord[]
): Promise<{ orders: OrderRecord[]; stocks: StockItem[]; restored: boolean }> {
  const nowIso = new Date().toISOString();
  const currentOrders = (await loadOrders()) ?? [];
  const currentStocks = (await loadStocks()) ?? [];
  const target = currentOrders.find((o) => o.id === orderId);

  if (!target) {
    return { orders: currentOrders, stocks: currentStocks, restored: false };
  }

  const shouldRestore = Boolean(target.stockDeducted);
  const nextStocks = shouldRestore
    ? restoreStockForItems(target.items ?? [], currentStocks, nowIso)
    : currentStocks;

  const nextOrders = transformOrders(currentOrders, nowIso);

  await saveOrders(nextOrders);
  if (shouldRestore) {
    await saveStocks(nextStocks);
  }

  return { orders: nextOrders, stocks: nextStocks, restored: shouldRestore };
}

// ==========================================
// 4. DOMAIN STORAGE FUNCTIONS — KAOSLAB
// ==========================================

export interface KaosLabPersistedState {
  pricingConfig: PricingConfig | null;
  products: Product[] | null;
  dtfPrices: DtfPriceItem[] | null;
  vendors: Vendor[] | null;
  orders: OrderRecord[] | null;
  cashExpenses: CashExpenseRecord[] | null;
  debtsReceivables: DebtReceivableRecord[] | null;
  stocks: StockItem[] | null;
  priceLogs: PriceChangeLog[] | null;
  userAccounts: KaosLabUserAccount[] | null;
  lanSettings: LanSyncPersistedSettings | null;
}

// --- Pricing Config ---
export async function loadPricingConfig(): Promise<PricingConfig | null> {
  return readJson<PricingConfig | null>(STORAGE_KEYS.PRICING_CONFIG, null);
}

export async function savePricingConfig(config: PricingConfig): Promise<void> {
  return writeJson<PricingConfig>(STORAGE_KEYS.PRICING_CONFIG, config);
}

// --- Products ---
export async function loadProducts(): Promise<Product[] | null> {
  return readJson<Product[] | null>(STORAGE_KEYS.PRODUCTS, null);
}

export async function saveProducts(products: Product[]): Promise<void> {
  return writeJson<Product[]>(STORAGE_KEYS.PRODUCTS, products);
}

// --- DTF Prices ---
export async function loadDtfPrices(): Promise<DtfPriceItem[] | null> {
  return readJson<DtfPriceItem[] | null>(STORAGE_KEYS.DTF_PRICES, null);
}

export async function saveDtfPrices(items: DtfPriceItem[]): Promise<void> {
  return writeJson<DtfPriceItem[]>(STORAGE_KEYS.DTF_PRICES, items);
}

// --- Vendors ---
export async function loadVendors(): Promise<Vendor[] | null> {
  return readJson<Vendor[] | null>(STORAGE_KEYS.VENDORS, null);
}

export async function saveVendors(vendors: Vendor[]): Promise<void> {
  return writeJson<Vendor[]>(STORAGE_KEYS.VENDORS, vendors);
}

// --- Orders ---
export async function loadOrders(): Promise<OrderRecord[] | null> {
  return readJson<OrderRecord[] | null>(STORAGE_KEYS.ORDERS, null);
}

export async function saveOrders(orders: OrderRecord[]): Promise<void> {
  return writeJson<OrderRecord[]>(STORAGE_KEYS.ORDERS, orders);
}

export async function upsertOrder(order: OrderRecord): Promise<OrderRecord[]> {
  const current = (await loadOrders()) ?? [];
  const idx = current.findIndex((item) => item.id === order.id);
  const next =
    idx >= 0
      ? current.map((item, i) => (i === idx ? order : item))
      : [order, ...current];
  await saveOrders(next);
  return next;
}

export async function cancelOrderWithStockRestore(
  orderId: string
): Promise<{ orders: OrderRecord[]; stocks: StockItem[]; restored: boolean }> {
  return mutateOrderWithStockRestore(orderId, (currentOrders, nowIso) =>
    currentOrders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: 'CANCELLED' as OrderRecord['status'],
            stockDeducted: false,
            cancelledAt: nowIso,
            updatedAt: nowIso,
          }
        : o
    )
  );
}

export async function deleteOrderWithStockRestore(
  orderId: string
): Promise<{ orders: OrderRecord[]; stocks: StockItem[]; restored: boolean }> {
  return mutateOrderWithStockRestore(orderId, (currentOrders) =>
    currentOrders.filter((o) => o.id !== orderId)
  );
}

// --- Finance (Cash Expenses & Debts/Receivables) ---
export async function loadCashExpenses(): Promise<CashExpenseRecord[] | null> {
  return readJson<CashExpenseRecord[] | null>(STORAGE_KEYS.CASH_EXPENSES, null);
}

export async function saveCashExpenses(
  expenses: CashExpenseRecord[]
): Promise<void> {
  return writeJson<CashExpenseRecord[]>(STORAGE_KEYS.CASH_EXPENSES, expenses);
}

export async function loadDebtsReceivables(): Promise<
  DebtReceivableRecord[] | null
> {
  return readJson<DebtReceivableRecord[] | null>(
    STORAGE_KEYS.DEBTS_RECEIVABLES,
    null
  );
}

export async function saveDebtsReceivables(
  items: DebtReceivableRecord[]
): Promise<void> {
  return writeJson<DebtReceivableRecord[]>(
    STORAGE_KEYS.DEBTS_RECEIVABLES,
    items
  );
}

// --- Stocks ---
export async function loadStocks(): Promise<StockItem[] | null> {
  return readJson<StockItem[] | null>(STORAGE_KEYS.STOCKS, null);
}

export async function saveStocks(stocks: StockItem[]): Promise<void> {
  return writeJson<StockItem[]>(STORAGE_KEYS.STOCKS, stocks);
}

// --- Price Change Logs ---
export async function loadPriceLogs(): Promise<PriceChangeLog[] | null> {
  return readJson<PriceChangeLog[] | null>(STORAGE_KEYS.PRICE_LOGS, null);
}

export async function savePriceLogs(logs: PriceChangeLog[]): Promise<void> {
  return writeJson<PriceChangeLog[]>(STORAGE_KEYS.PRICE_LOGS, logs);
}

export async function appendPriceLog(
  log: PriceChangeLog
): Promise<PriceChangeLog[]> {
  const current = (await loadPriceLogs()) ?? [];
  const next = [log, ...current];
  await savePriceLogs(next);
  return next;
}

// --- User Accounts (OWNER & STAFF) ---
export async function loadUserAccounts(): Promise<KaosLabUserAccount[] | null> {
  return readJson<KaosLabUserAccount[] | null>(STORAGE_KEYS.USER_ACCOUNTS, null);
}

export async function saveUserAccounts(
  accounts: KaosLabUserAccount[]
): Promise<void> {
  return writeJson<KaosLabUserAccount[]>(STORAGE_KEYS.USER_ACCOUNTS, accounts);
}

// --- Cloud / Sync Settings ---
export async function loadLanSyncSettings(): Promise<LanSyncPersistedSettings | null> {
  return readJson<LanSyncPersistedSettings | null>(
    STORAGE_KEYS.LAN_SETTINGS,
    null
  );
}

export async function saveLanSyncSettings(
  settings: LanSyncPersistedSettings
): Promise<void> {
  return writeJson<LanSyncPersistedSettings>(
    STORAGE_KEYS.LAN_SETTINGS,
    settings
  );
}

// --- Bulk Load / Backup / Restore / Reset ---
export async function loadAllKaosLabData(): Promise<KaosLabPersistedState> {
  const [
    pricingConfig,
    products,
    dtfPrices,
    vendors,
    orders,
    cashExpenses,
    debtsReceivables,
    stocks,
    priceLogs,
    userAccounts,
    lanSettings,
  ] = await Promise.all([
    loadPricingConfig(),
    loadProducts(),
    loadDtfPrices(),
    loadVendors(),
    loadOrders(),
    loadCashExpenses(),
    loadDebtsReceivables(),
    loadStocks(),
    loadPriceLogs(),
    loadUserAccounts(),
    loadLanSyncSettings(),
  ]);

  return {
    pricingConfig,
    products,
    dtfPrices,
    vendors,
    orders,
    cashExpenses,
    debtsReceivables,
    stocks,
    priceLogs,
    userAccounts,
    lanSettings,
  };
}

export async function exportKaosLabBackup(): Promise<KaosLabBackupPayload> {
  const state = await loadAllKaosLabData();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...state,
  };
}

export async function importKaosLabBackup(
  payload: Partial<KaosLabBackupPayload>
): Promise<void> {
  const tasks: Promise<void>[] = [];
  if (payload.pricingConfig) tasks.push(savePricingConfig(payload.pricingConfig));
  if (Array.isArray(payload.products)) tasks.push(saveProducts(payload.products));
  if (Array.isArray(payload.dtfPrices)) tasks.push(saveDtfPrices(payload.dtfPrices));
  if (Array.isArray(payload.vendors)) tasks.push(saveVendors(payload.vendors));
  if (Array.isArray(payload.orders)) tasks.push(saveOrders(payload.orders));
  if (Array.isArray(payload.cashExpenses)) tasks.push(saveCashExpenses(payload.cashExpenses));
  if (Array.isArray(payload.debtsReceivables)) tasks.push(saveDebtsReceivables(payload.debtsReceivables));
  if (Array.isArray(payload.stocks)) tasks.push(saveStocks(payload.stocks));
  if (Array.isArray(payload.priceLogs)) tasks.push(savePriceLogs(payload.priceLogs));
  if (Array.isArray(payload.userAccounts)) tasks.push(saveUserAccounts(payload.userAccounts));
  if (payload.lanSettings) tasks.push(saveLanSyncSettings(payload.lanSettings));
  await Promise.all(tasks);
}

/**
 * Dipertahankan untuk kompatibilitas, namun tidak menghapus data lokal offline-first
 * agar order dan data kas tidak hilang ketika koneksi internet sedang terputus.
 */
export async function clearLanRoomData(): Promise<void> {
  return;
}

export async function clearAllKaosLabData(): Promise<void> {
  await Promise.all(Object.values(STORAGE_KEYS).map((key) => removeKey(key)));
}
