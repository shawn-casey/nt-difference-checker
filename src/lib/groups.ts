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

function groupKey(f: Finding): { key: string; title: string; docs?: string } {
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

export function groupFindings(findings: Finding[]): { groups: Group[]; hidden: number } {
  const map = new Map<string, Group>();
  let hidden = 0;
  for (const f of findings) {
    if (hiddenReason(f)) {
      hidden++;
      continue;
    }
    const k = groupKey(f);
    const g = map.get(k.key) ?? { key: k.key, check: f.check, machines: [], title: k.title, docs: k.docs, items: [] };
    g.items.push(f);
    for (const m of f.machines) if (!g.machines.includes(m)) g.machines.push(m);
    map.set(k.key, g);
  }
  const groups = [...map.values()];
  for (const g of groups) g.machines.sort((a, b) => a.localeCompare(b, 'ja'));
  groups.sort((a, b) => b.items.length - a.items.length || (a.machines[0] ?? '').localeCompare(b.machines[0] ?? '', 'ja') || a.title.localeCompare(b.title, 'ja'));
  return { groups, hidden };
}

/** The values that differ, side by side: "BR10 ⇔ BR08". '' when the item has no marked values. */
export function fixLine(f: Finding): { left: string; right: string; leftLang: Variant['lang']; rightLang: Variant['lang'] } | null {
  if (f.check === 'manual') return null; // the conflict note says it
  const a = f.variants[0];
  const b = f.check === 'spec' ? f.variants.find((v) => v.lang === 'spec') : f.variants.find((v) => v.lang === 'en');
  if (!a || !b) return null;
  const left = [...new Set(a.marks ?? [])].join(', ');
  const right = b.lang === 'spec' ? b.text : [...new Set(b.marks ?? [])].join(', ');
  if (!left || !right) return null;
  return { left, right, leftLang: a.lang, rightLang: b.lang };
}
