/**
 * The unit table ("Unit name" sheet, exported from AS400): reading it, checking its columns, and the
 * checks that compare each unit's Japanese name with its English name.
 *
 * Columns are found by their header, never by position, both here and in the quotation macro, so
 * the columns may be moved or new ones added. Only a renamed or deleted header breaks anything,
 * and the column check below says which.
 */
import { nameKind, normalize, partConflict, valueConflicts, type NameKind, type ValueType } from './values';
import type { Finding } from './findings';

export interface UnitRow {
  code: string;
  machine: string;
  unit: string;
  ja: string;
  en: string;
  /** Shown on quotations (見積 非表示 is not 1). */
  quoted: boolean;
}

export interface ColumnSpec {
  key: 'code' | 'machine' | 'unit' | 'ja' | 'en' | 'hidden';
  header: string;
  /** The quotation macro needs it (it finds the column by this header). */
  macro: boolean;
  /** Also accepted: the header with its spaces removed, or one that starts with this. */
  startsWith?: boolean;
}

export const UNIT_COLUMNS: ColumnSpec[] = [
  { key: 'code', header: '細目コード', macro: true },
  { key: 'en', header: '英語名', macro: true },
  { key: 'machine', header: '機種名', macro: false },
  { key: 'unit', header: 'ユニット名', macro: false },
  { key: 'ja', header: '日本語名', macro: false, startsWith: true },
  { key: 'hidden', header: '見積非表示', macro: false },
];

const headKey = (v: unknown) => normalize(v == null ? '' : String(v)).replace(/\s/g, '');
const cell = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim();

export interface ColumnReport {
  sheet: string;
  headerRow: number; // Excel row number
  columns: { spec: ColumnSpec; at: number | null; letter: string }[];
  missing: ColumnSpec[];
}

const letter = (i: number) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

function findColumns(head: unknown[]): ColumnReport['columns'] {
  const keys = head.map(headKey);
  return UNIT_COLUMNS.map((spec) => {
    const want = headKey(spec.header);
    let at = keys.findIndex((k) => k === want);
    if (at < 0 && spec.startsWith) at = keys.findIndex((k) => k.startsWith(want));
    return { spec, at: at < 0 ? null : at, letter: at < 0 ? '' : letter(at) };
  });
}

/**
 * The sheet that holds the unit table: the one with 細目コード and 英語名 headers in its first
 * 10 rows (the macro looks the same way), preferring a sheet named "Unit name".
 */
export function findUnitSheet(sheets: { sheet: string; data: unknown[][] }[]): ColumnReport | null {
  const order = [...sheets].sort((a, b) => Number(b.sheet.trim().toLowerCase() === 'unit name') - Number(a.sheet.trim().toLowerCase() === 'unit name'));
  let best: ColumnReport | null = null;
  for (const s of order) {
    for (let r = 0; r < Math.min(10, s.data.length); r++) {
      const columns = findColumns(s.data[r] ?? []);
      const found = columns.filter((c) => c.at !== null).length;
      const macroOk = columns.filter((c) => c.spec.macro).every((c) => c.at !== null);
      if (!found) continue;
      const rep: ColumnReport = { sheet: s.sheet, headerRow: r + 1, columns, missing: columns.filter((c) => c.at === null).map((c) => c.spec) };
      if (macroOk && !rep.missing.length) return rep;
      if (!best || found > best.columns.filter((c) => c.at !== null).length) best = rep;
    }
  }
  return best;
}

export function readUnitRows(sheets: { sheet: string; data: unknown[][] }[], rep: ColumnReport): UnitRow[] {
  const data = sheets.find((s) => s.sheet === rep.sheet)?.data ?? [];
  const at = Object.fromEntries(rep.columns.map((c) => [c.spec.key, c.at])) as Record<ColumnSpec['key'], number | null>;
  const get = (row: unknown[], k: ColumnSpec['key']) => (at[k] === null ? '' : cell(row[at[k]!]));
  const out: UnitRow[] = [];
  for (const row of data.slice(rep.headerRow)) {
    const code = get(row, 'code');
    const ja = get(row, 'ja');
    const en = get(row, 'en');
    if (!code && !ja && !en) continue;
    out.push({ code, machine: get(row, 'machine'), unit: get(row, 'unit'), ja, en, quoted: normalize(get(row, 'hidden')) !== '1' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Checks

export const VALUE_LABEL: Record<ValueType, { ja: string; en: string }> = {
  speed: { ja: '回転数', en: 'Speed' },
  kw: { ja: '出力 (kW)', en: 'Power (kW)' },
  dia: { ja: '径', en: 'Diameter' },
  nose: { ja: '主軸端', en: 'Spindle nose' },
  st: { ja: 'ステーション数', en: 'Stations' },
  mpa: { ja: '圧力 (MPa)', en: 'Pressure (MPa)' },
  watt: { ja: 'ワット数', en: 'Wattage' },
};

interface Bucket {
  unit: string;
  codes: string[];
  machines: Set<string>;
  quoted: boolean;
}

const addTo = (m: Map<string, Bucket>, key: string, r: UnitRow) => {
  const b = m.get(key) ?? { unit: r.unit, codes: [], machines: new Set<string>(), quoted: false };
  b.codes.push(r.code);
  if (r.machine) b.machines.add(r.machine);
  b.quoted ||= r.quoted;
  m.set(key, b);
};

const sortMachines = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, 'ja'));

/**
 * Check 2: each distinct Japanese/English name pair. The English name states a different value
 * (speed, diameter, stations…) or a different part number than the Japanese name.
 * Check 2b: units shown on quotations that have no English name.
 * Check 3: one Japanese name (within one unit) with several English names.
 */
export function unitFindings(rows: UnitRow[]): Finding[] {
  const out: Finding[] = [];

  const pairs = new Map<string, Bucket>();
  for (const r of rows) if (r.ja && r.en) addTo(pairs, `${r.ja}\u0000${r.en}`, r);
  for (const [key, b] of pairs) {
    const [ja, en] = key.split('\u0000');
    const vc = valueConflicts(ja, en);
    if (vc.length) {
      out.push({
        key: `value|${key}`,
        check: 'value',
        machines: sortMachines(b.machines),
        title: b.unit,
        what: vc.map((c) => c.type),
        quoted: b.quoted,
        variants: [
          { lang: 'ja', text: ja, codes: b.codes, marks: vc.flatMap((c) => c.ja.map((f) => f.raw)) },
          { lang: 'en', text: en, codes: [], marks: vc.flatMap((c) => c.en.map((f) => f.raw)) },
        ],
      });
    }
    const pc = partConflict(ja, en);
    if (pc) {
      out.push({
        key: `part|${key}`,
        check: 'part',
        machines: sortMachines(b.machines),
        title: b.unit,
        quoted: b.quoted,
        variants: [
          { lang: 'ja', text: ja, codes: b.codes, marks: pc.ja },
          { lang: 'en', text: en, codes: [], marks: pc.en },
        ],
      });
    }
  }

  const noEn = new Map<string, Bucket>();
  for (const r of rows) if (r.quoted && r.ja && !r.en) addTo(noEn, `${r.unit}\u0000${r.ja}`, r);
  for (const [key, b] of noEn) {
    const ja = key.split('\u0000')[1];
    out.push({ key: `noen|${key}`, check: 'noen', machines: sortMachines(b.machines), title: b.unit, quoted: true, variants: [{ lang: 'ja', text: ja, codes: b.codes }] });
  }

  // English names that differ only in full-width letters or doubled spaces count as one name
  // (the most-used way of writing it is shown).
  const names = new Map<string, Map<string, Bucket & { forms: Map<string, number> }>>();
  for (const r of rows) {
    if (!r.quoted || !r.ja || !r.en) continue;
    const k = `${r.unit}\u0000${r.ja}`;
    const m = names.get(k) ?? new Map();
    const same = normalize(r.en).replace(/\s+/g, ' ').trim();
    addTo(m as Map<string, Bucket>, same, r);
    const b = m.get(same)!;
    b.forms ??= new Map();
    b.forms.set(r.en, (b.forms.get(r.en) ?? 0) + 1);
    names.set(k, m);
  }
  for (const [key, m] of names) {
    if (m.size < 2) continue;
    const [unit, ja] = key.split('\u0000');
    const all = new Set<string>();
    m.forEach((b) => b.machines.forEach((x) => all.add(x)));
    // Most-used English name first.
    const shown = (b: { forms: Map<string, number> }) => [...b.forms].sort((x, y) => y[1] - x[1])[0][0];
    const ens = [...m].map(([, b]) => [shown(b), b] as const).sort((a, b) => b[1].codes.length - a[1].codes.length);
    out.push({
      key: `name|${key}`,
      check: 'name',
      kind: nameKind(ens.map(([en]) => en)) as NameKind,
      machines: sortMachines(all),
      title: unit,
      quoted: true,
      variants: [
        { lang: 'ja', text: ja, codes: [] },
        ...ens.map(([en, b]) => ({ lang: 'en' as const, text: en, codes: b.codes, machines: sortMachines(b.machines) })),
      ],
    });
  }
  return out;
}
