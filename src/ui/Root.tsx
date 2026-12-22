import { useEffect, useState } from 'react';
import { THEMES } from '../settings/settings';
import { useSettings } from '../settings/useSettings';
import { App } from './App';
import { CardFaceContext } from './cardFace';
import { InstallHint } from './components/InstallHint';
import { DrillsPage } from './drills/DrillsPage';
import { DailyPage } from './modes/DailyPage';
import { HeatPage } from './modes/HeatPage';
import { pageFromHash, type Page } from './pages';
import { SimulatorPage } from './sim/SimulatorPage';

/**
 * The whole app: the table, plus the Daily challenge, Heat, Drills and Simulator pages. The table
 * stays set up while another page shows (so a hand in progress is never
 * lost); the other pages are built when you open them.
 */
export function Root() {
  const { settings, update } = useSettings();
  const [page, setPage] = useState<Page>(() => pageFromHash(window.location.hash));

  // The theme is a label on the page itself, so every page and dialog picks up its colours.
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    const dark = THEMES.find((t) => t.id === settings.theme)!.dark;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark);
  }, [settings.theme]);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <CardFaceContext.Provider value={settings.cardFace}>
      <App settings={settings} updateSettings={update} hidden={page !== 'table'} />
      {page === 'daily' && <DailyPage settings={settings} updateSettings={update} />}
      {page === 'heat' && <HeatPage settings={settings} updateSettings={update} />}
      {page === 'drills' && <DrillsPage settings={settings} />}
      {page === 'simulator' && <SimulatorPage settings={settings} />}
      <InstallHint />
    </CardFaceContext.Provider>
  );
}
