import {
  AccessibilityPrefs,
  AppSettings,
  DEFAULT_A11Y_PREFS,
  DEFAULT_APP_SETTINGS,
  MeetingNote,
} from '../types';

const DB_NAME = 'notes-accommodation-db';
const DB_VERSION = 1;
const STORE_MEETINGS = 'meetings';
const STORE_AUDIO = 'audioBlobs';

const SETTINGS_KEY = 'notes_app_settings_v1';
const A11Y_KEY = 'notes_a11y_prefs_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MEETINGS)) {
        const store = db.createObjectStore(STORE_MEETINGS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'meetingId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function listMeetings(): Promise<MeetingNote[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEETINGS, 'readonly');
    const store = tx.objectStore(STORE_MEETINGS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as MeetingNote[]) || [];
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to list meetings'));
  });
}

export async function getMeeting(id: string): Promise<MeetingNote | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEETINGS, 'readonly');
    const req = tx.objectStore(STORE_MEETINGS).get(id);
    req.onsuccess = () => resolve((req.result as MeetingNote) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load meeting'));
  });
}

export async function saveMeeting(meeting: MeetingNote): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEETINGS, 'readwrite');
    tx.objectStore(STORE_MEETINGS).put(meeting);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save meeting'));
  });
}

export async function deleteMeeting(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_MEETINGS, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_MEETINGS).delete(id);
    tx.objectStore(STORE_AUDIO).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete meeting'));
  });
}

export async function saveAudioBlob(meetingId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).put({ meetingId, blob, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio recording'));
  });
}

export async function getAudioBlob(meetingId: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readonly');
    const req = tx.objectStore(STORE_AUDIO).get(meetingId);
    req.onsuccess = () => {
      const record = req.result as { meetingId: string; blob: Blob } | undefined;
      resolve(record?.blob ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load audio blob'));
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadA11yPrefs(): AccessibilityPrefs {
  try {
    const raw = localStorage.getItem(A11Y_KEY);
    if (!raw) return { ...DEFAULT_A11Y_PREFS };
    return { ...DEFAULT_A11Y_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_A11Y_PREFS };
  }
}

export function saveA11yPrefs(prefs: AccessibilityPrefs): void {
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
