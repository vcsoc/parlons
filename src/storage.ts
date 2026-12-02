/** Model-cache helpers: ask the browser not to evict downloads, report usage, allow clearing. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { return false; }
}
export async function storageInfo() {
  const e = (await navigator.storage?.estimate?.().catch(() => undefined)) ?? {};
  return { usedMB: (e.usage ?? 0) / 1048576, quotaMB: (e.quota ?? 0) / 1048576, persisted: (await navigator.storage?.persisted?.().catch(() => false)) ?? false };
}
export async function clearModels() {
  for (const k of await caches.keys()) if (/transformers|webllm|engine/i.test(k)) await caches.delete(k);
  for (const db of (await indexedDB.databases?.()) ?? []) if (db.name && /webllm|transformers/i.test(db.name)) indexedDB.deleteDatabase(db.name);
}
