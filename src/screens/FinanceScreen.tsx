import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { exportFinancePdf } from './financeExportPdf';
import { exportFinanceCsv } from './financeExportCsv';
import {
  deleteCashExpenseFromSupabase,
  fetchFinanceTablesFromSupabase,
  upsertCashExpenseToSupabase,
  upsertDebtReceivableToSupabase,
} from './financeSupabaseSync';
import type {
  CashExpenseRecord,
  DebtReceivableRecord,
  DebtReceivableType,
  ExpenseCategory,
  OrderRecord,
  OrderStatus,
  ProfitLossBreakdown,
  UploadedAssetProof,
  Vendor,
} from '../../types';

export interface FinanceScreenProps {
  orders: OrderRecord[];
  vendors?: Vendor[];
  activeVendorId?: string;
  operatorName?: string;
  brandName?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseBucket?: string;
  supabaseTable?: string;
  cashExpenses?: CashExpenseRecord[];
  onChangeCashExpenses?: React.Dispatch<
    React.SetStateAction<CashExpenseRecord[]>
  >;
  debtsReceivables?: DebtReceivableRecord[];
  onChangeDebtsReceivables?: React.Dispatch<
    React.SetStateAction<DebtReceivableRecord[]>
  >;
}

const EXPENSE_CATEGORIES: {
  key: ExpenseCategory;
  label: string;
  shortLabel: string;
}[] = [
  {
    key: 'BELANJA_KAOS',
    label: 'Belanja Kaos',
    shortLabel: 'Belanja Kaos',
  },
  {
    key: 'BELANJA_DTF',
    label: 'Belanja Cetak DTF',
    shortLabel: 'Cetak DTF',
  },
  {
    key: 'BAHAN_PENOLONG_UTENSIL',
    label: 'Bahan Penolong / Utensil',
    shortLabel: 'Bahan / Utensil',
  },
  {
    key: 'EKSPEDISI_OPERASIONAL',
    label: 'Ekspedisi Operasional',
    shortLabel: 'Ekspedisi',
  },
  {
    key: 'OVERHEAD',
    label: 'Overhead',
    shortLabel: 'Overhead',
  },
];

const CATEGORY_LABEL_MAP: Record<ExpenseCategory, string> = {
  BELANJA_KAOS: 'Belanja Kaos',
  BELANJA_DTF: 'Belanja Cetak DTF',
  BAHAN_PENOLONG_UTENSIL: 'Bahan Penolong / Utensil',
  EKSPEDISI_OPERASIONAL: 'Ekspedisi Operasional',
  OVERHEAD: 'Overhead',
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
  pinkBorder: '#FBCFE8',
  border: '#DCE3EE',
  dangerSoft: '#FEF2F2',
  dangerText: '#DC2626',
  successSoft: '#DCFCE7',
  successText: '#166534',
};

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function parseDigits(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const parsed = Number(digits);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function sumAmounts<T>(
  items: readonly T[],
  getValue: (item: T) => unknown
): number {
  return items.reduce((sum, item) => {
    const num = Number(getValue(item));
    return sum + (Number.isFinite(num) ? num : 0);
  }, 0);
}

function resolveOrderStatus(order: OrderRecord): OrderStatus {
  const extOrder = order as OrderRecord & { isDraft?: boolean };
  if (extOrder.isDraft) return 'DRAFT';
  const upper = String(order.status ?? '')
    .trim()
    .toUpperCase();
  if (upper === 'DRAFT') return 'DRAFT';
  if (upper === 'NEW' || upper === 'FIXED') return 'NEW';
  if (upper === 'CANCEL' || upper === 'CANCELLED' || upper === 'BATAL') {
    return 'CANCEL';
  }
  if (
    upper === 'SUKSES' ||
    upper === 'DONE' ||
    upper === 'COMPLETED' ||
    upper === 'FINISHED' ||
    upper === 'SELESAI'
  ) {
    return 'SUKSES';
  }
  return 'NEW';
}

function getOrderCreator(
  order: OrderRecord,
  fallbackOperatorName: string
): string {
  const map = order as unknown as Record<string, unknown>;
  for (const key of [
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
  return fallbackOperatorName;
}

export default function FinanceScreen({
  orders,
  operatorName = 'Owner KaosLab',
  brandName = 'KAOSLAB',
  supabaseUrl,
  supabaseAnonKey,
  supabaseBucket,
  supabaseTable,
  cashExpenses: externalExpenses,
  onChangeCashExpenses: externalSetExpenses,
  debtsReceivables: externalDebts,
  onChangeDebtsReceivables: externalSetDebts,
}: FinanceScreenProps) {
  const [internalExpenses, setInternalExpenses] = useState<CashExpenseRecord[]>(
    []
  );
  const [internalDebts, setInternalDebts] = useState<DebtReceivableRecord[]>(
    []
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  const receiptFileInputRef = useRef<HTMLInputElement | null>(null);
  const physicalFileInputRef = useRef<HTMLInputElement | null>(null);
  const deletedExpenseIdsRef = useRef<Set<string>>(new Set());

  const expenses = externalExpenses ?? internalExpenses;
  const setExpenses = externalSetExpenses ?? setInternalExpenses;

  const debts = externalDebts ?? internalDebts;
  const setDebts = externalSetDebts ?? setInternalDebts;

  const supabaseConfig = useMemo(
    () => ({
      supabaseUrl,
      supabaseAnonKey,
      supabaseBucket,
      supabaseTable,
    }),
    [supabaseUrl, supabaseAnonKey, supabaseBucket, supabaseTable]
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const remote = await fetchFinanceTablesFromSupabase({
          brandName,
          config: supabaseConfig,
        });
        if (!active || !remote) return;
        const filteredExpenses = remote.expenses.filter(
          (item) => !deletedExpenseIdsRef.current.has(item.id)
        );
        setExpenses(filteredExpenses);
        setDebts(remote.debts);
      } catch {
        // Biarkan fallback state lokal tetap berjalan bila sinkronisasi awal gagal
      }
    })();
    return () => {
      active = false;
    };
  }, [brandName, supabaseConfig, setExpenses, setDebts]);

  const [selectedCategory, setSelectedCategory] =
    useState<ExpenseCategory>('BELANJA_KAOS');
  const [expenseDesc, setExpenseDesc] = useState<string>('');
  const [expenseAmountRaw, setExpenseAmountRaw] = useState<string>('');
  const [receiptProof, setReceiptProof] = useState<UploadedAssetProof | null>(
    null
  );
  const [receiptUriInput, setReceiptUriInput] = useState<string>('');
  const [physicalProof, setPhysicalProof] = useState<UploadedAssetProof | null>(
    null
  );
  const [physicalUriInput, setPhysicalUriInput] = useState<string>('');

  const [showProfitLossSummary, setShowProfitLossSummary] =
    useState<boolean>(true);

  const [debtType, setDebtType] = useState<DebtReceivableType>('PIUTANG');
  const [partyName, setPartyName] = useState<string>('');
  const [partyPhone, setPartyPhone] = useState<string>('');
  const [debtDesc, setDebtDesc] = useState<string>('');
  const [debtAmountRaw, setDebtAmountRaw] = useState<string>('');
  const [debtPaidRaw, setDebtPaidRaw] = useState<string>('0');

  const safeOrders = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders]
  );

  const resetExpenseForm = useCallback(() => {
    setEditingExpenseId(null);
    setExpenseDesc('');
    setExpenseAmountRaw('');
    setReceiptProof(null);
    setReceiptUriInput('');
    setPhysicalProof(null);
    setPhysicalUriInput('');
  }, []);

  const handleFileChange = useCallback(
    (
      e: React.ChangeEvent<HTMLInputElement>,
      kind: 'NOTA' | 'FISIK',
      onSet: (proof: UploadedAssetProof) => void
    ) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const reader = new FileReader();
      reader.onload = () => {
        const uri = typeof reader.result === 'string' ? reader.result : file.name;
        onSet({
          uri,
          name:
            file.name || `${kind.toLowerCase()}-${Date.now().toString(36)}.jpg`,
          mimeType: file.type || 'image/jpeg',
          uploadedAt: new Date().toISOString(),
        });
      };
      reader.onerror = () => {
        window.alert('Gagal membaca file bukti dari perangkat.');
      };
      reader.readAsDataURL(file);
    },
    []
  );

  const handlePickOrApplyProof = useCallback(
    (
      kind: 'NOTA' | 'FISIK',
      manualInput: string,
      onSet: (proof: UploadedAssetProof) => void
    ) => {
      const clean = manualInput.trim();
      if (clean) {
        onSet({
          uri: clean,
          name: clean.split('/').pop() || `${kind.toLowerCase()}-proof`,
          uploadedAt: new Date().toISOString(),
        });
        return;
      }

      if (kind === 'NOTA') {
        receiptFileInputRef.current?.click();
      } else {
        physicalFileInputRef.current?.click();
      }
    },
    []
  );

  const handleStartEditExpense = useCallback((exp: CashExpenseRecord) => {
    setEditingExpenseId(exp.id);
    setSelectedCategory(exp.category);
    setExpenseDesc(exp.description);
    setExpenseAmountRaw(String(Math.round(Number(exp.amount) || 0)));
    setReceiptProof(exp.receiptProof ?? null);
    setReceiptUriInput(exp.receiptProof?.uri || exp.receiptProof?.name || '');
    setPhysicalProof(exp.physicalProof ?? null);
    setPhysicalUriInput(exp.physicalProof?.uri || exp.physicalProof?.name || '');
  }, []);

  const handleDeleteExpense = useCallback(
    (exp: CashExpenseRecord) => {
      const confirmed = window.confirm(
        `Hapus "${exp.description}" (${formatRupiah(exp.amount)})?`
      );
      if (!confirmed) return;

      deletedExpenseIdsRef.current.add(exp.id);
      setExpenses((prev) => prev.filter((item) => item.id !== exp.id));
      if (editingExpenseId === exp.id) {
        resetExpenseForm();
      }

      void deleteCashExpenseFromSupabase({
        id: exp.id,
        brandName,
        config: supabaseConfig,
      }).then((ok) => {
        if (!ok) {
          deletedExpenseIdsRef.current.delete(exp.id);
        }
      });
    },
    [setExpenses, editingExpenseId, resetExpenseForm, brandName, supabaseConfig]
  );

  const handleSaveExpense = useCallback(() => {
    const cleanDesc = expenseDesc.trim();
    const numericAmount = parseDigits(expenseAmountRaw);

    if (!cleanDesc) {
      window.alert('Keterangan Kosong: Isi keterangan pengeluaran dahulu.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      window.alert('Nominal Tidak Valid: Masukkan nominal pengeluaran.');
      return;
    }

    const nowIso = new Date().toISOString();
    const cleanReceiptText = receiptUriInput.trim();
    const resolvedReceipt: UploadedAssetProof | null = receiptProof
      ? {
          ...receiptProof,
          uri: cleanReceiptText || receiptProof.uri,
        }
      : cleanReceiptText
        ? {
            uri: cleanReceiptText,
            name: cleanReceiptText.split('/').pop() || cleanReceiptText,
            uploadedAt: nowIso,
          }
        : null;

    const cleanPhysicalText = physicalUriInput.trim();
    const resolvedPhysical: UploadedAssetProof | null = physicalProof
      ? {
          ...physicalProof,
          uri: cleanPhysicalText || physicalProof.uri,
        }
      : cleanPhysicalText
        ? {
            uri: cleanPhysicalText,
            name: cleanPhysicalText.split('/').pop() || cleanPhysicalText,
            uploadedAt: nowIso,
          }
        : null;

    if (editingExpenseId) {
      const existing = expenses.find((item) => item.id === editingExpenseId);
      const updatedRecord: CashExpenseRecord = {
        ...(existing ?? {
          id: editingExpenseId,
          expenseDate: toTodayIso(),
          createdAt: nowIso,
          createdBy: operatorName,
        }),
        id: editingExpenseId,
        category: selectedCategory,
        description: cleanDesc,
        amount: numericAmount,
        receiptProof: resolvedReceipt,
        physicalProof: resolvedPhysical,
        updatedAt: nowIso,
      };

      deletedExpenseIdsRef.current.delete(updatedRecord.id);
      setExpenses((prev) =>
        prev.map((item) => (item.id === editingExpenseId ? updatedRecord : item))
      );
      void upsertCashExpenseToSupabase({
        record: updatedRecord,
        brandName,
        config: supabaseConfig,
      });
      resetExpenseForm();
      window.alert(
        `Kas Keluar Diperbarui: ${formatRupiah(numericAmount)} berhasil diperbarui.`
      );
      return;
    }

    const newRecord: CashExpenseRecord = {
      id: uid('EXP'),
      category: selectedCategory,
      description: cleanDesc,
      amount: numericAmount,
      expenseDate: toTodayIso(),
      receiptProof: resolvedReceipt,
      physicalProof: resolvedPhysical,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: operatorName,
    };

    deletedExpenseIdsRef.current.delete(newRecord.id);
    setExpenses((prev) => [newRecord, ...prev]);
    void upsertCashExpenseToSupabase({
      record: newRecord,
      brandName,
      config: supabaseConfig,
    });

    resetExpenseForm();
    window.alert(
      `Kas Keluar Tersimpan: ${formatRupiah(numericAmount)} tercatat pada kategori terpilih.`
    );
  }, [
    expenseDesc,
    expenseAmountRaw,
    receiptUriInput,
    receiptProof,
    physicalUriInput,
    physicalProof,
    editingExpenseId,
    expenses,
    operatorName,
    selectedCategory,
    setExpenses,
    brandName,
    supabaseConfig,
    resetExpenseForm,
  ]);

  const validOrders = useMemo(
    () =>
      safeOrders.filter((o) => {
        const st = resolveOrderStatus(o);
        return st !== 'CANCEL' && st !== 'DRAFT';
      }),
    [safeOrders]
  );

  const shirtShoppingExpenses = useMemo(
    () => expenses.filter((e) => e.category === 'BELANJA_KAOS'),
    [expenses]
  );

  const dtfShoppingExpenses = useMemo(
    () => expenses.filter((e) => e.category === 'BELANJA_DTF'),
    [expenses]
  );

  const otherAndOverheadExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          e.category === 'BAHAN_PENOLONG_UTENSIL' ||
          e.category === 'EKSPEDISI_OPERASIONAL' ||
          e.category === 'OVERHEAD'
      ),
    [expenses]
  );

  const profitLoss = useMemo<ProfitLossBreakdown>(() => {
    const salesTurnover = sumAmounts(validOrders, (o) => o.totalSellPrice);
    const shirtShoppingTotal = sumAmounts(
      shirtShoppingExpenses,
      (e) => e.amount
    );
    const dtfShoppingTotal = sumAmounts(dtfShoppingExpenses, (e) => e.amount);
    const otherAndOverheadTotal = sumAmounts(
      otherAndOverheadExpenses,
      (e) => e.amount
    );
    const netProfitActual =
      salesTurnover -
      shirtShoppingTotal -
      dtfShoppingTotal -
      otherAndOverheadTotal;

    return {
      salesTurnover,
      shirtShoppingTotal,
      dtfShoppingTotal,
      otherAndOverheadTotal,
      netProfitActual,
    };
  }, [
    validOrders,
    shirtShoppingExpenses,
    dtfShoppingExpenses,
    otherAndOverheadExpenses,
  ]);

  const combinedDebtReceivables = useMemo<DebtReceivableRecord[]>(() => {
    const orderReceivables: DebtReceivableRecord[] = [];

    for (const ord of validOrders) {
      const extOrder = ord as OrderRecord & {
        payment?: {
          paidAmount?: number;
          remainingBalance?: number;
          deadlineDate?: string;
        };
        paidAmount?: number;
        remainingBalance?: number;
        updatedAt?: string;
      };
      const total = Number(ord.totalSellPrice) || 0;
      const paid = Number(
        extOrder.payment?.paidAmount ?? extOrder.paidAmount ?? 0
      );
      const explicitRemaining = Number(
        extOrder.payment?.remainingBalance ?? extOrder.remainingBalance ?? NaN
      );
      const rem = Number.isFinite(explicitRemaining)
        ? Math.max(0, explicitRemaining)
        : Math.max(0, total - paid);

      if (rem > 0) {
        const statusLabel = resolveOrderStatus(ord);
        const creator = getOrderCreator(ord, operatorName);
        orderReceivables.push({
          id: `PIU-ORD-${ord.id}`,
          type: 'PIUTANG',
          partyName: ord.customerName || 'Konsumen Umum',
          partyPhone: ord.customerPhone,
          referenceOrderId: ord.id,
          description: `Sisa tagihan order ${ord.id} (${statusLabel}) • Akun: ${creator}`,
          totalAmount: total,
          paidAmount: Math.max(0, Math.min(total, paid)),
          remainingAmount: rem,
          dueDate: extOrder.payment?.deadlineDate,
          status: 'BELUM_LUNAS',
          createdAt: ord.createdAt,
          updatedAt: extOrder.updatedAt ?? ord.createdAt,
          createdBy: creator,
        });
      }
    }

    return [...debts, ...orderReceivables];
  }, [validOrders, debts, operatorName]);

  const totalPiutang = useMemo(
    () =>
      sumAmounts(
        combinedDebtReceivables.filter(
          (d) => d.type === 'PIUTANG' && d.status !== 'LUNAS'
        ),
        (d) => d.remainingAmount
      ),
    [combinedDebtReceivables]
  );

  const totalHutang = useMemo(
    () =>
      sumAmounts(
        combinedDebtReceivables.filter(
          (d) => d.type === 'HUTANG' && d.status !== 'LUNAS'
        ),
        (d) => d.remainingAmount
      ),
    [combinedDebtReceivables]
  );

  const handleAddDebtReceivable = useCallback(() => {
    const cleanParty = partyName.trim();
    const totalVal = parseDigits(debtAmountRaw);
    const paidVal = Math.max(0, parseDigits(debtPaidRaw));

    if (!cleanParty) {
      window.alert(
        'Nama Wajib Diisi: Masukkan nama konsumen / pihak terkait.'
      );
      return;
    }
    if (!Number.isFinite(totalVal) || totalVal <= 0) {
      window.alert(
        'Nominal Tidak Valid: Masukkan nominal hutang/piutang.'
      );
      return;
    }

    const actualPaid = Math.min(totalVal, paidVal);
    const remaining = Math.max(0, totalVal - actualPaid);
    const nowIso = new Date().toISOString();

    const record: DebtReceivableRecord = {
      id: uid(debtType === 'PIUTANG' ? 'PIU' : 'HTG'),
      type: debtType,
      partyName: cleanParty,
      partyPhone: partyPhone.trim() || undefined,
      description:
        debtDesc.trim() ||
        (debtType === 'PIUTANG' ? 'Piutang konsumen' : 'Hutang operasional'),
      totalAmount: totalVal,
      paidAmount: actualPaid,
      remainingAmount: remaining,
      status: remaining === 0 ? 'LUNAS' : 'BELUM_LUNAS',
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: operatorName,
    };

    setDebts((prev) => [record, ...prev]);
    void upsertDebtReceivableToSupabase({
      record,
      brandName,
      config: supabaseConfig,
    });

    setPartyName('');
    setPartyPhone('');
    setDebtDesc('');
    setDebtAmountRaw('');
    setDebtPaidRaw('0');
  }, [
    partyName,
    debtAmountRaw,
    debtPaidRaw,
    debtType,
    partyPhone,
    debtDesc,
    operatorName,
    brandName,
    supabaseConfig,
    setDebts,
  ]);

  const handleMarkSettled = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      setDebts((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const updated: DebtReceivableRecord = {
            ...item,
            paidAmount: item.totalAmount,
            remainingAmount: 0,
            status: 'LUNAS',
            updatedAt: nowIso,
          };
          void upsertDebtReceivableToSupabase({
            record: updated,
            brandName,
            config: supabaseConfig,
          });
          return updated;
        })
      );
    },
    [setDebts, brandName, supabaseConfig]
  );

  const handleExportFinance = useCallback(
    async (format: 'PDF' | 'CSV') => {
      if (isExporting) return;
      setIsExporting(true);
      try {
        if (format === 'PDF') {
          const res = await exportFinancePdf({
            brandName,
            operatorName,
            categoryLabels: CATEGORY_LABEL_MAP,
            profitLoss,
            expenses,
            orders: safeOrders,
            debtsReceivables: combinedDebtReceivables,
            totalPiutang,
            totalHutang,
            supabaseConfig,
          });

          if (!res.ok) {
            window.alert(
              `Gagal Cetak PDF: ${res.reason || 'PDF gagal dibuat.'}`
            );
          }
          return;
        }

        const res = await exportFinanceCsv({
          brandName,
          operatorName,
          profitLoss,
          expenses,
          orders: safeOrders,
          debtsReceivables: combinedDebtReceivables,
          totalPiutang,
          totalHutang,
          supabaseConfig,
        });

        if (!res.ok) {
          window.alert(`Gagal Ekspor CSV: ${res.reason || 'CSV gagal dibuat.'}`);
        }
      } catch (err) {
        window.alert(
          `Gagal Ekspor ${format}: ${
            err instanceof Error
              ? err.message
              : 'Terjadi kesalahan saat mengekspor.'
          }`
        );
      } finally {
        setIsExporting(false);
      }
    },
    [
      isExporting,
      supabaseConfig,
      brandName,
      operatorName,
      profitLoss,
      expenses,
      safeOrders,
      combinedDebtReceivables,
      totalPiutang,
      totalHutang,
    ]
  );

  return (
    <div className="w-full flex flex-col gap-3.5 pb-24">
      <input
        ref={receiptFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) =>
          handleFileChange(e, 'NOTA', (proof) => {
            setReceiptProof(proof);
            setReceiptUriInput(proof.uri);
          })
        }
        className="hidden"
      />
      <input
        ref={physicalFileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) =>
          handleFileChange(e, 'FISIK', (proof) => {
            setPhysicalProof(proof);
            setPhysicalUriInput(proof.uri);
          })
        }
        className="hidden"
      />

      {/* KAS KELUAR */}
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PALETTE.navy }}
          >
            {editingExpenseId
              ? 'Edit Kas Keluar'
              : 'Finance & Rekap Pengeluaran (Kas Keluar)'}
          </h2>
          {editingExpenseId && (
            <button
              type="button"
              aria-label="Batal edit kas keluar"
              onClick={resetExpenseForm}
              className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 cursor-pointer"
              style={{
                backgroundColor: PALETTE.navySoft,
                color: PALETTE.navy,
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className="px-3.5 py-2 rounded-full text-xs font-extrabold cursor-pointer transition"
                style={{
                  backgroundColor: active ? PALETTE.pink : PALETTE.navySoft,
                  color: active ? PALETTE.white : PALETTE.navy,
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-expense-desc"
            className="text-xs font-bold"
            style={{ color: PALETTE.navy }}
          >
            Keterangan Pengeluaran
          </label>
          <input
            id="kaoslab-expense-desc"
            type="text"
            value={expenseDesc}
            onChange={(e) => setExpenseDesc(e.target.value)}
            placeholder="Contoh: Beli kaos combed 24s hitam, cetak DTF 3m, plastik packing..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-expense-amount"
            className="text-xs font-bold"
            style={{ color: PALETTE.navy }}
          >
            Nominal (Rp)
          </label>
          <input
            id="kaoslab-expense-amount"
            type="text"
            inputMode="numeric"
            value={expenseAmountRaw}
            onChange={(e) =>
              setExpenseAmountRaw(e.target.value.replace(/[^\d]/g, ''))
            }
            placeholder="Contoh: 250000"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
          {parseDigits(expenseAmountRaw) > 0 && (
            <span
              className="text-[11px] font-semibold"
              style={{ color: PALETTE.navyMuted }}
            >
              {formatRupiah(parseDigits(expenseAmountRaw))}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-receipt-input"
            className="text-xs font-bold"
            style={{ color: PALETTE.navy }}
          >
            Upload Bukti Nota
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="kaoslab-receipt-input"
              type="text"
              value={receiptUriInput}
              onChange={(e) => setReceiptUriInput(e.target.value)}
              placeholder="Link / nama foto bukti nota..."
              className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PALETTE.canvas,
                borderColor: PALETTE.border,
                color: PALETTE.navy,
              }}
            />
            <button
              type="button"
              onClick={() =>
                handlePickOrApplyProof('NOTA', receiptUriInput, (proof) => {
                  setReceiptProof(proof);
                  setReceiptUriInput(proof.uri);
                })
              }
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer"
              style={{
                backgroundColor: PALETTE.navySoft,
                color: PALETTE.navy,
              }}
            >
              Pilih Nota
            </button>
            {(receiptProof || receiptUriInput) && (
              <button
                type="button"
                aria-label="Hapus bukti nota"
                onClick={() => {
                  setReceiptProof(null);
                  setReceiptUriInput('');
                }}
                className="px-3 py-2.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                style={{
                  backgroundColor: PALETTE.dangerSoft,
                  color: PALETTE.dangerText,
                }}
              >
                Hapus
              </button>
            )}
          </div>
          {receiptProof && (
            <div className="mt-1.5 flex flex-col gap-1">
              <span className="text-xs" style={{ color: PALETTE.navyMuted }}>
                Nota: {receiptProof.name || receiptProof.uri}
              </span>
              {/^https?:\/\/|^data:image\/|^blob:/i.test(receiptProof.uri) && (
                <img
                  src={receiptProof.uri}
                  alt="Bukti Nota"
                  className="w-full h-28 rounded-[10px] object-contain"
                  style={{ backgroundColor: PALETTE.canvas }}
                />
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="kaoslab-physical-input"
            className="text-xs font-bold"
            style={{ color: PALETTE.navy }}
          >
            Upload Bukti Fisik Barang
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="kaoslab-physical-input"
              type="text"
              value={physicalUriInput}
              onChange={(e) => setPhysicalUriInput(e.target.value)}
              placeholder="Link / nama foto bukti fisik barang..."
              className="flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
              style={{
                backgroundColor: PALETTE.canvas,
                borderColor: PALETTE.border,
                color: PALETTE.navy,
              }}
            />
            <button
              type="button"
              onClick={() =>
                handlePickOrApplyProof('FISIK', physicalUriInput, (proof) => {
                  setPhysicalProof(proof);
                  setPhysicalUriInput(proof.uri);
                })
              }
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold shrink-0 cursor-pointer"
              style={{
                backgroundColor: PALETTE.navySoft,
                color: PALETTE.navy,
              }}
            >
              Bukti Fisik
            </button>
            {(physicalProof || physicalUriInput) && (
              <button
                type="button"
                aria-label="Hapus bukti fisik barang"
                onClick={() => {
                  setPhysicalProof(null);
                  setPhysicalUriInput('');
                }}
                className="px-3 py-2.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                style={{
                  backgroundColor: PALETTE.dangerSoft,
                  color: PALETTE.dangerText,
                }}
              >
                Hapus
              </button>
            )}
          </div>
          {physicalProof && (
            <div className="mt-1.5 flex flex-col gap-1">
              <span className="text-xs" style={{ color: PALETTE.navyMuted }}>
                Fisik Barang: {physicalProof.name || physicalProof.uri}
              </span>
              {/^https?:\/\/|^data:image\/|^blob:/i.test(physicalProof.uri) && (
                <img
                  src={physicalProof.uri}
                  alt="Bukti Fisik Barang"
                  className="w-full h-28 rounded-[10px] object-contain"
                  style={{ backgroundColor: PALETTE.canvas }}
                />
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleSaveExpense}
          className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white cursor-pointer mt-1"
          style={{ backgroundColor: PALETTE.pink }}
        >
          {editingExpenseId
            ? 'Simpan Perubahan Kas Keluar'
            : 'Simpan Kas Keluar'}
        </button>

        {expenses.length > 0 && (
          <div className="mt-2 flex flex-col gap-2">
            <div
              className="text-xs font-bold"
              style={{ color: PALETTE.navy }}
            >
              Riwayat Kas Keluar ({expenses.length})
            </div>
            {expenses.map((exp) => (
              <div
                key={exp.id}
                className="rounded-2xl p-3 border flex flex-col gap-1.5"
                style={{
                  backgroundColor: PALETTE.canvas,
                  borderColor:
                    editingExpenseId === exp.id
                      ? PALETTE.pink
                      : PALETTE.border,
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span
                      className="text-[11px] font-extrabold"
                      style={{ color: PALETTE.pinkDark }}
                    >
                      {CATEGORY_LABEL_MAP[exp.category] ?? exp.category} •{' '}
                      {exp.expenseDate || '-'}
                    </span>
                    <span
                      className="text-xs sm:text-sm font-bold break-words"
                      style={{ color: PALETTE.navy }}
                    >
                      {exp.description}
                    </span>
                  </div>
                  <span
                    className="text-xs sm:text-sm font-extrabold shrink-0"
                    style={{ color: PALETTE.navy }}
                  >
                    {formatRupiah(exp.amount)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span
                    className="text-[11px] truncate"
                    style={{ color: PALETTE.navyMuted }}
                  >
                    Oleh: {exp.createdBy || operatorName}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${exp.description}`}
                      onClick={() => handleStartEditExpense(exp)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: PALETTE.navySoft,
                        color: PALETTE.navy,
                      }}
                    >
                      <Pencil size={12} />
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Hapus ${exp.description}`}
                      onClick={() => handleDeleteExpense(exp)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: PALETTE.dangerSoft,
                        color: PALETTE.dangerText,
                      }}
                    >
                      <Trash2 size={12} />
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RINGKASAN LABA RUGI */}
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PALETTE.navy }}
          >
            Ringkasan Laba Rugi Aktual
          </h2>
          <button
            type="button"
            onClick={() => setShowProfitLossSummary((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: PALETTE.navySoft,
              color: PALETTE.navy,
            }}
          >
            {showProfitLossSummary ? <EyeOff size={14} /> : <Eye size={14} />}
            {showProfitLossSummary ? 'Sembunyikan' : 'Tampilkan'}
          </button>
        </div>

        {showProfitLossSummary && (
          <div className="flex flex-col gap-2">
            <div
              className="rounded-xl p-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: PALETTE.canvas }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.navyMuted }}
              >
                Omset Penjualan ({validOrders.length} order aktif)
              </span>
              <span
                className="text-xs sm:text-sm font-extrabold"
                style={{ color: PALETTE.navy }}
              >
                {formatRupiah(profitLoss.salesTurnover)}
              </span>
            </div>

            <div
              className="rounded-xl p-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: PALETTE.canvas }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.navyMuted }}
              >
                Belanja Kaos
              </span>
              <span
                className="text-xs sm:text-sm font-bold"
                style={{ color: PALETTE.dangerText }}
              >
                - {formatRupiah(profitLoss.shirtShoppingTotal)}
              </span>
            </div>

            <div
              className="rounded-xl p-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: PALETTE.canvas }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.navyMuted }}
              >
                Belanja Cetak DTF
              </span>
              <span
                className="text-xs sm:text-sm font-bold"
                style={{ color: PALETTE.dangerText }}
              >
                - {formatRupiah(profitLoss.dtfShoppingTotal)}
              </span>
            </div>

            <div
              className="rounded-xl p-3 flex items-center justify-between gap-2"
              style={{ backgroundColor: PALETTE.canvas }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: PALETTE.navyMuted }}
              >
                Bahan Penolong, Ekspedisi &amp; Overhead
              </span>
              <span
                className="text-xs sm:text-sm font-bold"
                style={{ color: PALETTE.dangerText }}
              >
                - {formatRupiah(profitLoss.otherAndOverheadTotal)}
              </span>
            </div>

            <div
              className="rounded-xl p-3.5 border flex items-center justify-between gap-2"
              style={{
                backgroundColor:
                  profitLoss.netProfitActual >= 0
                    ? PALETTE.successSoft
                    : PALETTE.dangerSoft,
                borderColor:
                  profitLoss.netProfitActual >= 0 ? '#86EFAC' : '#FECACA',
              }}
            >
              <span
                className="text-xs sm:text-sm font-extrabold"
                style={{
                  color:
                    profitLoss.netProfitActual >= 0
                      ? PALETTE.successText
                      : PALETTE.dangerText,
                }}
              >
                Laba / Rugi Bersih Aktual
              </span>
              <span
                className="text-sm sm:text-base font-extrabold"
                style={{
                  color:
                    profitLoss.netProfitActual >= 0
                      ? PALETTE.successText
                      : PALETTE.dangerText,
                }}
              >
                {formatRupiah(profitLoss.netProfitActual)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* HUTANG & PIUTANG */}
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <h2
          className="text-sm sm:text-base font-extrabold"
          style={{ color: PALETTE.navy }}
        >
          Buku Hutang &amp; Piutang
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div
            className="rounded-2xl p-3.5 border flex flex-col gap-0.5"
            style={{
              backgroundColor: PALETTE.pinkSoft,
              borderColor: PALETTE.pinkBorder,
            }}
          >
            <span
              className="text-[11px] font-bold"
              style={{ color: PALETTE.pinkDark }}
            >
              Total Piutang Aktif (Tagihan Masuk)
            </span>
            <span
              className="text-sm sm:text-base font-extrabold"
              style={{ color: PALETTE.pinkDark }}
            >
              {formatRupiah(totalPiutang)}
            </span>
          </div>

          <div
            className="rounded-2xl p-3.5 border flex flex-col gap-0.5"
            style={{
              backgroundColor: PALETTE.navySoft,
              borderColor: PALETTE.border,
            }}
          >
            <span
              className="text-[11px] font-bold"
              style={{ color: PALETTE.navyMuted }}
            >
              Total Hutang Aktif (Kewajiban Keluar)
            </span>
            <span
              className="text-sm sm:text-base font-extrabold"
              style={{ color: PALETTE.navy }}
            >
              {formatRupiah(totalHutang)}
            </span>
          </div>
        </div>

        <div className="flex gap-2">
          {(['PIUTANG', 'HUTANG'] as DebtReceivableType[]).map((t) => {
            const active = debtType === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setDebtType(t)}
                className="flex-1 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                style={{
                  backgroundColor: active ? PALETTE.pink : PALETTE.navySoft,
                  color: active ? PALETTE.white : PALETTE.navy,
                }}
              >
                {t}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
            placeholder="Nama konsumen / vendor..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
          <input
            type="text"
            value={partyPhone}
            onChange={(e) => setPartyPhone(e.target.value)}
            placeholder="No. WA (opsional)..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
        </div>

        <input
          type="text"
          value={debtDesc}
          onChange={(e) => setDebtDesc(e.target.value)}
          placeholder="Keterangan piutang / hutang..."
          className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
          style={{
            backgroundColor: PALETTE.canvas,
            borderColor: PALETTE.border,
            color: PALETTE.navy,
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={debtAmountRaw}
            onChange={(e) =>
              setDebtAmountRaw(e.target.value.replace(/[^\d]/g, ''))
            }
            placeholder="Total nominal (Rp)..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
          <input
            type="text"
            inputMode="numeric"
            value={debtPaidRaw}
            onChange={(e) =>
              setDebtPaidRaw(e.target.value.replace(/[^\d]/g, ''))
            }
            placeholder="Sudah dibayar / DP (Rp)..."
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PALETTE.canvas,
              borderColor: PALETTE.border,
              color: PALETTE.navy,
            }}
          />
        </div>

        <button
          type="button"
          onClick={handleAddDebtReceivable}
          className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: PALETTE.navy }}
        >
          <Plus size={16} />
          Tambah Catatan {debtType === 'PIUTANG' ? 'Piutang' : 'Hutang'}
        </button>

        {combinedDebtReceivables.length > 0 && (
          <div className="mt-1 flex flex-col gap-2">
            {combinedDebtReceivables.map((item) => {
              const isManualItem = !item.id.startsWith('PIU-ORD-');
              return (
                <div
                  key={item.id}
                  className="rounded-2xl p-3 border flex flex-col gap-1"
                  style={{
                    backgroundColor: PALETTE.canvas,
                    borderColor: PALETTE.border,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span
                        className="text-[11px] font-extrabold"
                        style={{
                          color:
                            item.type === 'PIUTANG'
                              ? PALETTE.pinkDark
                              : PALETTE.navy,
                        }}
                      >
                        {item.type} • {item.partyName} • {item.status}
                      </span>
                      <span
                        className="text-xs font-semibold break-words"
                        style={{ color: PALETTE.navy }}
                      >
                        {item.description}
                      </span>
                    </div>
                    <span
                      className="text-xs sm:text-sm font-extrabold shrink-0"
                      style={{ color: PALETTE.navy }}
                    >
                      Sisa {formatRupiah(item.remainingAmount)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span
                      className="text-[11px]"
                      style={{ color: PALETTE.navyMuted }}
                    >
                      Total {formatRupiah(item.totalAmount)} • Terbayar{' '}
                      {formatRupiah(item.paidAmount)}
                    </span>
                    {isManualItem && item.status !== 'LUNAS' && (
                      <button
                        type="button"
                        onClick={() => handleMarkSettled(item.id)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                        style={{
                          backgroundColor: PALETTE.successSoft,
                          color: PALETTE.successText,
                        }}
                      >
                        <CheckCircle2 size={12} />
                        Tandai Lunas
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* EKSPOR LAPORAN */}
      <div
        className="w-full rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3"
        style={{
          backgroundColor: PALETTE.white,
          borderColor: PALETTE.border,
        }}
      >
        <h2
          className="text-sm sm:text-base font-extrabold"
          style={{ color: PALETTE.navy }}
        >
          Ekspor Laporan Keuangan
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => {
              void handleExportFinance('PDF');
            }}
            className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: PALETTE.pink }}
          >
            <FileText size={16} />
            {isExporting ? 'Memproses...' : 'Cetak / Ekspor PDF'}
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => {
              void handleExportFinance('CSV');
            }}
            className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: PALETTE.navySoft,
              color: PALETTE.navy,
            }}
          >
            <Download size={16} />
            {isExporting ? 'Memproses...' : 'Ekspor CSV'}
          </button>
        </div>
      </div>
    </div>
  );
}
