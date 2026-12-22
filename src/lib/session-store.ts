import type { PackMcmetaEdits } from "@/lib/pack-mcmeta";

const DB_NAME = "craftpixel-studio";
const STORE_NAME = "session";
const BASE_KEY = "base";
const EDITS_KEY = "edits";

/** 편집의 바탕이 된 팩. 기본 팩은 버전만 저장하고 다시 내려받습니다. */
export type SessionBase =
  | { id: string; kind: "vanilla"; version: string; fileName: string }
  | { id: string; kind: "custom"; zip: Blob; fileName: string };

export interface SessionEdits {
  baseId: string;
  savedAt: number;
  textures: Map<string, Blob>;
  mcmetaEdits: PackMcmetaEdits;
}

export interface SavedSession {
  base: SessionBase;
  edits: SessionEdits;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runTransaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => () => T
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const getResult = action(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(getResult());
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function loadSavedSession(): Promise<SavedSession | null> {
  return runTransaction("readonly", (store) => {
    const base = store.get(BASE_KEY) as IDBRequest<SessionBase | undefined>;
    const edits = store.get(EDITS_KEY) as IDBRequest<SessionEdits | undefined>;
    return () =>
      base.result && edits.result && base.result.id === edits.result.baseId
        ? { base: base.result, edits: edits.result }
        : null;
  });
}

/** 바탕 팩은 바뀌었을 때만 다시 씁니다. */
export function saveSession({ base, edits }: SavedSession): Promise<void> {
  return runTransaction("readwrite", (store) => {
    const storedEdits = store.get(EDITS_KEY) as IDBRequest<
      SessionEdits | undefined
    >;
    storedEdits.onsuccess = () => {
      if (storedEdits.result?.baseId !== base.id) store.put(base, BASE_KEY);
      store.put(edits, EDITS_KEY);
    };
    return () => undefined;
  });
}

export function clearSavedSession(): Promise<void> {
  return runTransaction("readwrite", (store) => {
    store.clear();
    return () => undefined;
  });
}
