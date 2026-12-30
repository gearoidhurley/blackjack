// The eight skills in the order they are taught (see SPEC.md), with the lessons
// written so far. Any numbers shown with a lesson are worked out from the charts.
export type SkillId = 'open' | 'facing';

export interface Skill {
  number: number;
  title: string;
  /** Missing for skills that haven't been built yet. */
  id?: SkillId;
}

export const SKILLS: readonly Skill[] = [
  { number: 1, title: 'Position and opening hands', id: 'open' },
  { number: 2, title: 'Facing a raise', id: 'facing' },
  { number: 3, title: 'Outs and pot odds' },
  { number: 4, title: 'Continuation bets and board texture' },
  { number: 5, title: 'Value betting and bet sizing' },
  { number: 6, title: 'Bluffing and fold equity' },
  { number: 7, title: 'Putting opponents on a range' },
  { number: 8, title: 'Adjusting to player types' },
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
};
