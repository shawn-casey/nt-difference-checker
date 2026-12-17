/**
 * What the site stores and shows: a list of findings (things that should be the same but are not),
 * built in the browser from the uploaded Excel files and published to Workers KV.
 */

export type CheckId = 'manual' | 'value' | 'part' | 'noen' | 'name';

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
  /** Check 3: what kind of difference the English names have. */
  kind?: 'content' | 'detail' | 'spelling';
  machines: string[];
  /** Unit name, or spec item. */
  title: string;
  /** Check 2: the kinds of value that disagree. */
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
    id: 'value',
    source: 'unit',
    ja: 'ユニット名の数値',
    en: 'Unit names: values',
    jaHelp: '日本語名と英語名で回転数・径・ステーション数などの数値が異なるユニット。',
    enHelp: 'Units whose Japanese and English names state a different speed, diameter, number of stations or other value.',
  },
  {
    id: 'part',
    source: 'unit',
    ja: 'ユニット名の型式',
    en: 'Unit names: model numbers',
    jaHelp: '日本語名と英語名に書かれた型式・品番（チャック、ホルダなど）が異なるユニット。',
    enHelp: 'Units whose Japanese and English names give a different model or part number (chuck, holder…).',
  },
  {
    id: 'name',
    source: 'unit',
    ja: '英語名の不統一',
    en: 'Unit names: several English names',
    jaHelp: '同じユニット名・同じ日本語名なのに、英語名が細目コードによって違うもの。',
    enHelp: 'The same unit and Japanese name with different English names on different part numbers.',
  },
  {
    id: 'noen',
    source: 'unit',
    ja: '英語名なし',
    en: 'No English name',
    jaHelp: '見積に表示されるのに英語名が空のユニット。英語の見積では名前が出ません。',
    enHelp: 'Units shown on quotations with no English name. An English quotation prints nothing for them.',
  },
];

export const NAME_KINDS: Record<NonNullable<Finding['kind']>, { ja: string; en: string; jaHelp: string; enHelp: string }> = {
  content: { ja: '内容が異なる', en: 'Different content', jaHelp: '英語名が別のことを言っている', enHelp: 'The English names say different things' },
  detail: { ja: '詳しさが違う', en: 'More or less detail', jaHelp: '一方が他方に説明を付け足している', enHelp: 'One name adds detail to the other' },
  spelling: { ja: '表記ゆれ', en: 'Spelling only', jaHelp: 'スペース・大文字小文字・記号だけの違い', enHelp: 'Only spaces, case or punctuation differ' },
};

export const allFindings = (d: CheckData | null): Finding[] => [...(d?.manual?.findings ?? []), ...(d?.unit?.findings ?? [])];
