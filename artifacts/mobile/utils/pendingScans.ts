import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useState } from "react";

/**
 * Receipt photos taken with no connection. The photo is copied into the app's
 * own folder (the camera/cache copy can be cleared by iOS) and read by the
 * server once the phone is back online.
 */
export type PendingScan = {
  id: string;
  groupId: string;
  uri: string;
  contentType: string;
  createdAt: string;
};

const KEY = "pendingScans:v1";
const DIR = `${FileSystem.documentDirectory ?? ""}pending-scans/`;
const listeners = new Set<(scans: PendingScan[]) => void>();
let cache: PendingScan[] | null = null;

async function load(): Promise<PendingScan[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as PendingScan[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

async function save(next: PendingScan[]): Promise<void> {
  cache = next;
  listeners.forEach(cb => cb(next));
  try { await AsyncStorage.setItem(KEY, JSON.stringify(next)); } catch {}
}

export async function listPendingScans(): Promise<PendingScan[]> {
  return [...(await load())];
}

export async function addPendingScan(groupId: string, sourceUri: string, contentType: string): Promise<PendingScan> {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  let uri = sourceUri;
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
    uri = `${DIR}${id}.jpg`;
    await FileSystem.copyAsync({ from: sourceUri, to: uri });
  } catch {
    uri = sourceUri; // could not copy: keep the original location
  }
  const scan: PendingScan = { id, groupId, uri, contentType, createdAt: new Date().toISOString() };
  await save([...(await load()), scan]);
  return scan;
}

export async function removePendingScan(id: string): Promise<void> {
  const all = await load();
  const scan = all.find(s => s.id === id);
  await save(all.filter(s => s.id !== id));
  if (scan && scan.uri.startsWith(DIR)) {
    FileSystem.deleteAsync(scan.uri, { idempotent: true }).catch(() => {});
  }
}

export function onPendingScansChange(cb: (scans: PendingScan[]) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** How many receipts in this group are waiting for a connection. */
export function usePendingScanCount(groupId?: string): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const apply = (scans: PendingScan[]) => setCount(scans.filter(s => !groupId || s.groupId === groupId).length);
    void load().then(apply);
    return onPendingScansChange(apply);
  }, [groupId]);
  return count;
}
