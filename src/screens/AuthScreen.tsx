import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  type ActiveOperatorSession,
  authenticateKaosLabUser,
  DEFAULT_OWNER_ACCOUNTS,
  type KaosLabRole,
  type KaosLabUserAccount,
} from '../authStaff';
import kaoslabLogo from '../assets/kaoslab.png';


export type AuthRole = 'ADMIN' | 'GUEST_ORDER' | 'OWNER' | 'STAFF';

export interface AuthSession {
  role: AuthRole;
  operatorName: string;
  authenticatedAt: string;
  userId?: string;
  kaosLabRole?: KaosLabRole;
  canManageStock?: boolean;
  canUpdateOrderStatus?: boolean;
}

export interface AuthScreenProps {
  onAuthenticated: (session: AuthSession) => void;
  accounts?: KaosLabUserAccount[];
  adminPin?: string;
  brandName?: string;
  logoSrc?: string;
}

const DEFAULT_ADMIN_PIN = '123456';

const PND_AUTH = {
  white: '#FFFFFF',
  canvas: '#F8FAFC',
  navy: '#0F1E3A',
  navyMuted: '#475569',
  navySoft: '#EEF2F8',
  pink: '#EC4899',
  pinkDark: '#BE185D',
  pinkSoft: '#FDF2F8',
  border: '#DCE3EE',
};

export default function AuthScreen({
  onAuthenticated,
  accounts,
  adminPin = DEFAULT_ADMIN_PIN,
  brandName = 'KAOSLAB',
  logoSrc,
}: AuthScreenProps) {
  const availableAccounts = useMemo<KaosLabUserAccount[]>(() => {
    if (accounts && accounts.length > 0) {
      return accounts;
    }
    return DEFAULT_OWNER_ACCOUNTS.map((acc) =>
      acc.id === 'USR-OWNER-RAMA' ? { ...acc, pin: adminPin || acc.pin } : acc
    );
  }, [accounts, adminPin]);

  const [selectedRole, setSelectedRole] = useState<KaosLabRole>('OWNER');
  const roleAccounts = useMemo(
    () =>
      availableAccounts.filter(
        (acc) => acc.role === selectedRole && acc.isActive
      ),
    [availableAccounts, selectedRole]
  );

  const [selectedUserId, setSelectedUserId] = useState<string>(
    roleAccounts[0]?.id ?? ''
  );
  const [pinInput, setPinInput] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [logoLoadFailed, setLogoLoadFailed] = useState<boolean>(false);

  useEffect(() => {
    if (!roleAccounts.some((a) => a.id === selectedUserId)) {
      setSelectedUserId(roleAccounts[0]?.id ?? '');
    }
  }, [roleAccounts, selectedUserId]);

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [logoSrc]);

  const activeAccount = useMemo(
    () => roleAccounts.find((a) => a.id === selectedUserId) ?? roleAccounts[0],
    [roleAccounts, selectedUserId]
  );

  const handleSelectRole = useCallback(
    (role: KaosLabRole) => {
      setSelectedRole(role);
      setPinInput('');
      setErrorText('');
      const first = availableAccounts.find(
        (a) => a.role === role && a.isActive
      );
      setSelectedUserId(first?.id ?? '');
    },
    [availableAccounts]
  );

  const handleLogin = useCallback(() => {
    if (!activeAccount) {
      setErrorText(
        selectedRole === 'STAFF'
          ? 'Belum ada akun STAFF aktif. Masuk sebagai OWNER untuk membuat akun staff.'
          : 'Belum ada akun OWNER aktif.'
      );
      return;
    }

    const result = authenticateKaosLabUser({
  accounts: availableAccounts,
  userId: activeAccount.id,
  pin: pinInput,
});

if (result.ok === false) {
  setErrorText(result.reason);
  return;
}


    const opSession: ActiveOperatorSession = result.session;
    setErrorText('');
    setPinInput('');
    onAuthenticated({
      role: opSession.role === 'OWNER' ? 'ADMIN' : 'STAFF',
      kaosLabRole: opSession.role,
      userId: opSession.userId,
      operatorName: opSession.name,
      canManageStock: opSession.canManageStock,
      canUpdateOrderStatus: opSession.canUpdateOrderStatus,
      authenticatedAt: opSession.loggedInAt,
    });
  }, [activeAccount, availableAccounts, pinInput, selectedRole, onAuthenticated]);

  const handleDemoQuickFill = useCallback(() => {
    if (!activeAccount) {
      window.alert('Pilih akun OWNER atau STAFF terlebih dahulu.');
      return;
    }
    setErrorText('');
    setPinInput(activeAccount.pin);
  }, [activeAccount]);

  const handleSubmitForm = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      handleLogin();
    },
    [handleLogin]
  );

  return (
    <div
      className="w-full min-h-screen flex items-center justify-center px-5 py-7"
      style={{ backgroundColor: PND_AUTH.canvas }}
    >
      <div className="w-full max-w-md flex flex-col gap-5">
        {/* LOGO TENGAH & SLOGAN */}
            <div className="flex flex-col items-center gap-2">
            <div
                className="w-24 h-24 rounded-3xl overflow-hidden flex items-center justify-center border-2"
                style={{
                backgroundColor: PND_AUTH.pinkSoft,
                borderColor: PND_AUTH.pink,
                }}
            >
                {!logoLoadFailed ? (
                <img
                    src={kaoslabLogo}
                    alt={brandName}
                    className="w-full h-full object-cover"
                    onError={() => setLogoLoadFailed(true)}
                />
                ) : (
                <span
                    className="text-2xl font-extrabold"
                    style={{ color: PND_AUTH.navy }}
                >
                    KL
                </span>
                )}
          </div>

          <h1
            className="text-xl font-extrabold tracking-wide"
            style={{ color: PND_AUTH.navy }}
          >
            {brandName}
          </h1>

          <p
            className="text-[13px] font-medium text-center leading-5 max-w-[280px]"
            style={{ color: PND_AUTH.navyMuted }}
          >
            Sablon DTF Presisi, Order Kilat Tanpa Ribet
          </p>
        </div>

        {/* OPSI OWNER & STAFF */}
        <div
          className="flex rounded-full p-1 border gap-1.5"
          style={{
            backgroundColor: PND_AUTH.white,
            borderColor: PND_AUTH.border,
          }}
        >
          {(['OWNER', 'STAFF'] as KaosLabRole[]).map((role) => {
            const active = selectedRole === role;
            return (
              <button
                key={role}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectRole(role)}
                className="flex-1 py-2.5 rounded-full text-[13px] transition cursor-pointer truncate"
                style={{
                  backgroundColor: active
                    ? role === 'OWNER'
                      ? PND_AUTH.navy
                      : PND_AUTH.pink
                    : 'transparent',
                  color: active ? PND_AUTH.white : PND_AUTH.navyMuted,
                  fontWeight: active ? 800 : 700,
                }}
              >
                {role === 'OWNER' ? 'Owner' : 'Staff'}
              </button>
            );
          })}
        </div>

        {/* FORM LOGIN */}
        <form
          onSubmit={handleSubmitForm}
          className="rounded-3xl p-4 sm:p-5 border"
          style={{
            backgroundColor: PND_AUTH.white,
            borderColor: PND_AUTH.border,
          }}
        >
          <label
            className="block text-xs font-bold mb-2 mt-1"
            style={{ color: PND_AUTH.navy }}
          >
            Pilih Akun {selectedRole}
          </label>

          {roleAccounts.length === 0 ? (
            <p
              className="text-xs font-bold mt-2 mb-3.5"
              style={{ color: PND_AUTH.pinkDark }}
            >
              Belum ada akun {selectedRole} aktif.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 mb-3.5">
              {roleAccounts.map((acc) => {
                const isSelected = acc.id === activeAccount?.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedUserId(acc.id);
                      setErrorText('');
                    }}
                    className="px-3.5 py-2 rounded-full text-xs border transition cursor-pointer truncate max-w-full"
                    style={{
                      backgroundColor: isSelected
                        ? PND_AUTH.navy
                        : PND_AUTH.navySoft,
                      borderColor: isSelected
                        ? PND_AUTH.navy
                        : PND_AUTH.border,
                      color: isSelected ? PND_AUTH.white : PND_AUTH.navy,
                      fontWeight: isSelected ? 800 : 700,
                    }}
                  >
                    {acc.name}
                  </button>
                );
              })}
            </div>
          )}

          <label
            htmlFor="kaoslab-pin-input"
            className="block text-xs font-bold mb-2 mt-1"
            style={{ color: PND_AUTH.navy }}
          >
            PIN
          </label>

          <input
            id="kaoslab-pin-input"
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, ''));
              if (errorText) setErrorText('');
            }}
            placeholder="Masukkan PIN"
            maxLength={8}
            className="w-full rounded-[14px] px-3.5 py-3 text-sm border outline-none"
            style={{
              backgroundColor: PND_AUTH.canvas,
              borderColor: PND_AUTH.border,
              color: PND_AUTH.navy,
            }}
          />

          {errorText ? (
            <p
              className="text-xs font-bold mt-2"
              style={{ color: PND_AUTH.pinkDark }}
            >
              {errorText}
            </p>
          ) : null}

          <div className="flex gap-2.5 mt-4">
            <button
              type="button"
              onClick={handleDemoQuickFill}
              className="px-4 py-3 rounded-full text-xs font-extrabold border cursor-pointer shrink-0"
              style={{
                backgroundColor: PND_AUTH.navySoft,
                borderColor: PND_AUTH.border,
                color: PND_AUTH.navy,
              }}
            >
              Isi PIN
            </button>

            <button
              type="submit"
              className="flex-1 py-3 rounded-full text-[13px] font-extrabold cursor-pointer"
              style={{
                backgroundColor: PND_AUTH.pink,
                color: PND_AUTH.white,
              }}
            >
              Masuk
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
