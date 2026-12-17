export type KaosLabRole = 'OWNER' | 'STAFF';

export interface KaosLabUserAccount {
  id: string;
  name: string;
  role: KaosLabRole;
  /** PIN 4-8 digit untuk masuk ke aplikasi */
  pin: string;
  isActive: boolean;
  canManageStock?: boolean;
  canUpdateOrderStatus?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveOperatorSession {
  userId: string;
  name: string;
  role: KaosLabRole;
  canManageStock: boolean;
  canUpdateOrderStatus: boolean;
  loggedInAt: string;
}

export type AuthResult<T extends object = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; reason: string };

const PIN_REGEX = /^\d{4,8}$/;
const ACCOUNTS_STORAGE_KEY = '@kaoslab_user_accounts_v1';

export const DEFAULT_OWNER_ACCOUNTS: KaosLabUserAccount[] = [
  {
    id: 'USR-OWNER-RAMA',
    name: 'Rama',
    role: 'OWNER',
    pin: '0505',
    isActive: true,
    canManageStock: true,
    canUpdateOrderStatus: true,
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'USR-OWNER-CALVEEN',
    name: 'Calveen',
    role: 'OWNER',
    pin: '2222',
    isActive: true,
    canManageStock: true,
    canUpdateOrderStatus: true,
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'USR-OWNER-PUTRA',
    name: 'Putra',
    role: 'OWNER',
    pin: '3333',
    isActive: true,
    canManageStock: true,
    canUpdateOrderStatus: true,
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function randomToken(length = 4): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join('');
  }
  return Math.random().toString(36).slice(2, 2 + length);
}

function generateUniqueAccountId(prefix: 'USR-STAFF' | 'USR-OWNER'): string {
  return `${prefix}-${Date.now().toString(36)}-${randomToken(4)}`;
}

export function loadKaosLabAccountsFromStorage(
  fallbackAccounts: KaosLabUserAccount[] = DEFAULT_OWNER_ACCOUNTS
): KaosLabUserAccount[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as KaosLabUserAccount[];
        }
      }
    }
  } catch {
    // Fallback ke akun default
  }
  return fallbackAccounts;
}

export function saveKaosLabAccountsToStorage(
  accounts: readonly KaosLabUserAccount[]
): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    }
  } catch {
    // Abaikan error penyimpanan agar UI tetap aman
  }
}

function validateOwnerActor(
  actorRole: KaosLabRole,
  forbiddenMessage: string
): AuthResult {
  if (actorRole !== 'OWNER') {
    return { ok: false, reason: forbiddenMessage };
  }
  return { ok: true };
}

function validateNewAccountFields(params: {
  accounts: KaosLabUserAccount[];
  rawName: string;
  rawPin: string;
  roleLabel: string;
}): AuthResult<{ cleanName: string; cleanPin: string }> {
  const cleanName = params.rawName.trim();
  const cleanPin = params.rawPin.trim();

  if (cleanName.length < 2) {
    return {
      ok: false,
      reason: `Nama ${params.roleLabel} minimal 2 karakter.`,
    };
  }
  if (!PIN_REGEX.test(cleanPin)) {
    return {
      ok: false,
      reason: `PIN ${params.roleLabel} harus berupa angka 4 sampai 8 digit.`,
    };
  }

  const duplicateName = params.accounts.some(
    (u) => u.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicateName) {
    return {
      ok: false,
      reason: `Akun dengan nama "${cleanName}" sudah ada.`,
    };
  }

  return { ok: true, cleanName, cleanPin };
}

function createAccountByOwner(params: {
  actorRole: KaosLabRole;
  actorName: string;
  existingAccounts: KaosLabUserAccount[];
  rawName: string;
  rawPin: string;
  role: KaosLabRole;
  idPrefix: 'USR-STAFF' | 'USR-OWNER';
  roleLabel: string;
  prepend?: boolean;
  canManageStock?: boolean;
  canUpdateOrderStatus?: boolean;
}): AuthResult<{ account: KaosLabUserAccount; accounts: KaosLabUserAccount[] }> {
  const roleCheck = validateOwnerActor(
    params.actorRole,
    `Hanya OWNER yang dapat membuat akun ${params.role}.`
  );
  if (roleCheck.ok === false) return roleCheck;

  const fieldsCheck = validateNewAccountFields({
    accounts: params.existingAccounts,
    rawName: params.rawName,
    rawPin: params.rawPin,
    roleLabel: params.roleLabel,
  });
  if (fieldsCheck.ok === false) return fieldsCheck;

  const { cleanName, cleanPin } = fieldsCheck;
  const isOwner = params.role === 'OWNER';
  const nowIso = new Date().toISOString();
  const account: KaosLabUserAccount = {
    id: generateUniqueAccountId(params.idPrefix),
    name: cleanName,
    role: params.role,
    pin: cleanPin,
    isActive: true,
    canManageStock: isOwner ? true : (params.canManageStock ?? true),
    canUpdateOrderStatus: isOwner
      ? true
      : (params.canUpdateOrderStatus ?? true),
    createdBy: params.actorName,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const accounts = params.prepend
    ? [account, ...params.existingAccounts]
    : [...params.existingAccounts, account];

  return { ok: true, account, accounts };
}

export function authenticateKaosLabUser(params: {
  accounts: KaosLabUserAccount[];
  userId: string;
  pin: string;
}): AuthResult<{ session: ActiveOperatorSession }> {
  const cleanPin = params.pin.trim();
  if (!cleanPin) {
    return { ok: false, reason: 'PIN wajib diisi.' };
  }

  const account = params.accounts.find((u) => u.id === params.userId);
  if (!account) {
    return { ok: false, reason: 'Akun tidak ditemukan.' };
  }

  if (!account.isActive) {
    return {
      ok: false,
      reason: `Akun ${account.name} (${account.role}) sedang dinonaktifkan.`,
    };
  }

  if (account.pin !== cleanPin) {
    return { ok: false, reason: 'PIN salah. Coba periksa kembali.' };
  }

  const isOwner = account.role === 'OWNER';
  return {
    ok: true,
    session: {
      userId: account.id,
      name: account.name,
      role: account.role,
      canManageStock: isOwner ? true : Boolean(account.canManageStock ?? true),
      canUpdateOrderStatus: isOwner
        ? true
        : Boolean(account.canUpdateOrderStatus ?? true),
      loggedInAt: new Date().toISOString(),
    },
  };
}

export function createStaffAccountByOwner(params: {
  actorRole: KaosLabRole;
  actorName: string;
  existingAccounts: KaosLabUserAccount[];
  staffName: string;
  pin: string;
  canManageStock?: boolean;
  canUpdateOrderStatus?: boolean;
}): AuthResult<{ account: KaosLabUserAccount; accounts: KaosLabUserAccount[] }> {
  return createAccountByOwner({
    actorRole: params.actorRole,
    actorName: params.actorName,
    existingAccounts: params.existingAccounts,
    rawName: params.staffName,
    rawPin: params.pin,
    role: 'STAFF',
    idPrefix: 'USR-STAFF',
    roleLabel: 'staff',
    prepend: false,
    canManageStock: params.canManageStock,
    canUpdateOrderStatus: params.canUpdateOrderStatus,
  });
}

export function createOwnerAccountByOwner(params: {
  actorRole: KaosLabRole;
  actorName: string;
  existingAccounts: KaosLabUserAccount[];
  ownerName: string;
  pin: string;
}): AuthResult<{ account: KaosLabUserAccount; accounts: KaosLabUserAccount[] }> {
  return createAccountByOwner({
    actorRole: params.actorRole,
    actorName: params.actorName,
    existingAccounts: params.existingAccounts,
    rawName: params.ownerName,
    rawPin: params.pin,
    role: 'OWNER',
    idPrefix: 'USR-OWNER',
    roleLabel: 'owner',
    prepend: true,
  });
}

export function toggleStaffActiveByOwner(params: {
  actorRole: KaosLabRole;
  accounts: KaosLabUserAccount[];
  targetUserId: string;
}): AuthResult<{ accounts: KaosLabUserAccount[] }> {
  const roleCheck = validateOwnerActor(
    params.actorRole,
    'Hanya OWNER yang dapat mengubah status akun.'
  );
  if (roleCheck.ok === false) return roleCheck;

  const target = params.accounts.find((u) => u.id === params.targetUserId);
  if (!target) {
    return { ok: false, reason: 'Akun tidak ditemukan.' };
  }

  if (target.role === 'OWNER' && target.isActive) {
    const activeOwners = params.accounts.filter(
      (u) => u.role === 'OWNER' && u.isActive
    );
    if (activeOwners.length <= 1) {
      return {
        ok: false,
        reason: 'Minimal harus ada 1 akun OWNER yang aktif.',
      };
    }
  }

  const nowIso = new Date().toISOString();
  const accounts = params.accounts.map((u) =>
    u.id === params.targetUserId
      ? { ...u, isActive: !u.isActive, updatedAt: nowIso }
      : u
  );

  return { ok: true, accounts };
}

export function resetStaffPinByOwner(params: {
  actorRole: KaosLabRole;
  accounts: KaosLabUserAccount[];
  targetUserId: string;
  newPin: string;
}): AuthResult<{ accounts: KaosLabUserAccount[] }> {
  const roleCheck = validateOwnerActor(
    params.actorRole,
    'Hanya OWNER yang dapat mereset PIN.'
  );
  if (roleCheck.ok === false) return roleCheck;

  const cleanPin = params.newPin.trim();
  if (!PIN_REGEX.test(cleanPin)) {
    return {
      ok: false,
      reason: 'PIN baru harus berupa angka 4 sampai 8 digit.',
    };
  }

  const target = params.accounts.find((u) => u.id === params.targetUserId);
  if (!target) {
    return { ok: false, reason: 'Akun tidak ditemukan.' };
  }

  const nowIso = new Date().toISOString();
  const accounts = params.accounts.map((u) =>
    u.id === params.targetUserId
      ? { ...u, pin: cleanPin, updatedAt: nowIso }
      : u
  );

  return { ok: true, accounts };
}

export function deleteStaffAccountByOwner(params: {
  actorRole: KaosLabRole;
  accounts: KaosLabUserAccount[];
  targetUserId: string;
}): AuthResult<{ accounts: KaosLabUserAccount[] }> {
  const roleCheck = validateOwnerActor(
    params.actorRole,
    'Hanya OWNER yang dapat menghapus akun.'
  );
  if (roleCheck.ok === false) return roleCheck;

  const target = params.accounts.find((u) => u.id === params.targetUserId);
  if (!target) {
    return { ok: false, reason: 'Akun tidak ditemukan.' };
  }

  if (target.role === 'OWNER') {
    const ownersCount = params.accounts.filter((u) => u.role === 'OWNER').length;
    if (ownersCount <= 1) {
      return {
        ok: false,
        reason: 'Akun OWNER terakhir tidak dapat dihapus.',
      };
    }
  }

  return {
    ok: true,
    accounts: params.accounts.filter((u) => u.id !== params.targetUserId),
  };
}
