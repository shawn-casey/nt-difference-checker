/**
 * Unit names vs the spec list. Spindle and turret units state machine specs in their names
 * ("Lφ65 モータ15/11KW A2-6 4500MIN-1", "12角タレット24ST/ミーリング5.5/3.7KW"); each value must be
 * one the spec master gives for the same machine (and the same spindle, L or R, where it says).
 *
 * Both files are reduced to small "facts" when they are read, kept with their findings, and
 * compared at publish time, so either file can be updated on its own.
 */
import type { Finding } from './findings';
import { normalize } from './values';

export type Concept = 'nose' | 'speed' | 'kw' | 'bar' | 'tspeed' | 'tkw';
export type Side = 'L' | 'R' | '';

export const CONCEPT_LABEL: Record<Concept, { ja: string; en: string }> = {
  nose: { ja: '主軸端', en: 'Spindle nose' },
  speed: { ja: '主軸回転速度', en: 'Spindle speed' },
  kw: { ja: '主軸電動機', en: 'Spindle motor' },
  bar: { ja: '主軸径（棒材作業能力）', en: 'Spindle bore (bar capacity)' },
  tspeed: { ja: '回転工具の回転速度', en: 'Rotary tool speed' },
  tkw: { ja: '回転工具の電動機', en: 'Rotary tool motor' },
};

export interface SpecFact {
  m: string; // machine key
  c: Concept;
  side: Side;
  v: string;
  src: string; // "4800542JBQ p.付録-2"
  /** A spindle variant named by the manual ("φ51仕様"): good for either spindle. */
  any?: boolean;
}

export interface UnitFact {
  m: string;
  machine: string;
  c: Concept;
  side: Side;
  v: string;
  code: string;
  unit: string;
  ja: string;
  en: string;
  raw: string;
}

/** "SC200 IIL", "SC-200IIL", "SC-200ⅡL" → "SC200IIL". */
export const machineKey = (s: string) => normalize(s).toUpperCase().replace(/[\s\-‐]/g, '');

function sideOf(...texts: string[]): Side | 'LR' {
  const s = normalize(texts.join(' ')).toUpperCase();
  if (/L\s*[&＆・/]\s*R|左右/.test(s)) return 'LR';
  if (/又兵衛|^R|R側|R主軸|右|サブ|SUB/.test(s)) return 'R';
  if (/^L|L側|L主軸|左|メイン|MAIN/.test(s)) return 'L';
  return '';
}

const n = (x: string) => String(Number(x.replace(/,/g, '')));
/** kW pairs as "max/min", so "7.5/11" = "11/7.5". */
function kwPairs(s: string): string[] {
  return [...s.matchAll(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g)].map((m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return `${Math.max(a, b)}/${Math.min(a, b)}`;
  });
}

// ---------------------------------------------------------------------------
// Spec master

export interface SpecRow {
  m: string;
  e: string;
  g: string;
  i: string;
  o: string;
  v: string;
  d: string;
  p: string;
  /** Check status: catalog rows (cat, br) are summaries that leave variants out, so they are not used. */
  s: string;
}

export function specFacts(rows: SpecRow[]): SpecFact[] {
  const out: SpecFact[] = [];
  for (const r of rows) {
    if (r.s === 'cat' || r.s === 'br') continue;
    const m = machineKey(r.m);
    const item = normalize(r.i);
    const it = `${item} ${normalize(r.g)}`.toUpperCase();
    const v = normalize(`${r.v} ${r.o}`);
    const src = `${r.d} p.${r.p}`;
    const sd = sideOf(r.g) || sideOf(item) || sideOf(r.o);
    const side: Side = sd === 'LR' ? '' : sd;
    const add = (c: Concept, val: string, s: Side = side) => out.push({ m, c, side: s, v: val, src });
    // A spindle variant named anywhere ("φ51仕様" in an option or edition) is a bore the machine has.
    for (const x of normalize(`${r.o} ${r.e}`).matchAll(/[φΦø]\s*(\d{2,3})\s*(?:仕様|SPEC)/gi)) out.push({ m, c: 'bar', side: '', v: n(x[1]), src, any: true });
    if (/主軸端形状|SPINDLE NOSE/.test(it)) {
      for (const x of v.toUpperCase().matchAll(/A[12]-\d+/g)) add('nose', x[0]);
    } else if (/(回転工具|工具主軸).*回転速度|(ROTARY TOOL|TOOL SPINDLE).*SPEED/.test(it)) {
      for (const x of v.matchAll(/\d[\d,]{2,}/g)) add('tspeed', n(x[0]), '');
    } else if (/主軸回転速度|SPINDLE SPEED/.test(it)) {
      for (const x of v.matchAll(/\d[\d,]{2,}/g)) add('speed', n(x[0]));
    } else if (/(回転工具|工具主軸).*電動機|(ROTARY TOOL|TOOL SPINDLE).*MOTOR/.test(it)) {
      for (const x of kwPairs(v)) add('tkw', x, '');
    } else if (/(^|[LR])主軸電動機|SPINDLE (DRIVE )?MOTOR/.test(it) && !/工具|TOOL/.test(it)) {
      const s2 = sideOf(item);
      for (const x of kwPairs(v)) add('kw', x, s2 === 'LR' ? '' : s2 || side);
    } else if (/棒材作業能力|BAR (WORK )?CAPACITY/.test(it)) {
      for (const x of v.matchAll(/(\d{2,3})/g)) if (Number(x[1]) >= 10 && Number(x[1]) <= 120) add('bar', n(x[1]));
    }
  }
  // One copy of each fact.
  const seen = new Set<string>();
  return out.filter((f) => {
    const k = `${f.m}|${f.c}|${f.side}|${f.v}|${f.any ? 1 : 0}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------------------------------------------------------------------------
// Unit table

export interface UnitIn {
  code: string;
  machine: string;
  unit: string;
  ja: string;
  en: string;
}

/** Holders, chucks, collets and the like have their own ratings, not the machine's. */
const NOT_MACHINE = /ホルダ|ﾎﾙﾀﾞ|チャック|ﾁｬｯｸ|爪|コレット|ｺﾚｯﾄ|ブッシュ|ﾌﾞｯｼｭ|セッタ|ｾｯﾀ|輸出|配管|冷却|ハイマテック|ﾊｲﾏﾃｯｸ|ブロー|ﾌﾞﾛｰ|ﾖｳ|ヨウ|用/;

export function unitFacts(rows: UnitIn[]): UnitFact[] {
  const out: UnitFact[] = [];
  for (const r of rows) {
    const unit = normalize(r.unit);
    const ja = normalize(r.ja);
    if (NOT_MACHINE.test(unit) || /ホルダ|ﾎﾙﾀﾞ|チャック|ﾁｬｯｸ|コレット|ｺﾚｯﾄ|ブロー|ﾌﾞﾛｰ/.test(ja)) continue;
    const J = ja.toUpperCase();
    const spindle = /主軸|又兵衛/.test(unit) && !/工具主軸/.test(unit);
    const tool = /工具主軸|タレット|ﾀﾚｯﾄ/.test(unit + ja);
    const side = sideOf(unit) || sideOf(ja);
    const m = machineKey(r.machine);
    const push = (c: Concept, v: string, raw: string, s: Side | 'LR' = side) => {
      for (const one of s === 'LR' ? (['L', 'R'] as const) : [s]) out.push({ m, machine: r.machine, c, side: one, v, code: r.code, unit: r.unit, ja: r.ja, en: r.en, raw });
    };
    if (spindle) {
      for (const x of J.matchAll(/A[12]-\d+/g)) push('nose', x[0], x[0]);
      for (const x of J.matchAll(/(\d[\d,]{2,})\s*(?:MIN|RPM)/g)) push('speed', n(x[1]), x[0]);
      const kw = /(\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?)\s*KW/.exec(J);
      if (kw) push('kw', kwPairs(kw[1])[0], kw[0]);
      // "Lφ51&Rφ42": each bore with its own side.
      const bores = [...ja.matchAll(/([LR])?\s*[φΦ]\s*(\d{2,3})/g)];
      for (const x of bores) push('bar', n(x[2]), x[0].trim(), x[1] ? (x[1] as Side) : bores.length > 1 ? '' : side);
    } else if (tool) {
      for (const x of J.matchAll(/(?:ﾐｰﾘﾝｸﾞ|ミーリング|\/)\s*(\d{4,5})(?!\d)/g)) push('tspeed', n(x[1]), x[0], '');
      for (const x of J.matchAll(/(\d[\d,]{3,})\s*MIN/g)) push('tspeed', n(x[1]), x[0], '');
      const kw = /(\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?)\s*KW/.exec(J);
      if (kw) push('tkw', kwPairs(kw[1])[0], kw[0], '');
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Compare

/**
 * A unit value is a finding when the spec master gives values for that machine and concept and
 * none is the unit's. A unit on one spindle (L or R) is compared with that spindle's values; where
 * the master gives the concept without a side, only main-spindle (L) and unsided units are compared.
 */
export function specFindings(units: UnitFact[], spec: SpecFact[]): Finding[] {
  const bySpec = new Map<string, SpecFact[]>();
  for (const f of spec) bySpec.set(`${f.m}|${f.c}`, [...(bySpec.get(`${f.m}|${f.c}`) ?? []), f]);
  const groups = new Map<string, { u: UnitFact; codes: string[]; machines: Set<string>; want: SpecFact[] }>();
  for (const u of units) {
    const all = bySpec.get(`${u.m}|${u.c}`);
    if (!all?.length) continue;
    const sided = u.side ? all.filter((f) => f.side === u.side) : [];
    const anySide = all.filter((f) => f.any);
    const want = sided.length ? [...sided, ...anySide] : u.side === 'R' ? [] : all.filter((f) => !f.side || !u.side);
    if (!want.length || want.some((f) => f.v === u.v)) continue;
    const key = `${u.m}|${u.c}|${u.side}|${u.v}|${u.ja}`;
    const g = groups.get(key) ?? { u, codes: [], machines: new Set<string>(), want };
    if (!g.codes.includes(u.code)) g.codes.push(u.code);
    g.machines.add(u.machine);
    groups.set(key, g);
  }
  const unitText = (c: Concept, v: string) => (c === 'kw' || c === 'tkw' ? `${v} kW` : c === 'speed' || c === 'tspeed' ? `${v} min-1` : c === 'bar' ? `φ${v}` : v);
  return [...groups.entries()].map(([key, g]) => {
    const values = [...new Set(g.want.map((f) => f.v))].sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b) || a.localeCompare(b));
    const srcs = [...new Set(g.want.map((f) => f.src))].slice(0, 3);
    return {
      key: `spec|${key}`,
      check: 'spec',
      machines: [...g.machines],
      title: normalize(g.u.unit).trim(),
      what: [g.u.c, ...(g.u.side ? [g.u.side] : [])],
      variants: [
        { lang: 'ja', text: g.u.ja, codes: g.codes, marks: [g.u.raw] },
        ...(g.u.en ? [{ lang: 'en' as const, text: g.u.en, codes: [] }] : []),
        { lang: 'spec' as const, text: values.map((v) => unitText(g.u.c, v)).join('、'), codes: [], source: srcs.join(', ') },
      ],
    } satisfies Finding;
  });
}
