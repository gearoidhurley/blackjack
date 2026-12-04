import { useEffect, useState } from 'react';
import { useSettings } from '../settings/useSettings';
import { App } from './App';
import { CardFaceContext } from './cardFace';
import { InstallHint } from './components/InstallHint';
import { DrillsPage } from './drills/DrillsPage';
import { pageFromHash, type Page } from './pages';
import { SimulatorPage } from './sim/SimulatorPage';

/**
 * The whole app: the table, plus the Drills and Simulator pages. The table
 * stays set up while another page shows (so a hand in progress is never
 * lost); the other pages are built when you open them.
 */
export function Root() {
  const { settings, update } = useSettings();
  const [page, setPage] = useState<Page>(() => pageFromHash(window.location.hash));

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
      {page === 'drills' && <DrillsPage settings={settings} />}
      {page === 'simulator' && <SimulatorPage settings={settings} />}
      <InstallHint />
    </CardFaceContext.Provider>
  );
}
