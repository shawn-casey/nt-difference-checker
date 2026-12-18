/**
 * What the list shows: only differences someone should fix, one card per thing to fix.
 *
 * Done when the list is shown (not when files are published), so it applies to data that is
 * already published.
 *
 * - Hidden: manual differences where one manual only lists more (an extra option, an extra line)
 *   and nothing contradicts, and differences marked as on purpose in the conflict note.
 * - Grouped: the same thing to fix becomes one card.
 *     manuals:     one card per machine and manual pair (the lines to correct in that manual)
 *     unit names:  one card per unit name (ユニット名), all its part numbers together
 *     spec list:   one card per machine and unit name
 * - Order: the cards with the most lines first, then by machine.
 */
import type { CheckId, Finding, Variant } from './findings';

export interface Group {
  key: string;
  check: CheckId;
  machines: string[];
  title: string;
  /** Manual pair for manual cards: "<EN document no.> / <JP document no.>". */
  docs?: string;
  items: Finding[];
}

/** One manual only lists more: "512 KB only (JP)", "JP does not list B2", "EN does not". */
const ONLY_MORE_EN = /\bonly \((?:EN|JP)\)|\bdoes not list\b|\b(?:EN|JP) does not\b/i;
const ONLY_MORE_JA = /のみ|記載がない|記載なし/;
/** Marked in the conflict note as different on purpose. */
const ON_PURPOSE = /intentional|on purpose|意図的|わざと/i;

export type Hidden = 'only-more' | 'on-purpose';

export function hiddenReason(f: Finding): Hidden | null {
  if (f.check !== 'manual' || !f.note) return null;
  const en = f.note.en ?? '';
  const ja = f.note.ja ?? '';
  if (ON_PURPOSE.test(en) || ON_PURPOSE.test(ja)) return 'on-purpose';
  if (ONLY_MORE_EN.test(en) || ONLY_MORE_JA.test(ja)) return 'only-more';
  return null;
}

const doc = (v?: Variant) => (v?.source ?? '').split(/[\s,]/)[0];
const fold = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();

function baseKey(f: Finding): { key: string; title: string; docs?: string } {
  if (f.check === 'manual') {
    const en = doc(f.variants.find((v) => v.lang === 'en'));
    const ja = doc(f.variants.find((v) => v.lang === 'ja'));
    const docs = [en, ja].filter(Boolean).join(' / ');
    return { key: `manual|${f.machines[0]}|${docs}`, title: f.machines[0], docs };
  }
  const title = fold(f.title);
  if (f.check === 'spec') return { key: `spec|${f.machines.join(',')}|${title}`, title };
  return { key: `jaen|${title}`, title };
}

/** Unit names: the same differing values ("24 ST" vs "12 stations") on another unit name is the same mistake. */
const markKey = (f: Finding) =>
  f.check === 'jaen' ? `jaenmarks|${f.variants.map((v) => [...new Set(v.marks ?? [])].map((m) => m.normalize('NFKC').toLowerCase().replace(/\s+/g, '')).sort().join(',')).join('|')}` : '';

export function groupFindings(findings: Finding[]): { groups: Group[]; hidden: number } {
  const shown = findings.filter((f) => !hiddenReason(f));
  const hidden = findings.length - shown.length;
  // Union-find: findings that share a card key or (unit names) the same differing values.
  const parent = shown.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const firstBy = new Map<string, number>();
  shown.forEach((f, i) => {
    for (const k of [baseKey(f).key, markKey(f)]) {
      if (!k) continue;
      const j = firstBy.get(k);
      if (j === undefined) firstBy.set(k, i);
      else parent[root(i)] = root(j);
    }
  });
  const map = new Map<number, Group>();
  shown.forEach((f, i) => {
    const r = root(i);
    const k = baseKey(f);
    const g = map.get(r) ?? { key: k.key, check: f.check, machines: [], title: '', docs: k.docs, items: [] };
    g.items.push(f);
    for (const m of f.machines) if (!g.machines.includes(m)) g.machines.push(m);
    const titles = new Set(g.title ? g.title.split(' / ') : []);
    titles.add(k.title);
    g.title = [...titles].join(' / ');
    map.set(r, g);
  });
  const groups = [...map.values()];
  for (const g of groups) g.machines.sort((a, b) => a.localeCompare(b, 'ja'));
  groups.sort((a, b) => b.items.length - a.items.length || (a.machines[0] ?? '').localeCompare(b.machines[0] ?? '', 'ja') || a.title.localeCompare(b.title, 'ja'));
  return { groups, hidden };
}

/**
 * For two texts that should say the same (a manual value in English and in Japanese): the numbers
 * and codes each has that the other lacks, to highlight. "A2-8" vs "A1-8" → A2-8 / A1-8;
 * "40 L (10.57 gal)" vs "35 L" → 40 / 35 (what is in brackets is left out). Single characters are
 * left out too (they would light up every "3" in the text).
 */
export function diffMarks(a: string, b: string): [string[], string[]] {
  const tokens = (s: string) => [...s.normalize('NFKC').matchAll(/[A-Za-zφΦ]*\d+(?:[.,/:-]\d+)*[A-Za-z]*/g)].map((m) => m[0]);
  const key = (t: string) => t.toLowerCase().replace(/,/g, '');
  // Brackets hold conversions and remarks ("(1.57 in)", "(S2 15min)"): compare the main values only.
  const main = (s: string) => {
    let t = s.normalize('NFKC');
    for (let k = 0; k < 3; k++) t = t.replace(/\([^()]*\)/g, ' ');
    return t;
  };
  const ta = tokens(main(a));
  const tb = tokens(main(b));
  const ka = new Set(ta.map(key));
  const kb = new Set(tb.map(key));
  const only = (ts: string[], other: Set<string>) => [...new Set(ts.filter((t) => t.length >= 2 && !other.has(key(t))))];
  return [only(ta, kb), only(tb, ka)];
}
