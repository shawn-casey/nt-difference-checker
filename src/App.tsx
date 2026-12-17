import type { ReactNode } from 'react';
import { HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { useLang } from './i18n';
import Findings from './pages/Findings';
import Info from './pages/Info';
import Update from './pages/Update';

// Hash routing, as on Spec Search, so the site works from any static host and in previews.
function addressUsable(): boolean {
  try {
    const { origin, href } = window.location;
    new URL('/', origin !== 'null' ? origin : href);
    return true;
  } catch {
    return false;
  }
}

function Router({ children }: { children: ReactNode }) {
  return addressUsable() ? <HashRouter>{children}</HashRouter> : <MemoryRouter>{children}</MemoryRouter>;
}

export default function App() {
  // Keyed by language: switching remounts every page so all text is read again.
  const lang = useLang();
  return (
    <Router>
      <Routes key={lang}>
        <Route element={<Layout />}>
          <Route path="/" element={<Findings />} />
          <Route path="/info" element={<Info />} />
          <Route path="/update" element={<Update />} />
          <Route path="*" element={<Findings />} />
        </Route>
      </Routes>
    </Router>
  );
}
