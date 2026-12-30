// Tudo fica no IndexedDB deste computador: nada é enviado para servidor nenhum.
const STORES = ['files', 'levels', 'state', 'proxies', 'projects', 'versions', 'index'] as const;
type StoreName = (typeof STORES)[number];

let opening: Promise<IDBDatabase> | null = null;
const open = () => opening ??= new Promise((ok, fail) => {
  const r = indexedDB.open('flipcut-2', 5);
  r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const tx = (await open()).transaction(store, mode);
  const request = fn(tx.objectStore(store));
  return new Promise<T>((ok, fail) => {
    tx.oncomplete = () => ok(request.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}

export const put = (store: StoreName, key: string, value: unknown) => run(store, 'readwrite', s => s.put(value, key));
export const get = <T>(store: StoreName, key: string) => run<T | undefined>(store, 'readonly', s => s.get(key));
export const keys = (store: StoreName) => run(store, 'readonly', s => s.getAllKeys());
export const clear = (store: StoreName) => run(store, 'readwrite', s => s.clear());
export const remove = (store: StoreName, key: string) => run(store, 'readwrite', s => s.delete(key));
