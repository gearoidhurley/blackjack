import { useState } from 'react';
import { loadSettings, saveSettings, type Settings } from './settings';

/** Holds the player's settings and saves every change straight away. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    saveSettings(next);
    setSettings(next);
  };

  return { settings, update };
}
