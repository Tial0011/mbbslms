const DATABASE = 'mbbslms-student-audio';
const STORE = 'lecture-audio';

function openDatabase() {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('Offline audio storage is not available in this browser.'));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not open offline audio storage.'));
    request.onblocked = () => reject(new Error('Offline audio storage is busy in another tab.'));
  });
}

function runTransaction(mode, operation) {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    let result;
    try {
      result = operation(transaction.objectStore(STORE));
    } catch (error) {
      database.close();
      reject(error);
      return;
    }
    transaction.oncomplete = () => {
      database.close();
      resolve(result);
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error || new Error('Could not save offline audio on this device.'));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error || new Error('Offline audio was not saved on this device.'));
    };
  }));
}

export async function getStudentAudioCopy(uid, lectureId, version) {
  const id = `${uid}:${lectureId}`;
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    request.onsuccess = () => {
      database.close();
      resolve(request.result?.version === version ? request.result : null);
    };
    request.onerror = () => {
      database.close();
      reject(new Error('Could not read the offline audio copy.'));
    };
  });
}

export function saveStudentAudioCopy(uid, lectureId, version, blob) {
  return runTransaction('readwrite', (store) => store.put({
    id: `${uid}:${lectureId}`,
    version,
    blob,
    savedAt: Date.now(),
  }));
}

export function clearStudentAudioCopies(uid) {
  const prefix = `${uid}:`;
  return runTransaction('readwrite', (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (String(cursor.key).startsWith(prefix)) cursor.delete();
      cursor.continue();
    };
  });
}
