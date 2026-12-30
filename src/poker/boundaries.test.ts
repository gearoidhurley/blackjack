import { expect, it } from 'vitest';

// The poker code behind the screen must work without the screen (see SPEC.md, "Tech").
const files = import.meta.glob<string>(['./engine/**/*.ts', './bots/**/*.ts', './coach/**/*.ts', './training/**/*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

it('engine, bots, coach and training never import from ui', () => {
  expect(Object.keys(files).length).toBeGreaterThan(5);
  for (const [path, source] of Object.entries(files)) {
    expect(source, path).not.toMatch(/(from|import)\s*\(?\s*['"][^'"]*\/ui(\/|['"])/);
  }
});
