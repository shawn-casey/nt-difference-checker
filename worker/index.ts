/**
 * Cloudflare Worker for the Nakamura-Tome Difference Checker (相違点チェッカー).
 *
 * - Serves the built site (dist/) as static assets.
 * - Keeps the findings private: they live in Workers KV, never in the repo or the public files,
 *   and /api/checks only answers after a shared password. The Excel files themselves are read in
 *   the editor's browser and never sent here; only the findings built from them are.
 * - Two shared passwords, set as Worker secrets (Cloudflare dashboard > Workers > this Worker >
 *   Settings > Variables and secrets), the same values as Spec Search:
 *     VIEW_PASSWORD (or SALES_PASSWORD)  opens the site
 *     EDITOR_PASSWORD                    also opens the Update page (publish, roll back)
 *   Changing a password logs out everyone who used the old one.
 * - Every publish is kept as a version, so an update can be rolled back.
 */

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  DATA: KVNamespace;
  VIEW_PASSWORD?: string;
  SALES_PASSWORD?: string;
  EDITOR_PASSWORD?: string;
}

type Role = 'view' | 'editor';

interface VersionInfo {
  v: number;
  at: string; // ISO time
  note: string;
  by: string;
  /** Findings per check. */
  counts: Record<string, number>;
  /** File names the findings were built from. */
  files: { manual?: string; unit?: string };
}

const COOKIE = 'nt_diff';
const MAX_AGE: Record<Role, number> = { view: 60 * 60 * 24 * 30, editor: 60 * 60 * 12 };
const KEEP_VERSIONS = 30;
const MAX_BODY = 20 * 1024 * 1024;
const MAX_BY = 100;
const CHECK_IDS = ['manual', 'jaen', 'spec'];

/** "Updated by": required on every publish and rollback. */
const byOf = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, MAX_BY) : '');

// ---------------------------------------------------------------------------
// helpers

const enc = new TextEncoder();

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

async function hmac(keyText: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(keyText), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Constant-time string comparison (on SHA-256 digests, so lengths match). */
async function same(a: string, b: string): Promise<boolean> {
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const x = new Uint8Array(da);
  const y = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const viewPassword = (env: Env) => env.VIEW_PASSWORD || env.SALES_PASSWORD || '';
const passwordOf = (env: Env, role: Role) => (role === 'editor' ? env.EDITOR_PASSWORD ?? '' : viewPassword(env));

/** The signing key includes the role's password, so changing a password ends its sessions. */
const sessionKey = (env: Env, role: Role) => `nt-diff-session:${role}:${passwordOf(env, role)}`;

async function makeCookie(env: Env, role: Role): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE[role];
  const body = `${role}.${exp}`;
  const sig = await hmac(sessionKey(env, role), body);
  return `${COOKIE}=${body}.${sig}; Path=/api; Max-Age=${MAX_AGE[role]}; HttpOnly; Secure; SameSite=Strict`;
}

async function sessionRole(req: Request, env: Env): Promise<Role | null> {
  const raw = req.headers.get('cookie') ?? '';
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(raw);
  if (!m) return null;
  const [role, exp, sig] = m[1].split('.');
  if (role !== 'view' && role !== 'editor') return null;
  if (!passwordOf(env, role)) return null;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return null;
  const want = await hmac(sessionKey(env, role), `${role}.${exp}`);
  return (await same(want, sig ?? '')) ? role : null;
}

/** POSTs must be same-site JSON calls from the page itself. */
function badPost(req: Request): boolean {
  return (
    req.headers.get('x-requested-with') !== 'nt-difference-checker' ||
    !(req.headers.get('content-type') ?? '').startsWith('application/json')
  );
}

async function readIndex(env: Env): Promise<VersionInfo[]> {
  return ((await env.DATA.get('checks:index', 'json')) as VersionInfo[] | null) ?? [];
}

interface Part {
  file: string;
  at: string;
  by: string;
  rows: number;
  findings: { key: string; check: string; machines: string[]; variants: unknown[] }[];
}

function validPart(p: unknown, source: string): string | null {
  if (p === undefined) return null;
  if (!p || typeof p !== 'object') return `${source}: not an object.`;
  const x = p as Partial<Part>;
  if (typeof x.file !== 'string' || typeof x.at !== 'string' || typeof x.rows !== 'number') return `${source}: file, at or rows missing.`;
  if (!Array.isArray(x.findings)) return `${source}: findings missing.`;
  for (const f of x.findings) {
    if (!f || typeof f.key !== 'string' || !CHECK_IDS.includes(f.check) || !Array.isArray(f.machines) || !Array.isArray(f.variants)) return `${source}: a finding is malformed.`;
  }
  return null;
}

function validateData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return 'No data.';
  const d = data as { manual?: unknown; unit?: unknown; cross?: unknown };
  if (!d.manual && !d.unit) return 'No findings.';
  return validPart(d.manual, 'manual') ?? validPart(d.unit, 'unit') ?? validPart(d.cross, 'cross');
}

function countsOf(d: { manual?: Part; unit?: Part; cross?: Part }): Record<string, number> {
  const c: Record<string, number> = {};
  for (const f of [...(d.manual?.findings ?? []), ...(d.unit?.findings ?? []), ...(d.cross?.findings ?? [])]) c[f.check] = (c[f.check] ?? 0) + 1;
  return c;
}

async function store(env: Env, index: VersionInfo[], info: VersionInfo, text: string) {
  await env.DATA.put(`checks:v:${info.v}`, text);
  await env.DATA.put('checks:current', text);
  const next = [info, ...index];
  for (const old of next.slice(KEEP_VERSIONS)) await env.DATA.delete(`checks:v:${old.v}`);
  await env.DATA.put('checks:index', JSON.stringify(next.slice(0, KEEP_VERSIONS)));
}

// ---------------------------------------------------------------------------
// API

async function api(req: Request, env: Env, path: string): Promise<Response> {
  const method = req.method;

  if (path === '/api/session' && method === 'GET') {
    return json({ role: await sessionRole(req, env), configured: Boolean(viewPassword(env)) });
  }

  if (path === '/api/login' && method === 'POST') {
    if (badPost(req)) return json({ error: 'bad request' }, 400);
    if (!viewPassword(env)) return json({ error: 'not-configured' }, 503);
    let password = '';
    try {
      password = String(((await req.json()) as { password?: unknown }).password ?? '');
    } catch {
      return json({ error: 'bad request' }, 400);
    }
    let role: Role | null = null;
    if (env.EDITOR_PASSWORD && (await same(password, env.EDITOR_PASSWORD))) role = 'editor';
    else if (await same(password, viewPassword(env))) role = 'view';
    if (!role) {
      await new Promise((r) => setTimeout(r, 800)); // slow down guessing
      return json({ error: 'wrong-password' }, 401);
    }
    return json({ role }, 200, { 'set-cookie': await makeCookie(env, role) });
  }

  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Strict` });
  }

  const role = await sessionRole(req, env);
  if (!role) return json({ error: 'login' }, 401);

  if (path === '/api/checks' && method === 'GET') {
    const body = await env.DATA.get('checks:current', { type: 'text', cacheTtl: 60 });
    if (!body) return json({ error: 'empty' }, 404);
    return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-cache' } });
  }

  if (role !== 'editor') return json({ error: 'editor-only' }, 403);

  if (path === '/api/admin/versions' && method === 'GET') {
    return json({ versions: await readIndex(env) });
  }

  if (path === '/api/admin/publish' && method === 'POST') {
    if (badPost(req)) return json({ error: 'bad request' }, 400);
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > MAX_BODY) return json({ error: 'too-large' }, 413);
    let body: { base?: number | null; note?: string; by?: string; data?: { manual?: Part; unit?: Part; cross?: Part } };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'bad request' }, 400);
    }
    const by = byOf(body.by);
    if (!by) return json({ error: 'invalid', detail: 'Updated by is required.' }, 422);
    const problem = validateData(body.data);
    if (problem) return json({ error: 'invalid', detail: problem }, 422);
    const index = await readIndex(env);
    const current = index[0]?.v ?? 0;
    if ((body.base ?? 0) !== current) return json({ error: 'stale', current }, 409);
    const data = body.data!;
    const info: VersionInfo = {
      v: current + 1,
      at: new Date().toISOString(),
      note: String(body.note ?? '').slice(0, 500),
      by,
      counts: countsOf(data),
      files: { manual: data.manual?.file, unit: data.unit?.file },
    };
    await store(env, index, info, JSON.stringify({ manual: data.manual, unit: data.unit, cross: data.cross, version: info.v, updated: info.at }));
    return json({ ok: true, version: info });
  }

  if (path === '/api/admin/rollback' && method === 'POST') {
    if (badPost(req)) return json({ error: 'bad request' }, 400);
    let target = 0;
    let by = '';
    try {
      const b = (await req.json()) as { v?: unknown; by?: unknown };
      target = Number(b.v);
      by = byOf(b.by);
    } catch {
      return json({ error: 'bad request' }, 400);
    }
    if (!by) return json({ error: 'invalid', detail: 'Updated by is required.' }, 422);
    const index = await readIndex(env);
    const from = index.find((x) => x.v === target);
    const old = from && (await env.DATA.get(`checks:v:${target}`, 'text'));
    if (!from || !old) return json({ error: 'not-found' }, 404);
    const info: VersionInfo = { ...from, v: (index[0]?.v ?? 0) + 1, at: new Date().toISOString(), note: `Rollback to version ${target} / バージョン ${target} に戻す`, by };
    const parsed = JSON.parse(old) as Record<string, unknown>;
    await store(env, index, info, JSON.stringify({ ...parsed, version: info.v, updated: info.at }));
    return json({ ok: true, version: info });
  }

  return json({ error: 'not-found' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url.pathname);
      } catch (e) {
        return json({ error: 'server', detail: String(e).slice(0, 200) }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
};
