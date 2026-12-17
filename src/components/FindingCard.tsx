import { useState, type ReactNode } from 'react';
import { t } from '../i18n';
import CopyButton from './CopyButton';
import type { Finding, Variant } from '../lib/findings';
import { VALUE_LABEL } from '../lib/unitTable';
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
    if (f.check === 'noen') {
      v.lines?.forEach((l, i) => lines.push(`${v.codes[i]}  ${l}`));
      continue;
    }
    lines.push(`${v.lang === 'ja' ? '日本語' : '英語'}: ${v.text}${v.lines ? ' = ' + v.lines.join(' ; ') : ''}`);
    if (v.source) lines.push(`  ${v.source}`);
    if (v.machines?.length) lines.push(`  機種: ${v.machines.join(', ')}`);
    if (v.codes.length) lines.push(`  細目コード: ${v.codes.join(', ')}`);
  }
  return lines.join('\n');
}

/** A long list (units without an English name): the first 10, then the rest on request. */
function Lines({ lines, codes }: { lines: string[]; codes?: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, 10);
  return (
    <>
      <ul className={codes ? 'v-list' : 'v-lines'}>
        {shown.map((l, k) => (
          <li key={k}>
            {codes && <span className="v-codes">{codes[k]} </span>}
            {l}
          </li>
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

const langLabel = (v: Variant) => (v.lang === 'ja' ? t('Japanese', '日本語') : t('English', '英語'));

export default function FindingCard({ f }: { f: Finding }) {
  const label = (w: string) =>
    w === 'part' ? t('Model no.', '型式') : w === 'machines' ? t('English names differ between machines', '機種によって英語名が違う') : t(VALUE_LABEL[w as ValueType]?.en ?? w, VALUE_LABEL[w as ValueType]?.ja ?? w);
  const what = f.what?.map(label).join('・');
  const byMachine = f.what?.includes('machines');
  const note = f.note ? t(f.note.en, f.note.ja) || f.note.ja || f.note.en : '';

  return (
    <article className="finding">
      <header className="finding-head">
        <span className="finding-machines">
          {f.machines.slice(0, 8).map((m) => (
            <span className="tag" key={m}>
              {m}
            </span>
          ))}
          {f.machines.length > 8 && <span className="tag">+{f.machines.length - 8}</span>}
        </span>
        {f.title && <span className="finding-title">{f.title}</span>}
        {what && <span className="finding-what">{byMachine ? what : t(`Differs: ${what}`, `異なる値：${what}`)}</span>}
        {f.check === 'noen' && <span className="finding-what">{t(`${f.variants[0].codes.length} units`, `${f.variants[0].codes.length} 件`)}</span>}
        <span className="finding-copy">
          <CopyButton text={() => findingText(f)} />
        </span>
      </header>
      {note && <p className="finding-note">{note}</p>}
      <table className="variants">
        <tbody>
          {f.variants.map((v, i) => (
            <tr key={i}>
              <th scope="row">{langLabel(v)}</th>
              <td>
                <span className="v-text">
                  <Highlight text={v.text} marks={v.marks} />
                </span>
                {v.lines && <Lines lines={v.lines} codes={f.check === 'noen' ? v.codes : undefined} />}
                {(v.source || (v.codes.length > 0 && f.check !== 'noen') || (byMachine && v.machines?.length)) && (
                  <span className="v-meta">
                    {v.source && <>{v.source} </>}
                    {byMachine && v.lang === 'en' && v.machines && <>{v.machines.join(', ')} · </>}
                    {f.check !== 'noen' && <Codes codes={v.codes} />}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
