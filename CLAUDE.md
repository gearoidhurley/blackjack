# Project guide

Two browser apps share this repo: a finished **blackjack** game (live) and a **No-Limit Hold'em trainer** being built in phases. `SPEC.md` is the full brief for the poker trainer. Work on one phase at a time, then stop and wait for the user's go-ahead.

## Commands

- `npm test`: all tests, both apps
- `npm run test:poker`: poker tests only, listed one by one
- `npm run dev`: run the site locally (blackjack only so far)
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
  - `pots.ts`: side pots, split pots, odd chips
  - `hand.ts`: one hand; `startHand`, `legalActions`, `applyAction`
- `bots/`: only `randomBot.ts`, a test placeholder. Real bots come in phase 4.
- Still to come: `coach/` (grading), `content/` (lessons, ranges, drills as data), `ui/`

`engine/`, `bots/` and `coach/` must never import from `ui/` (`boundaries.test.ts` checks this).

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

## Table rules agreed with the user

- Whole chips only. Blinds 1/2, 100 big blinds = 200 chips, no rake.
- Odd chips go to the first winner left of the button, separately for each pot.
- Several short all-ins that add up to a full raise reopen the betting.
- "About" in the spec's equity numbers means within 0.5 percentage points.
- Folding isn't offered when checking is free.
- Full-board equity is slow: call it from a Web Worker once there is a screen.
