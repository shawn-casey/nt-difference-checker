/**
 * The spec master Excel ("Nakamura-Tome spec table (master) vN.xlsx", sheet Specs), the same file
 * Spec Search publishes from. Here it is only read: every row marked "cf" (the English and Japanese
 * manuals disagree) becomes a finding, rows that share a conflict note being one finding.
 */
import type { Finding, Variant } from './findings';
export type { Rec as MasterRec };

type Key = 'id' | 'm' | 'e' | 'l' | 'g' | 'i' | 'o' | 'v' | 'u' | 'r' | 'd' | 'p' | 's' | 'c' | 'cj';
type Rec = Record<Key, string>;

/** Headers as Spec Search writes them, in English or Japanese. */
const COLS: { key: Key; en: string; ja: string }[] = [
  { key: 'id', en: 'ID', ja: 'ID' },
  { key: 'm', en: 'Machine', ja: '機種' },
  { key: 'e', en: 'Edition / variant', ja: '版・仕様' },
  { key: 'l', en: 'Language (en/ja)', ja: '言語 (en/ja)' },
  { key: 'g', en: 'Group', ja: '分類' },
  { key: 'i', en: 'Item', ja: '項目' },
  { key: 'o', en: 'Option / column', ja: 'オプション・列' },
  { key: 'v', en: 'Value', ja: '値' },
  { key: 'u', en: 'Unit', ja: '単位' },
  { key: 'r', en: 'Remarks', ja: '備考' },
  { key: 'd', en: 'Document', ja: '資料番号' },
  { key: 'p', en: 'Page', ja: 'ページ' },
  { key: 's', en: 'Check status', ja: '確認状態' },
  { key: 'c', en: 'Conflict note (EN)', ja: '相違メモ（英）' },
  { key: 'cj', en: 'Conflict note (JA)', ja: '相違メモ（日）' },
];
const REQUIRED: Key[] = ['m', 'l', 'i', 'v', 's'];

const cell = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim();
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

export interface MasterRead {
  sheet: string;
  recs: Rec[];
  missing: string[];
}

export function readMaster(sheets: { sheet: string; data: unknown[][] }[]): MasterRead | null {
  const order = [...sheets].sort((a, b) => Number(b.sheet === 'Specs') - Number(a.sheet === 'Specs'));
  for (const s of order) {
    const head = (s.data[0] ?? []).map(cell);
    const at = new Map<Key, number>();
    for (const c of COLS) {
      const i = head.findIndex((h) => h === c.en || h === c.ja);
      if (i >= 0) at.set(c.key, i);
    }
    if (!at.has('m') || !at.has('v')) continue;
    const missing = REQUIRED.filter((k) => !at.has(k)).map((k) => COLS.find((c) => c.key === k)!.ja);
    const recs = s.data
      .slice(1)
      .map((row) => Object.fromEntries(COLS.map((c) => [c.key, at.has(c.key) ? cell(row[at.get(c.key)!]) : ''])) as Rec)
      .filter((r) => r.m || r.v);
    return { sheet: s.sheet, recs, missing };
  }
  return null;
}

/** A conflict note written as "EN <doc> p.<page>: … | JA …" only repeats the values; it is not shown. */
const readable = (s: string) => (s && !/^(EN|英語版) \S+ p\./.test(s) ? s : '');
const noteText = (s: string, machine: string) => {
  const n = readable(s.trim());
  return n.startsWith(machine) ? n.slice(machine.length).replace(/^[\s:：]+/, '') : n;
};
/** Labels that only number a table column tell the reader nothing. */
const meaningful = (s: string) => (/^col\d+$/i.test(s) || /manual table/i.test(s) ? '' : s);

/** "40 (1.57)" with unit "mm (in)" reads "40 mm (1.57 in)". */
export function withUnit(v: string, u: string): string {
  const um = /^(\S+)\s*[([](\S+)[)\]]$/.exec(u.trim());
  const vm = /^(.+?)\s*[([](.+)[)\]]$/.exec(v.trim());
  if (um && vm) return `${vm[1]} ${um[1]} (${vm[2]} ${um[2]})`;
  return [v, u].filter(Boolean).join(' ');
}

function side(rows: Rec[], lang: 'en' | 'ja'): Variant | null {
  if (!rows.length) return null;
  const items = uniq(rows.map((r) => r.i));
  const lines = rows.map((r) => {
    const label = items.length > 1 ? r.i : rows.length > 1 ? meaningful(r.o) || meaningful(r.e) : meaningful(r.o);
    const value = withUnit(r.v, r.u);
    const remark = r.r && r.r.length <= 40 ? `（${r.r}）` : '';
    return (label ? `${label}: ` : '') + value + remark;
  });
  return {
    lang,
    text: items.join(' / '),
    lines,
    codes: [],
    source: `${uniq(rows.map((r) => r.d)).join(', ')} p.${uniq(rows.map((r) => r.p)).join(', ')}`,
  };
}

export function manualFindings(recs: Rec[]): Finding[] {
  const groups = new Map<string, Rec[]>();
  for (const r of recs) {
    if (r.s !== 'cf') continue;
    const key = `${r.m}\u0000${r.c || r.cj || r.id || r.i}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const out: Finding[] = [];
  for (const [key, rows] of groups) {
    const machine = rows[0].m;
    const ja = side(rows.filter((r) => r.l === 'ja'), 'ja');
    const en = side(rows.filter((r) => r.l !== 'ja'), 'en');
    out.push({
      key: `manual|${key}`,
      check: 'manual',
      machines: [machine],
      title: (ja ?? en)!.text,
      note: { ja: noteText(rows[0].cj, machine), en: noteText(rows[0].c, machine) },
      variants: [ja, en].filter((v): v is Variant => !!v),
    });
  }
  return out;
}
