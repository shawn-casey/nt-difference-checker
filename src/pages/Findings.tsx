import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import GroupCard from '../components/FindingCard';
import { groupFindings, type Group } from '../lib/groups';
import { t } from '../i18n';
import { fetchChecks, when, type Load } from '../lib/api';
import { allFindings, CHECKS, type CheckId, type Finding } from '../lib/findings';

const PAGE = 50;
const fold = (s: string) => s.normalize('NFKC').toLowerCase();
const hay = (f: Finding) => fold([f.title, ...f.machines, f.note?.ja ?? '', f.note?.en ?? '', ...f.variants.flatMap((v) => [v.text, ...(v.lines ?? []), ...v.codes, v.source ?? ''])].join('\n'));
const hayG = (g: Group) => fold(g.title + '\n' + (g.docs ?? '')) + '\n' + g.items.map(hay).join('\n');

export default function Findings() {
  const [load, setLoad] = useState<Load | null>(null);
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let live = true;
    fetchChecks().then((r) => live && setLoad(r));
    return () => {
      live = false;
    };
  }, []);

  const data = load?.state === 'ok' ? load.data : null;
  const all = useMemo(() => allFindings(data), [data]);
  // Cards (one per thing to fix) for each check, and how many minor items were left out.
  const byCheck = useMemo(() => {
    const m = new Map<CheckId, { groups: Group[]; hidden: number }>();
    for (const c of CHECKS) m.set(c.id, groupFindings(all.filter((f) => f.check === c.id)));
    return m;
  }, [all]);
  const counts = useMemo(() => {
    const c: Partial<Record<CheckId, number>> = {};
    for (const [id, v] of byCheck) c[id] = v.groups.length;
    return c;
  }, [byCheck]);

  // The first check that has findings, unless one is picked.
  const picked = params.get('c') as CheckId | null;
  const check: CheckId = picked && CHECKS.some((c) => c.id === picked) ? picked : (CHECKS.find((c) => counts[c.id])?.id ?? 'manual');
  const machine = params.get('m') ?? '';
  const q = params.get('q') ?? '';

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === 'c') next.delete('m');
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  const inCheck = useMemo(() => byCheck.get(check)?.groups ?? [], [byCheck, check]);
  const hidden = byCheck.get(check)?.hidden ?? 0;
  const machines = useMemo(() => [...new Set(inCheck.flatMap((g) => g.machines))].sort((a, b) => a.localeCompare(b, 'ja')), [inCheck]);
  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return inCheck.filter((g) => (!machine || g.machines.includes(machine)) && words.every((w) => hayG(g).includes(w)));
  }, [inCheck, machine, q]);
  const meta = CHECKS.find((c) => c.id === check)!;
  const part = data?.[meta.source];

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{t('Differences', '相違点一覧')}</h1>
        <p className="lead">
          {t(
            'Things that should be the same but are not. Fix them at the source (the manual, the spec master or the unit master in AS400); they disappear here at the next update.',
            '本来同じであるべきなのに食い違っている箇所です。元のデータ（取説・仕様表マスター・AS400のユニットマスター）を直すと、次のデータ更新でここから消えます。',
          )}{' '}
          <Link className="text-link" to="/info">
            {t('What to do', '対応のしかた')}
          </Link>
        </p>
      </div>

      {!load && <p className="muted">{t('Loading…', '読み込み中…')}</p>}
      {load?.state === 'empty' && (
        <div className="callout">
          <p className="callout-title">{t('Nothing has been published yet.', 'まだデータが公開されていません。')}</p>
          <p>
            {t('An editor uploads the spec master and the unit table on the ', '編集担当が')}
            <Link className="text-link" to="/update">
              {t('Update page', 'データ更新')}
            </Link>
            {t('.', 'ページで仕様表マスターとユニット表をアップロードしてください。')}
          </p>
        </div>
      )}
      {load?.state === 'no-api' && <div className="callout callout-caution">{t('The site’s server is not running here (local preview).', 'ここではサーバーが動いていません（ローカルのプレビュー）。')}</div>}
      {load?.state === 'error' && (
        <div className="callout callout-danger">
          {t('Could not load the differences.', '相違点を読み込めませんでした。')} <span className="muted small">{load.detail}</span>
        </div>
      )}

      {data && (
        <>
          <div className="checks-tabs" role="group" aria-label={t('Checks', 'チェックの種類')}>
            {CHECKS.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === check} onClick={() => set('c', c.id)}>
                {t(c.en, c.ja)}
                <span className="tab-count">{data[c.source] ? (counts[c.id] ?? 0).toLocaleString() : '–'}</span>
              </button>
            ))}
          </div>
          <p className="check-help">{t(meta.enHelp, meta.jaHelp)}</p>
          <p className="legend">
            <mark className="hl">{t('Yellow', '黄色')}</mark> {t('= the part that differs. Japanese on the left, English (or the spec list) on the right.', '＝食い違っている部分。左が日本語、右が英語（または仕様表）です。')}
          </p>
          {part ? (
            <p className="source-line">
              {t('From', '元のファイル：')}
              {t(' ', '')}
              <strong>{part.file}</strong> · {when(part.at)} · {part.by}
            </p>
          ) : (
            <div className="callout callout-caution">
              {meta.source === 'unit'
                ? t('No unit table has been uploaded yet.', 'ユニット表がまだアップロードされていません。')
                : t('No spec master has been uploaded yet.', '仕様表マスターがまだアップロードされていません。')}
            </div>
          )}

          {part && (
            <>
              <div className="filters">
                <input className="search" type="search" value={q} placeholder={t('Search names, part no.…', '名前・細目コードで絞り込み')} aria-label={t('Search', '絞り込み')} onChange={(e) => set('q', e.target.value)} />
                <select className="search" value={machine} aria-label={t('Machine', '機種')} onChange={(e) => set('m', e.target.value)}>
                  <option value="">{t('All machines', 'すべての機種')}</option>
                  {machines.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <span className="result-count">{t(`${shown.length.toLocaleString()} shown`, `${shown.length.toLocaleString()} 件`)}</span>
              </div>

              {shown.length === 0 ? (
                <div className="card empty-state">{inCheck.length ? t('Nothing matches.', '該当なし。') : t('None found.', '見つかりませんでした。')}</div>
              ) : (
                <div className="finding-list">
                  {shown.slice(0, limit).map((g) => (
                    <GroupCard key={g.key} g={g} />
                  ))}
                </div>
              )}
              {hidden > 0 && (
                <p className="hidden-note">
                  {t(
                    `${hidden} minor item(s) not shown: one manual only lists more (nothing contradicts), or the conflict note says the difference is intentional.`,
                    `表示していない軽微な項目 ${hidden} 件：片方の取説に記載が多いだけ（食い違いはない）、または相違メモに「意図的」と書かれたもの。`,
                  )}
                </p>
              )}
              {shown.length > limit && (
                <div className="more-row">
                  <button type="button" className="btn btn-secondary" onClick={() => setLimit((n) => n + 100)}>
                    {t(`Show more (${(shown.length - limit).toLocaleString()} left)`, `さらに表示（残り ${(shown.length - limit).toLocaleString()} 件）`)}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
