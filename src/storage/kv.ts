/**
 * Armazenamento chave-valor no navegador.
 * Usa IndexedDB (cabe muito mais, inclusive fotos); se não houver, localStorage; em último caso, memória.
 */
export type StorageKind = 'indexeddb' | 'localstorage' | 'memory';

export interface KV {
  kind: StorageKind;
  get<T>(key: string): Promise<T | undefined>;
  entries(prefix: string): Promise<[string, unknown][]>;
  /** Grava e apaga numa única operação. */
  write(puts: [string, unknown][], deletes?: string[]): Promise<void>;
}

const DB_NAME = 'maquina-do-tempo-musical';
const STORE = 'kv';

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function openIndexedDB(): Promise<KV> {
  if (typeof indexedDB === 'undefined') throw new Error('IndexedDB indisponível');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB não respondeu')), 4000);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error);
    };
    req.onblocked = () => {
      clearTimeout(timer);
      reject(new Error('IndexedDB bloqueado'));
    };
  });
  // outra aba (ou uma limpeza de dados) pediu para atualizar/apagar o banco: libera a conexão
  db.onversionchange = () => db.close();
  const kv: KV = {
    kind: 'indexeddb',
    async get<T>(key: string) {
      const tx = db.transaction(STORE, 'readonly');
      return (await promisify(tx.objectStore(STORE).get(key))) as T | undefined;
    },
    async entries(prefix: string) {
      const tx = db.transaction(STORE, 'readonly');
      const store = tx.objectStore(STORE);
      const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
      const [keys, values] = await Promise.all([promisify(store.getAllKeys(range)), promisify(store.getAll(range))]);
      return keys.map((k, i) => [String(k), values[i]] as [string, unknown]);
    },
    write(puts, deletes = []) {
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const [k, v] of puts) store.put(v, k);
        for (const k of deletes) store.delete(k);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('Gravação cancelada'));
      });
    },
  };
  // confirma que dá para gravar (alguns modos privados abrem mas não gravam)
  await kv.write([['__teste', Date.now()]], []);
  return kv;
}

function openLocalStorage(): KV {
  const ls = window.localStorage;
  const probe = '__mtm_teste';
  ls.setItem(probe, '1');
  ls.removeItem(probe);
  const P = 'mtm:';
  return {
    kind: 'localstorage',
    async get<T>(key: string) {
      const raw = ls.getItem(P + key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    },
    async entries(prefix: string) {
      const out: [string, unknown][] = [];
      for (let i = 0; i < ls.length; i++) {
        const k = ls.key(i);
        if (k && k.startsWith(P + prefix)) out.push([k.slice(P.length), JSON.parse(ls.getItem(k) ?? 'null')]);
      }
      return out;
    },
    async write(puts, deletes = []) {
      for (const [k, v] of puts) ls.setItem(P + k, JSON.stringify(v));
      for (const k of deletes) ls.removeItem(P + k);
    },
  };
}

export function memoryKV(): KV {
  const map = new Map<string, unknown>();
  return {
    kind: 'memory',
    async get<T>(key: string) {
      return structuredClone(map.get(key)) as T | undefined;
    },
    async entries(prefix: string) {
      return [...map.entries()].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k, structuredClone(v)] as [string, unknown]);
    },
    async write(puts, deletes = []) {
      for (const [k, v] of puts) map.set(k, structuredClone(v));
      for (const k of deletes) map.delete(k);
    },
  };
}

export async function openKV(): Promise<KV> {
  try {
    return await openIndexedDB();
  } catch {
    try {
      return openLocalStorage();
    } catch {
      return memoryKV();
    }
  }
}

/** Pede ao navegador para não apagar os dados quando faltar espaço (nem todo navegador atende). */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return;
    await navigator.storage?.persist?.();
  } catch {
    /* sem suporte: segue normalmente */
  }
}
