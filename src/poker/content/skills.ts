// The eight skills in the order they are taught (see SPEC.md), with their
// lessons. Any numbers shown with a lesson are worked out from the charts.
export type SkillId = 'open' | 'facing' | 'maths' | 'cbet' | 'value' | 'bluff' | 'ranges' | 'types';

export interface Skill {
  number: number;
  title: string;
  id: SkillId;
}

export const SKILLS: readonly Skill[] = [
  { number: 1, title: 'Position and opening hands', id: 'open' },
  { number: 2, title: 'Facing a raise', id: 'facing' },
  { number: 3, title: 'Outs and pot odds', id: 'maths' },
  { number: 4, title: 'Continuation bets and board texture', id: 'cbet' },
  { number: 5, title: 'Value betting and bet sizing', id: 'value' },
  { number: 6, title: 'Bluffing and fold equity', id: 'bluff' },
  { number: 7, title: 'Putting opponents on a range', id: 'ranges' },
  { number: 8, title: 'Adjusting to player types', id: 'types' },
];

export const skillById = (id: SkillId): Skill => SKILLS.find((s) => s.id === id)!;

export interface Lesson {
  /** One sentence: the idea to remember. */
  idea: string;
  points: { heading: string; text: string }[];
}

export const LESSONS: Record<SkillId, Lesson> = {
  open: {
    idea: 'The fewer players left to act behind you, the more hands you can raise.',
    points: [
      {
        heading: 'Later seats play more hands',
        text: 'Under the gun, five players can still wake up with a strong hand, and most of them will act after you on every later street. On the button only the blinds are left, and you act last from the flop on.',
      },
      {
        heading: 'Raise or fold',
        text: 'When everyone has folded to you, raise or fold. A raise can win the blinds at once; just calling can’t.',
      },
      {
        heading: 'Which hands go first',
        text: 'Offsuit hands with a weak side card drop out first. Suited hands and big cards stay in longer because they make strong hands more often.',
      },
    ],
  },
  facing: {
    idea: 'Someone has shown strength, so you need a better hand than you would to open.',
    points: [
      {
        heading: 'Look at who raised',
        text: 'A raise from under the gun means a much stronger range than one from the button. Give early raisers more respect.',
      },
      {
        heading: '3-betting',
        text: 'Raising the raiser is called a 3-bet. Do it with your best hands for value, and with some hands that are just short of a comfortable call.',
      },
      {
        heading: 'Calling',
        text: 'The big blind calls most often: it already has 1bb in and closes the betting. In these charts the button can call too, but the other seats only 3-bet or fold, because players behind them could still raise. That is a simplification; some good players do call there.',
      },
    ],
  },
  maths: {
    idea: 'Call when you will win more often than the price asks you to.',
    points: [
      {
        heading: 'Count your outs',
        text: 'An out is an unseen card that makes your hand. A flush draw has 9 and an open-ended straight draw has 8. If one card does two jobs, count it once.',
      },
      {
        heading: 'Turn outs into a chance',
        text: 'With one card to come, multiply your outs by 2. With two to come, multiply by 4. Only use 4 when you are sure to see both cards, such as when someone is all-in. Otherwise you may have to pay again on the turn.',
      },
      {
        heading: 'Work out the price',
        text: 'Divide what you must call by the final pot, with your call included. If the pot was 100 and you face a bet of 50, that is 50 ÷ 200, so you need to win 25% of the time.',
      },
      {
        heading: 'What this leaves out',
        text: 'Some outs also help your opponent, and when chips are left to bet you can win more, or lose more, later. The drill keeps to all-ins, where the maths is the whole answer.',
      },
    ],
  },
  cbet: {
    idea: 'You raised, so you start ahead. How much a bet earns depends on the flop and on who is calling.',
    points: [
      {
        heading: 'What a continuation bet is',
        text: 'You raised before the flop and you bet again on it. Most hands miss most flops, so one opponent often has to give up. Several opponents rarely all miss.',
      },
      {
        heading: 'Dry flops',
        text: 'K-7-2 in three suits is dry: there is almost nothing to draw to. A hand that missed has little reason to call.',
      },
      {
        heading: 'Wet flops',
        text: '9-8-7 with two hearts is wet: many hands have a draw or a piece of it and will call. Bet your good hands, and check more of the ones that missed.',
      },
      {
        heading: 'Look at who is left',
        text: 'Someone who never folds makes a bluff pointless on any flop. In the drill, the opponent’s type is always shown.',
      },
    ],
  },
  value: {
    idea: 'Bet when worse hands will call, not just because you think you are ahead.',
    points: [
      {
        heading: 'Ask who calls',
        text: 'On the river, acting last, a bet earns money if you win more than half the times you are called. If only better hands call, check, even with a good hand.',
      },
      {
        heading: 'Choosing a size',
        text: 'A bet earns its size times how often it is called. A pot-sized bet that is called 40% of the time earns more than a third of the pot called 90% of the time.',
      },
      {
        heading: 'Letting them bet',
        text: 'If a player behind you bets whenever you check, checking a strong hand can earn more than betting it. It doesn’t work against someone who just checks too.',
      },
    ],
  },
  bluff: {
    idea: 'A bluff makes money when they fold often enough for its price.',
    points: [
      {
        heading: 'How often it must work',
        text: 'Divide your bet by the pot plus your bet. A bet of half the pot has to work a third of the time, and a pot-sized bet half the time.',
      },
      {
        heading: 'Fold equity',
        text: 'The part you win because they fold is called fold equity. It depends on the player: a nit gives you plenty and a calling station almost none.',
      },
      {
        heading: 'Bluff with something',
        text: 'A bluff with a draw is called a semi-bluff. It wins when they fold, and sometimes when they call too, so it needs fewer folds.',
      },
      {
        heading: 'When to stop',
        text: 'Most weak hands should just check. If they have called you twice, they usually have something.',
      },
    ],
  },
  ranges: {
    idea: 'Don’t guess one hand. Think of all the hands they would play this way.',
    points: [
      {
        heading: 'Start before the flop',
        text: 'Where they raised from tells you most. Then, on each street, take out the hands that wouldn’t have done what they did.',
      },
      {
        heading: 'Count combinations',
        text: 'A pair can be dealt 6 ways, two different cards 16 ways, and 4 of those are suited. So AK is far more common than AA.',
      },
      {
        heading: 'Use the cards you see',
        text: 'Every card in your hand or on the board is one they can’t have. With one ace showing, AA drops from 6 ways to 3.',
      },
      {
        heading: 'Then compare with the price',
        text: 'Count the hands you beat, divide by all the hands they can have, and call if that is more than the pot odds ask for.',
      },
    ],
  },
  types: {
    idea: 'The best play depends on the mistakes your opponent makes.',
    points: [
      {
        heading: 'Calling station',
        text: 'Plays many hands and rarely raises. Bet your good hands and don’t bluff. When they bet, they usually have it.',
      },
      {
        heading: 'Nit',
        text: 'Plays very few hands and gives up easily. Bluff more often, and fold fair hands when they bet.',
      },
      {
        heading: 'Maniac',
        text: 'Raises and bluffs far too much. Call with hands you would fold to others, and check strong hands so they can bet for you.',
      },
      {
        heading: 'Solid regular',
        text: 'Makes few big mistakes, so there is little to adjust. Play your normal game.',
      },
      {
        heading: 'What this leaves out',
        text: 'The answers were checked against this trainer’s own bots. Real players of each type vary, so watch what they do before you rely on it.',
      },
    ],
  },
};
