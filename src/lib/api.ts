/**
 * Talking to the Worker (worker/index.ts). The findings are private: /api/checks answers only after
 * the shared password. Nothing here is part of the public build.
 */
import type { CheckData } from './findings';

export type Role = 'view' | 'editor';
export type Load = { state: 'ok'; data: CheckData & { version?: number; updated?: string } } | { state: 'login' } | { state: 'empty' } | { state: 'no-api' } | { state: 'error'; detail: string };

const HEADERS = { 'content-type': 'application/json', 'x-requested-with': 'nt-difference-checker' };

const sessionListeners = new Set<() => void>();
export function onSessionChange(f: () => void): () => void {
  sessionListeners.add(f);
  return () => sessionListeners.delete(f);
}
const sessionChanged = () => sessionListeners.forEach((f) => f());

async function isJson(res: Response) {
  return (res.headers.get('content-type') ?? '').includes('application/json');
}

/** Cached for the visit; dropped after a publish, rollback or logout. */
let cache: Promise<Load> | null = null;
export const dropCache = () => {
  cache = null;
};

export function fetchChecks(): Promise<Load> {
  cache ??= (async (): Promise<Load> => {
    try {
      const res = await fetch('/api/checks', { credentials: 'same-origin' });
      if (!(await isJson(res))) return { state: 'no-api' };
      if (res.status === 401) return { state: 'login' };
      if (res.status === 404) return { state: 'empty' };
      if (!res.ok) return { state: 'error', detail: `HTTP ${res.status}` };
      return { state: 'ok', data: await res.json() };
    } catch (e) {
      return { state: 'error', detail: String(e) };
    }
  })();
  const p = cache;
  // A failed load is not kept, so the next visit to the page tries again.
  p.then((r) => r.state === 'ok' || r.state === 'empty' || (cache = null));
  return p;
}

export async function session(): Promise<{ role: Role | null; configured: boolean } | null> {
  try {
    const res = await fetch('/api/session', { credentials: 'same-origin' });
    return (await isJson(res)) ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function login(password: string): Promise<Role | 'wrong' | 'not-configured' | 'error'> {
  try {
    const res = await fetch('/api/login', { method: 'POST', headers: HEADERS, body: JSON.stringify({ password }), credentials: 'same-origin' });
    if (res.status === 401) return 'wrong';
    if (res.status === 503) return 'not-configured';
    if (!res.ok || !(await isJson(res))) return 'error';
    const role = ((await res.json()) as { role: Role }).role;
    dropCache();
    sessionChanged();
    return role;
  } catch {
    return 'error';
  }
}

export async function logout(): Promise<void> {
  await fetch('/api/logout', { method: 'POST', headers: HEADERS, body: '{}', credentials: 'same-origin' }).catch(() => {});
  dropCache();
  sessionChanged();
}

export interface VersionInfo {
  v: number;
  at: string;
  note: string;
  by: string;
  counts: Record<string, number>;
  files: { manual?: string; unit?: string };
}

export async function versions(): Promise<VersionInfo[]> {
  const res = await fetch('/api/admin/versions', { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as { versions: VersionInfo[] }).versions;
}

export async function publish(base: number, note: string, data: CheckData, by: string): Promise<{ ok: true; version: VersionInfo } | { ok: false; error: string }> {
  const res = await fetch('/api/admin/publish', { method: 'POST', headers: HEADERS, credentials: 'same-origin', body: JSON.stringify({ base, note, by, data }) });
  const body = (await res.json().catch(() => ({}))) as { version?: VersionInfo; error?: string; detail?: string };
  if (res.ok && body.version) {
    dropCache();
    return { ok: true, version: body.version };
  }
  return { ok: false, error: [body.error, body.detail].filter(Boolean).join(': ') || `HTTP ${res.status}` };
}

export async function rollback(v: number, by: string): Promise<VersionInfo | null> {
  const res = await fetch('/api/admin/rollback', { method: 'POST', headers: HEADERS, credentials: 'same-origin', body: JSON.stringify({ v, by }) });
  if (!res.ok) return null;
  dropCache();
  return ((await res.json().catch(() => ({}))) as { version?: VersionInfo }).version ?? null;
}

/** The editor's name for "Updated by", remembered in this browser. */
const BY_KEY = 'ntdc.updatedBy';
export function rememberedName(): string {
  try {
    return window.localStorage.getItem(BY_KEY) ?? '';
  } catch {
    return '';
  }
}
export function rememberName(name: string) {
  try {
    window.localStorage.setItem(BY_KEY, name.trim());
  } catch {
    /* storage blocked */
  }
}

/** "2026-12-17 09:15" in the browser's time zone. */
export function when(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
