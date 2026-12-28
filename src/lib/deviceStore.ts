/** A small saved-on-this-phone store. Every call quietly does nothing if the browser blocks storage. */

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('stall-ahead', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saved');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

export async function readSaved<T>(key: string): Promise<T | undefined> {
  try {
    const db = await open();
    return await new Promise<T | undefined>((resolve, reject) => {
      const request = db.transaction('saved').objectStore('saved').get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return undefined;
  }
}

/** Resolves to false if it couldn't be saved. */
export async function writeSaved(key: string, value: unknown): Promise<boolean> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const change = db.transaction('saved', 'readwrite');
      change.objectStore('saved').put(value, key);
      change.oncomplete = () => resolve();
      change.onerror = change.onabort = () => reject(change.error);
    });
    return true;
  } catch {
    return false;
  }
}
