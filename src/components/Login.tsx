import { useState } from 'react';
import { t } from '../i18n';
import { login, type Role } from '../lib/api';

/** Shared-password form (the same passwords as Spec Search). */
export default function Login({ editor = false, onDone }: { editor?: boolean; onDone: (role: Role) => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  return (
    <form
      className="card spec-login"
      onSubmit={async (ev) => {
        ev.preventDefault();
        if (!pw || busy) return;
        setBusy(true);
        setMsg('');
        const r = await login(pw);
        setBusy(false);
        if (r === 'view' || r === 'editor') {
          if (editor && r !== 'editor') {
            setMsg(t('That is the viewing password. This page needs the editor password.', 'それは閲覧用のパスワードです。このページには編集用のパスワードが必要です。'));
            return;
          }
          onDone(r);
        } else if (r === 'wrong') setMsg(t('Wrong password.', 'パスワードが違います。'));
        else if (r === 'not-configured') setMsg(t('No password has been set up for this site yet.', 'このサイトにはまだパスワードが設定されていません。'));
        else setMsg(t('Could not reach the server. Try again.', 'サーバーに接続できませんでした。もう一度お試しください。'));
      }}
    >
      <h2 className="spec-login-title">
        {editor ? t('Editor password', '編集用パスワード') : t('The Difference Checker is for Nakamura-Tome staff', '相違点チェッカーは中村留社内向けです')}
      </h2>
      <p className="small muted">
        {editor
          ? t('This page is for editors. Enter the editor password.', 'このページは編集担当向けです。編集用パスワードを入力してください。')
          : t('Enter the shared password (the same as Spec Search). This browser will remember it for 30 days.', '共有パスワード（仕様検索と同じ）を入力してください。このブラウザでは30日間保存されます。')}
      </p>
      <div className="spec-login-row">
        <input
          className="search"
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          aria-label={t('Password', 'パスワード')}
          placeholder={t('Password', 'パスワード')}
          autoFocus
        />
        <button className="btn btn-primary" type="submit" disabled={busy || !pw}>
          {busy ? t('Checking…', '確認中…') : t('Open', '開く')}
        </button>
      </div>
      {msg && (
        <p className="spec-login-msg" role="alert">
          {msg}
        </p>
      )}
    </form>
  );
}
