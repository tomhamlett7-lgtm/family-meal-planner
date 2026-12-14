// Saving data on this device, using IndexedDB (a small database built into the browser).
//
// SAFETY RULE: when we add features we bump DB_VERSION and only ADD new stores in
// onupgradeneeded. Never delete or clear a store there: it would wipe family data.

const DB_NAME = 'family-meal-planner';
const DB_VERSION = 4; // 1: recipes · 2: + meals · 3: + cupboard · 4: + foods (nutrition info)

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('recipes')) {
          db.createObjectStore('recipes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meals')) {
          db.createObjectStore('meals', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cupboard')) {
          db.createObjectStore('cupboard', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('foods')) {
          db.createObjectStore('foods', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // If the app is updated while open in another tab, let the newer one upgrade.
        db.onversionchange = () => { db.close(); location.reload(); };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function withStore(storeName, mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = action(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getAll = store => withStore(store, 'readonly', s => s.getAll());
export const get = (store, id) => withStore(store, 'readonly', s => s.get(id));
export const put = (store, item) => withStore(store, 'readwrite', s => s.put(item));
export const remove = (store, id) => withStore(store, 'readwrite', s => s.delete(id));

export const STORES = ['recipes', 'meals', 'cupboard', 'foods'];

// Everything, for a backup file.
export async function readEverything() {
  const out = {};
  for (const store of STORES) out[store] = await getAll(store);
  return out;
}

// Write a restore in ONE go: if anything fails, nothing changes (no half restores).
// replace = true wipes these stores first; false only adds/updates.
export async function writeEverything(data, { replace }) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const store of STORES) {
      const s = tx.objectStore(store);
      if (replace) s.clear();
      for (const item of data[store] ?? []) s.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Several changes in ONE go (all or nothing), e.g. mark a meal cooked AND update the cupboard.
// changes = { put: { store: [items] }, remove: { store: [ids] } }
export async function applyChanges(changes) {
  const stores = [...new Set([...Object.keys(changes.put ?? {}), ...Object.keys(changes.remove ?? {})])];
  if (!stores.length) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    for (const [store, items] of Object.entries(changes.put ?? {})) items.forEach(i => tx.objectStore(store).put(i));
    for (const [store, ids] of Object.entries(changes.remove ?? {})) ids.forEach(id => tx.objectStore(store).delete(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Ask the browser not to clear our data when the phone is low on space.
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* not supported: fine, backups are the safety net */
  }
}
