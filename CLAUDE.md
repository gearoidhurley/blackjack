# Project guide

Two browser apps share this repo: a finished **blackjack** game (live) and a **No-Limit Hold'em trainer** being built in phases. `SPEC.md` is the full brief for the poker trainer. Work on one phase at a time, then stop and wait for the user's go-ahead.

## Commands

- `npm test`: all tests, both apps
- `npm run test:poker`: poker tests only, listed one by one
- `npm run dev`: run the site locally. Blackjack is at `/`, the poker trainer at `/poker/`
- `node scripts/build-poker-ranges.mjs`: rebuild the preflop charts from their source files
- `node scripts/build-poker-hand-order.mjs`: rebuild the bots' order of starting hands
- `npm run build`: type-check and build
- `npm run lint`: lint
- `npx prettier --single-quote --print-width 130 --write <files>`: format (there is no prettier config)

Pushing to `main` deploys the live site. Poker work stays on the `poker` branch until the user says to merge.

## Poker structure (`src/poker/`)

- `engine/`: rules, evaluator, equity. No UI code.
  - `cards.ts`: a card is a number, 0 to 51. `parseCards('Ah Kd')` reads text.
  - `deck.ts`: seeded shuffle, shared with blackjack's `src/engine/random.ts`
  - `evaluator.ts`: scores 5 to 7 cards; higher wins, equal ties
  - `equity.ts`: exact equity, chance to hit outs, pot odds
  - `draws.ts`: reads a draw and lists its outs; deals hands of a chosen draw
  - `pots.ts`: side pots, split pots, odd chips
  - `hand.ts`: one hand; `startHand`, `legalActions`, `applyAction`
  - `view.ts`: `viewToAct` gives what one player can see. Bots and the coach get this, never `HandState`.
  - `positions.ts`: seat names from the button
- `bots/`: `styles.ts` (the four styles as numbers), `decide.ts` (how the numbers choose an action), `handStrength.ts` (estimated equity). `handOrder.json` is generated. `randomBot.ts` is only for tests.
- `content/`: `skills.ts` (skill list and lessons) and `ranges/` (preflop charts; `ranges/sources/README.md` has their origin and licenses)
  - `maths.ts`: what the outs and pot odds drill asks about, as data
- `coach/preflop.ts`: grades a preflop answer and writes the reason from chart data
- `coach/maths.ts`: writes the outs and pot odds questions, answers and reasons
- `training/`: which question comes next (`drill.ts`), spaced repetition, mastery and saved progress (`progress.ts`)
- `training/table.ts`: who sits where, dealing, and saved hands (seed plus actions, replayed exactly)
- `ui/questions.tsx`: turns a spot from any skill into what the drill screen shows. Add new skills here.
- `ui/`: the screens, with their own `styles.css`. Shares nothing with the blackjack screens.
- `poker/index.html` (top folder) is the page; `src/poker/main.tsx` starts it

`engine/`, `bots/`, `coach/` and `training/` must never import from `ui/` (`boundaries.test.ts` checks this).

Blackjack is everything else in `src/`; its rules are in `src/engine/`.

## Correctness rules

Wrong advice is worse than no advice.

- Never change a test's expected number to make it pass. If a number in the spec looks wrong, stop and tell the user why.
- All grading and maths comes from tested code, never from text made up for the occasion.
- Preflop grading uses range charts stored as data files. Record each chart's source. Label approximations as such in the app.
- Postflop grading is an estimate: equity against a likely range, compared with pot odds and simple fold equity. Show the assumed range. Never call it "GTO" or "optimal".
- If two actions are close, mark both as fine.
- Grade the decision, never the result.
- The coach and bots only use what a real player could see. `HandState` holds every hidden card, so never pass it to them whole.

## Preflop charts

- Never edit `charts.json` by hand; it is generated. The Leakproof credit (CC BY 4.0) must stay visible in the app.
- Opening hands: an action is fine if either of the two charts ever takes it (agreed with the user).
- Facing a raise: fine if the one chart ever takes it. On the border between calling and 3-betting, either is fine.
- Only the first try at a spot in each session counts towards mastery, and only if some answer could have been wrong.

## Maths questions and saved progress

- Calling and folding are both fine when the chance and the price are within 2 percentage points (`CLOSE`).
- Call-or-fold questions are always all-ins and state "assume you win only if you hit", so the maths is the whole answer.
- Never rename a spot id: they are saved in people's browsers. A save made before a skill existed must still load.

## Bots and the table

- After changing a style, run `bots.test.ts`: it measures that each bot still plays like its description.
- A saved hand replays from its seed and actions, so changing the shuffle, the deal or the seats breaks old hands.
- Everyone starts each hand with 100 big blinds.

## Table rules agreed with the user

- Whole chips only. Blinds 1/2, 100 big blinds = 200 chips, no rake.
- Odd chips go to the first winner left of the button, separately for each pot.
- Several short all-ins that add up to a full raise reopen the betting.
- "About" in the spec's equity numbers means within 0.5 percentage points.
- Folding isn't offered when checking is free.
- Full-board equity is slow: call it from a Web Worker once there is a screen.
