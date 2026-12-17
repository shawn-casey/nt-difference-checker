/**
 * The unit table ("Unit name" sheet, exported from AS400): reading it, checking its columns, and the
 * checks that compare each unit's Japanese name with its English name.
 *
 * Columns are found by their header, never by position, both here and in the quotation macro, so
 * the columns may be moved or new ones added. Only a renamed or deleted header breaks anything,
 * and the column check below says which.
 */
import { normalize, partConflict, valueConflicts, type ValueType } from './values';
import type { Finding } from './findings';

export interface UnitRow {
  code: string;
  machine: string;
  unit: string;
  ja: string;
  en: string;
  /** On quotations: 見積 非表示 is not 1 and the code is in use. */
  quoted: boolean;
  /** Also on overseas (English) quotations: ONELINE非表示 is not 1. */
  overseas: boolean;
}

export interface ColumnSpec {
  key: 'code' | 'machine' | 'unit' | 'ja' | 'en' | 'hidden' | 'oneline' | 'memo';
  header: string;
  /** The quotation macro needs it (it finds the column by this header). */
  macro: boolean;
  /** Also accepted: a header that starts with this. */
  startsWith?: boolean;
  /** Without it the checks still run, on more rows. */
  optional?: boolean;
}

export const UNIT_COLUMNS: ColumnSpec[] = [
  { key: 'code', header: '細目コード', macro: true },
  { key: 'en', header: '英語名', macro: true },
  { key: 'machine', header: '機種名', macro: false },
  { key: 'unit', header: 'ユニット名', macro: false },
  { key: 'ja', header: '日本語名', macro: false, startsWith: true },
  { key: 'hidden', header: '見積非表示', macro: false },
  { key: 'oneline', header: 'ONELINE非表示', macro: false, optional: true },
  { key: 'memo', header: 'メンテナンス用メモ', macro: false, optional: true },
];

/** Codes the maintenance memo marks as no longer used ("26/7/1時点 で使用していないコード", "マスター削除済"). */
export const UNUSED_MEMO = /使用していない|マスター削除|削除済/;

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
      const rep: ColumnReport = { sheet: s.sheet, headerRow: r + 1, columns, missing: columns.filter((c) => c.at === null && !c.spec.optional).map((c) => c.spec) };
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
    const quoted = normalize(get(row, 'hidden')) !== '1' && !UNUSED_MEMO.test(get(row, 'memo'));
    out.push({ code, machine: get(row, 'machine'), unit: get(row, 'unit'), ja, en, quoted, overseas: quoted && normalize(get(row, 'oneline')) !== '1' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Checks. Only rows on overseas quotations count: the rest never needed an English name.

export const VALUE_LABEL: Record<ValueType, { ja: string; en: string }> = {
  speed: { ja: '回転数', en: 'Speed' },
  kw: { ja: '出力 (kW)', en: 'Power (kW)' },
  dia: { ja: '径', en: 'Diameter' },
  nose: { ja: '主軸端', en: 'Spindle nose' },
  st: { ja: 'ステーション数', en: 'Stations' },
  mpa: { ja: '圧力 (MPa)', en: 'Pressure (MPa)' },
  watt: { ja: 'ワット数', en: 'Wattage' },
  volt: { ja: '電圧', en: 'Voltage' },
  hz: { ja: '周波数', en: 'Frequency' },
  axis: { ja: '軸数', en: 'Number of axes' },
};

interface Bucket {
  unit: string;
  codes: string[];
  machines: Set<string>;
}

const addTo = (m: Map<string, Bucket>, key: string, r: UnitRow) => {
  const b = m.get(key) ?? { unit: r.unit, codes: [], machines: new Set<string>() };
  b.codes.push(r.code);
  if (r.machine) b.machines.add(r.machine);
  m.set(key, b);
};

const sortMachines = (s: Iterable<string>) => [...new Set(s)].sort((a, b) => a.localeCompare(b, 'ja'));

/**
 * jaen: a unit whose Japanese and English names disagree on a value (speed, diameter, stations,
 * kW, volts…) or a model number. Rows on overseas quotations only.
 */
export function unitFindings(all: UnitRow[]): Finding[] {
  const pairs = new Map<string, Bucket>();
  for (const r of all) if (r.overseas && r.ja && r.en) addTo(pairs, `${r.ja}\u0000${r.en}`, r);
  const out: Finding[] = [];
  for (const [key, b] of pairs) {
    const [ja, en] = key.split('\u0000');
    const vc = valueConflicts(ja, en);
    const pc = partConflict(ja, en);
    if (!vc.length && !pc) continue;
    out.push({
      key: `jaen|${key}`,
      check: 'jaen',
      machines: sortMachines(b.machines),
      title: b.unit,
      what: [...vc.map((c) => c.type), ...(pc ? ['part'] : [])],
      variants: [
        { lang: 'ja', text: ja, codes: b.codes, marks: [...vc.flatMap((c) => c.ja.map((f) => f.raw)), ...(pc?.ja ?? [])] },
        { lang: 'en', text: en, codes: [], marks: [...vc.flatMap((c) => c.en.map((f) => f.raw)), ...(pc?.en ?? [])] },
      ],
    });
  }
  return out;
}
