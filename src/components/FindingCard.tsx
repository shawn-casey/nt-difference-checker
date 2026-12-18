import { useState, type ReactNode } from 'react';
import { t } from '../i18n';
import CopyButton from './CopyButton';
import type { Finding, Variant } from '../lib/findings';
import { diffMarks, type Group } from '../lib/groups';
import { VALUE_LABEL } from '../lib/unitTable';
import { CONCEPT_LABEL, type Concept } from '../lib/specCheck';
import type { ValueType } from '../lib/values';

/**
 * Highlight pieces of text, matching as the checks read the text (full-width = half-width,
 * any case), so "4000min" marks "４０００ＭＩＮ" too.
 */
export function Highlight({ text, marks }: { text: string; marks?: string[] }): ReactNode {
  const want = (marks ?? []).map((m) => m.normalize('NFKC').toLowerCase()).filter(Boolean);
  if (!want.length) return text;
  // Normalised text, with the index in the original text of each normalised character.
  let norm = '';
  const from: number[] = [];
  [...text].reduce((i, ch) => {
    const n = ch.normalize('NFKC').toLowerCase();
    for (let k = 0; k < n.length; k++) from.push(i);
    norm += n;
    return i + ch.length;
  }, 0);
  const hit = new Array<boolean>(text.length).fill(false);
  for (const m of want) {
    for (let at = norm.indexOf(m); at >= 0; at = norm.indexOf(m, at + 1)) {
      const a = from[at];
      const b = at + m.length < from.length ? from[at + m.length] : text.length;
      for (let i = a; i < b; i++) hit[i] = true;
    }
  }
  const out: ReactNode[] = [];
  let i = 0;
  while (i < text.length) {
    let j = i;
    while (j < text.length && hit[j] === hit[i]) j++;
    const piece = text.slice(i, j);
    out.push(hit[i] ? <mark className="hl" key={i}>{piece}</mark> : piece);
    i = j;
  }
  return out;
}

function Codes({ codes }: { codes: string[] }) {
  const [all, setAll] = useState(false);
  if (!codes.length) return null;
  const shown = all ? codes : codes.slice(0, 6);
  return (
    <span className="v-codes">
      {t('Part no.', '細目コード')} {shown.join(', ')}
      {codes.length > shown.length && (
        <>
          {' '}
          <button type="button" onClick={() => setAll(true)}>
            {t(`+${codes.length - shown.length} more`, `他 ${codes.length - shown.length} 件`)}
          </button>
        </>
      )}
    </span>
  );
}

/** The finding as plain text, to paste into a message or a Claude chat. */
export function findingText(f: Finding): string {
  const lines = [`${f.machines.join(', ')}${f.title ? ' / ' + f.title : ''}`];
  if (f.note) lines.push(f.note.ja || f.note.en);
  for (const v of f.variants) {
    lines.push(`${v.lang === 'ja' ? '日本語' : v.lang === 'en' ? '英語' : '仕様表'}: ${v.text}${v.lines ? ' = ' + v.lines.join(' ; ') : ''}`);
    if (v.source) lines.push(`  ${v.source}`);
    if (v.machines?.length) lines.push(`  機種: ${v.machines.join(', ')}`);
    if (v.codes.length) lines.push(`  細目コード: ${v.codes.join(', ')}`);
  }
  return lines.join('\n');
}

interface Side {
  label: string;
  text: string;
  marks: string[];
  /** A second, smaller line (the English name under a unit name). */
  sub?: string;
  /** Page or part numbers. */
  meta?: string;
  codes?: string[];
}

/** The two sides to compare: Japanese on the left, English (or the spec list) on the right. */
function sides(f: Finding): [Side, Side] | null {
  const ja = f.variants.find((v) => v.lang === 'ja');
  const en = f.variants.find((v) => v.lang === 'en');
  const spec = f.variants.find((v) => v.lang === 'spec');
  const body = (v?: Variant) => (v ? (v.lines?.length ? v.lines.join(' / ') : v.text) : '');
  if (f.check === 'manual') {
    const [mj, me] = diffMarks(body(ja), body(en));
    return [
      { label: t('Japanese manual', '日本語版の取説'), text: body(ja) || '—', marks: mj, meta: ja?.source },
      { label: t('English manual', '英語版の取説'), text: body(en) || '—', marks: me, meta: en?.source },
    ];
  }
  if (f.check === 'spec') {
    if (!ja || !spec) return null;
    return [
      { label: t('Unit name', 'ユニット名'), text: ja.text, marks: ja.marks ?? [], sub: en?.text, codes: ja.codes },
      { label: t('Spec list (manual)', '仕様表（取説）'), text: spec.text, marks: [], meta: spec.source },
    ];
  }
  if (!ja || !en) return null;
  return [
    { label: t('Japanese name', '日本語名'), text: ja.text, marks: ja.marks ?? [], codes: ja.codes },
    { label: t('English name', '英語名'), text: en.text, marks: en.marks ?? [] },
  ];
}

function SideBox({ s }: { s: Side }) {
  return (
    <div className="side">
      <div className="side-label">{s.label}</div>
      <div className="side-text">
        <Highlight text={s.text} marks={s.marks} />
      </div>
      {s.sub && <div className="side-sub">{s.sub}</div>}
      {(s.meta || (s.codes && s.codes.length > 0)) && (
        <div className="side-meta">
          {s.meta}
          {s.codes && <Codes codes={s.codes} />}
        </div>
      )}
    </div>
  );
}

/** One line of a card: what differs, then the two sides next to each other. */
function Item({ f, group }: { f: Finding; group: Group }) {
  const label = (w: string) => {
    if (w === 'part') return t('Model no.', '型式');
    if (w === 'L' || w === 'R') return t(`${w} spindle`, `${w}側`);
    const l = f.check === 'spec' ? CONCEPT_LABEL[w as Concept] : VALUE_LABEL[w as ValueType];
    return l ? t(l.en, l.ja) : w;
  };
  const what = f.what?.map(label).join('・');
  const note = f.note ? t(f.note.en, f.note.ja) || f.note.ja || f.note.en : '';
  const pair = sides(f);
  // Name the machines on the line only when they are not all of the card's machines.
  const own = f.machines.length < group.machines.length ? f.machines.join('・') : '';
  // Manual lines: the spec item, in the language of the page.
  const item = f.check === 'manual' ? (t(f.variants.find((v) => v.lang === 'en')?.text ?? '', f.variants.find((v) => v.lang === 'ja')?.text ?? '') || f.title) : '';
  return (
    <section className="item">
      {(item || what || own) && (
        <div className="item-head">
          {item && <span className="item-title">{item}</span>}
          {what && <span className="item-what">{what}</span>}
          {own && <span className="item-machines">{own}</span>}
        </div>
      )}
      {pair ? (
        <div className="compare">
          <SideBox s={pair[0]} />
          <SideBox s={pair[1]} />
        </div>
      ) : null}
      {note && (
        <p className="item-note">
          <span className="note-label">{t('Note', 'メモ')}</span> {note}
        </p>
      )}
    </section>
  );
}

/** A card: one thing to fix (one manual, one unit name), with all its lines. */
export default function GroupCard({ g }: { g: Group }) {
  return (
    <article className="finding">
      <header className="finding-head">
        <span className="finding-machines">
          {g.machines.slice(0, 8).map((m) => (
            <span className="tag" key={m}>
              {m}
            </span>
          ))}
          {g.machines.length > 8 && <span className="tag">+{g.machines.length - 8}</span>}
        </span>
        <span className="finding-title">
          {g.check === 'manual' ? t(`Manuals ${g.docs ?? ''}`, `取説 ${g.docs ?? ''}`) : g.title}
        </span>
        {g.items.length > 1 && <span className="finding-count">{t(`${g.items.length} lines`, `${g.items.length} 件`)}</span>}
        <span className="finding-copy">
          <CopyButton text={() => g.items.map(findingText).join('\n\n')} />
        </span>
      </header>
      {g.items.map((f) => (
        <Item key={f.key} f={f} group={g} />
      ))}
    </article>
  );
}
