const DATABASE = 'mbbslms-student-progress';
const STORE = 'pending-progress';
const MAX_INTERVAL_SECONDS = 180;
const MAX_INTERVALS_PER_REQUEST = 100;

function openDatabase() {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('Offline progress storage is not available in this browser.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not open offline progress storage.'));
    request.onblocked = () => reject(new Error('Offline progress storage is busy in another tab.'));
  });
}

function mergeIntervals(intervals) {
  const sorted = intervals
    .filter((interval) => Number.isFinite(interval?.start)
      && Number.isFinite(interval?.end) && interval.end > interval.start)
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const interval of sorted) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) merged.push(interval);
    else previous.end = Math.max(previous.end, interval.end);
  }
  return merged;
}

function transaction(mode, operation) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    let result;
    try {
      result = operation(store);
    } catch (error) {
      database.close();
      reject(error);
      return;
    }
    tx.oncomplete = () => {
      database.close();
      resolve(result);
    };
    tx.onerror = () => {
      database.close();
      reject(new Error('Could not save offline listening progress.'));
    };
    tx.onabort = () => {
      database.close();
      reject(new Error('Offline listening progress was not saved.'));
    };
  }));
}

export async function getPendingStudentProgress(uid, lectureId) {
  const id = `${uid}:${lectureId}`;
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    request.onsuccess = () => {
      database.close();
      resolve(request.result || null);
    };
    request.onerror = () => {
      database.close();
      reject(new Error('Could not read offline listening progress.'));
    };
  });
}

export function enqueueStudentProgress(uid, lectureId, intervals, lastPositionSeconds) {
  const id = `${uid}:${lectureId}`;
  return transaction('readwrite', (store) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const current = request.result || { id, uid, lectureId, intervals: [] };
      store.put({
        ...current,
        intervals: mergeIntervals([...current.intervals, ...intervals]),
        lastPositionSeconds,
        updatedAt: Date.now(),
      });
    };
  });
}

export function removePendingStudentProgress(uid, lectureId) {
  return transaction('readwrite', (store) => store.delete(`${uid}:${lectureId}`));
}

export function pendingStudentSeconds(progress) {
  return (progress?.intervals || []).reduce((total, interval) => total + interval.end - interval.start, 0);
}

export function splitProgressIntervals(intervals) {
  const split = [];
  for (const interval of mergeIntervals(intervals)) {
    for (let start = interval.start; start < interval.end;) {
      const end = Math.min(interval.end, start + MAX_INTERVAL_SECONDS);
      split.push({ start, end });
      start = end;
    }
  }
  const batches = [];
  for (let index = 0; index < split.length; index += MAX_INTERVALS_PER_REQUEST) {
    batches.push(split.slice(index, index + MAX_INTERVALS_PER_REQUEST));
  }
  return batches;
}
