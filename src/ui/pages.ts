// The app's pages, chosen by the address's #: the table (no #), #drills or #simulator.
export type Page = 'table' | 'drills' | 'simulator';

export const PAGES: readonly { id: Page; name: string; hint: string }[] = [
  { id: 'table', name: 'Table', hint: 'Play blackjack' },
  { id: 'drills', name: 'Drills', hint: 'Counting, true count and strategy flashcards' },
  { id: 'simulator', name: 'Simulator', hint: 'House edge, your own strategy, rules and risk of ruin' },
];

export function pageFromHash(hash: string): Page {
  const id = hash.replace(/^#\/?/, '');
  return id === 'drills' || id === 'simulator' ? id : 'table';
}

export const hashFor = (page: Page) => (page === 'table' ? '#' : `#${page}`);
