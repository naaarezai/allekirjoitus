import type { LocalRecentDoc } from '../types';

const STORAGE_KEY = 'sido_allekirjoitus_recent_v1';
const MAX_ITEMS = 12;

export function getRecentDocs(): LocalRecentDoc[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentDoc(doc: LocalRecentDoc): void {
  try {
    const existing = getRecentDocs().filter((d) => d.id !== doc.id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([doc, ...existing].slice(0, MAX_ITEMS)));
  } catch {
    // Ignore storage quota issues
  }
}

export function removeRecentDoc(manageToken: string): void {
  try {
    const next = getRecentDocs().filter((d) => d.manageToken !== manageToken);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
}
