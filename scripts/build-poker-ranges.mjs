// Turns the two downloaded range files into the small charts.json the poker
// trainer uses. Run it after changing a source file:
//
//   node scripts/build-poker-ranges.mjs
//
// See src/poker/content/ranges/sources/README.md for where the files came from.
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../src/poker/content/ranges/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(`sources/${name}`, dir), 'utf8'));
const leakproof = read('leakproof-6max-100bb-norake-1.0.0.json');
const simple = read('simple-rfi-6max-100bb.json');

const number = (text) => Number(text.match(/([\d.]+)bb/)[1]);

const charts = leakproof
  .filter((node) => node.raises < 2)
  .map((node) => {
    const at = { call: node.actions.indexOf('call'), raise: node.actions.findIndex((a) => a.startsWith('raise')) };
    const allIn = node.actions.indexOf('allin');
    // How often each hand calls and raises. Hands that always fold are left out.
    const hands = {};
    for (const [hand, { strategy }] of Object.entries(node.classes)) {
      const call = at.call < 0 ? 0 : strategy[at.call];
      const raise = strategy[at.raise] + (allIn < 0 ? 0 : strategy[allIn]);
      if (call + raise > 0) hands[hand] = [call, raise];
    }
    const villain = node.line ? node.line.split(' ')[0] : null;
    const second = simple.find((chart) => !villain && chart.position === node.actor);
    return {
      id: villain ? `${node.actor}-vs-${villain}` : `${node.actor}-open`,
      hero: node.actor,
      villain,
      villainRaise: villain ? number(node.line) : null,
      raiseTo: number(node.actions[at.raise]),
      pot: node.pot_bb,
      toCall: node.to_call_bb,
      canCall: at.call >= 0,
      hands,
      // Opening hands have a second chart to compare with.
      secondChart: second ? Object.keys(second.hands).filter((hand) => second.hands[hand] === 'raise') : null,
    };
  });

// Play order: opens from first seat to last, then each seat facing each raiser.
const seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const order = (c) => (c.villain ? 100 : 0) + seats.indexOf(c.hero) * 10 + seats.indexOf(c.villain);
charts.sort((a, b) => order(a) - order(b));

writeFileSync(new URL('charts.json', dir), `[\n${charts.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
console.log(`Wrote ${charts.length} charts`);
