import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import logo from '../assets/nt-logo.png';
import { setLang, t, useLang } from '../i18n';
import { logout, onSessionChange, session } from '../lib/api';
import Login from './Login';

/** Spec Search, where the spec master is kept up to date. */
export const SPEC_SEARCH_URL = 'https://nt-spec-search.sopumibusiness.workers.dev/';

// The whole site sits behind the shared password (the Worker checks it again on every /api call).
let unlocked = false;

type Lock = 'checking' | 'open' | 'locked';

function LangSwitch() {
  const lang = useLang();
  return (
    <div className="lang-switch" role="group" aria-label="Language / 言語">
      <button type="button" lang="ja" aria-pressed={lang === 'ja'} onClick={() => setLang('ja')}>
        日本語
      </button>
      <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
        English
      </button>
    </div>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  const [lock, setLock] = useState<Lock>(unlocked ? 'open' : 'checking');
  const [loggedIn, setLoggedIn] = useState(false);

  useEffect(() => {
    let live = true;
    const check = () =>
      session().then((s) => {
        if (!live) return;
        setLoggedIn(!!s?.role);
        if (unlocked) return;
        // No API at all (npm run dev): nothing to unlock; the pages say what they can.
        const open = !s || s.role !== null;
        if (open) unlocked = true;
        setLock(open ? 'open' : 'locked');
      });
    void check();
    const off = onSessionChange(() => void check());
    return () => {
      live = false;
      off();
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  // The Update page asks for the editor password itself.
  const showPage = lock === 'open' || pathname === '/update';
  const nav = [
    { to: '/', label: t('Differences', '相違点一覧'), end: true },
    { to: '/info', label: t('Info center', '情報センター') },
  ];
  const editorNav = [{ to: '/update', label: t('Update', 'データ更新') }];
  const tab = (n: { to: string; label: string; end?: boolean }) => (
    <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
      {n.label}
    </NavLink>
  );

  return (
    <>
      <header className="site-header">
        <div className="wrap head-row">
          <Link to="/" className="brand" aria-label={t('Nakamura-Tome Difference Checker home', '中村留 相違点チェッカー トップ')}>
            <img src={logo} alt="Nakamura-Tome" className="brand-logo" width={196} height={31} />
            <span className="brand-sep" />
            <span className="brand-sub">{t('Difference Checker', '相違点チェッカー')}</span>
          </Link>
          <LangSwitch />
          {loggedIn && (
            <button
              type="button"
              className="head-logout"
              onClick={async () => {
                unlocked = false;
                setLoggedIn(false);
                setLock('locked');
                await logout();
              }}
            >
              {t('Log out', 'ログアウト')}
            </button>
          )}
        </div>
      </header>
      <div className="nav-stack">
        <nav className="nav" aria-label={t('Difference Checker', '相違点チェッカー')}>
          <div className="wrap nav-inner">
            <div className="nav-group">{nav.map(tab)}</div>
            <div className="nav-group nav-editor" role="group" aria-label={t('For editors', '編集担当向け')}>
              {editorNav.map(tab)}
            </div>
          </div>
        </nav>
      </div>
      <main key={pathname} className="page-enter">
        {showPage ? (
          <Outlet />
        ) : lock === 'locked' ? (
          <div className="wrap page gate">
            <Login
              onDone={() => {
                unlocked = true;
                setLock('open');
              }}
            />
          </div>
        ) : (
          <div className="wrap page">
            <p className="muted">{t('Loading…', '読み込み中…')}</p>
          </div>
        )}
      </main>
      <footer className="site-footer">
        <div className="wrap foot-row">
          <p>
            {t(
              'Difference Checker: things that should be the same but are not, across the manuals, the unit table and quotations. For Nakamura-Tome staff.',
              '相違点チェッカー：取説・ユニット表・見積で、本来同じであるべきなのに食い違っている箇所を一覧にする社内向けサイトです。',
            )}
          </p>
          <a href={SPEC_SEARCH_URL} target="_blank" rel="noreferrer">
            {t('Spec Search', '仕様検索')}
          </a>
        </div>
      </footer>
    </>
  );
}
