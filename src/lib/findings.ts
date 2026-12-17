/**
 * What the site stores and shows: a list of findings (things that should be the same but are not),
 * built in the browser from the uploaded Excel files and published to Workers KV.
 */

export type CheckId = 'manual' | 'number' | 'noen';

export interface Variant {
  lang: 'ja' | 'en';
  text: string;
  /** Extra lines (manual check: one per value). */
  lines?: string[];
  /** Part numbers (細目コード) with this text. */
  codes: string[];
  machines?: string[];
  /** Where it is written: "4800542EBU p.APP-2". */
  source?: string;
  /** Pieces of text to highlight. */
  marks?: string[];
}

export interface Finding {
  key: string;
  check: CheckId;
  machines: string[];
  /** Unit name, or spec item. */
  title: string;
  /** Number check: what disagrees (speed, dia… / part / machines). */
  what?: string[];
  /** Manual check: the conflict note from the spec table. */
  note?: { ja: string; en: string };
  /** Shown on quotations. */
  quoted?: boolean;
  variants: Variant[];
}

/** One source file and the findings built from it. Publishing a new file replaces only its own part. */
export interface SourcePart {
  file: string;
  at: string; // ISO time the file was read
  by: string;
  rows: number;
  findings: Finding[];
  /** Column check result for the unit table: header → column letter. */
  columns?: Record<string, string>;
}

export interface CheckData {
  manual?: SourcePart;
  unit?: SourcePart;
}

export const CHECKS: { id: CheckId; source: keyof CheckData; ja: string; en: string; jaHelp: string; enHelp: string }[] = [
  {
    id: 'manual',
    source: 'manual',
    ja: '取説 英語版と日本語版',
    en: 'Manuals: English vs Japanese',
    jaHelp: '同じ機種の英語版と日本語版の取扱説明書で値が異なる項目（仕様表マスターで「cf」の行）。',
    enHelp: 'Spec items whose value differs between the English and Japanese manuals of a machine (rows marked "cf" in the spec master).',
  },
  {
    id: 'number',
    source: 'unit',
    ja: '数値・型式の食い違い',
    en: 'Numbers and model numbers',
    jaHelp: 'ユニットの日本語名と英語名で、回転数・径・ステーション数などの数値や型式が違うもの。また、同じユニットの英語名が機種によって違い、数値や型式が食い違っているもの。',
    enHelp: 'A unit whose Japanese and English names give a different speed, diameter, number of stations or model number, or whose English names on different machines disagree on a number or model number.',
  },
  {
    id: 'noen',
    source: 'unit',
    ja: '英語名なし',
    en: 'No English name',
    jaHelp: '海外向けの見積に出るのに英語名が空のユニット（機種ごと）。英語の見積では名前が出ません。',
    enHelp: 'Units on overseas quotations with no English name, by machine. An English quotation prints nothing for them.',
  },
];

export const allFindings = (d: CheckData | null): Finding[] => [...(d?.manual?.findings ?? []), ...(d?.unit?.findings ?? [])];
