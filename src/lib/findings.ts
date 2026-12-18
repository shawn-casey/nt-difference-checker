/**
 * What the site stores and shows: a list of findings (things that should be the same but are not),
 * built in the browser from the uploaded Excel files and published to Workers KV.
 */

export type CheckId = 'manual' | 'jaen' | 'spec';

export interface Variant {
  /** ja / en: a name or manual; spec: what the spec master gives. */
  lang: 'ja' | 'en' | 'spec';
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
  /** Values for the unit-vs-spec check (unit table: UnitFact[], spec master: SpecFact[]). */
  facts?: unknown[];
}

export interface CheckData {
  manual?: SourcePart;
  unit?: SourcePart;
  /** Unit names vs the spec list, rebuilt from both parts' facts at every publish. */
  cross?: SourcePart;
}

export const CHECKS: { id: CheckId; source: keyof CheckData; ja: string; en: string; jaHelp: string; enHelp: string }[] = [
  {
    id: 'jaen',
    source: 'unit',
    ja: 'ユニット名 日本語と英語',
    en: 'Unit names: Japanese vs English',
    jaHelp: '同じユニット（細目コード）の日本語名と英語名で、回転数・径・ステーション数・電圧などの数値や型式が違うもの。海外向けの見積に出るユニットが対象。ユニット名ごとに1枚のカードです。',
    enHelp: 'A unit (part number) whose Japanese and English names give a different speed, diameter, number of stations, voltage or model number. Units on overseas quotations. One card per unit name.',
  },
  {
    id: 'spec',
    source: 'cross',
    ja: 'ユニット名と仕様表',
    en: 'Unit names vs spec list',
    jaHelp: '主軸・タレットのユニット名に書かれた主軸端・回転速度・電動機・主軸径などが、仕様表マスターの同じ機種の値に無いもの。',
    enHelp: 'Spindle and turret units whose spindle nose, speed, motor or bore is not among the values the spec master gives for the same machine.',
  },
  {
    id: 'manual',
    source: 'manual',
    ja: '取説 英語版と日本語版',
    en: 'Manuals: English vs Japanese',
    jaHelp: '同じ機種の英語版と日本語版の取扱説明書で値が食い違う項目（仕様表マスターで「cf」の行）。取説1組ごとに1枚のカードです。',
    enHelp: 'Spec items whose value contradicts between the English and Japanese manuals of a machine (rows marked "cf" in the spec master). One card per manual pair.',
  },
];

export const allFindings = (d: CheckData | null): Finding[] => [...(d?.manual?.findings ?? []), ...(d?.unit?.findings ?? []), ...(d?.cross?.findings ?? [])];
