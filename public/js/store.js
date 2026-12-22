// Local-only storage in IndexedDB. Nothing here leaves the user's device.
import { hasWords, withoutWords } from './interview/session.js';

const DB_NAME = 'clearspeak';
const VERSION = 1;
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const result = fn(s);
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const DEFAULT_PROFILE = {
  onboarded: false,
  name: '',
  goals: ['interview'],
  minutes: 5,
  voice: 'marin',
  speed: 1,
  accent: 'en-US',          // the coach's voice
  localSpeech: false,       // recognise speech on this computer instead of the browser's online service
  speechLang: '',           // the user's own English, for speech recognition. '' = guess from the browser and time zone
  difficulty: 'medium',
  patience: 'normal',       // how long the interviewer waits when you pause
  aiProvider: '',           // '' = the server's default, 'none' = built-in coach only
  interview: null,          // last mock interview setup
  saveTranscripts: true,
  recordAudio: false,
  showCaptions: true,
  createdAt: null,
};

export async function getProfile() {
  const p = await tx('kv', 'readonly', (s) => s.get('profile'));
  return { ...DEFAULT_PROFILE, ...(p || {}) };
}
export const saveProfile = (p) => tx('kv', 'readwrite', (s) => s.put(p, 'profile'));

export async function listSessions() {
  const all = await tx('sessions', 'readonly', (s) => s.getAll());
  return (all || []).sort((a, b) => a.startedAt - b.startedAt);
}
export const getSession = (id) => tx('sessions', 'readonly', (s) => s.get(id));
export const saveSession = (session) => tx('sessions', 'readwrite', (s) => s.put(session));
export async function deleteSession(id) {
  await tx('sessions', 'readwrite', (s) => s.delete(id));
  await tx('audio', 'readwrite', (s) => s.delete(id));
}
export const saveAudio = (id, blob) => tx('audio', 'readwrite', (s) => s.put(blob, id));
export const getAudio = (id) => tx('audio', 'readonly', (s) => s.get(id));

export async function deleteAllAudio() {
  await tx('audio', 'readwrite', (s) => s.clear());
  const sessions = await listSessions();
  for (const s of sessions) if (s.hasAudio) await saveSession({ ...s, hasAudio: false });
}
export async function deleteAllTranscripts() {
  const sessions = await listSessions();
  for (const s of sessions) if (hasWords(s)) await saveSession(withoutWords(s));
}

export async function deleteEverything() {
  await tx('sessions', 'readwrite', (s) => s.clear());
  await tx('audio', 'readwrite', (s) => s.clear());
  await tx('kv', 'readwrite', (s) => s.clear());
}

export async function exportAll() {
  return {
    app: 'Clearspeak',
    exportedAt: new Date().toISOString(),
    profile: await getProfile(),
    sessions: await listSessions(),
    note: 'Audio recordings are not included in this export.',
  };
}
