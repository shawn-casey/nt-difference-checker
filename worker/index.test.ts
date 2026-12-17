// The Worker's login, publish and rollback, with an in-memory KV. Made-up data only.
import { describe, expect, it } from 'vitest';
import worker from './index';

function memoryKv() {
  const m = new Map<string, string>();
  return {
    m,
    async get(key: string, type?: string | { type?: string }) {
      const v = m.get(key);
      if (v === undefined) return null;
      return (typeof type === 'string' ? type : type?.type) === 'json' ? JSON.parse(v) : v;
    },
    async put(key: string, value: string) {
      m.set(key, value);
    },
    async delete(key: string) {
      m.delete(key);
    },
  };
}

const env = (names: 'view' | 'sales' = 'view') => ({
  ASSETS: { fetch: async () => new Response('asset') },
  DATA: memoryKv(),
  ...(names === 'view' ? { VIEW_PASSWORD: 'view-pw' } : { SALES_PASSWORD: 'view-pw' }),
  EDITOR_PASSWORD: 'editor-pw',
});
type Env = ReturnType<typeof env>;
const call = (e: Env, path: string, init: RequestInit = {}) => worker.fetch(new Request(`https://diff.example${path}`, init), e as never);
const POST = { 'content-type': 'application/json', 'x-requested-with': 'nt-difference-checker' };

async function login(e: Env, password: string): Promise<string> {
  const res = await call(e, '/api/login', { method: 'POST', headers: POST, body: JSON.stringify({ password }) });
  expect(res.status).toBe(200);
  return /nt_diff=[^;]+/.exec(res.headers.get('set-cookie') ?? '')![0];
}

const part = (text: string) => ({
  file: 'test.xlsx',
  at: '2026-12-17T00:00:00Z',
  by: 'Tester',
  rows: 1,
  findings: [{ key: `noen|U\u0000${text}`, check: 'noen', machines: ['XX-100'], title: 'U', variants: [{ lang: 'ja', text, codes: ['1'] }] }],
});

async function publish(e: Env, cookie: string, base: number, text: string) {
  return call(e, '/api/admin/publish', { method: 'POST', headers: { ...POST, cookie }, body: JSON.stringify({ base, note: '', by: 'Tester', data: { unit: part(text) } }) });
}

describe('worker', () => {
  it('needs a password for the findings', async () => {
    const e = env();
    expect((await call(e, '/api/checks')).status).toBe(401);
    expect((await call(e, '/api/login', { method: 'POST', headers: POST, body: JSON.stringify({ password: 'nope' }) })).status).toBe(401);
  });

  it('accepts SALES_PASSWORD as the view password', async () => {
    const e = env('sales');
    const c = await login(e, 'view-pw');
    expect((await call(e, '/api/checks', { headers: { cookie: c } })).status).toBe(404); // nothing published yet
  });

  it('lets editors publish and roll back, and viewers read', async () => {
    const e = env();
    const ed = await login(e, 'editor-pw');
    expect((await publish(e, ed, 0, 'A')).status).toBe(200);
    expect((await publish(e, ed, 0, 'B')).status).toBe(409); // stale base
    expect((await publish(e, ed, 1, 'B')).status).toBe(200);
    const viewer = await login(e, 'view-pw');
    expect((await publish(e, viewer, 2, 'C')).status).toBe(403);
    const now = (await (await call(e, '/api/checks', { headers: { cookie: viewer } })).json()) as { version: number; unit: { findings: { variants: { text: string }[] }[] } };
    expect(now.version).toBe(2);
    expect(now.unit.findings[0].variants[0].text).toBe('B');
    const rb = await call(e, '/api/admin/rollback', { method: 'POST', headers: { ...POST, cookie: ed }, body: JSON.stringify({ v: 1, by: 'Tester' }) });
    expect(rb.status).toBe(200);
    const after = (await (await call(e, '/api/checks', { headers: { cookie: viewer } })).json()) as { version: number; unit: { findings: { variants: { text: string }[] }[] } };
    expect(after.version).toBe(3);
    expect(after.unit.findings[0].variants[0].text).toBe('A');
    const versions = (await (await call(e, '/api/admin/versions', { headers: { cookie: ed } })).json()) as { versions: { v: number; counts: Record<string, number> }[] };
    expect(versions.versions.map((v) => v.v)).toEqual([3, 2, 1]);
    expect(versions.versions[0].counts).toEqual({ noen: 1 });
  });

  it('refuses malformed findings', async () => {
    const e = env();
    const ed = await login(e, 'editor-pw');
    const res = await call(e, '/api/admin/publish', { method: 'POST', headers: { ...POST, cookie: ed }, body: JSON.stringify({ base: 0, by: 'T', data: { unit: { file: 'x', at: 'x', rows: 1, findings: [{ key: 'k', check: 'bogus', machines: [], variants: [] }] } } }) });
    expect(res.status).toBe(422);
  });
});
