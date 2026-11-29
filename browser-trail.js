// Track data is private to this browser. One IndexedDB item per fix keeps each
// write bounded even on long days. The key range is also the sampling lock
// across tabs because IndexedDB serializes read/write transactions on a store.
const trailSpacingMs = 4000;
let trailDatabase;

function openTrailDatabase() {
  if (!trailDatabase) {
    trailDatabase = new Promise((resolve, reject) => {
      const request = window.indexedDB.open('snowcrew-trails', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('points');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); trailDatabase = undefined; };
        db.onclose = () => { trailDatabase = undefined; };
        resolve(db);
      };
    }).catch(() => {
      trailDatabase = undefined;
      return null;
    });
  }
  return trailDatabase;
}

function validTrailPoint(p) {
  return p && Number.isSafeInteger(p.t) && p.t >= 0 &&
    Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 &&
    Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
}

function trailRange(id, start = 0, end = Number.MAX_SAFE_INTEGER) {
  return IDBKeyRange.bound([id, start], [id, end]);
}

// Each fallback slot is independent. A dropped GPS fix or interrupted page
// cannot overwrite a previously saved day's history.
function trailSlotPrefix(id) { return 'snow.trail-slot.' + encodeURIComponent(id) + ':'; }

function appendTrailSlot(id, point) {
  const prefix = trailSlotPrefix(id);
  const slot = Math.floor(point.t / trailSpacingMs);
  for (const candidate of [slot - 1, slot, slot + 1]) {
    const stored = JSON.parse(localStorage.getItem(prefix + candidate));
    if (stored && Math.abs(stored.t - point.t) < trailSpacingMs) return false;
  }
  localStorage.setItem(prefix + slot, JSON.stringify(point));
  return true;
}

async function appendTrailPoint(id, point) {
  if (!validTrailPoint(point)) return false;
  const clean = { t: point.t, lat: point.lat, lon: point.lon };
  for(const key of ['altitude','altitudeAccuracy','accuracy','speed']){
    if(Number.isFinite(point[key]))clean[key]=point[key];
  }
  const db = await openTrailDatabase();
  if (db) {
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('points', 'readwrite');
        const store = transaction.objectStore('points');
        const nearby = store.count(trailRange(id, clean.t - trailSpacingMs + 1, clean.t + trailSpacingMs - 1));
        let appended = false;
        nearby.onsuccess = () => {
          if (nearby.result === 0) {
            store.add(clean, [id, clean.t]);
            appended = true;
          }
        };
        transaction.oncomplete = () => resolve(appended);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch {
      // The browser can close or deny IndexedDB between open and commit.
    }
  }
  const save = () => appendTrailSlot(id, clean);
  return navigator.locks ? navigator.locks.request(trailSlotPrefix(id), save) : save();
}

async function readTrailPoints(id) {
  const db = await openTrailDatabase();
  const records = db ? await new Promise((resolve, reject) => {
    const query = db.transaction('points').objectStore('points').getAll(trailRange(id));
    query.onsuccess = () => resolve(query.result);
    query.onerror = () => reject(query.error);
  }) : [];
  // Existing v0.1 logs use one array per track. Merge on read so the old data
  // remains available after an interrupted upgrade or a fallback write.
  const legacy = JSON.parse(localStorage.getItem('snow.trail.' + id));
  const all = Array.isArray(legacy) ? records.concat(legacy) : records;
  const prefix = trailSlotPrefix(id);
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(prefix)) all.push(JSON.parse(localStorage.getItem(key)));
  }
  const sorted = all.filter(validTrailPoint).sort((a, b) => a.t - b.t);
  const sampled = [];
  for (const point of sorted) {
    if (!sampled.length || point.t - sampled[sampled.length - 1].t >= trailSpacingMs) sampled.push(point);
  }
  return sampled;
}

async function removeBrowserLog(id) {
  const remove = async () => {
    const db = await openTrailDatabase();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('points', 'readwrite');
        tx.objectStore('points').delete(trailRange(id));
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    }
    localStorage.removeItem('snow.trail.' + id);
    const prefix = trailSlotPrefix(id);
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix)) localStorage.removeItem(key);
    }
    rawStore.set('logs', (rawStore.get('logs') || []).filter(log => log.id !== id));
  };
  if (navigator.locks) await navigator.locks.request(trailSlotPrefix(id), remove);
  else await remove();
}
