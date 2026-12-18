import { useState, type ReactNode } from 'react';
import { t } from '../i18n';
import CopyButton from './CopyButton';
import type { Finding, Variant } from '../lib/findings';
import { fixLine, type Group } from '../lib/groups';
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

/** A long list (units without an English name): the first 10, then the rest on request. */
function Lines({ lines }: { lines: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, 10);
  return (
    <>
      <ul className="v-lines">
        {shown.map((l, k) => (
          <li key={k}>{l}</li>
        ))}
      </ul>
      {lines.length > shown.length && (
        <button type="button" className="btn-quiet" onClick={() => setAll(true)}>
          {t(`Show all ${lines.length}`, `全 ${lines.length} 件を表示`)}
        </button>
      )}
    </>
  );
}

const langLabel = (v: Variant) => (v.lang === 'ja' ? t('Japanese', '日本語') : v.lang === 'en' ? t('English', '英語') : t('Spec list', '仕様表'));

/** The full texts of one finding: Japanese, English (and spec list), with pages or part numbers. */
function Variants({ f }: { f: Finding }) {
  // Manual lines: the note already names the item, so each language is one line: value(s) and page.
  if (f.check === 'manual')
    return (
      <table className="variants variants-compact">
        <tbody>
          {f.variants.map((v, i) => (
            <tr key={i}>
              <th scope="row">{langLabel(v)}</th>
              <td>
                <span className="v-text">{v.lines?.length ? v.lines.join(' / ') : v.text}</span>
                {v.source && <span className="v-src"> {v.source}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <table className="variants">
      <tbody>
        {f.variants.map((v, i) => (
          <tr key={i}>
            <th scope="row">{langLabel(v)}</th>
            <td>
              <span className="v-text">
                <Highlight text={v.text} marks={v.marks} />
              </span>
              {v.lines && <Lines lines={v.lines} />}
              {(v.source || v.codes.length > 0) && (
                <span className="v-meta">
                  {v.source && <>{v.source} </>}
                  <Codes codes={v.codes} />
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One line of a card: what differs, in one line, then the full texts. */
function Item({ f, group }: { f: Finding; group: Group }) {
  const label = (w: string) => {
    if (w === 'part') return t('Model no.', '型式');
    if (w === 'L' || w === 'R') return t(`${w} spindle`, `${w}側`);
    const l = f.check === 'spec' ? CONCEPT_LABEL[w as Concept] : VALUE_LABEL[w as ValueType];
    return l ? t(l.en, l.ja) : w;
  };
  const what = f.what?.map(label).join('・');
  const note = f.note ? t(f.note.en, f.note.ja) || f.note.ja || f.note.en : '';
  const fix = fixLine(f);
  // Machines named on the line only when the card covers more than this line's machines.
  const ownMachines = group.machines.length > f.machines.length || group.check === 'jaen' ? f.machines : [];
  return (
    <section className="item">
      <div className="item-head">
        {ownMachines.length > 0 && ownMachines.length <= 4 && (
          <span className="item-machines">
            {ownMachines.map((m) => (
              <span className="tag" key={m}>
                {m}
              </span>
            ))}
          </span>
        )}
        {f.check === 'manual' && !note && <span className="item-title">{f.title}</span>}
        {what && <span className="finding-what">{t(`Differs: ${what}`, `異なる値：${what}`)}</span>}
        {fix && (
          <span className="item-fix">
            <span className="fix-lang">{fix.leftLang === 'ja' ? t('JP', '日本語') : t('EN', '英語')}</span> <mark className="hl">{fix.left}</mark>
            <span className="fix-sep"> ⇔ </span>
            <span className="fix-lang">{fix.rightLang === 'spec' ? t('Spec list', '仕様表') : t('EN', '英語')}</span> <mark className="hl">{fix.right}</mark>
          </span>
        )}
      </div>
      {note && <p className="item-note">{note}</p>}
      <Variants f={f} />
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
