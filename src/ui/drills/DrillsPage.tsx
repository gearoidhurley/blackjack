import { useState } from 'react';
import { presetOf, RULE_PRESETS } from '../../engine';
import { loadDrillStats, saveDrillStats, type DrillStats } from '../../drills/drillStats';
import { tableRulesOf, type Settings } from '../../settings/settings';
import { SiteMenu } from '../components/SiteMenu';
import { CountingDrill } from './CountingDrill';
import { BasicFlashcards, DeviationFlashcards } from './Flashcards';
import { TrueCountDrill } from './TrueCountDrill';

const TABS = [
  { id: 'counting', name: 'Counting' },
  { id: 'true-count', name: 'True count' },
  { id: 'deviations', name: 'Count plays' },
  { id: 'basic', name: 'Basic strategy' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** Drills, away from the table: counting speed, true count, and strategy flashcards. */
export function DrillsPage({ settings }: { settings: Settings }) {
  const [tab, setTab] = useState<Tab>('counting');
  const [stats, setStats] = useState<DrillStats>(() => loadDrillStats());
  const update = (change: (s: DrillStats) => DrillStats) =>
    setStats((s) => {
      const next = change(s);
      saveDrillStats(next);
      return next;
    });

  const rules = tableRulesOf(settings);
  const preset = presetOf(rules);
  const rulesName = preset === 'custom' ? 'Custom' : RULE_PRESETS.find((p) => p.id === preset)!.name;

  return (
    <div className="page">
      <header className="topbar">
        <h1>
          <SiteMenu current="drills" />
        </h1>
        <a className="pill-button link-button" href="#">
          ← Table
        </a>
      </header>
      <nav className="tabs" aria-label="Drills">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'selected' : ''}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
          </button>
        ))}
      </nav>
      <main className="page-body">
        {tab === 'counting' && <CountingDrill stats={stats} update={update} />}
        {tab === 'true-count' && <TrueCountDrill stats={stats} update={update} shoeDecks={settings.numDecks} />}
        {tab === 'deviations' && <DeviationFlashcards rules={rules} rulesName={rulesName} stats={stats} update={update} />}
        {tab === 'basic' && <BasicFlashcards rules={rules} rulesName={rulesName} stats={stats} update={update} />}
      </main>
    </div>
  );
}

export interface DrillProps {
  stats: DrillStats;
  update: (change: (s: DrillStats) => DrillStats) => void;
}
