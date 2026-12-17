/**
 * Typed values read out of a unit name, so a Japanese name and its English name can be compared
 * on what they state (speed, power, diameter, spindle nose, stations, pressure, wattage) rather
 * than on their words. Two names disagree on a type only when both state it and no value matches.
 */

export type ValueType = 'speed' | 'kw' | 'dia' | 'nose' | 'st' | 'mpa' | 'watt' | 'volt' | 'hz' | 'axis';

export interface Found {
  type: ValueType;
  value: string;
  /** The text the value was read from, for highlighting. */
  raw: string;
}

/** Full-width to half-width, and the quote marks Excel and AS400 use for inches to ". */
export const normalize = (s: string) =>
  (s ?? '')
    .normalize('NFKC')
    .replace(/&quot;?/g, '"')
    .replace(/[″”]/g, '"');

const INCH = String.raw`(\d+)(?:\s*\+\s*(\d+)\s*/\s*(\d+))?"|(\d+)\s*/\s*(\d+)"`;
const DIA = String.raw`(?:φ|ø|dia\.?\s*)`;

function inchToMm(m: RegExpMatchArray): string {
  const v = m[1] ? Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0) : Number(m[4]) / Number(m[5]);
  return String(Math.round(v * 25.4 * 1000) / 1000);
}

const num = (s: string) => String(Number(s.replace(/,/g, '')));

export function readValues(text: string): Found[] {
  const t = normalize(text).toLowerCase();
  const out: Found[] = [];
  const add = (type: ValueType, value: string, raw: string) => out.push({ type, value, raw });

  // Inch diameters first (φ1+1/4", φ3/8"), then blank them so their digits are not read again.
  const inchRe = new RegExp(DIA + '(' + INCH + ')', 'g');
  for (const m of t.matchAll(inchRe)) {
    const im = m[1].match(new RegExp(INCH));
    if (im) add('dia', inchToMm(im), m[0]);
  }
  const t2 = t.replace(inchRe, (s) => ' '.repeat(s.length));

  for (const m of t2.matchAll(/(\d[\d,]*)\s*(?:min-1|min\b|rpm|r\/min)/g)) add('speed', num(m[1]), m[0]);
  for (const m of t2.matchAll(/(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)\s*kw\b/g))
    add('kw', m[1].replace(/\s/g, '').split('/').map((x) => String(Number(x))).join('/'), m[0]);
  for (const m of t2.matchAll(/(?:φ|ø|dia\.?\s*|diameter\s*)(\d+(?:\.\d+)?)(?:\s*(?:-|~|〜)\s*(\d+(?:\.\d+)?))?/g)) {
    add('dia', String(Number(m[1])), m[0]);
    if (m[2]) add('dia', String(Number(m[2])), m[0]);
  }
  for (const m of t2.matchAll(/\b(a[12])\s*-\s*(\d+)\b/g)) add('nose', `${m[1]}-${m[2]}`, m[0]);
  for (const m of t2.matchAll(/(\d+)\s*(?:st\b|stations?\b|-station)/g)) add('st', String(Number(m[1])), m[0]);
  for (const m of t2.matchAll(/(\d+(?:\.\d+)?)\s*mpa/g)) add('mpa', String(Number(m[1])), m[0]);
  for (const m of t2.matchAll(/(\d[\d,]*)\s*w\b/g)) add('watt', num(m[1]), m[0]);
  for (const m of t2.matchAll(/(?<![a-z\d])(\d{3})\s*v\b/g)) add('volt', m[1], m[0]);
  for (const m of t2.matchAll(/(?<![\d/])(50|60)\s*hz\b/g)) add('hz', m[1], m[0]);
  for (const m of t2.matchAll(/(?<![\d.])(\d)\s*(?:軸(?!移動)|axis\b|axes\b)/g)) add('axis', m[1], m[0]);
  return out;
}

/** Same value: equal text, equal within 0.06 (inch rounding), or digits glued to a neighbour ("803500"). */
export function sameValue(a: string, b: string): boolean {
  if (a === b) return true;
  const fa = Number(a);
  const fb = Number(b);
  if (a !== '' && b !== '' && !Number.isNaN(fa) && !Number.isNaN(fb) && Math.abs(fa - fb) <= 0.06) return true;
  const sa = a.replace('.0', '');
  const sb = b.replace('.0', '');
  const glued = (long: string, short: string) => long.length >= 5 && long.length > short.length && short.length >= 2 && (long.startsWith(short) || long.endsWith(short));
  return glued(sa, sb) || glued(sb, sa);
}

export interface ValueConflict {
  type: ValueType;
  ja: Found[];
  en: Found[];
}

/** "Not available with 15 stations" names an option it excludes; it does not state the unit's own value. */
const EXCLUDES = /not\s+available\s+with|cannot\s+be\s+used\s+with|not\s+combinable/i;

export function valueConflicts(ja: string, en: string): ValueConflict[] {
  const a = readValues(ja);
  const b = readValues(EXCLUDES.test(normalize(en)) ? normalize(en).split(EXCLUDES)[0] : en);
  const out: ValueConflict[] = [];
  const types = [...new Set(a.map((f) => f.type))];
  for (const type of types) {
    const ja2 = a.filter((f) => f.type === type);
    const en2 = b.filter((f) => f.type === type);
    if (!en2.length) continue;
    // Diameters come in sets (φ45-φ10): each side naming one the other lacks is a conflict.
    // Other values: a conflict when none of them match.
    const lacks = (xs: Found[], ys: Found[]) => xs.filter((x) => !ys.some((y) => sameValue(x.value, y.value)));
    if (type === 'dia') {
      const a2 = lacks(ja2, en2);
      const b2 = lacks(en2, ja2);
      if (a2.length && b2.length) out.push({ type, ja: a2, en: b2 });
    } else if (!ja2.some((x) => en2.some((y) => sameValue(x.value, y.value)))) out.push({ type, ja: ja2, en: en2 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Part numbers written inside a name (chuck models, holder numbers): "BR12", "E10000", "D1000000-01".

const PART = /(?<![A-Za-z0-9])([A-Z]{1,3}\d{2,}[A-Z]?(?:-\d+)?)(?![A-Za-z0-9])/g;
const NOT_PART = /^(MT|ST|KW|MM|HP|AC|DC|CE|UL|MPA|IN)\d/;

export function partNumbers(text: string): string[] {
  const t = normalize(text).toUpperCase();
  const out = new Set<string>();
  for (const m of t.matchAll(PART)) {
    const p = m[1];
    if (NOT_PART.test(p)) continue;
    if (/^[A-Z]\d{1,2}$/.test(p)) continue; // A2, B8: sizes and positions, not part numbers
    out.add(p);
  }
  // Maker part numbers written as digits only ("803056235").
  for (const m of t.matchAll(/(?<![A-Z0-9.,])(\d{7,})(?![0-9.,])/g)) out.add(m[1]);
  return [...out];
}

/** Part numbers named on both sides that do not match: each side has some the other lacks. */
export function partConflict(ja: string, en: string): { ja: string[]; en: string[] } | null {
  const a = partNumbers(ja);
  const b = partNumbers(en);
  if (!a.length || !b.length) return null;
  const onlyA = a.filter((p) => !b.includes(p));
  const onlyB = b.filter((p) => !a.includes(p));
  return onlyA.length && onlyB.length ? { ja: onlyA, en: onlyB } : null;
}

// ---------------------------------------------------------------------------
// English names for one Japanese name

/** Lower case, without spaces and punctuation: what is left when only the spelling differs. */
export const flat = (s: string) => normalize(s).toLowerCase().replace(/[\s.\-_:;,()/]/g, '');

export type NameKind = 'content' | 'detail' | 'spelling';

/**
 * spelling: the names are the same once spaces, case and punctuation are ignored.
 * detail:   each name is the start of the longest one (one adds detail to the other).
 * content:  the names say different things.
 */
export function nameKind(names: string[]): NameKind {
  const f = names.map(flat);
  if (f.every((x) => x === f[0])) return 'spelling';
  const longest = f.reduce((a, b) => (b.length > a.length ? b : a));
  return f.every((x) => longest.startsWith(x)) ? 'detail' : 'content';
}

// ---------------------------------------------------------------------------
// Numbers and model codes in an English name, to compare the English names one unit has on
// different machines. "N3130(φ45-φ10)" → N3130, 45, 10. Commas and units do not matter
// ("20,480m" = "20480m", "4MPa" = "4.0MPa"); hyphens inside a code do not either ("MTR-3" = "MTR3").

export interface Token {
  key: string;
  raw: string;
  kind: 'code' | 'num';
}

/** Quantities ("x 2", "2sets") are extra detail, not a different value. */
const QUANTITY = /\bx\s*\d+\b|(?<![\d,.])\d+\s*sets?\b/gi;

export function numberTokens(text: string): Token[] {
  const t = normalize(text).toUpperCase().replace(QUANTITY, (q) => ' '.repeat(q.length));
  const out: Token[] = [];
  const taken = new Array<boolean>(t.length).fill(false);
  // Model codes: two or more letters and digits (BR08, MTR-3, ER32), or one letter and four or more
  // digits (N3130, B1021201). One letter and up to three digits is a size or an axis (S20, L150, X2).
  for (const m of t.matchAll(/(?<![A-Z0-9])([A-Z]{1,5})-?(\d+(?:\.\d+)?)([A-Z0-9]*)(?![A-Z0-9])/g)) {
    if (m[1].length === 1 && m[2].replace('.', '').length <= 3) continue;
    const tail = m[3].replace(/^(MM|KG|KW|W|V|HZ|MPA|MIN|IN|L)$/, '');
    out.push({ key: m[1] + m[2] + tail, raw: m[0], kind: 'code' });
    for (let i = m.index; i < m.index + m[0].length; i++) taken[i] = true;
  }
  for (const m of t.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) {
    if (taken[m.index]) continue;
    out.push({ key: String(Number(m[0].replace(/,/g, ''))), raw: m[0], kind: 'num' });
  }
  return out;
}

/**
 * Two names disagree when both give codes and each has one the other lacks, or the same for numbers.
 * One name adding detail to the other, or one giving a model and the other a wattage, is not a conflict.
 */
export function tokensConflict(a: Token[], b: Token[]): boolean {
  return (['code', 'num'] as const).some((kind) => {
    const A = new Set(a.filter((x) => x.kind === kind).map((x) => x.key));
    const B = new Set(b.filter((x) => x.kind === kind).map((x) => x.key));
    return A.size > 0 && B.size > 0 && [...A].some((k) => !B.has(k)) && [...B].some((k) => !A.has(k));
  });
}

/** The tokens of one name that make it disagree with another (same kind, missing from the other). */
export function conflictingTokens(mine: Token[], other: Token[]): Token[] {
  return mine.filter((x) => {
    const theirs = other.filter((y) => y.kind === x.kind);
    return theirs.length > 0 && !theirs.some((y) => y.key === x.key);
  });
}
