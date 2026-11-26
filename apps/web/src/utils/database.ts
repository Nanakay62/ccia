/**
 * Isolated Storage & Tenant-Namespaced IndexedDB Database for Church Accounting SaaS.
 *
 * Implements:
 * 1. Strict partition between live church records and sandbox demo data.
 * 2. Multi-tenant isolation:
 *    - IndexedDB databases namespaced by `cashbook_offline_<church_id>`
 *    - Tenant-scoped storage keys for non-default tenants (`cashbook_offline_<church_id>_*`)
 *    - Explicit logout purge (`purgeTenantOfflineQueueOnLogout`) to prevent cross-branch data leakage on shared devices.
 */

export const DEFAULT_CHURCH_ID = '00000000-0000-0000-0000-000000000001';

let activeChurchNamespaceId: string = DEFAULT_CHURCH_ID;

export function setActiveTenantNamespace(churchId: string): void {
  activeChurchNamespaceId = churchId || DEFAULT_CHURCH_ID;
}

export function getActiveTenantNamespace(): string {
  return activeChurchNamespaceId;
}

export function isDefaultTenant(churchId?: string): boolean {
  return (churchId || activeChurchNamespaceId || DEFAULT_CHURCH_ID) === DEFAULT_CHURCH_ID;
}

export function getTenantIndexedDbName(churchId: string): string {
  return `cashbook_offline_${churchId || DEFAULT_CHURCH_ID}`;
}

export function getStorageKey(prefix: string, isDemo: boolean, churchId?: string): string {
  const effectiveChurchId = churchId || activeChurchNamespaceId || DEFAULT_CHURCH_ID;
  if (effectiveChurchId === DEFAULT_CHURCH_ID) {
    const namespace = isDemo ? 'church_demo_' : 'church_live_';
    return `${namespace}${prefix}`;
  }
  const modeTag = isDemo ? 'demo_' : '';
  return `cashbook_offline_${effectiveChurchId}_${modeTag}${prefix}`;
}

function serializeWithBigInt(data: unknown): string {
  const hadBigIntToJSON =
    Object.prototype.hasOwnProperty.call(BigInt.prototype, 'toJSON') ||
    Boolean((BigInt.prototype as any).toJSON);
  const originalBigIntToJSON = (BigInt.prototype as any).toJSON;
  if (hadBigIntToJSON) {
    delete (BigInt.prototype as any).toJSON;
  }

  const serialized = JSON.stringify(data, (_k, v) => {
    if (typeof v === 'bigint') {
      return `${v.toString()}n`;
    }
    return v;
  });

  if (hadBigIntToJSON && originalBigIntToJSON) {
    (BigInt.prototype as any).toJSON = originalBigIntToJSON;
  }

  return serialized;
}

function parseWithBigInt<T>(raw: string): T {
  return JSON.parse(raw, (_k, v) => {
    if (typeof v === 'string' && /^-?\d+n$/.test(v)) {
      return BigInt(v.slice(0, -1));
    }
    return v;
  }) as T;
}

export function loadFromStore<T>(
  prefix: string,
  isDemo: boolean,
  fallback: T,
  churchId?: string
): T {
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const key = getStorageKey(prefix, isDemo, churchId);
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return parseWithBigInt<T>(raw);
  } catch (err) {
    console.warn(`Failed to read ${prefix} from storage:`, err);
    return fallback;
  }
}

export function saveToStore<T>(
  prefix: string,
  isDemo: boolean,
  data: T,
  churchId?: string
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  try {
    const key = getStorageKey(prefix, isDemo, churchId);
    const serialized = serializeWithBigInt(data);
    localStorage.setItem(key, serialized);
  } catch (err) {
    console.warn(`Failed to write ${prefix} to storage:`, err);
  }
}

export function clearDemoDatabase(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('church_demo_') || key.includes('_demo_'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (err) {
    console.warn('Failed to clear demo database:', err);
  }
}

// ============================================================================
// Tenant-Namespaced IndexedDB Helpers (`cashbook_offline_<church_id>`)
// ============================================================================

const IDB_STORE_KV = 'tenant_kv';

function openTenantIdb(churchId: string): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  const dbName = getTenantIndexedDbName(churchId);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_KV)) {
          db.createObjectStore(IDB_STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveTenantOfflineItem<T>(
  churchId: string,
  key: string,
  value: T
): Promise<void> {
  // Always mirror lightweight fallback in localStorage for instant sync reads
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        `${getTenantIndexedDbName(churchId)}_${key}`,
        serializeWithBigInt(value)
      );
    } catch {}
  }

  const db = await openTenantIdb(churchId);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_KV, 'readwrite');
      const store = tx.objectStore(IDB_STORE_KV);
      store.put(serializeWithBigInt(value), key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadTenantOfflineItem<T>(
  churchId: string,
  key: string,
  fallback: T
): Promise<T> {
  const db = await openTenantIdb(churchId);
  if (db) {
    const idbVal = await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_KV, 'readonly');
        const store = tx.objectStore(IDB_STORE_KV);
        const req = store.get(key);
        req.onsuccess = () => {
          db.close();
          if (typeof req.result === 'string') {
            resolve(parseWithBigInt<T>(req.result));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => {
          db.close();
          resolve(null);
        };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (idbVal !== null) return idbVal;
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(`${getTenantIndexedDbName(churchId)}_${key}`);
      if (raw) return parseWithBigInt<T>(raw);
    } catch {}
  }

  return fallback;
}

/**
 * Purges unsynced local queues and sensitive tenant offline cache upon explicit logout
 * to prevent cross-branch data contamination on shared church devices.
 */
export async function purgeTenantOfflineQueueOnLogout(
  churchId: string,
  options: { preserveUnsyncedQueue?: boolean } = { preserveUnsyncedQueue: true }
): Promise<void> {
  const prefix = getTenantIndexedDbName(churchId);
  const preserveQueue = options.preserveUnsyncedQueue !== false;

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (
          k &&
          (k === 'church_accounts_session_jwt' ||
            (!preserveQueue && k.startsWith(`${prefix}_sync_queue`)))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {}
  }

  // Clear shared SW API cache on logout to prevent cross-user/cross-tenant leakage (BUG-09)
  if (typeof caches !== 'undefined') {
    try {
      await caches.delete('supabase-api-cache');
    } catch {}
  }

  const db = await openTenantIdb(churchId);
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_KV, 'readwrite');
      const store = tx.objectStore(IDB_STORE_KV);
      if (!preserveQueue) {
        store.delete('sync_queue');
      }
      store.delete('offline_drafts');
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
