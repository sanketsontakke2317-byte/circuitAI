export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  name: string;
  email: string;
  token: string;
  createdAt: string;
}

const DB_NAME = 'CircuitAIAuthDB';
const DB_VERSION = 1;
const STORE_USERS = 'users';
const LS_USERS_KEY = 'circuitai_users_v1';
const LS_SESSION_KEY = 'circuitai_session_v1';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function hashPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltBytes = fromHex(saltHex);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toHex(new Uint8Array(derivedBits));
}

function openAuthDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_USERS)) {
          const store = db.createObjectStore(STORE_USERS, { keyPath: 'id' });
          store.createIndex('email', 'email', { unique: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(LS_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: StoredUser[]): void {
  try {
    localStorage.setItem(LS_USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota errors
  }
}

async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  const db = await openAuthDb();
  if (db) {
    try {
      const found = await new Promise<StoredUser | null>((resolve) => {
        const tx = db.transaction([STORE_USERS], 'readonly');
        const idx = tx.objectStore(STORE_USERS).index('email');
        const req = idx.get(normalized);
        req.onsuccess = () => resolve((req.result as StoredUser) || null);
        req.onerror = () => resolve(null);
      });
      if (found) return found;
    } catch {
      // Fallback to localStorage
    }
  }
  return readLocalUsers().find((u) => u.email === normalized) || null;
}

async function saveUser(user: StoredUser): Promise<void> {
  const existing = readLocalUsers().filter((u) => u.id !== user.id);
  writeLocalUsers([user, ...existing]);

  const db = await openAuthDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_USERS], 'readwrite');
        tx.objectStore(STORE_USERS).put(user);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // LocalStorage fallback already saved
    }
  }
}

function createSession(user: StoredUser): AuthSession {
  const tokenBytes = new Uint8Array(24);
  crypto.getRandomValues(tokenBytes);
  const session: AuthSession = {
    userId: user.id,
    name: user.name,
    email: user.email,
    token: toHex(tokenBytes),
    createdAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(LS_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore
  }
  return session;
}

export function getStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(LS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    return parsed?.userId && parsed?.token ? parsed : null;
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(LS_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (cleanName.length < 2) {
    return { ok: false, error: 'Please enter a user name (at least 2 characters).' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }

  const existing = await findUserByEmail(cleanEmail);
  if (existing) {
    return { ok: false, error: 'An account with this email already exists. Please log in.' };
  }

  const salt = generateSaltHex();
  const passwordHash = await hashPassword(password, salt);
  const user: StoredUser = {
    id: `user_${Date.now()}`,
    name: cleanName,
    email: cleanEmail,
    passwordHash,
    salt,
    createdAt: new Date().toISOString(),
  };

  await saveUser(user);
  return { ok: true };
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }

  const user = await findUserByEmail(cleanEmail);
  if (!user) {
    return { ok: false, error: 'No account found with this email. Please sign up first.' };
  }

  const candidateHash = await hashPassword(password, user.salt);
  if (candidateHash !== user.passwordHash) {
    return { ok: false, error: 'Incorrect password. Please try again.' };
  }

  const session = createSession(user);
  return { ok: true, session };
}

export async function isEmailRegistered(email: string): Promise<boolean> {
  const user = await findUserByEmail(email);
  return user !== null;
}

export async function resetUserPassword(
  email: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (newPassword.length < 6) {
    return { ok: false, error: 'New password must be at least 6 characters long.' };
  }

  const user = await findUserByEmail(cleanEmail);
  if (!user) {
    return { ok: false, error: 'No account found with this email address.' };
  }

  const newSalt = generateSaltHex();
  const newHash = await hashPassword(newPassword, newSalt);
  await saveUser({
    ...user,
    salt: newSalt,
    passwordHash: newHash,
  });

  return { ok: true };
}
