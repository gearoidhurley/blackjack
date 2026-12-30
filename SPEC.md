# Poker trainer: spec

A browser app that makes me measurably better at No-Limit Texas Hold'em. It is a trainer first and a poker game second. If a feature doesn't teach or measure something, leave it out.

## Defaults

- Format: 6-max cash game, 100 big blinds deep, no rake. Tournaments are out of scope for now.
- Player level: I know the rules and hand rankings. Teach from there.
- Play money only. No accounts and no server.

## How it teaches

The loop is: short lesson -> drill -> play hands -> review mistakes -> drill the weak spots.

### Skills, in unlock order

1. Position and which hands to open
2. Facing a raise: fold, call or 3-bet
3. Counting outs and pot odds
4. Continuation betting and reading board texture
5. Value betting and bet sizing
6. Bluffing, semi-bluffing and fold equity
7. Putting opponents on a range
8. Adjusting to player types

Each skill has a one-screen lesson, a drill and a mastery score. A skill counts as mastered at 85% or more over the last 40 attempts. I can always skip ahead.

### Drills

- One decision at a time, answered with one tap or key press, about 10 seconds each.
- After each answer: right or wrong, then the reason in one or two sentences, with the numbers.
- Missed spots come back sooner, and spots I get right come back later (spaced repetition).

### Coached play

- I play full hands against bots.
- Coach modes: **Before** (hint on request), **After** (feedback once I act) and **Off** (review at the end only).
- Grade each decision Good, OK, Mistake or Blunder.
- Grade the decision, never the result. A good call that loses is still Good, and the app should say so.

### Review and progress

- Step through any past hand street by street, with the grade and reason at each decision.
- Leak report: my most costly mistake types, each with a button that starts the matching drill.
- Track over time: accuracy by skill, VPIP, PFR, 3-bet %, and estimated big blinds lost to mistakes per 100 hands.
- Don't use winnings as the main progress measure. Over a few hundred hands they are mostly luck.

## Bots

Each bot has a distinct style that is a real, consistent strategy, not random actions:

- Calling station: calls too much, rarely raises
- Nit: plays few hands, folds to pressure
- Maniac: raises and bluffs too much
- Solid regular: sensible ranges and sizing

Bots only use information a real player would have. They never see my cards or the undealt deck.

## Correctness rules

Wrong advice is worse than no advice, so these matter most.

- All grading and maths comes from tested code, never from text made up for the occasion.
- Preflop grading uses range charts stored as data files. Record where each chart came from. If a chart is an approximation, label it that way in the app.
- Postflop grading is an estimate: my equity against the opponent's likely range, compared with pot odds and simple fold-equity estimates. Show the assumed range. Call it an estimate, not "GTO" or "optimal".
- If two actions are close, mark both as fine instead of inventing a single right answer.
- The coach must not use opponents' hidden cards when grading.

### Tests that must pass before any UI work

- Classifying all 2,598,960 five-card hands gives exactly: straight flush (including royal) 40, four of a kind 624, full house 3,744, flush 5,108, straight 10,200, three of a kind 54,912, two pair 123,552, one pair 1,098,240, high card 1,302,540.
- The ace-low straight (A-2-3-4-5) works and ranks as the lowest straight.
- Preflop equity: AA vs KK is about 82%. AKs vs QQ is about 46%.
- 9-out flush draw: about 35.0% from flop to river, 19.6% from turn to river.
- Pot odds: calling 50 when the pot was 100 before the 50 bet needs 25% equity.
- Side pots with three or more all-ins of different sizes, split pots and odd chips.
- Betting rules: minimum raise, short all-ins that don't reopen the betting, big blind option, and heads-up blinds.
- Over 10,000 simulated bot hands, the total number of chips never changes and no hand gets stuck.

## Tech

- TypeScript, Vite and React. Vitest for tests. Deploys to GitHub Pages.
- Keep these separate: `engine/` (rules, evaluator, equity), `bots/`, `coach/` (grading and explanations), `content/` (lessons, ranges, drills as data), `ui/`.
- `engine/`, `bots/` and `coach/` must not import anything from `ui/`.
- Shuffling accepts a seed, so any hand can be replayed exactly.
- Run equity calculations in a Web Worker so the page never freezes.
- Save progress in the browser, with export and import to a file.

## Design

- Works on a phone and a laptop. Fold, call and raise have keyboard shortcuts.
- Four-colour deck by default.
- One good table design. No theme pickers or card-back options.
- Feedback appears next to the action, not in a pop-up I have to close.

## Build order

Stop after each phase, tell me how to try it, and wait for my go-ahead.

1. **Engine:** rules, evaluator, equity and all the tests above. No UI.
2. **Preflop trainer:** skills 1 and 2 with lessons, drills, spaced repetition and saved progress. Deploy it. It should be useful by itself.
3. **Maths trainer:** skill 3.
4. **Playable table:** bots and full hands, coach off.
5. **Coach:** grading, explanations, hand review and leak report.
6. **Remaining skills:** 4 to 8.
