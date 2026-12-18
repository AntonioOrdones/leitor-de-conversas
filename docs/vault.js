'use strict';

// Only an explicit opt-in persists the source file. A fresh salt and random IV
// per chunk allow repeated use without storing a key or assembling a huge array.
const Vault = (() => {
  const name = 'leitor-local-v1-9863767d';
  const chunk = 4 * 1024 * 1024;
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const encode = text => new TextEncoder().encode(text);
  const connect = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('parts');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  function run(db, write, task) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('parts', write ? 'readwrite' : 'readonly');
      const request = task(tx.objectStore('parts'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  const read = (db, key) => run(db, false, store => store.get(key));
  const put = (db, key, value) => run(db, true, store => store.put(value, key));
  async function derive(password, salt) {
    const material = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const params = (i, meta, iv) => ({
    name: 'AES-GCM', iv,
    additionalData: encode([name, meta.size, meta.type, i].join('/')),
  });
  async function exists() {
    const db = await connect();
    try { return !!(await read(db, 'current')); }
    finally { db.close(); }
  }
  async function clear() {
    const db = await connect();
    try { await run(db, true, store => store.clear()); }
    finally { db.close(); }
  }
  async function save(file, password, onProgress) {
    const meta = { size: file.size, type: /\.txt$/i.test(file.name) ? 'txt' : 'zip', salt: random(16) };
    const key = await derive(password, meta.salt);
    const db = await connect();
    const prefix = Array.from(meta.salt).join('-') + ':';
    meta.prefix = prefix;
    try {
      for (let pos = 0; pos < file.size; pos += chunk) {
        const iv = random(12);
        const bytes = await file.slice(pos, pos + chunk).arrayBuffer();
        const encrypted = await crypto.subtle.encrypt(params(pos, meta, iv), key, bytes);
        await put(db, prefix + pos, { iv, encrypted });
        onProgress(Math.min(1, (pos + chunk) / file.size));
      }
      await run(db, true, store => {
        store.put(meta, 'current');
        const cursor = store.openKeyCursor();
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          if (entry.key !== 'current' && !entry.key.startsWith(prefix)) store.delete(entry.key);
          entry.continue();
        };
      });
    } catch (e) {
      await run(db, true, s => s.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))).catch(() => {});
      throw e;
    } finally { db.close(); }
  }
  async function open(password, onProgress) {
    const db = await connect();
    try {
      const meta = await read(db, 'current');
      if (!meta || !Number.isSafeInteger(meta.size) || meta.size <= 0 || meta.size >= 700 * 1024 * 1024) {
        throw new Error('Cópia local indisponível. Selecione o arquivo original.');
      }
      const key = await derive(password, meta.salt);
      const pieces = [];
      for (let pos = 0; pos < meta.size; pos += chunk) {
        const { iv, encrypted } = await read(db, meta.prefix + pos);
        const bytes = await crypto.subtle.decrypt(params(pos, meta, iv), key, encrypted);
        pieces.push(new Blob([bytes]));
        onProgress(Math.min(1, (pos + chunk) / meta.size));
      }
      return new File(pieces, 'arquivo.' + meta.type);
    } finally { db.close(); }
  }
  return { exists, clear, save, open };
})();
