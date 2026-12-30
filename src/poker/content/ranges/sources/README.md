# Where the preflop charts came from

These are the original files, unchanged. `scripts/build-poker-ranges.mjs` turns them into `../charts.json`.

**Both are approximations**, and the app labels them that way.

## leakproof-6max-100bb-norake-1.0.0.json

- Preflop ranges: Leakproof 6max-100bb-norake 1.0.0, [a-hanamoto/leakproof-preflop-ranges](https://github.com/a-hanamoto/leakproof-preflop-ranges)
- Commit `b642f4fa35c78119333b07deb1016c87f4caa026`, downloaded 2026-12-30
- License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It must be credited wherever it is used.
- Changes made: only opens and responses to one raise are used, all-in and raise are added together, and the file is reformatted.
- Used for opening hands and for facing a raise.
- Limits, from its authors: play after the flop is approximated, nobody limps, and only the button and big blind may call a raise.

## simple-rfi-6max-100bb.json

- 6-max 100bb opening ranges, [cpunk7385-sys/preflop-ranges](https://github.com/cpunk7385-sys/preflop-ranges)
- Commit `5b0cb3420f720e043ce4c387c95a94ce0495106b`, downloaded 2026-12-30
- License: CC0 1.0 (no conditions)
- Simplified to one action per hand, for memorising. Its author doesn't name a solver.
- Used as a second opinion on opening hands.

## How they are combined

Leakproof folds small suited connectors such as 76s on the button, which the other chart (and common advice) opens. So for opening hands, an action is fine if either chart ever takes it. Facing a raise has only Leakproof, so there an action is fine if Leakproof ever takes it. The one exception: on its border between calling and 3-betting, either is accepted, because the chart is too rough to call one side a mistake.
