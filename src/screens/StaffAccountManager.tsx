import { useMemo, useState } from 'react';
import {
  createOwnerAccountByOwner,
  createStaffAccountByOwner,
  deleteStaffAccountByOwner,
  type KaosLabRole,
  type KaosLabUserAccount,
  resetStaffPinByOwner,
  saveKaosLabAccountsToStorage,
  toggleStaffActiveByOwner,
} from '../authStaff';

export interface StaffAccountManagerProps {
  actorRole: KaosLabRole;
  actorName: string;
  accounts: KaosLabUserAccount[];
  onChangeAccounts: (next: KaosLabUserAccount[]) => void;
}

const PND_STAFF = {
  white: '#FFFFFF',
  surfaceSoft: '#F8FAFC',
  navy: '#0F1E3A',
  navyMid: '#1E3A5F',
  navySoft: '#EEF2F8',
  navyBorder: '#CBD5E1',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  pinkBorder: '#FBCFE8',
  border: '#DCE3EE',
};

const PIN_PATTERN = /^\d{4,8}$/;

export default function StaffAccountManager({
  actorRole,
  actorName,
  accounts,
  onChangeAccounts,
}: StaffAccountManagerProps) {
  const [accountName, setAccountName] = useState<string>('');
  const [accountPin, setAccountPin] = useState<string>('');
  const [accountRole, setAccountRole] = useState<'STAFF' | 'OWNER'>('STAFF');
  const [canManageStock, setCanManageStock] = useState<boolean>(true);
  const [canUpdateOrderStatus, setCanUpdateOrderStatus] =
    useState<boolean>(true);
  const [pinResetDrafts, setPinResetDrafts] = useState<Record<string, string>>(
    {}
  );
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  const visibleAccounts = useMemo(
    () => accounts.filter((u) => !deletedIds.includes(u.id)),
    [accounts, deletedIds]
  );

  const staffAccounts = useMemo(
    () => visibleAccounts.filter((u) => u.role === 'STAFF'),
    [visibleAccounts]
  );

  const ownerAccounts = useMemo(
    () => visibleAccounts.filter((u) => u.role === 'OWNER'),
    [visibleAccounts]
  );

  const activeAccountCount = useMemo(
    () => visibleAccounts.filter((u) => u.isActive).length,
    [visibleAccounts]
  );

  const commitAccounts = (next: KaosLabUserAccount[]) => {
    saveKaosLabAccountsToStorage(next);
    onChangeAccounts(next);
  };

  if (actorRole !== 'OWNER') {
    return (
      <div
        className="w-full min-w-0 rounded-[18px] p-4 border flex flex-col gap-2"
        style={{
          backgroundColor: PND_STAFF.white,
          borderColor: PND_STAFF.navyBorder,
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-[11px] border flex items-center justify-center text-sm shrink-0"
            style={{
              backgroundColor: PND_STAFF.pinkSoft,
              borderColor: PND_STAFF.pinkBorder,
            }}
          >
            🔒
          </span>
          <h3
            className="text-sm sm:text-base font-extrabold"
            style={{ color: PND_STAFF.navy }}
          >
            Manajemen Akun Staff
          </h3>
        </div>
        <p className="text-xs" style={{ color: PND_STAFF.navyMid }}>
          Menu pembuatan dan pengelolaan akun staff hanya tersedia untuk akun
          OWNER.
        </p>
      </div>
    );
  }

  const handleCreateAccount = () => {
    const trimmedName = accountName.trim();
    const cleanPin = accountPin.trim();

    if (!trimmedName) {
      window.alert('Nama Kosong: Masukkan nama akun terlebih dahulu.');
      return;
    }

    if (!PIN_PATTERN.test(cleanPin)) {
      window.alert('PIN Tidak Valid: PIN harus 4–8 digit angka.');
      return;
    }

    const duplicate = visibleAccounts.some(
      (u) => u.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      window.alert(
        `Akun Sudah Ada: Akun dengan nama "${trimmedName}" sudah terdaftar.`
      );
      return;
    }

    if (accountRole === 'OWNER') {
      const ownerResult = createOwnerAccountByOwner({
        actorRole,
        actorName,
        existingAccounts: visibleAccounts,
        ownerName: trimmedName,
        pin: cleanPin,
      });

      if (ownerResult.ok === false) {
        window.alert(`Gagal Membuat Akun OWNER: ${ownerResult.reason}`);
        return;
      }

      commitAccounts(ownerResult.accounts);
      setAccountName('');
      setAccountPin('');
      setAccountRole('STAFF');
      window.alert(
        `Akun OWNER Dibuat: Akun ${ownerResult.account.name} (OWNER) aktif dan siap digunakan.`
      );
      return;
    }

    const staffResult = createStaffAccountByOwner({
      actorRole,
      actorName,
      existingAccounts: visibleAccounts,
      staffName: trimmedName,
      pin: cleanPin,
      canManageStock,
      canUpdateOrderStatus,
    });

    if (staffResult.ok === false) {
      window.alert(`Gagal Membuat Akun STAFF: ${staffResult.reason}`);
      return;
    }

    commitAccounts(staffResult.accounts);
    setAccountName('');
    setAccountPin('');
    window.alert(
      `Akun STAFF Dibuat: Akun ${staffResult.account.name} (STAFF) aktif dan siap digunakan.`
    );
  };

  const handleToggleActive = (targetUser: KaosLabUserAccount) => {
    const result = toggleStaffActiveByOwner({
      actorRole,
      accounts: visibleAccounts,
      targetUserId: targetUser.id,
    });
    if (result.ok === false) {
      commitAccounts(
        visibleAccounts.map((u) =>
          u.id === targetUser.id
            ? { ...u, isActive: !u.isActive, updatedAt: new Date().toISOString() }
            : u
        )
      );
      return;
    }
    commitAccounts(result.accounts);
  };

  const handleResetPin = (targetUserId: string, accountLabel: string) => {
    const nextPin = (pinResetDrafts[targetUserId] ?? '').trim();
    const result = resetStaffPinByOwner({
      actorRole,
      accounts: visibleAccounts,
      targetUserId,
      newPin: nextPin,
    });

    if (result.ok === false) {
      window.alert(`Reset PIN Gagal: ${result.reason}`);
      return;
    }

    commitAccounts(result.accounts);
    setPinResetDrafts((prev) => ({ ...prev, [targetUserId]: '' }));
    window.alert(
      `PIN Diperbarui: PIN untuk ${accountLabel} berhasil diubah.`
    );
  };

  const handleDeleteAccount = (target: KaosLabUserAccount) => {
    setDeletedIds((prev) =>
      prev.includes(target.id) ? prev : [...prev, target.id]
    );

    const filtered = visibleAccounts.filter((u) => u.id !== target.id);
    const result = deleteStaffAccountByOwner({
      actorRole,
      accounts: visibleAccounts,
      targetUserId: target.id,
    });

    commitAccounts(result.ok ? result.accounts : filtered);
  };

  const renderAccountCard = (acc: KaosLabUserAccount, isOwnerCard: boolean) => {
    const statusLabel = acc.isActive ? 'AKTIF' : 'NONAKTIF';
    const orderPermLabel =
      acc.canUpdateOrderStatus !== false ? '✓ Status Order' : '✕ Status Order';
    const stockPermLabel =
      acc.canManageStock !== false ? '✓ Kelola Stok' : '✕ Kelola Stok';

    return (
      <div
        key={acc.id}
        className="rounded-2xl p-3 border flex flex-col gap-2"
        style={{
          backgroundColor: PND_STAFF.white,
          borderColor: isOwnerCard
            ? PND_STAFF.pinkBorder
            : PND_STAFF.navyBorder,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              className="w-8 h-8 rounded-[11px] border flex items-center justify-center text-sm shrink-0"
              style={{
                backgroundColor: isOwnerCard
                  ? PND_STAFF.pinkSoft
                  : PND_STAFF.navySoft,
                borderColor: isOwnerCard
                  ? PND_STAFF.pinkBorder
                  : PND_STAFF.navyBorder,
              }}
            >
              {isOwnerCard ? '👑' : '👤'}
            </span>
            <div className="min-w-0 flex-1">
              <div
                className="text-xs sm:text-sm font-extrabold truncate"
                style={{ color: PND_STAFF.navy }}
              >
                {acc.name}
              </div>
              <div
                className="text-[11px] font-bold truncate"
                style={{
                  color: isOwnerCard ? PND_STAFF.pinkDark : PND_STAFF.navyMid,
                }}
              >
                {acc.role} • PIN: {acc.pin}
              </div>
            </div>
          </div>

          <span
            className="text-[10px] font-extrabold px-2.5 py-1 rounded-full border shrink-0"
            style={{
              backgroundColor: acc.isActive
                ? PND_STAFF.navySoft
                : PND_STAFF.pinkSoft,
              borderColor: acc.isActive
                ? PND_STAFF.navyBorder
                : PND_STAFF.pinkBorder,
              color: acc.isActive ? PND_STAFF.navy : PND_STAFF.pinkDark,
            }}
          >
            {statusLabel}
          </span>
        </div>

        <p className="text-xs" style={{ color: PND_STAFF.navyMid }}>
          Dibuat oleh: {acc.createdBy ?? 'OWNER'}
        </p>

        {!isOwnerCard && (
          <div className="flex flex-wrap gap-1.5">
            <span
              className="text-[11px] font-bold px-2 py-0.5 rounded-lg"
              style={{
                backgroundColor: PND_STAFF.navySoft,
                color: PND_STAFF.navy,
              }}
            >
              {orderPermLabel}
            </span>
            <span
              className="text-[11px] font-bold px-2 py-0.5 rounded-lg"
              style={{
                backgroundColor: PND_STAFF.pinkSoft,
                color: PND_STAFF.pinkDark,
              }}
            >
              {stockPermLabel}
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            aria-label={`PIN baru untuk ${acc.name}`}
            value={pinResetDrafts[acc.id] ?? ''}
            onChange={(e) =>
              setPinResetDrafts((prev) => ({
                ...prev,
                [acc.id]: e.target.value.replace(/\D/g, ''),
              }))
            }
            placeholder="PIN baru (4-8 digit)"
            className="flex-1 min-w-0 rounded-xl px-3 py-2 text-xs border outline-none"
            style={{
              backgroundColor: PND_STAFF.surfaceSoft,
              borderColor: PND_STAFF.navyBorder,
              color: PND_STAFF.navy,
            }}
          />
          <button
            type="button"
            onClick={() => handleResetPin(acc.id, acc.name)}
            className="px-3 py-2 rounded-xl text-xs font-bold border shrink-0 cursor-pointer"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.navy,
              color: PND_STAFF.navy,
            }}
          >
            🔑 Reset PIN
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleToggleActive(acc)}
            className="flex-1 min-w-0 py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer"
            style={{
              backgroundColor: acc.isActive
                ? PND_STAFF.pinkSoft
                : PND_STAFF.navySoft,
              borderColor: acc.isActive
                ? PND_STAFF.pinkBorder
                : PND_STAFF.navyBorder,
              color: acc.isActive ? PND_STAFF.pinkDark : PND_STAFF.navy,
            }}
          >
            {acc.isActive ? '⏸ Nonaktifkan' : '▶ Aktifkan'}
          </button>

          <button
            type="button"
            onClick={() => handleDeleteAccount(acc)}
            className="py-2 px-3 rounded-xl text-xs font-bold border shrink-0 cursor-pointer"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.pinkBorder,
              color: PND_STAFF.pinkDark,
            }}
          >
            🗑 Hapus
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="w-full min-w-0 rounded-[20px] p-4 border flex flex-col gap-3"
      style={{
        backgroundColor: PND_STAFF.white,
        borderColor: PND_STAFF.navyBorder,
      }}
    >
      {/* HEADER + RINGKASAN */}
      <div
        className="rounded-2xl p-3 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_STAFF.navySoft,
          borderColor: PND_STAFF.navyBorder,
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="w-8 h-8 rounded-[11px] border flex items-center justify-center text-sm shrink-0"
            style={{
              backgroundColor: PND_STAFF.pinkSoft,
              borderColor: PND_STAFF.pinkBorder,
            }}
          >
            👥
          </span>
          <div className="min-w-0 flex-1">
            <h3
              className="text-sm sm:text-base font-extrabold"
              style={{ color: PND_STAFF.navy }}
            >
              Akun Owner &amp; Kelola Akun Staff
            </h3>
            <p className="text-[11px] truncate" style={{ color: PND_STAFF.navyMid }}>
              Owner terdaftar:{' '}
              {ownerAccounts.length > 0
                ? ownerAccounts.map((o) => o.name).join(', ')
                : 'Tidak ada'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div
            className="rounded-xl py-2 px-2.5 border"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.navyBorder,
            }}
          >
            <div
              className="text-[10px] font-bold"
              style={{ color: PND_STAFF.navyMid }}
            >
              OWNER
            </div>
            <div
              className="text-base font-extrabold"
              style={{ color: PND_STAFF.navy }}
            >
              {ownerAccounts.length}
            </div>
          </div>

          <div
            className="rounded-xl py-2 px-2.5 border"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.pinkBorder,
            }}
          >
            <div
              className="text-[10px] font-bold"
              style={{ color: PND_STAFF.pinkDark }}
            >
              STAFF
            </div>
            <div
              className="text-base font-extrabold"
              style={{ color: PND_STAFF.pinkDark }}
            >
              {staffAccounts.length}
            </div>
          </div>

          <div
            className="rounded-xl py-2 px-2.5 border"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.navyBorder,
            }}
          >
            <div
              className="text-[10px] font-bold"
              style={{ color: PND_STAFF.navyMid }}
            >
              AKTIF
            </div>
            <div
              className="text-base font-extrabold"
              style={{ color: PND_STAFF.navy }}
            >
              {activeAccountCount}
            </div>
          </div>
        </div>
      </div>

      {/* FORM BUAT AKUN */}
      <div
        className="rounded-2xl p-3 border flex flex-col gap-2.5"
        style={{
          backgroundColor: PND_STAFF.surfaceSoft,
          borderColor: PND_STAFF.border,
        }}
      >
        <span
          className="text-xs font-extrabold"
          style={{ color: PND_STAFF.navy }}
        >
          Buat Akun Baru
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={accountRole === 'STAFF'}
            onClick={() => setAccountRole('STAFF')}
            className="py-2 px-3 rounded-xl text-xs border cursor-pointer truncate"
            style={{
              backgroundColor:
                accountRole === 'STAFF' ? PND_STAFF.navy : PND_STAFF.white,
              borderColor:
                accountRole === 'STAFF'
                  ? PND_STAFF.navy
                  : PND_STAFF.navyBorder,
              color: accountRole === 'STAFF' ? PND_STAFF.white : PND_STAFF.navy,
              fontWeight: accountRole === 'STAFF' ? 800 : 700,
            }}
          >
            👤 Role: STAFF
          </button>

          <button
            type="button"
            aria-pressed={accountRole === 'OWNER'}
            onClick={() => setAccountRole('OWNER')}
            className="py-2 px-3 rounded-xl text-xs border cursor-pointer truncate"
            style={{
              backgroundColor:
                accountRole === 'OWNER' ? PND_STAFF.pink : PND_STAFF.white,
              borderColor:
                accountRole === 'OWNER'
                  ? PND_STAFF.pink
                  : PND_STAFF.pinkBorder,
              color:
                accountRole === 'OWNER' ? PND_STAFF.white : PND_STAFF.pinkDark,
              fontWeight: accountRole === 'OWNER' ? 800 : 700,
            }}
          >
            👑 Role: OWNER
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="staff-account-name"
            className="text-xs font-bold"
            style={{ color: PND_STAFF.navy }}
          >
            Nama Akun
          </label>
          <input
            id="staff-account-name"
            type="text"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder={
              accountRole === 'OWNER'
                ? 'Nama owner baru (contoh: Andi)'
                : 'Nama staff (contoh: Jubay)'
            }
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.navyBorder,
              color: PND_STAFF.navy,
            }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="staff-account-pin"
            className="text-xs font-bold"
            style={{ color: PND_STAFF.navy }}
          >
            PIN Akun (4-8 digit angka)
          </label>
          <input
            id="staff-account-pin"
            type="password"
            inputMode="numeric"
            maxLength={8}
            value={accountPin}
            onChange={(e) => setAccountPin(e.target.value.replace(/\D/g, ''))}
            placeholder="Contoh: 1234"
            className="w-full rounded-xl px-3.5 py-2.5 text-xs sm:text-sm border outline-none"
            style={{
              backgroundColor: PND_STAFF.white,
              borderColor: PND_STAFF.navyBorder,
              color: PND_STAFF.navy,
            }}
          />
        </div>

        {accountRole === 'STAFF' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={canUpdateOrderStatus}
              onClick={() => setCanUpdateOrderStatus((prev) => !prev)}
              className="py-2 px-3 rounded-xl text-xs border cursor-pointer truncate text-left"
              style={{
                backgroundColor: canUpdateOrderStatus
                  ? PND_STAFF.pinkSoft
                  : PND_STAFF.white,
                borderColor: canUpdateOrderStatus
                  ? PND_STAFF.pink
                  : PND_STAFF.border,
                color: canUpdateOrderStatus
                  ? PND_STAFF.pinkDark
                  : PND_STAFF.navy,
                fontWeight: canUpdateOrderStatus ? 800 : 700,
              }}
            >
              {canUpdateOrderStatus ? '✓' : '○'} 📦 Update Status Order
            </button>

            <button
              type="button"
              aria-pressed={canManageStock}
              onClick={() => setCanManageStock((prev) => !prev)}
              className="py-2 px-3 rounded-xl text-xs border cursor-pointer truncate text-left"
              style={{
                backgroundColor: canManageStock
                  ? PND_STAFF.pinkSoft
                  : PND_STAFF.white,
                borderColor: canManageStock
                  ? PND_STAFF.pink
                  : PND_STAFF.border,
                color: canManageStock ? PND_STAFF.pinkDark : PND_STAFF.navy,
                fontWeight: canManageStock ? 800 : 700,
              }}
            >
              {canManageStock ? '✓' : '○'} 📊 Kelola Stok
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleCreateAccount}
          className="w-full py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer mt-0.5"
          style={{
            backgroundColor:
              accountRole === 'OWNER' ? PND_STAFF.pink : PND_STAFF.navy,
            color: PND_STAFF.white,
          }}
        >
          + Buat Akun {accountRole}
        </button>
      </div>

      {/* DAFTAR AKUN OWNER */}
      <span
        className="text-xs font-extrabold"
        style={{ color: PND_STAFF.navy }}
      >
        Daftar Akun Owner ({ownerAccounts.length})
      </span>
      {ownerAccounts.map((own) => renderAccountCard(own, true))}

      {/* DAFTAR AKUN STAFF */}
      <span
        className="text-xs font-extrabold"
        style={{ color: PND_STAFF.navy }}
      >
        Daftar Akun Staff ({staffAccounts.length})
      </span>

      {staffAccounts.length === 0 ? (
        <div
          className="rounded-2xl p-3 border"
          style={{
            backgroundColor: PND_STAFF.pinkSoft,
            borderColor: PND_STAFF.pinkBorder,
          }}
        >
          <p className="text-xs" style={{ color: PND_STAFF.pinkDark }}>
            Belum ada akun staff. Buat akun staff baru melalui form di atas.
          </p>
        </div>
      ) : (
        staffAccounts.map((st) => renderAccountCard(st, false))
      )}
    </div>
  );
}
