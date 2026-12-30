// Writes the order of starting hands the poker bots use, best first:
//
//   node scripts/build-poker-hand-order.mjs
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { rankHands } = await vite.ssrLoadModule('/src/poker/bots/rankHands.ts');
const order = rankHands(40_000, 1);
writeFileSync(new URL('../src/poker/bots/handOrder.json', import.meta.url), `${JSON.stringify(order)}\n`);
await vite.close();
console.log(order.slice(0, 40).join(' '));
