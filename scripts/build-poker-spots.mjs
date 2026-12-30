// Finds the played decisions used by the drills for skills 4 to 8, and checks
// each one by playing it out (see src/poker/training/buildSpots.ts):
//
//   node scripts/build-poker-spots.mjs
//
// Takes one to two minutes. Changing the seeds or the choice below changes the spots' ids,
// so people would lose their progress on the old ones.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PARTS = 14;
const HANDS = 220;
const FIRST_SEED = 7_000_000;
/** Kept of each kind, answer and type of player in one part. */
const LIMIT = 4;
/** Spots of each kind with each answer, and pairs for "adjust". */
const WANTED = 28;
const PAIRS = 36;

const [, script, part, out] = process.argv;
if (part !== undefined) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, ws: false, hmr: false },
    appType: 'custom',
    logLevel: 'error',
  });
  const { findSpots } = await vite.ssrLoadModule('/src/poker/training/buildSpots.ts');
  writeFileSync(out, JSON.stringify(findSpots(HANDS, FIRST_SEED + Number(part) * 10_000, LIMIT)));
  await vite.close();
  process.exit();
}

// Leave some of the computer free.
const folder = mkdtempSync(join(tmpdir(), 'poker-spots-'));
const files = Array.from({ length: PARTS }, (_, i) => join(folder, `${i}.json`));
const waiting = files.map((file, i) => [String(i), file]);
const runParts = async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const code = await new Promise((done) => spawn(process.execPath, [script, ...next], { stdio: 'inherit' }).on('exit', done));
    if (code !== 0) throw new Error(`Part ${next[0]} failed`);
  }
};
await Promise.all(Array.from({ length: Math.max(1, Math.min(7, availableParallelism() - 3)) }, runParts));
const checked = files.flatMap((file) => JSON.parse(readFileSync(file, 'utf8')));
rmSync(folder, { recursive: true });

const good = checked.filter((spot) => !spot.dropped);
const kindOf = (spot) => spot.id.split(':')[0];
const chosen = [];
for (const kind of ['cbet', 'value', 'bluff', 'read']) {
  for (const answer of kind === 'read' ? ['fold', 'call'] : ['check', 'raise']) {
    // One decision per hand, taking the types of player and the streets in turn.
    const seeds = new Set(chosen.filter((s) => kindOf(s) === kind).map((s) => s.seed));
    const groups = Object.values(
      Object.groupBy(
        good.filter((s) => kindOf(s) === kind && s.answer === answer),
        (s) => `${s.style} ${s.street}`,
      ),
    );
    let count = 0;
    while (count < WANTED && groups.some((group) => group.length)) {
      for (const group of groups) {
        const spot = group.shift();
        if (!spot || seeds.has(spot.seed) || count >= WANTED) continue;
        seeds.add(spot.seed);
        chosen.push(spot);
        count++;
      }
    }
  }
}
// The same hand against two types of player, with two different answers.
const situations = Object.values(
  Object.groupBy(
    good.filter((s) => kindOf(s) === 'adjust'),
    (s) => `${s.seed} ${s.actions}`,
  ),
);
const pairs = situations.flatMap((group) => {
  const other = group.find((s) => s.answer !== group[0].answer);
  return other ? [[group[0], other]] : [];
});
const facing = pairs.filter(([a]) => a.answer === 'fold' || a.answer === 'call');
const unbet = pairs.filter((pair) => !facing.includes(pair));
const used = new Set();
const take = (list, most) =>
  list.filter(([a]) => !used.has(a.seed) && used.size < most && used.add(a.seed)).forEach((pair) => chosen.push(...pair));
take(facing, PAIRS / 2);
take(unbet, PAIRS);

const lines = chosen.map(({ id, seed, button, bots, actions, answer, gain }) =>
  JSON.stringify({ id, seed, button, bots, actions, answer, gain }),
);
writeFileSync(fileURLToPath(new URL('../src/poker/content/spots.json', import.meta.url)), `[\n${lines.join(',\n')}\n]\n`);

const count = (list) => {
  const table = {};
  for (const s of list) {
    const row = (table[`${kindOf(s)} ${s.answer}`] ??= {});
    row[s.dropped ?? 'agrees'] = (row[s.dropped ?? 'agrees'] ?? 0) + 1;
  }
  return table;
};
console.log(`Checked ${checked.length}; pairs found: ${facing.length} facing a bet, ${unbet.length} not`);
console.table(count(checked));
console.log(`Kept ${chosen.length}`);
console.table(count(chosen));
