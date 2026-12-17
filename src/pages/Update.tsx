import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Login from '../components/Login';
import { t } from '../i18n';
import { fetchChecks, onSessionChange, publish, rememberedName, rememberName, rollback, session, versions, when, type VersionInfo } from '../lib/api';
import { CHECKS, type CheckData, type SourcePart } from '../lib/findings';
import { manualFindings, readMaster } from '../lib/specMaster';
import { specFacts, specFindings, unitFacts, type SpecFact, type UnitFact } from '../lib/specCheck';
import { findUnitSheet, readUnitRows, unitFindings, type ColumnReport } from '../lib/unitTable';

type Sheets = { sheet: string; data: unknown[][] }[];

async function readSheets(file: File): Promise<Sheets> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  return (await readXlsxFile(file)) as Sheets;
}

interface Read<T> {
  file: string;
  busy?: boolean;
  error?: string;
  part?: SourcePart;
  extra?: T;
}

function counts(part: SourcePart | undefined) {
  const c: Record<string, number> = {};
  for (const f of part?.findings ?? []) c[f.check] = (c[f.check] ?? 0) + 1;
  return c;
}

/** Column check: each header the macro and the checks look for, and where it was found. */
function ColumnCheck({ rep }: { rep: ColumnReport }) {
  return (
    <div>
      <p className="small">
        {t(`Sheet "${rep.sheet}", headers on row ${rep.headerRow}.`, `シート「${rep.sheet}」、見出しは ${rep.headerRow} 行目。`)}
      </p>
      <table className="data-table col-table">
        <thead>
          <tr>
            <th>{t('Header', '見出し')}</th>
            <th>{t('Column', '列')}</th>
            <th>{t('Used by', '使用')}</th>
          </tr>
        </thead>
        <tbody>
          {rep.columns.map((c) => (
            <tr key={c.spec.key}>
              <td>{c.spec.header}</td>
              <td className={c.at === null ? 'is-missing' : 'is-ok'}>{c.at === null ? t('Not found', '見つかりません') : c.letter}</td>
              <td>{c.spec.macro ? t('Quotation macro + checks', '見積マクロ・チェック') : t('Checks', 'チェック')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Update() {
  const [role, setRole] = useState<'view' | 'editor' | null | 'checking'>('checking');
  const [current, setCurrent] = useState<CheckData | null>(null);
  const [list, setList] = useState<VersionInfo[]>([]);
  const [unit, setUnit] = useState<Read<ColumnReport> | null>(null);
  const [manual, setManual] = useState<Read<null> | null>(null);
  const [by, setBy] = useState(rememberedName());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = async () => {
    const r = await fetchChecks();
    setCurrent(r.state === 'ok' ? r.data : null);
    setList(await versions().catch(() => []));
  };

  useEffect(() => {
    const check = () => session().then((s) => setRole(s?.role ?? null));
    void check();
    return onSessionChange(() => void check());
  }, []);
  useEffect(() => {
    if (role === 'editor') void refresh();
  }, [role]);

  if (role === 'checking') return <div className="wrap page"><p className="muted">{t('Loading…', '読み込み中…')}</p></div>;
  if (role !== 'editor')
    return (
      <div className="wrap page gate">
        <Login editor onDone={(r) => setRole(r)} />
      </div>
    );

  const now = new Date().toISOString();
  const name = by.trim();

  async function pickUnit(file: File) {
    setMsg(null);
    setUnit({ file: file.name, busy: true });
    try {
      const sheets = await readSheets(file);
      const rep = findUnitSheet(sheets);
      if (!rep) return setUnit({ file: file.name, error: t('No sheet with the headers 細目コード and 英語名 was found.', '「細目コード」「英語名」の見出しがあるシートが見つかりません。') });
      if (rep.missing.length) return setUnit({ file: file.name, extra: rep, error: t('Some headers are missing (see below). Rename the column back, or tell the site’s maintainer.', '見つからない見出しがあります（下の表）。列名を元に戻すか、サイト管理者に連絡してください。') });
      const rows = readUnitRows(sheets, rep);
      const findings = unitFindings(rows);
      const facts = unitFacts(rows.filter((r) => r.quoted));
      setUnit({ file: file.name, extra: rep, part: { file: file.name, at: now, by: name, rows: rows.length, findings, facts, columns: Object.fromEntries(rep.columns.map((c) => [c.spec.header, c.letter])) } });
    } catch (e) {
      setUnit({ file: file.name, error: t('Could not read this file: ', 'ファイルを読み込めませんでした：') + String(e) });
    }
  }

  async function pickManual(file: File) {
    setMsg(null);
    setManual({ file: file.name, busy: true });
    try {
      const m = readMaster(await readSheets(file));
      if (!m) return setManual({ file: file.name, error: t('No Specs sheet with the spec master headers was found.', '仕様表マスターの見出しがある Specs シートが見つかりません。') });
      if (m.missing.length) return setManual({ file: file.name, error: t('Missing columns: ', '列がありません：') + m.missing.join('、') });
      setManual({ file: file.name, part: { file: file.name, at: now, by: name, rows: m.recs.length, findings: manualFindings(m.recs), facts: specFacts(m.recs) } });
    } catch (e) {
      setManual({ file: file.name, error: t('Could not read this file: ', 'ファイルを読み込めませんでした：') + String(e) });
    }
  }

  const ready = !!(unit?.part || manual?.part);
  const nextManual = manual?.part ? { ...manual.part, by: name } : current?.manual;
  const nextUnit = unit?.part ? { ...unit.part, by: name } : current?.unit;
  // Unit names vs spec list: needs the values of both files (older publishes have none).
  const crossReady = !!(nextManual?.facts && nextUnit?.facts);
  const next: CheckData = {
    manual: nextManual,
    unit: nextUnit,
    cross: crossReady
      ? {
          file: `${nextUnit!.file} × ${nextManual!.file}`,
          at: now,
          by: name,
          rows: nextUnit!.facts!.length,
          findings: specFindings(nextUnit!.facts as UnitFact[], nextManual!.facts as SpecFact[]),
        }
      : undefined,
  };
  const before = { ...counts(current?.manual), ...counts(current?.unit), ...counts(current?.cross) };
  const after = { ...counts(next.manual), ...counts(next.unit), ...counts(next.cross) };

  async function doPublish() {
    if (!ready || !name || busy) return;
    setBusy(true);
    setMsg(null);
    rememberName(name);
    const r = await publish(list[0]?.v ?? 0, note.trim(), next, name);
    setBusy(false);
    if (r.ok) {
      setMsg({ ok: true, text: t(`Published as version ${r.version.v}.`, `バージョン ${r.version.v} として公開しました。`) });
      setUnit(null);
      setManual(null);
      setNote('');
      await refresh();
    } else if (r.error.startsWith('stale')) {
      setMsg({ ok: false, text: t('Someone else published in the meantime. The page has been refreshed; publish again.', '他の人が先に公開しました。ページを更新したので、もう一度公開してください。') });
      await refresh();
    } else setMsg({ ok: false, text: t('Could not publish: ', '公開できませんでした：') + r.error });
  }

  async function doRollback(v: number) {
    if (!name) return setMsg({ ok: false, text: t('Enter your name first (Updated by).', '先に「更新者」に名前を入力してください。') });
    if (!window.confirm(t(`Go back to version ${v}?`, `バージョン ${v} に戻しますか？`))) return;
    rememberName(name);
    const r = await rollback(v, name);
    setMsg(r ? { ok: true, text: t(`Back to version ${v} (now version ${r.v}).`, `バージョン ${v} に戻しました（新しいバージョン ${r.v}）。`) } : { ok: false, text: t('Could not roll back.', '戻せませんでした。') });
    await refresh();
  }

  const fileStatus = (r: Read<unknown> | null) =>
    r && (
      <>
        <p className="file-chosen">{r.file}</p>
        {r.busy && <p className="muted small">{t('Reading and checking… (the unit table takes a few seconds)', '読み込み・チェック中…（ユニット表は数秒かかります）')}</p>}
        {r.error && <div className="callout callout-danger">{r.error}</div>}
        {r.part && (
          <p className="small">
            {t(`${r.part.rows.toLocaleString()} rows read, ${r.part.findings.length.toLocaleString()} differences found.`, `${r.part.rows.toLocaleString()} 行を読み込み、相違点 ${r.part.findings.length.toLocaleString()} 件。`)}
          </p>
        )}
      </>
    );

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{t('Update', 'データ更新')}</h1>
        <p className="lead">
          {t(
            'Upload one file or both. They are read and checked in this browser; only the differences found are published, never the files. A file you do not upload keeps its last results.',
            'ファイルは片方だけでも両方でもかまいません。ファイルはこのブラウザ内で読み込み・チェックし、公開されるのは見つかった相違点だけです（ファイル自体は送信しません）。アップロードしなかった方は前回の結果のままです。',
          )}{' '}
          <Link className="text-link" to="/info">
            {t('Info center', '情報センター')}
          </Link>
        </p>
      </div>

      {msg && <div className={`callout ${msg.ok ? 'callout-ok' : 'callout-danger'}`} role="status">{msg.text}</div>}

      <div className="upload-grid">
        <section className="card upload-card">
          <h2>{t('Unit table', 'ユニット表')}</h2>
          <p className="small muted">
            {t('The quotation tool workbook or the AS400 export with the "Unit name" sheet (.xlsx / .xlsm).', '見積ツールのブック、またはAS400から出力した「Unit name」シートのファイル（.xlsx / .xlsm）。')}
          </p>
          <p className="small muted">{t('Now: ', '現在：')}{current?.unit ? `${current.unit.file} (${when(current.unit.at)})` : t('none', 'なし')}</p>
          <label className="file-field">
            <input type="file" accept=".xlsx,.xlsm" onChange={(e) => e.target.files?.[0] && pickUnit(e.target.files[0])} />
          </label>
          {fileStatus(unit)}
          {unit?.extra && <ColumnCheck rep={unit.extra} />}
        </section>
        <section className="card upload-card">
          <h2>{t('Spec master', '仕様表マスター')}</h2>
          <p className="small muted">
            {t('"Nakamura-Tome spec table (master)" Excel, as downloaded from Spec Search.', '仕様検索からダウンロードした「仕様表マスター」のExcel。')}
          </p>
          <p className="small muted">{t('Now: ', '現在：')}{current?.manual ? `${current.manual.file} (${when(current.manual.at)})` : t('none', 'なし')}</p>
          <label className="file-field">
            <input type="file" accept=".xlsx" onChange={(e) => e.target.files?.[0] && pickManual(e.target.files[0])} />
          </label>
          {fileStatus(manual)}
        </section>
      </div>

      {ready && (
        <section className="card card-pad" style={{ marginTop: 16 }}>
          <h2 style={{ fontSize: 18, margin: '0 0 10px' }}>{t('Check and publish', '確認して公開')}</h2>
          <table className="data-table count-table">
            <thead>
              <tr>
                <th>{t('Check', 'チェック')}</th>
                <th className="num">{t('Now', '現在')}</th>
                <th className="num">{t('After publishing', '公開後')}</th>
              </tr>
            </thead>
            <tbody>
              {CHECKS.map((c) => {
                const a = before[c.id] ?? 0;
                const b = after[c.id] ?? 0;
                return (
                  <tr key={c.id}>
                    <td>{t(c.en, c.ja)}</td>
                    <td className="num">{a.toLocaleString()}</td>
                    <td className={`num ${b > a ? 'is-up' : b < a ? 'is-down' : ''}`}>{b.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!crossReady && (
            <p className="small muted" style={{ marginTop: 10 }}>
              {t(
                'Unit names vs spec list needs both files from this version of the site: upload the one not chosen above as well.',
                '「ユニット名と仕様表」には両方のファイルが必要です。上で選んでいない方のファイルもアップロードしてください。',
              )}
            </p>
          )}
          <div className="spec-admin-fields" style={{ marginTop: 14 }}>
            <label className="spec-admin-note">
              {t('Note (optional)', 'メモ（任意）')}
              <input className="search" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. unit table re-exported from AS400', '例：AS400からユニット表を再出力')} />
            </label>
            <label className="spec-admin-note">
              {t('Updated by', '更新者')}
              <input className="search" value={by} onChange={(e) => setBy(e.target.value)} />
            </label>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary" disabled={!name || busy} onClick={doPublish}>
              {busy ? t('Publishing…', '公開中…') : t('Publish', '公開する')}
            </button>
            {!name && <span className="small muted">{t('Enter your name to publish.', '公開するには更新者名を入力してください。')}</span>}
          </div>
        </section>
      )}

      <section className="admin-panel" style={{ marginTop: 40 }}>
        <h2>{t('Versions', 'バージョン履歴')}</h2>
        {list.length === 0 ? (
          <p className="small muted">{t('Nothing published yet.', 'まだ公開されていません。')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('Version', '版')}</th>
                <th>{t('Date', '日時')}</th>
                <th>{t('By', '更新者')}</th>
                <th>{t('Files', 'ファイル')}</th>
                <th>{t('Note', 'メモ')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((v, i) => (
                <tr key={v.v}>
                  <td>v{v.v}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{when(v.at)}</td>
                  <td>{v.by}</td>
                  <td className="small">{[v.files.unit, v.files.manual].filter(Boolean).join(' / ')}</td>
                  <td className="small">{v.note}</td>
                  <td style={{ textAlign: 'right' }}>
                    {i > 0 && (
                      <button type="button" className="btn-quiet" onClick={() => doRollback(v.v)}>
                        {t('Go back to this', 'この版に戻す')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
