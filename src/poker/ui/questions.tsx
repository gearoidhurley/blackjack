// Turns a spot from any skill into what the drill screen shows.
import type { ReactNode } from 'react';
import { askMaths } from '../coach/maths';
import { gradePreflop } from '../coach/preflop';
import { actionsIn, type Chart, type PreflopAction } from '../content/ranges';
import type { MathsSpot } from '../content/maths';
import { handClassCombos } from '../engine/equity';
import type { Spot } from '../training/drill';
import { BoardPicture } from './BoardPicture';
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
  chart?: ReactNode;
}

export function makeQuestion(spot: Spot): Question {
  return 'chart' in spot.ask ? preflopQuestion(spot, spot.ask.chart, spot.ask.hand) : mathsQuestion(spot, spot.ask);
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
    chart: <ChartGrid chart={chart} selected={hand} />,
  };
}

function mathsQuestion(spot: Spot, ask: MathsSpot): Question {
  const question = askMaths(ask, Math.random);
  const calling = ask.type === 'call';
  return {
    spot,
    picture: <BoardPicture question={question} />,
    prompt: question.prompt,
    options: question.options.map((option, i) => ({
      id: option,
      label: calling && option === 'Call' ? `Call ${question.bet}` : option,
      shortcut: calling ? option[0] : String(i + 1),
      name: option.toLowerCase(),
      look: calling ? (option.toLowerCase() as PreflopAction) : undefined,
    })),
    grade: (option) => ({ right: question.fine.includes(option), fine: question.fine, reason: question.reason }),
  };
}
