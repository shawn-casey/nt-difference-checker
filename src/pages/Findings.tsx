import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import FindingCard from '../components/FindingCard';
import { t } from '../i18n';
import { fetchChecks, when, type Load } from '../lib/api';
import { allFindings, CHECKS, NAME_KINDS, type CheckId, type Finding } from '../lib/findings';

const PAGE = 50;
const fold = (s: string) => s.normalize('NFKC').toLowerCase();
const hay = (f: Finding) => fold([f.title, ...f.machines, ...f.variants.flatMap((v) => [v.text, ...(v.lines ?? []), ...v.codes])].join('\n'));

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
  const counts = useMemo(() => {
    const c: Partial<Record<CheckId, number>> = {};
    for (const f of all) c[f.check] = (c[f.check] ?? 0) + 1;
    return c;
  }, [all]);

  // The first check that has findings, unless one is picked.
  const picked = params.get('c') as CheckId | null;
  const check: CheckId = picked && CHECKS.some((c) => c.id === picked) ? picked : (CHECKS.find((c) => counts[c.id])?.id ?? 'manual');
  const machine = params.get('m') ?? '';
  const q = params.get('q') ?? '';
  const kind = params.get('k') ?? (check === 'name' ? 'content' : '');

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === 'c') {
      next.delete('k');
      next.delete('m');
    }
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  const inCheck = useMemo(() => all.filter((f) => f.check === check), [all, check]);
  const machines = useMemo(() => [...new Set(inCheck.flatMap((f) => f.machines))].sort((a, b) => a.localeCompare(b, 'ja')), [inCheck]);
  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return inCheck.filter((f) => (!machine || f.machines.includes(machine)) && (!kind || f.kind === kind) && words.every((w) => hay(f).includes(w)));
  }, [inCheck, machine, kind, q]);
  const kindCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of inCheck) if (f.kind && (!machine || f.machines.includes(machine))) c[f.kind] = (c[f.kind] ?? 0) + 1;
    return c;
  }, [inCheck, machine]);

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
                {check === 'name' && (
                  <div className="seg seg-sm" role="group" aria-label={t('Kind of difference', '違いの種類')}>
                    {(['content', 'detail', 'spelling'] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={kind === k} title={t(NAME_KINDS[k].enHelp, NAME_KINDS[k].jaHelp)} onClick={() => set('k', k)}>
                        {t(NAME_KINDS[k].en, NAME_KINDS[k].ja)} {kindCounts[k] ?? 0}
                      </button>
                    ))}
                  </div>
                )}
                <span className="result-count">{t(`${shown.length.toLocaleString()} shown`, `${shown.length.toLocaleString()} 件`)}</span>
              </div>

              {shown.length === 0 ? (
                <div className="card empty-state">{inCheck.length ? t('Nothing matches.', '該当なし。') : t('None found.', '見つかりませんでした。')}</div>
              ) : (
                <div className="finding-list">
                  {shown.slice(0, limit).map((f) => (
                    <FindingCard key={f.key} f={f} />
                  ))}
                </div>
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
