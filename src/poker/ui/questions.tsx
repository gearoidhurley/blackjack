// Turns a spot from any skill into what the drill screen shows.
import type { ReactNode } from 'react';
import { askConcept, type ConceptQuestion } from '../coach/concepts';
import { askMaths } from '../coach/maths';
import { askPlayed, typeName } from '../coach/playedSpots';
import { gradePreflop } from '../coach/preflop';
import { actionsIn, type Chart, type PreflopAction } from '../content/ranges';
import { MATHS_SPOTS, type MathsSpot } from '../content/maths';
import type { PlayedSpot } from '../content/spots';
import { handClassCombos } from '../engine/equity';
import type { Spot } from '../training/drill';
import { replaySpot } from '../training/table';
import { Assumed } from './CoachNote';
import { actionText } from './handText';
import { BoardPicture, PlayedPicture } from './BoardPicture';
import { ChartGrid } from './ChartGrid';
import { Table } from './Table';
import { actionLabel, actionName, situation } from './words';

export interface Option {
  id: string;
  label: string;
  /** The key that chooses it. */
  shortcut: string;
  /** How it is named in feedback, such as "3-bet" or "9". */
  name: string;
  /** For the button's colour. */
  look?: PreflopAction;
}

export interface Question {
  spot: Spot;
  picture: ReactNode;
  prompt: string;
  options: Option[];
  grade: (option: string) => { right: boolean; fine: string[]; reason: string };
  /** Shown on request after answering. */
  chart?: { name: string; show: () => ReactNode };
}

export function makeQuestion(spot: Spot): Question {
  const { ask } = spot;
  if ('chart' in ask) return preflopQuestion(spot, ask.chart, ask.hand);
  if ('played' in ask) return playedQuestion(spot, ask.played);
  if (isMaths(ask)) return exactQuestion(spot, { ...askMaths(ask, Math.random), moves: ask.type === 'call' });
  return exactQuestion(spot, askConcept(ask, Math.random));
}

function preflopQuestion(spot: Spot, chart: Chart, hand: string): Question {
  const combos = handClassCombos(hand);
  return {
    spot,
    picture: <Table chart={chart} cards={combos[Math.floor(Math.random() * combos.length)]} />,
    prompt: situation(chart),
    options: actionsIn(chart).map((action) => ({
      id: action,
      label: actionLabel(chart, action),
      shortcut: action[0].toUpperCase(),
      name: actionName(chart, action),
      look: action,
    })),
    grade: (action) => gradePreflop(chart, hand, action as PreflopAction),
    chart: { name: 'chart', show: () => <ChartGrid chart={chart} selected={hand} /> },
  };
}

const isMaths = (ask: { type: string }): ask is MathsSpot => [...MATHS_SPOTS.values()].some((spot) => spot.type === ask.type);

/** Colours for the moves: betting looks like raising, and checking like calling. */
const LOOKS: Record<string, PreflopAction> = { Fold: 'fold', Call: 'call', Check: 'call', Bet: 'raise' };

function exactQuestion(spot: Spot, question: ConceptQuestion): Question {
  const { moves, options, fine, reason, bet, prompt } = question;
  return {
    spot,
    picture: <BoardPicture question={question} />,
    prompt,
    options: options.map((option, i) => ({
      id: option,
      label: option === 'Call' ? `Call ${bet}` : option,
      shortcut: moves ? option[0] : String(i + 1),
      name: moves ? option.toLowerCase() : option,
      look: moves ? LOOKS[option] : undefined,
    })),
    grade: (option) => ({ right: fine.includes(option), fine, reason }),
  };
}

function playedQuestion(spot: Spot, played: PlayedSpot): Question {
  const question = askPlayed(played, replaySpot(played));
  const { view, choices, answer, opponent, explain } = question;
  const labels = choices.map((action) => actionText(view, action));
  let explained: ReturnType<typeof explain> | undefined;
  const explanation = () => (explained ??= explain());
  return {
    spot,
    picture: <PlayedPicture question={question} />,
    prompt: `${labels[0]} or ${labels[1].toLowerCase()} against ${typeName(opponent.style)}?`,
    options: choices.map(({ type }, i) => ({
      id: type,
      label: labels[i],
      shortcut: labels[i][0],
      name: type === 'raise' ? 'bet' : type,
      look: LOOKS[labels[i].split(' ')[0]],
    })),
    grade: (option) => ({ right: option === answer, fine: [answer], reason: explanation().reason }),
    chart: {
      name: 'their likely hands',
      show: () => <Assumed view={view} grade={explanation().grade} name={(seat) => view.players[seat].position!} open />,
    },
  };
}
