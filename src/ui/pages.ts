// The app's pages, chosen by the address's #: the table (no #), #daily, #heat, #drills or #simulator.
export type Page = 'table' | 'daily' | 'heat' | 'drills' | 'simulator';

export const PAGES: readonly { id: Page; name: string; hint: string }[] = [
  { id: 'table', name: 'Table', hint: 'Play blackjack' },
  { id: 'daily', name: 'Daily challenge', hint: 'Same shoe for everyone, 20 hands, one try' },
  { id: 'heat', name: 'Heat', hint: 'Count cards without getting caught' },
  { id: 'drills', name: 'Drills', hint: 'Counting, true count and strategy flashcards' },
  { id: 'simulator', name: 'Simulator', hint: 'House edge, your own strategy, rules and risk of ruin' },
];

export function pageFromHash(hash: string): Page {
  const id = hash.replace(/^#\/?/, '');
  return PAGES.find((p) => p.id === id)?.id ?? 'table';
}

export const hashFor = (page: Page) => (page === 'table' ? '#' : `#${page}`);
