import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AuthScreen, { type AuthSession } from './screens/AuthScreen';
import HomePageScreen, { type StaffLoginRole } from './screens/HomePageScreen';
import OrderListScreen from './screens/OrderListScreen';
import ProgreesScreen, {
  type DtfProductionStageId,
} from './screens/ProgressScreen';
import SideBar, { type AdminSidebarSection } from './SideBar';
import FloatingDock from './FloatingDock';
import TopBar from './TopBar';
import CloudSyncCard from './CloudSyncCard';
import brandLogoImg from './assets/kaoslab.png';
import AuditLog, {
  appendAuditLogEntry,
  normalizeAuditOrderStatus,
} from './AuditLog';
import {
  DEFAULT_OWNER_ACCOUNTS,
  type KaosLabRole,
  type KaosLabUserAccount,
  saveKaosLabAccountsToStorage,
} from './authStaff';
import DashboardHome, {
  type DashboardTargetTab,
} from './screens/DashboardScreen';
import FinanceScreen from './screens/FinanceScreen';
import KaosLabAdminPanel from './kaoslab/KaosLabAdminPanel';
import KaosLabDtfVendorTab from './kaoslab/KaosLabDtfVendorTab';
import KaosLabStockTab from './kaoslab/KaosLabStockTab';
import {
  ALL_SIZES,
  DEFAULT_DTF_PRICES,
  DEFAULT_PRICING_CONFIG,
  DEFAULT_PRODUCTS,
  DEFAULT_VENDORS,
} from './kaoslab/KaoslabPricing';
import {
  KaosLabLanSyncClient,
  SUPABASE_PROJECT_URL,
  type KaosLabLanSnapshot,
  type LanConnectionStatus,
  type LanStaffAccount,
  mergeCashExpensesByLatest,
  mergeDebtsReceivablesByLatest,
  mergeOrdersByLatest,
  mergeStaffAccountsByLatest,
} from './lanSync';
import { OrderExportCard } from './OrderExportCard';
import OrderScreen, { type OrderScreenMode } from './screens/OrderScreen';
import StaffAccountManager from './screens/StaffAccountManager';
import {
  loadAllKaosLabData,
  saveCashExpenses,
  saveDebtsReceivables,
  saveLanSyncSettings,
  saveOrders,
  saveUserAccounts,
  setStorageAdapter,
} from '../storage';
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
} from '../types';

const WHATSAPP_KAOSLAB_NUMBER = '6282319273113';
const DEFAULT_LAN_SERVER_URL = SUPABASE_PROJECT_URL;
const DEFAULT_LAN_ROOM_ID = 'kaoslab-wifi';
const SPLASH_DURATION_MS = 1100;
const AUTH_SESSION_STORAGE_KEY = '@kaoslab:auth_session_v1';
const DELETED_ACCOUNTS_STORAGE_KEY = '@kaoslab:deleted_account_ids_v1';
const DELETED_ORDERS_STORAGE_KEY = '@kaoslab:deleted_order_ids_v1';
const DELETED_PRODUCTS_STORAGE_KEY = '@kaoslab:deleted_product_ids_v1';
const DELETED_PRODUCTS_ALT_KEY = 'kaoslab_deleted_product_ids_v1';
const STOCK_ENTRIES_STORAGE_KEY = 'kaoslab_stock_entries_v2';
const PRODUCTS_LOCAL_KEY = 'kaoslab_products_v1';
const PRICING_CONFIG_LOCAL_KEY = 'kaoslab_pricing_config_v1';
const DTF_PRICES_LOCAL_KEY = 'kaoslab_dtf_prices_v1';
const AUDIT_BRAND_NAME = 'KAOSLAB';

const PND_ACCENT = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  border: '#DCE3EE',
};

const webLocalStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(key)
        : null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Abaikan error kuota penyimpanan
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Abaikan error penghapusan
    }
  },
};

function readIdSetFromLocalStorage(key: string): Set<string> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(parsed.filter((x): x is string => typeof x === 'string'));
        }
      }
    }
  } catch {
    // Abaikan error baca storage
  }
  return new Set<string>();
}

function writeIdSetToLocalStorage(key: string, ids: Set<string>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(Array.from(ids)));
    }
  } catch {
    // Abaikan error tulis storage
  }
}

function readMergedDeletedProductIds(): Set<string> {
  const merged = new Set<string>();
  for (const id of readIdSetFromLocalStorage(DELETED_PRODUCTS_STORAGE_KEY)) {
    merged.add(id);
  }
  for (const id of readIdSetFromLocalStorage(DELETED_PRODUCTS_ALT_KEY)) {
    merged.add(id);
  }
  return merged;
}

function writeDeletedProductIdsEverywhere(ids: Set<string>): void {
  writeIdSetToLocalStorage(DELETED_PRODUCTS_STORAGE_KEY, ids);
  writeIdSetToLocalStorage(DELETED_PRODUCTS_ALT_KEY, ids);
}

function filterProductsByDeleted(
  items: Product[],
  deletedIds: Set<string>
): Product[] {
  if (!Array.isArray(items)) return [];
  if (deletedIds.size === 0) return items;
  return items.filter((p) => !deletedIds.has(p.id));
}

function readStocksFromLocalStorage(): StockItem[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STOCK_ENTRIES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed as StockItem[];
        }
      }
    }
  } catch {
    // Abaikan error baca stok lokal
  }
  return [];
}

function writeStocksToLocalStorage(items: StockItem[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        STOCK_ENTRIES_STORAGE_KEY,
        JSON.stringify(items)
      );
    }
  } catch {
    // Abaikan error simpan stok lokal
  }
}

function normalizeSurcharges(
  override?: Partial<PricingConfig['sizeSurcharges']>
): PricingConfig['sizeSurcharges'] {
  const res = {} as PricingConfig['sizeSurcharges'];
  for (const sz of ALL_SIZES) {
    const raw = override?.[sz] ?? DEFAULT_PRICING_CONFIG.sizeSurcharges[sz] ?? 0;
    const num = Number(raw);
    res[sz] = Number.isFinite(num) && num >= 0 ? num : 0;
  }
  return res;
}

function normalizePricingConfig(
  rawCfg?: Partial<PricingConfig> | null
): PricingConfig {
  if (!rawCfg || typeof rawCfg !== 'object') {
    return {
      ...DEFAULT_PRICING_CONFIG,
      sizeSurcharges: normalizeSurcharges(DEFAULT_PRICING_CONFIG.sizeSurcharges),
    };
  }
  const minQtyNum = Number(rawCfg.wholesaleMinQty);
  return {
    ...DEFAULT_PRICING_CONFIG,
    ...rawCfg,
    wholesaleMinQty:
      Number.isFinite(minQtyNum) && minQtyNum >= 1
        ? minQtyNum
        : DEFAULT_PRICING_CONFIG.wholesaleMinQty,
    sizeSurcharges: normalizeSurcharges(rawCfg.sizeSurcharges),
  };
}

function readProductsFromLocalStorage(deletedIds?: Set<string>): Product[] {
  const deletedSet = deletedIds ?? readMergedDeletedProductIds();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PRODUCTS_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return filterProductsByDeleted(parsed as Product[], deletedSet);
        }
      }
    }
  } catch {
    // Abaikan error baca produk lokal
  }
  return filterProductsByDeleted(DEFAULT_PRODUCTS, deletedSet);
}

function writeProductsToLocalStorage(items: Product[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PRODUCTS_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error simpan produk lokal
  }
}

function readPricingConfigFromLocalStorage(): PricingConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(PRICING_CONFIG_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return normalizePricingConfig(parsed as Partial<PricingConfig>);
        }
      }
    }
  } catch {
    // Abaikan error baca pricing config lokal
  }
  return normalizePricingConfig(DEFAULT_PRICING_CONFIG);
}

function writePricingConfigToLocalStorage(cfg: PricingConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        PRICING_CONFIG_LOCAL_KEY,
        JSON.stringify(normalizePricingConfig(cfg))
      );
    }
  } catch {
    // Abaikan error simpan pricing config lokal
  }
}

function readDtfPricesFromLocalStorage(): DtfPriceItem[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DTF_PRICES_LOCAL_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as DtfPriceItem[];
        }
      }
    }
  } catch {
    // Abaikan error baca DTF lokal
  }
  return DEFAULT_DTF_PRICES;
}

function writeDtfPricesToLocalStorage(items: DtfPriceItem[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DTF_PRICES_LOCAL_KEY, JSON.stringify(items));
    }
  } catch {
    // Abaikan error simpan DTF lokal
  }
}

function resolveCleanOperatorName(rawName?: string): string {
  const cleaned = String(rawName ?? '').trim();
  return cleaned || 'Operator KaosLab';
}

function getOrderCreatedBy(order: OrderRecord, fallback: string): string {
  const rec = order as unknown as Record<string, unknown>;
  const val = rec.createdBy;
  return typeof val === 'string' && val.trim().length > 0
    ? val.trim()
    : fallback;
}

function SplashView() {
  return (
    <div
      className="w-full min-h-screen flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: PND_ACCENT.navySoft }}
    >
      <div
        className="w-20 h-20 rounded-3xl flex items-center justify-center shadow-lg mb-4 overflow-hidden p-1.5"
        style={{
          backgroundColor: PND_ACCENT.white,
          border: `3px solid ${PND_ACCENT.pink}`,
        }}
      >
        <img
          src={brandLogoImg}
          alt="KAOSLAB"
          className="w-full h-full object-contain"
        />
      </div>
      <div
        className="text-2xl font-extrabold tracking-wider"
        style={{ color: PND_ACCENT.pink }}
      >
        KAOS<span style={{ color: PND_ACCENT.pink }}>LAB</span>
      </div>
      <div className="text-xs mt-1.5" style={{ color: PND_ACCENT.navy }}>
        Studio, Produksi DTF &amp; Operasional Order
      </div>
    </div>
  );
}

interface KaosLabShellProps {
  session: AuthSession;
  onLogout: () => void;
  staffAccounts: KaosLabUserAccount[];
  onChangeUserAccounts: (
    next:
      | KaosLabUserAccount[]
      | ((prev: KaosLabUserAccount[]) => KaosLabUserAccount[])
  ) => void;
  actorRole: KaosLabRole;
  isOwner: boolean;
  operatorName: string;
  products: Product[];
  onChangeProducts: (
    next: Product[] | ((prev: Product[]) => Product[])
  ) => void;
  dtfPrices: DtfPriceItem[];
  setDtfPrices: React.Dispatch<React.SetStateAction<DtfPriceItem[]>>;
  vendors: Vendor[];
  setVendors: React.Dispatch<React.SetStateAction<Vendor[]>>;
  pricingConfig: PricingConfig;
  setPricingConfig: React.Dispatch<React.SetStateAction<PricingConfig>>;
  stocks: StockItem[];
  setStocks: React.Dispatch<React.SetStateAction<StockItem[]>>;
  orders: OrderRecord[];
  setOrders: React.Dispatch<React.SetStateAction<OrderRecord[]>>;
  onDeleteOrderPermanent: (orderId: string) => void;
  onMarkOrderActive: (orderId: string) => void;
  cashExpenses: CashExpenseRecord[];
  onChangeCashExpenses: (
    next:
      | CashExpenseRecord[]
      | ((prev: CashExpenseRecord[]) => CashExpenseRecord[])
  ) => void;
  debtsReceivables: DebtReceivableRecord[];
  onChangeDebtsReceivables: (
    next:
      | DebtReceivableRecord[]
      | ((prev: DebtReceivableRecord[]) => DebtReceivableRecord[])
  ) => void;
  lanEnabled: boolean;
  setLanEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  lanServerUrl: string;
  setLanServerUrl: React.Dispatch<React.SetStateAction<string>>;
  lanStatus: LanConnectionStatus;
  lanStatusDetail: string;
  lastRemoteActor: string;
  lanClientRef: React.MutableRefObject<KaosLabLanSyncClient | null>;
  onForceReconnectLan: (nextUrl?: string, enable?: boolean) => void;
  onManualLanSync: () => void;
}

function KaosLabShell({
  onLogout,
  staffAccounts,
  onChangeUserAccounts,
  actorRole,
  isOwner,
  operatorName,
  products,
  onChangeProducts,
  dtfPrices,
  setDtfPrices,
  vendors,
  setVendors,
  pricingConfig,
  setPricingConfig,
  stocks,
  setStocks,
  orders,
  setOrders,
  onDeleteOrderPermanent,
  onMarkOrderActive,
  cashExpenses,
  onChangeCashExpenses,
  debtsReceivables,
  onChangeDebtsReceivables,
  lanEnabled,
  setLanEnabled,
  lanServerUrl,
  setLanServerUrl,
  lanStatus,
  lanStatusDetail,
  lastRemoteActor,
  lanClientRef,
  onForceReconnectLan,
  onManualLanSync,
}: KaosLabShellProps) {
  const [activeTab, setActiveTab] = useState<DashboardTargetTab>('DASHBOARD');
  const [orderScreenMode, setOrderScreenMode] =
    useState<OrderScreenMode>('CREATE');
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [adminSection, setAdminSection] =
    useState<AdminSidebarSection>('ACCOUNT');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [draftOrderItems, setDraftOrderItems] = useState<OrderItem[]>([]);

  useEffect(() => {
    setActiveTab('DASHBOARD');
    setSidebarOpen(false);
  }, [operatorName, actorRole]);

  useEffect(() => {
    if (!isOwner && activeTab === 'ADMIN') {
      setActiveTab('DASHBOARD');
    }
  }, [isOwner, activeTab]);

  const handleNavigateTab = useCallback(
    (tab: DashboardTargetTab) => {
      setSidebarOpen(false);
      if (tab === 'ADMIN' && !isOwner) {
        setActiveTab('DASHBOARD');
        return;
      }
      if (tab === 'ORDERS') {
        setEditingOrder(null);
        setOrderScreenMode('LIST');
        setActiveTab('ORDERS');
        return;
      }
      if (tab === 'ORDER') {
        setEditingOrder(null);
        setOrderScreenMode('CREATE');
        setActiveTab('ORDER');
        return;
      }
      setActiveTab(tab);
    },
    [isOwner]
  );

  const handleEditOrderFromList = useCallback((orderToEdit: OrderRecord) => {
    setEditingOrder(orderToEdit);
    setOrderScreenMode('CREATE');
    setActiveTab('ORDER');
  }, []);

  const handleSelectAdminSection = useCallback(
    (nextSection: AdminSidebarSection) => {
      if (!isOwner) return;
      setAdminSection(nextSection);
      setActiveTab('ADMIN');
      setSidebarOpen(false);
    },
    [isOwner]
  );

  const handleOrderCreated = useCallback(
    (newOrder: OrderRecord) => {
      onMarkOrderActive(newOrder.id);
      const creatorName = getOrderCreatedBy(newOrder, operatorName);
      const stampedOrder: OrderRecord = {
        ...newOrder,
        createdBy: creatorName,
        updatedAt: newOrder.updatedAt || new Date().toISOString(),
      } as OrderRecord;
      const normalizedStatus = normalizeAuditOrderStatus(
        stampedOrder.status,
        stampedOrder.isDraft
      );

      setOrders((prev) => {
        const next = mergeOrdersByLatest(prev, [stampedOrder]);
        void saveOrders(next).catch(() => {});
        return next;
      });

      void appendAuditLogEntry({
        brandName: AUDIT_BRAND_NAME,
        module: 'ORDER',
        action: 'ORDER_CREATED',
        referenceId: stampedOrder.id,
        title: `${stampedOrder.id} • ${
          stampedOrder.customerName || 'Konsumen Umum'
        }`,
        detail: `Order dibuat oleh ${creatorName} (${
          stampedOrder.items?.length ?? 0
        } item • ${stampedOrder.fulfillment?.type ?? 'PICKUP'})`,
        amount: stampedOrder.totalSellPrice,
        statusTag: normalizedStatus,
        actorName: creatorName,
      });

      void lanClientRef.current?.publishOrderCreated(stampedOrder);
    },
    [setOrders, lanClientRef, operatorName, onMarkOrderActive]
  );

  const handleUpdateOrder = useCallback(
    (updated: OrderRecord) => {
      onMarkOrderActive(updated.id);
      const creatorName = getOrderCreatedBy(updated, operatorName);
      const stampedOrder: OrderRecord = {
        ...updated,
        createdBy: creatorName,
        updatedBy: operatorName,
        updatedAt: new Date().toISOString(),
      } as OrderRecord;

      const prevOrder = orders.find((item) => item.id === stampedOrder.id);
      const prevStatus = prevOrder
        ? normalizeAuditOrderStatus(prevOrder.status, prevOrder.isDraft)
        : null;
      const nextStatus = normalizeAuditOrderStatus(
        stampedOrder.status,
        stampedOrder.isDraft
      );
      const statusChanged = prevStatus !== null && prevStatus !== nextStatus;

      setOrders((prev) => {
        const next = mergeOrdersByLatest(prev, [stampedOrder]);
        void saveOrders(next).catch(() => {});
        return next;
      });

      void appendAuditLogEntry({
        brandName: AUDIT_BRAND_NAME,
        module: 'ORDER',
        action: statusChanged ? 'ORDER_STATUS_CHANGED' : 'ORDER_UPDATED',
        referenceId: stampedOrder.id,
        title: `${stampedOrder.id} • ${
          stampedOrder.customerName || 'Konsumen Umum'
        }`,
        detail: statusChanged
          ? `${operatorName} mengubah status dari ${prevStatus} → ${nextStatus}`
          : `${operatorName} memperbarui detail order (${
              stampedOrder.items?.length ?? 0
            } item)`,
        amount: stampedOrder.totalSellPrice,
        statusTag: nextStatus,
        actorName: operatorName,
      });

      setEditingOrder(null);
      void lanClientRef.current?.publishOrderUpdated(stampedOrder);
    },
    [orders, setOrders, lanClientRef, operatorName, onMarkOrderActive]
  );

  const handleDeleteOrder = useCallback(
    (orderId: string) => {
      const targetOrder = orders.find((item) => item.id === orderId);
      onDeleteOrderPermanent(orderId);

      setOrders((prev) => {
        const next = prev.filter((item) => item.id !== orderId);
        void saveOrders(next).catch(() => {});
        return next;
      });

      void appendAuditLogEntry({
        brandName: AUDIT_BRAND_NAME,
        module: 'ORDER',
        action: 'ORDER_DELETED',
        referenceId: orderId,
        title: `${orderId} • ${
          targetOrder?.customerName || 'Konsumen Umum'
        }`,
        detail: `Order dihapus oleh ${operatorName}`,
        amount: targetOrder?.totalSellPrice,
        statusTag: 'HAPUS',
        actorName: operatorName,
      });

      setEditingOrder((prev) => (prev?.id === orderId ? null : prev));
      void lanClientRef.current?.publishOrderDeleted(orderId);
    },
    [orders, setOrders, lanClientRef, operatorName, onDeleteOrderPermanent]
  );

  const handleUpdateOrderStatusQuick = useCallback(
    (orderId: string, nextStatus: 'DRAFT' | 'NEW' | 'SUKSES' | 'CANCEL') => {
      const targetOrder = orders.find((item) => item.id === orderId);
      if (!targetOrder) return;
      handleUpdateOrder({
        ...targetOrder,
        status: nextStatus,
        isDraft: nextStatus === 'DRAFT',
      });
    },
    [orders, handleUpdateOrder]
  );

  const handleUpdateOrderStage = useCallback(
    (orderId: string, nextStage: DtfProductionStageId) => {
      const targetOrder = orders.find((item) => item.id === orderId);
      if (!targetOrder) return;
      const nextStatus =
        nextStage === 'SELESAI'
          ? 'SUKSES'
          : targetOrder.status === 'SUKSES'
            ? 'NEW'
            : targetOrder.status;

      handleUpdateOrder({
        ...targetOrder,
        status: nextStatus,
        isDraft: nextStatus === 'DRAFT',
        productionStage: nextStage,
      } as OrderRecord);
    },
    [orders, handleUpdateOrder]
  );

  const handleChangeCashExpensesWithAudit = useCallback(
    (
      nextOrUpdater:
        | CashExpenseRecord[]
        | ((prev: CashExpenseRecord[]) => CashExpenseRecord[])
    ) => {
      const prevList = cashExpenses;
      const nextList =
        typeof nextOrUpdater === 'function'
          ? nextOrUpdater(prevList)
          : nextOrUpdater;

      const prevMap = new Map(prevList.map((item) => [item.id, item]));
      const nextMap = new Map(nextList.map((item) => [item.id, item]));

      for (const nextItem of nextList) {
        const oldItem = prevMap.get(nextItem.id);
        if (!oldItem) {
          void appendAuditLogEntry({
            brandName: AUDIT_BRAND_NAME,
            module: 'KAS_KELUAR',
            action: 'EXPENSE_CREATED',
            referenceId: nextItem.id,
            title: `${nextItem.category} • ${nextItem.description}`,
            detail: `Pengeluaran dibuat oleh ${operatorName} (Tanggal ${
              nextItem.expenseDate || '-'
            })`,
            amount: nextItem.amount,
            statusTag: nextItem.category,
            actorName: operatorName,
          });
        } else if (
          oldItem.amount !== nextItem.amount ||
          oldItem.description !== nextItem.description ||
          oldItem.category !== nextItem.category ||
          oldItem.expenseDate !== nextItem.expenseDate
        ) {
          void appendAuditLogEntry({
            brandName: AUDIT_BRAND_NAME,
            module: 'KAS_KELUAR',
            action: 'EXPENSE_UPDATED',
            referenceId: nextItem.id,
            title: `${nextItem.category} • ${nextItem.description}`,
            detail: `Pengeluaran diedit oleh ${operatorName}`,
            amount: nextItem.amount,
            statusTag: nextItem.category,
            actorName: operatorName,
          });
        }
      }

      for (const oldItem of prevList) {
        if (!nextMap.has(oldItem.id)) {
          void appendAuditLogEntry({
            brandName: AUDIT_BRAND_NAME,
            module: 'KAS_KELUAR',
            action: 'EXPENSE_DELETED',
            referenceId: oldItem.id,
            title: `${oldItem.category} • ${oldItem.description}`,
            detail: `Pengeluaran dihapus oleh ${operatorName}`,
            amount: oldItem.amount,
            statusTag: oldItem.category,
            actorName: operatorName,
          });
        }
      }

      onChangeCashExpenses(nextList);
    },
    [cashExpenses, onChangeCashExpenses, operatorName]
  );

  const handleChangeDebtsReceivablesWithAudit = useCallback(
    (
      nextOrUpdater:
        | DebtReceivableRecord[]
        | ((prev: DebtReceivableRecord[]) => DebtReceivableRecord[])
    ) => {
      const prevList = debtsReceivables;
      const nextList =
        typeof nextOrUpdater === 'function'
          ? nextOrUpdater(prevList)
          : nextOrUpdater;

      const prevMap = new Map(prevList.map((item) => [item.id, item]));

      for (const nextItem of nextList) {
        const oldItem = prevMap.get(nextItem.id);
        if (!oldItem) {
          void appendAuditLogEntry({
            brandName: AUDIT_BRAND_NAME,
            module: 'HUTANG_PIUTANG',
            action: 'DEBT_CREATED',
            referenceId: nextItem.referenceOrderId || nextItem.id,
            title: `${nextItem.type} • ${nextItem.partyName}`,
            detail: `Dicatat oleh ${operatorName} • ${
              nextItem.description || '-'
            }`,
            amount: nextItem.totalAmount,
            statusTag: nextItem.status,
            actorName: operatorName,
          });
        } else if (
          oldItem.status !== 'LUNAS' &&
          nextItem.status === 'LUNAS'
        ) {
          void appendAuditLogEntry({
            brandName: AUDIT_BRAND_NAME,
            module: 'HUTANG_PIUTANG',
            action: 'DEBT_SETTLED',
            referenceId: nextItem.referenceOrderId || nextItem.id,
            title: `${nextItem.type} • ${nextItem.partyName}`,
            detail: `Dilunasi oleh ${operatorName}`,
            amount: nextItem.totalAmount,
            statusTag: 'LUNAS',
            actorName: operatorName,
          });
        }
      }

      onChangeDebtsReceivables(nextList);
    },
    [debtsReceivables, onChangeDebtsReceivables, operatorName]
  );

  const combinedItemsForStockCheck = useMemo(() => {
    const orderItems = orders.flatMap((o) => o.items ?? []);
    return [...draftOrderItems, ...orderItems];
  }, [draftOrderItems, orders]);

  const isHomeActive = activeTab === 'DASHBOARD';
  const isCreateOrderActive = activeTab === 'ORDER';
  const isListOrderActive = activeTab === 'ORDERS';
  const isProgressActive = activeTab === 'PROGRESS';

  return (
    <div
      className="w-full min-h-screen flex flex-col"
      style={{ backgroundColor: PND_ACCENT.canvas, color: PND_ACCENT.navy }}
    >
      <TopBar
        operatorName={operatorName}
        actorRole={actorRole}
        lanStatus={lanStatus}
        lastRemoteActor={lastRemoteActor}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onLogout={() => {
          setSidebarOpen(false);
          onLogout();
        }}
      />

      <main className="w-full max-w-none flex-1 pb-24">
        {activeTab === 'DASHBOARD' && (
          <div className="w-full flex flex-col gap-4">
            <DashboardHome
              orders={orders}
              stocks={stocks}
              vendors={vendors}
              pricingConfig={pricingConfig}
              operatorName={operatorName}
              isAdmin={isOwner}
              whatsappAdminNumber={WHATSAPP_KAOSLAB_NUMBER}
              onNavigateTab={handleNavigateTab}
              onSelectOrder={() => handleNavigateTab('ORDERS')}
              onUpdateOrderStatus={handleUpdateOrderStatusQuick}
            />

            <div className="w-full px-4 sm:px-6 lg:px-8">
              <OrderExportCard
                orders={orders}
                operatorName={`${operatorName} (${actorRole})`}
                includeFinancials={isOwner}
                brandName={AUDIT_BRAND_NAME}
              />
            </div>
          </div>
        )}

        {activeTab === 'ORDER' && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-4">
            <OrderScreen
              key={editingOrder?.id ?? orderScreenMode}
              products={products}
              dtfPrices={dtfPrices}
              vendors={vendors}
              pricingConfig={pricingConfig}
              stocks={stocks}
              onChangeStocks={setStocks}
              orders={orders}
              initialMode={orderScreenMode}
              editingOrder={editingOrder}
              onClearEditingOrder={() => setEditingOrder(null)}
              onNavigateToList={() => handleNavigateTab('ORDERS')}
              isAdmin={isOwner}
              operatorName={operatorName}
              whatsappAdminNumber={WHATSAPP_KAOSLAB_NUMBER}
              onOrderCreated={handleOrderCreated}
              onUpdateOrder={handleUpdateOrder}
              onDeleteOrder={handleDeleteOrder}
              onActiveDraftChange={setDraftOrderItems}
            />
          </div>
        )}

        {activeTab === 'ORDERS' && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-4">
            <OrderListScreen
              orders={orders}
              isAdmin={isOwner}
              operatorName={operatorName}
              brandName={AUDIT_BRAND_NAME}
              onEditOrder={handleEditOrderFromList}
              onDeleteOrder={handleDeleteOrder}
              onNavigateCreateOrder={() => handleNavigateTab('ORDER')}
            />

            <OrderExportCard
              orders={orders}
              operatorName={`${operatorName} (${actorRole})`}
              includeFinancials={isOwner}
              brandName={AUDIT_BRAND_NAME}
            />
          </div>
        )}

        {activeTab === 'PROGRESS' && (
          <ProgreesScreen
            orders={orders}
            onUpdateOrderStatus={handleUpdateOrderStatusQuick}
            onUpdateOrderStage={handleUpdateOrderStage}
            onSelectOrder={handleEditOrderFromList}
            brandName={AUDIT_BRAND_NAME}
          />
        )}

        {activeTab === 'ADMIN' && isOwner && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-4 flex flex-col gap-4">
            {adminSection === 'ACCOUNT' && (
              <>
                <div
                  className="rounded-2xl p-4 border"
                  style={{
                    backgroundColor: PND_ACCENT.white,
                    borderColor: PND_ACCENT.border,
                  }}
                >
                  <div
                    className="text-sm font-extrabold"
                    style={{ color: PND_ACCENT.navy }}
                  >
                    Info Akun Aktif
                  </div>
                  <div className="text-xs mt-1">
                    Nama: {operatorName} • Role: {actorRole}
                  </div>
                  <div
                    className="text-xs font-bold mt-1"
                    style={{ color: PND_ACCENT.pinkDark }}
                  >
                    Total akun terdaftar: {staffAccounts.length} akun
                  </div>
                </div>

                <StaffAccountManager
                  actorRole={actorRole}
                  actorName={operatorName}
                  accounts={staffAccounts}
                  onChangeAccounts={onChangeUserAccounts}
                />
              </>
            )}

            {adminSection === 'FINANCE' && (
              <FinanceScreen
                orders={orders}
                vendors={vendors}
                activeVendorId={pricingConfig.activeVendorId}
                operatorName={operatorName}
                cashExpenses={cashExpenses}
                onChangeCashExpenses={handleChangeCashExpensesWithAudit}
                debtsReceivables={debtsReceivables}
                onChangeDebtsReceivables={handleChangeDebtsReceivablesWithAudit}
              />
            )}

            {adminSection === 'AUDIT_LOG' && (
              <AuditLog
                orders={orders}
                cashExpenses={cashExpenses}
                debtsReceivables={debtsReceivables}
                operatorName={operatorName}
                brandName={AUDIT_BRAND_NAME}
                onSelectOrder={handleEditOrderFromList}
              />
            )}

            {adminSection === 'LAN' && (
              <CloudSyncCard
                lanEnabled={lanEnabled}
                lanServerUrl={lanServerUrl}
                roomId={DEFAULT_LAN_ROOM_ID}
                lanStatus={lanStatus}
                lanStatusDetail={lanStatusDetail}
                lastRemoteActor={lastRemoteActor}
                onApplyServerUrl={(cleaned) => {
                  setLanServerUrl(cleaned);
                  setLanEnabled(true);
                  onForceReconnectLan(cleaned, true);
                }}
                onToggleEnabled={() => {
                  const nextEnabled = !lanEnabled;
                  setLanEnabled(nextEnabled);
                  onForceReconnectLan(lanServerUrl, nextEnabled);
                }}
                onManualSync={onManualLanSync}
              />
            )}

            {adminSection === 'PRICING' && (
              <KaosLabAdminPanel
                key="admin-page-pricing"
                products={products}
                onChangeProducts={onChangeProducts}
                pricingConfig={pricingConfig}
                onChangePricingConfig={setPricingConfig}
                operatorName={operatorName}
                supabaseUrl={lanServerUrl}
              />
            )}

            {adminSection === 'DTF_VENDOR' && (
              <KaosLabDtfVendorTab
                key="admin-page-dtf-vendor"
                dtfPrices={dtfPrices}
                onChangeDtfPrices={setDtfPrices}
                vendors={vendors}
                onChangeVendors={setVendors}
                pricingConfig={pricingConfig}
                onChangePricingConfig={setPricingConfig}
              />
            )}

            {adminSection === 'STOCK' && (
              <KaosLabStockTab
                key="admin-page-stock"
                products={products}
                stocks={stocks}
                onChangeStocks={setStocks}
                orders={orders}
                activeOrderItemsForStockCheck={combinedItemsForStockCheck}
              />
            )}
          </div>
        )}
      </main>

      <SideBar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        operatorName={operatorName}
        actorRole={actorRole}
        isOwner={isOwner}
        lanStatus={lanStatus}
        roomId={DEFAULT_LAN_ROOM_ID}
        isAdminTabActive={activeTab === 'ADMIN'}
        adminSection={adminSection}
        onSelectAdminSection={handleSelectAdminSection}
        onNavigateHome={() => handleNavigateTab('DASHBOARD')}
        onLogout={onLogout}
      />

      <FloatingDock
        isHomeActive={isHomeActive}
        isCreateOrderActive={isCreateOrderActive}
        isListOrderActive={isListOrderActive}
        isProgressActive={isProgressActive}
        onNavigateHome={() => handleNavigateTab('DASHBOARD')}
        onNavigateCreateOrder={() => handleNavigateTab('ORDER')}
        onNavigateOrderList={() => handleNavigateTab('ORDERS')}
        onNavigateProgress={() => handleNavigateTab('PROGRESS')}
      />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [publicView, setPublicView] = useState<'HOME' | 'LOGIN'>('HOME');
  const [, setPreferredLoginRole] = useState<StaffLoginRole>('STAFF');

  const [staffAccounts, setUserAccounts] = useState<KaosLabUserAccount[]>(
    DEFAULT_OWNER_ACCOUNTS
  );

  const deletedProductIdsRef = useRef<Set<string>>(
    readMergedDeletedProductIds()
  );

  const [products, setProducts] = useState<Product[]>(() =>
    readProductsFromLocalStorage(deletedProductIdsRef.current)
  );
  const [dtfPrices, setDtfPrices] = useState<DtfPriceItem[]>(() =>
    readDtfPricesFromLocalStorage()
  );
  const [vendors, setVendors] = useState<Vendor[]>(DEFAULT_VENDORS);
  const [pricingConfig, setPricingConfig] = useState<PricingConfig>(() =>
    readPricingConfigFromLocalStorage()
  );
  const [stocks, setStocks] = useState<StockItem[]>(() =>
    readStocksFromLocalStorage()
  );
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [cashExpenses, setCashExpenses] = useState<CashExpenseRecord[]>([]);
  const [debtsReceivables, setDebtsReceivables] = useState<
    DebtReceivableRecord[]
  >([]);
  const [priceLogs, setPriceLogs] = useState<PriceChangeLog[]>([]);

  const [lanEnabled, setLanEnabled] = useState<boolean>(true);
  const [lanServerUrl, setLanServerUrl] = useState<string>(
    DEFAULT_LAN_SERVER_URL
  );
  const [lanStatus, setLanStatus] = useState<LanConnectionStatus>('OFFLINE');
  const [lanStatusDetail, setLanStatusDetail] = useState<string>(
    'Menunggu koneksi Supabase Cloud'
  );
  const [lastRemoteActor, setLastRemoteActor] = useState<string>('');
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [splashTimerDone, setSplashTimerDone] = useState<boolean>(false);

  const deviceIdRef = useRef<string>(
    `DEV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  );
  const lanClientRef = useRef<KaosLabLanSyncClient | null>(null);
  const isApplyingRemoteRef = useRef<boolean>(false);
  const lastPublishedSigRef = useRef<string>('');
  const publishTimerRef = useRef<number | null>(null);
  const deletedAccountIdsRef = useRef<Set<string>>(
    readIdSetFromLocalStorage(DELETED_ACCOUNTS_STORAGE_KEY)
  );
  const deletedOrderIdsRef = useRef<Set<string>>(
    readIdSetFromLocalStorage(DELETED_ORDERS_STORAGE_KEY)
  );

  const actorRole: KaosLabRole = useMemo(() => {
    if (!session) return 'STAFF';
    if (session.kaosLabRole) return session.kaosLabRole;
    return session.role === 'ADMIN' ? 'OWNER' : 'STAFF';
  }, [session]);

  const isOwner = actorRole === 'OWNER';

  const operatorName = useMemo(() => {
    if (!session) return 'Operator KaosLab';
    const matchedAccount = session.userId
      ? staffAccounts.find((acc) => acc.id === session.userId)
      : undefined;
    return resolveCleanOperatorName(
      session.operatorName || matchedAccount?.name
    );
  }, [session, staffAccounts]);

  const latestRef = useRef({
    operatorName,
    orders,
    staffAccounts,
    cashExpenses,
    debtsReceivables,
    products,
    dtfPrices,
    vendors,
    pricingConfig,
    stocks,
    priceLogs,
  });

  latestRef.current = {
    operatorName,
    orders,
    staffAccounts,
    cashExpenses,
    debtsReceivables,
    products,
    dtfPrices,
    vendors,
    pricingConfig,
    stocks,
    priceLogs,
  };

  const handleChangeProducts = useCallback(
    (nextOrUpdater: Product[] | ((prev: Product[]) => Product[])) => {
      const syncedDeleted = readMergedDeletedProductIds();
      for (const id of syncedDeleted) {
        deletedProductIdsRef.current.add(id);
      }

      setProducts((prev) => {
        const rawNext =
          typeof nextOrUpdater === 'function'
            ? nextOrUpdater(prev)
            : nextOrUpdater;

        const nextIds = new Set(rawNext.map((item) => item.id));
        for (const oldItem of prev) {
          if (!nextIds.has(oldItem.id)) {
            deletedProductIdsRef.current.add(oldItem.id);
          }
        }
        for (const addedItem of rawNext) {
          deletedProductIdsRef.current.delete(addedItem.id);
        }

        writeDeletedProductIdsEverywhere(deletedProductIdsRef.current);

        const cleaned = filterProductsByDeleted(
          rawNext,
          deletedProductIdsRef.current
        );
        writeProductsToLocalStorage(cleaned);
        return cleaned;
      });
    },
    []
  );

  useEffect(() => {
    const cleaned = filterProductsByDeleted(
      products,
      deletedProductIdsRef.current
    );
    writeProductsToLocalStorage(cleaned);
  }, [products]);

  useEffect(() => {
    writeDtfPricesToLocalStorage(dtfPrices);
  }, [dtfPrices]);

  useEffect(() => {
    writePricingConfigToLocalStorage(pricingConfig);
  }, [pricingConfig]);

  useEffect(() => {
    writeStocksToLocalStorage(stocks);
  }, [stocks]);

  const withRemoteGuard = useCallback((fn: () => void) => {
    isApplyingRemoteRef.current = true;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        isApplyingRemoteRef.current = false;
      }, 150);
    }
  }, []);

  const handleMarkOrderActive = useCallback((orderId: string) => {
    if (!orderId) return;
    if (deletedOrderIdsRef.current.has(orderId)) {
      deletedOrderIdsRef.current.delete(orderId);
      writeIdSetToLocalStorage(
        DELETED_ORDERS_STORAGE_KEY,
        deletedOrderIdsRef.current
      );
    }
  }, []);

  const handleDeleteOrderPermanent = useCallback((orderId: string) => {
    if (!orderId) return;
    deletedOrderIdsRef.current.add(orderId);
    writeIdSetToLocalStorage(
      DELETED_ORDERS_STORAGE_KEY,
      deletedOrderIdsRef.current
    );
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        setStorageAdapter(webLocalStorageAdapter);
        const [saved, rawSession] = await Promise.all([
          loadAllKaosLabData(),
          webLocalStorageAdapter.getItem(AUTH_SESSION_STORAGE_KEY),
        ]);
        if (!mounted) return;

        const mergedDeletedProducts = readMergedDeletedProductIds();
        for (const id of mergedDeletedProducts) {
          deletedProductIdsRef.current.add(id);
        }
        writeDeletedProductIdsEverywhere(deletedProductIdsRef.current);

        if (rawSession) {
          try {
            const parsedSession = JSON.parse(rawSession) as AuthSession;
            if (parsedSession && typeof parsedSession === 'object') {
              setSession({
                ...parsedSession,
                operatorName: resolveCleanOperatorName(
                  parsedSession.operatorName
                ),
              });
            }
          } catch {
            // Abaikan sesi rusak
          }
        }
        if (Array.isArray(saved.orders)) {
          const filteredOrders = saved.orders.filter(
            (ord) => !deletedOrderIdsRef.current.has(ord.id)
          );
          setOrders(filteredOrders);
        }
        if (Array.isArray(saved.userAccounts)) {
          const filteredAccounts = saved.userAccounts.filter(
            (acc) => !deletedAccountIdsRef.current.has(acc.id)
          );
          setUserAccounts(filteredAccounts);
        }
        if (Array.isArray(saved.cashExpenses)) {
          setCashExpenses(saved.cashExpenses);
        }
        if (Array.isArray(saved.debtsReceivables)) {
          setDebtsReceivables(saved.debtsReceivables);
        }

        const localProducts = readProductsFromLocalStorage(
          deletedProductIdsRef.current
        );
        if (Array.isArray(saved.products)) {
          const filteredSavedProducts = filterProductsByDeleted(
            saved.products,
            deletedProductIdsRef.current
          );
          if (filteredSavedProducts.length > 0 || localProducts.length === 0) {
            setProducts(filteredSavedProducts);
            writeProductsToLocalStorage(filteredSavedProducts);
          } else {
            setProducts(localProducts);
          }
        } else if (localProducts.length > 0) {
          setProducts(localProducts);
        }

        const localDtf = readDtfPricesFromLocalStorage();
        if (Array.isArray(saved.dtfPrices) && saved.dtfPrices.length > 0) {
          setDtfPrices(saved.dtfPrices);
          writeDtfPricesToLocalStorage(saved.dtfPrices);
        } else if (localDtf.length > 0) {
          setDtfPrices(localDtf);
        }

        if (Array.isArray(saved.vendors) && saved.vendors.length > 0) {
          setVendors(saved.vendors);
        }

        const localCfg = readPricingConfigFromLocalStorage();
        if (saved.pricingConfig && typeof saved.pricingConfig === 'object') {
          const mergedCfg = normalizePricingConfig(saved.pricingConfig);
          setPricingConfig(mergedCfg);
          writePricingConfigToLocalStorage(mergedCfg);
        } else {
          setPricingConfig(localCfg);
        }

        if (Array.isArray(saved.stocks) && saved.stocks.length > 0) {
          setStocks(saved.stocks);
        } else {
          const localSavedStocks = readStocksFromLocalStorage();
          if (localSavedStocks.length > 0) {
            setStocks(localSavedStocks);
          }
        }
        if (Array.isArray(saved.priceLogs)) setPriceLogs(saved.priceLogs);
        if (saved.lanSettings) {
          setLanEnabled(Boolean(saved.lanSettings.enabled));
          const savedUrl = (saved.lanSettings.serverUrl || '').trim();
          setLanServerUrl(
            savedUrl && savedUrl.includes('supabase.co')
              ? savedUrl
              : SUPABASE_PROJECT_URL
          );
        }
      } catch {
        // Fallback ke state default / localStorage
      } finally {
        if (mounted) {
          setIsHydrated(true);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const handleAuthenticated = useCallback((nextSession: AuthSession) => {
    const normalizedSession: AuthSession = {
      ...nextSession,
      operatorName: resolveCleanOperatorName(nextSession.operatorName),
    };
    setSession(normalizedSession);
    setPublicView('HOME');
    void webLocalStorageAdapter
      .setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(normalizedSession))
      .catch(() => {});
  }, []);

  const handleLogout = useCallback(() => {
    setSession(null);
    setPublicView('HOME');
    void webLocalStorageAdapter.removeItem(AUTH_SESSION_STORAGE_KEY);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSplashTimerDone(true);
    }, SPLASH_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    void saveLanSyncSettings({
      enabled: lanEnabled,
      serverUrl: lanServerUrl,
      roomId: DEFAULT_LAN_ROOM_ID,
    }).catch(() => {});
  }, [isHydrated, lanEnabled, lanServerUrl]);

  const applyRemoteSnapshot = useCallback(
    (snapshot: KaosLabLanSnapshot, actor?: string) => {
      withRemoteGuard(() => {
        const syncedDeleted = readMergedDeletedProductIds();
        for (const id of syncedDeleted) {
          deletedProductIdsRef.current.add(id);
        }
        writeDeletedProductIdsEverywhere(deletedProductIdsRef.current);

        if (Array.isArray(snapshot.deletedOrderIds)) {
          for (const id of snapshot.deletedOrderIds) {
            if (id) deletedOrderIdsRef.current.add(id);
          }
          writeIdSetToLocalStorage(
            DELETED_ORDERS_STORAGE_KEY,
            deletedOrderIdsRef.current
          );
        }

        if (Array.isArray(snapshot.orders)) {
          const remoteOrders = (snapshot.orders ?? []).filter(
            (ord) => !deletedOrderIdsRef.current.has(ord.id)
          );
          setOrders((prev) => {
            const cleanPrev = prev.filter(
              (ord) => !deletedOrderIdsRef.current.has(ord.id)
            );
            const merged = mergeOrdersByLatest(cleanPrev, remoteOrders).filter(
              (ord) => !deletedOrderIdsRef.current.has(ord.id)
            );
            void saveOrders(merged).catch(() => {});
            return merged;
          });
        }

        const remoteAccounts = snapshot.staffAccounts;
        if (Array.isArray(remoteAccounts)) {
          setUserAccounts((prev) => {
            const filteredRemote = (
              remoteAccounts as unknown as KaosLabUserAccount[]
            ).filter((acc) => !deletedAccountIdsRef.current.has(acc.id));
            const merged = mergeStaffAccountsByLatest(
              prev as unknown as LanStaffAccount[],
              filteredRemote as unknown as LanStaffAccount[]
            ) as unknown as KaosLabUserAccount[];
            const finalAccounts = merged.filter(
              (acc) => !deletedAccountIdsRef.current.has(acc.id)
            );
            saveKaosLabAccountsToStorage(finalAccounts);
            void saveUserAccounts(finalAccounts).catch(() => {});
            return finalAccounts;
          });
        }

        if (Array.isArray(snapshot.cashExpenses)) {
          const remoteExpenses = snapshot.cashExpenses ?? [];
          setCashExpenses((prev) => {
            const merged = mergeCashExpensesByLatest(prev, remoteExpenses);
            void saveCashExpenses(merged).catch(() => {});
            return merged;
          });
        }

        if (Array.isArray(snapshot.debtsReceivables)) {
          const remoteDebts = snapshot.debtsReceivables ?? [];
          setDebtsReceivables((prev) => {
            const merged = mergeDebtsReceivablesByLatest(prev, remoteDebts);
            void saveDebtsReceivables(merged).catch(() => {});
            return merged;
          });
        }

        if (Array.isArray(snapshot.products)) {
          const filteredRemoteProducts = filterProductsByDeleted(
            snapshot.products ?? [],
            deletedProductIdsRef.current
          );
          if (filteredRemoteProducts.length > 0) {
            setProducts(filteredRemoteProducts);
            writeProductsToLocalStorage(filteredRemoteProducts);
          }
        }

        if (Array.isArray(snapshot.dtfPrices) && snapshot.dtfPrices.length > 0) {
          setDtfPrices(snapshot.dtfPrices ?? []);
          writeDtfPricesToLocalStorage(snapshot.dtfPrices ?? []);
        }

        if (Array.isArray(snapshot.vendors) && snapshot.vendors.length > 0) {
          setVendors(snapshot.vendors ?? []);
        }

        if (snapshot.pricingConfig) {
          const mergedCfg = normalizePricingConfig(snapshot.pricingConfig);
          setPricingConfig(mergedCfg);
          writePricingConfigToLocalStorage(mergedCfg);
        }

        if (Array.isArray(snapshot.stocks) && snapshot.stocks.length > 0) {
          setStocks(snapshot.stocks ?? []);
        }

        if (Array.isArray(snapshot.priceLogs)) {
          setPriceLogs(snapshot.priceLogs ?? []);
        }

        if (actor) {
          setLastRemoteActor(actor);
        }

        if (publishTimerRef.current) {
          window.clearTimeout(publishTimerRef.current);
          publishTimerRef.current = null;
        }
      });
    },
    [withRemoteGuard]
  );

  const buildSnapshotPayload = useCallback((): KaosLabLanSnapshot => {
    const cur = latestRef.current;
    const activeProducts = filterProductsByDeleted(
      cur.products,
      deletedProductIdsRef.current
    );
    return {
      updatedAt: new Date().toISOString(),
      updatedBy: cur.operatorName,
      orders: cur.orders.filter((ord) => !deletedOrderIdsRef.current.has(ord.id)),
      deletedOrderIds: Array.from(deletedOrderIdsRef.current),
      staffAccounts: (
        cur.staffAccounts as unknown as LanStaffAccount[]
      ).filter((acc) => !deletedAccountIdsRef.current.has(acc.id)),
      deletedAccountIds: Array.from(deletedAccountIdsRef.current),
      cashExpenses: cur.cashExpenses,
      debtsReceivables: cur.debtsReceivables,
      products: activeProducts,
      dtfPrices: cur.dtfPrices,
      vendors: cur.vendors,
      pricingConfig: cur.pricingConfig,
      stocks: cur.stocks,
      priceLogs: cur.priceLogs,
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;

    const client = new KaosLabLanSyncClient(
      {
        serverUrl: lanServerUrl,
        roomId: DEFAULT_LAN_ROOM_ID,
        deviceId: deviceIdRef.current,
        operatorName,
        enabled: lanEnabled,
      },
      {
        onConnectionChange: (status, detail) => {
          setLanStatus(status);
          if (detail) setLanStatusDetail(detail);
        },
        onSnapshotReceived: (snapshot) => {
          applyRemoteSnapshot(snapshot, snapshot.updatedBy);
        },
        onOrderCreatedRemote: (order, actor) => {
          if (deletedOrderIdsRef.current.has(order.id)) return;
          withRemoteGuard(() => {
            setOrders((prev) => {
              const merged = mergeOrdersByLatest(prev, [order]).filter(
                (item) => !deletedOrderIdsRef.current.has(item.id)
              );
              void saveOrders(merged).catch(() => {});
              return merged;
            });
            if (actor) setLastRemoteActor(actor);
          });
        },
        onOrderUpdatedRemote: (order, actor) => {
          if (deletedOrderIdsRef.current.has(order.id)) return;
          withRemoteGuard(() => {
            setOrders((prev) => {
              const merged = mergeOrdersByLatest(prev, [order]).filter(
                (item) => !deletedOrderIdsRef.current.has(item.id)
              );
              void saveOrders(merged).catch(() => {});
              return merged;
            });
            if (actor) setLastRemoteActor(actor);
          });
        },
        onOrderDeletedRemote: (orderId, actor) => {
          deletedOrderIdsRef.current.add(orderId);
          writeIdSetToLocalStorage(
            DELETED_ORDERS_STORAGE_KEY,
            deletedOrderIdsRef.current
          );
          withRemoteGuard(() => {
            setOrders((prev) => {
              const next = prev.filter((item) => item.id !== orderId);
              void saveOrders(next).catch(() => {});
              return next;
            });
            if (actor) setLastRemoteActor(actor);
          });
        },
      }
    );

    lanClientRef.current = client;
    if (lanEnabled) {
      client.connect();
    }

    return () => {
      client.dispose();
      if (lanClientRef.current === client) {
        lanClientRef.current = null;
      }
    };
  }, [
    isHydrated,
    lanEnabled,
    lanServerUrl,
    operatorName,
    applyRemoteSnapshot,
    withRemoteGuard,
  ]);

  useEffect(() => {
    if (!isHydrated || !lanEnabled || isApplyingRemoteRef.current) return;

    const snapshot = buildSnapshotPayload();
    const sig = JSON.stringify({
      o: (snapshot.orders ?? []).map((ord) => `${ord.id}:${ord.updatedAt ?? ''}`),
      delO: snapshot.deletedOrderIds ?? [],
      u: (snapshot.staffAccounts ?? []).map(
        (a) => `${a.id}:${a.isActive}:${a.pin}:${a.name}`
      ),
      delU: snapshot.deletedAccountIds ?? [],
      e: (snapshot.cashExpenses ?? []).length,
      d: (snapshot.debtsReceivables ?? []).length,
      p: (snapshot.products ?? []).map(
        (pr) => `${pr.id}:${pr.name}:${pr.retailPrice}:${pr.wholesalePrice}:${pr.isActive}:${pr.updatedAt ?? ''}`
      ),
      dtf: (snapshot.dtfPrices ?? []).length,
      v: (snapshot.vendors ?? []).length,
      s: (snapshot.stocks ?? []).length,
      cfg: snapshot.pricingConfig,
    });

    if (sig === lastPublishedSigRef.current) return;

    if (publishTimerRef.current) {
      window.clearTimeout(publishTimerRef.current);
    }

    publishTimerRef.current = window.setTimeout(() => {
      if (isApplyingRemoteRef.current) return;
      lastPublishedSigRef.current = sig;
      void lanClientRef.current?.publishFullSnapshot(buildSnapshotPayload());
    }, 650);

    return () => {
      if (publishTimerRef.current) {
        window.clearTimeout(publishTimerRef.current);
      }
    };
  }, [
    isHydrated,
    lanEnabled,
    orders,
    staffAccounts,
    cashExpenses,
    debtsReceivables,
    products,
    dtfPrices,
    vendors,
    pricingConfig,
    stocks,
    buildSnapshotPayload,
  ]);

  const handleForceReconnectLan = useCallback(
    (nextUrl?: string, enable?: boolean) => {
      const targetUrl =
        (nextUrl ?? lanServerUrl).trim() || SUPABASE_PROJECT_URL;
      const shouldEnable = enable ?? lanEnabled;
      lanClientRef.current?.updateConfig({
        serverUrl: targetUrl,
        enabled: shouldEnable,
      });
      if (shouldEnable) {
        lanClientRef.current?.connect();
      } else {
        lanClientRef.current?.disconnect();
      }
    },
    [lanServerUrl, lanEnabled]
  );

  const handleManualLanSync = useCallback(() => {
    const client = lanClientRef.current;
    if (!client) return;
    void (async () => {
      const pulled = await client.pullSnapshotHttp({ silentOnError: false });
      if (!pulled) {
        await client.publishFullSnapshot(buildSnapshotPayload());
      }
    })();
  }, [buildSnapshotPayload]);

  const handleChangeUserAccounts = useCallback(
    (
      nextOrUpdater:
        | KaosLabUserAccount[]
        | ((prev: KaosLabUserAccount[]) => KaosLabUserAccount[])
    ) => {
      setUserAccounts((prev) => {
        const rawNext =
          typeof nextOrUpdater === 'function'
            ? nextOrUpdater(prev)
            : nextOrUpdater;

        const nextIds = new Set(rawNext.map((item) => item.id));
        for (const oldItem of prev) {
          if (!nextIds.has(oldItem.id)) {
            deletedAccountIdsRef.current.add(oldItem.id);
          }
        }
        for (const addedItem of rawNext) {
          deletedAccountIdsRef.current.delete(addedItem.id);
        }

        writeIdSetToLocalStorage(
          DELETED_ACCOUNTS_STORAGE_KEY,
          deletedAccountIdsRef.current
        );

        const next = rawNext.filter(
          (item) => !deletedAccountIdsRef.current.has(item.id)
        );
        saveKaosLabAccountsToStorage(next);
        void saveUserAccounts(next).catch(() => {});
        void lanClientRef.current?.publishStaffAccounts(
          next as unknown as LanStaffAccount[]
        );
        return next;
      });
    },
    []
  );

  const handleChangeCashExpenses = useCallback(
    (
      nextOrUpdater:
        | CashExpenseRecord[]
        | ((prev: CashExpenseRecord[]) => CashExpenseRecord[])
    ) => {
      setCashExpenses((prev) => {
        const next =
          typeof nextOrUpdater === 'function'
            ? nextOrUpdater(prev)
            : nextOrUpdater;
        void saveCashExpenses(next).catch(() => {});
        return next;
      });
    },
    []
  );

  const handleChangeDebtsReceivables = useCallback(
    (
      nextOrUpdater:
        | DebtReceivableRecord[]
        | ((prev: DebtReceivableRecord[]) => DebtReceivableRecord[])
    ) => {
      setDebtsReceivables((prev) => {
        const next =
          typeof nextOrUpdater === 'function'
            ? nextOrUpdater(prev)
            : nextOrUpdater;
        void saveDebtsReceivables(next).catch(() => {});
        return next;
      });
    },
    []
  );

  const handlePublicOrderCreated = useCallback(
    (newOrder: OrderRecord) => {
      handleMarkOrderActive(newOrder.id);
      const creatorName = getOrderCreatedBy(newOrder, 'Konsumen Web');
      const stampedOrder: OrderRecord = {
        ...newOrder,
        createdBy: creatorName,
        updatedAt: newOrder.updatedAt || new Date().toISOString(),
      } as OrderRecord;
      const normalizedStatus = normalizeAuditOrderStatus(
        stampedOrder.status,
        stampedOrder.isDraft
      );

      setOrders((prev) => {
        const next = mergeOrdersByLatest(prev, [stampedOrder]);
        void saveOrders(next).catch(() => {});
        return next;
      });

      void appendAuditLogEntry({
        brandName: AUDIT_BRAND_NAME,
        module: 'ORDER',
        action: 'ORDER_CREATED',
        referenceId: stampedOrder.id,
        title: `${stampedOrder.id} • ${
          stampedOrder.customerName || 'Konsumen Umum'
        }`,
        detail: `Order konsumen via HomePage (${
          stampedOrder.items?.length ?? 0
        } item • ${stampedOrder.fulfillment?.type ?? 'PICKUP'})`,
        amount: stampedOrder.totalSellPrice,
        statusTag: normalizedStatus,
        actorName: creatorName,
      });

      void lanClientRef.current?.publishOrderCreated(stampedOrder);
    },
    [handleMarkOrderActive]
  );

  if (!isHydrated || !splashTimerDone) {
    return <SplashView />;
  }

  if (!session) {
    if (publicView === 'LOGIN') {
      return (
        <div
          className="w-full min-h-screen flex flex-col"
          style={{ backgroundColor: PND_ACCENT.canvas }}
        >
          <div className="w-full max-w-md mx-auto px-4 pt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPublicView('HOME')}
              className="px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer"
              style={{
                backgroundColor: PND_ACCENT.white,
                borderColor: PND_ACCENT.border,
                color: PND_ACCENT.navy,
              }}
            >
              ← Kembali ke Halaman Utama &amp; Pemesanan
            </button>
          </div>

          <AuthScreen
            accounts={staffAccounts}
            onAuthenticated={handleAuthenticated}
          />
        </div>
      );
    }

    return (
      <div
        className="w-full min-h-screen"
        style={{ backgroundColor: PND_ACCENT.canvas }}
      >
        <div className="w-full min-w-0 min-h-screen bg-white text-slate-900 flex flex-col">
          <HomePageScreen
            brandName={AUDIT_BRAND_NAME}
            products={products}
            dtfPrices={dtfPrices}
            vendors={vendors}
            pricingConfig={pricingConfig}
            stocks={stocks}
            onChangeStocks={setStocks}
            orders={orders}
            isAdmin={isOwner}
            whatsappAdminNumber={WHATSAPP_KAOSLAB_NUMBER}
            operatorName={operatorName}
            onOrderCreated={handlePublicOrderCreated}
            onUpdateOrder={(updated) => {
              handleMarkOrderActive(updated.id);
              setOrders((prev) => {
                const next = mergeOrdersByLatest(prev, [updated]).filter(
                  (ord) => !deletedOrderIdsRef.current.has(ord.id)
                );
                void saveOrders(next).catch(() => {});
                return next;
              });
            }}
            onOpenStaffLogin={(role) => {
              setPreferredLoginRole(role);
              setPublicView('LOGIN');
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <KaosLabShell
      session={session}
      onLogout={handleLogout}
      staffAccounts={staffAccounts}
      onChangeUserAccounts={handleChangeUserAccounts}
      actorRole={actorRole}
      isOwner={isOwner}
      operatorName={operatorName}
      products={products}
      onChangeProducts={handleChangeProducts}
      dtfPrices={dtfPrices}
      setDtfPrices={setDtfPrices}
      vendors={vendors}
      setVendors={setVendors}
      pricingConfig={pricingConfig}
      setPricingConfig={setPricingConfig}
      stocks={stocks}
      setStocks={setStocks}
      orders={orders}
      setOrders={setOrders}
      onDeleteOrderPermanent={handleDeleteOrderPermanent}
      onMarkOrderActive={handleMarkOrderActive}
      cashExpenses={cashExpenses}
      onChangeCashExpenses={handleChangeCashExpenses}
      debtsReceivables={debtsReceivables}
      onChangeDebtsReceivables={handleChangeDebtsReceivables}
      lanEnabled={lanEnabled}
      setLanEnabled={setLanEnabled}
      lanServerUrl={lanServerUrl}
      setLanServerUrl={setLanServerUrl}
      lanStatus={lanStatus}
      lanStatusDetail={lanStatusDetail}
      lastRemoteActor={lastRemoteActor}
      lanClientRef={lanClientRef}
      onForceReconnectLan={handleForceReconnectLan}
      onManualLanSync={handleManualLanSync}
    />
  );
}
