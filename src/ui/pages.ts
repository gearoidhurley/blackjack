// The app's pages, chosen by the address's #: the table (no #) or #drills.
export type Page = 'table' | 'drills';

export const PAGES: readonly { id: Page; name: string; hint: string }[] = [
  { id: 'table', name: 'Table', hint: 'Play blackjack' },
  { id: 'drills', name: 'Drills', hint: 'Counting, true count and strategy flashcards' },
];

export function pageFromHash(hash: string): Page {
  const id = hash.replace(/^#\/?/, '');
  return id === 'drills' ? id : 'table';
}

export const hashFor = (page: Page) => (page === 'table' ? '#' : `#${page}`);
