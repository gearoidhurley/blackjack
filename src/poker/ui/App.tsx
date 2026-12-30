import { useRef, useState } from 'react';
import { browserStorage } from '../../storage';
import { loadProgress, recordAnswer, saveProgress, type Progress } from '../training/progress';
import type { SkillId } from '../content/skills';
import { ChartsPage } from './ChartsPage';
import { DrillPage } from './DrillPage';
import { HomePage } from './HomePage';
import { LessonPage } from './LessonPage';
import { PlayPage } from './PlayPage';
import { ProgressPage } from './ProgressPage';
import { ReviewPage } from './ReviewPage';
import { useRoute } from './route';

/** Today's date where you are, such as 2026-12-30. */
const today = () => new Date().toLocaleDateString('sv-SE');

export function App() {
  const route = useRoute();
  const [progress, setProgress] = useState(() => loadProgress(browserStorage()));
  // Spots already tried since the page was opened: repeats don't count towards mastery.
  const tried = useRef(new Set<string>());

  const save = (next: Progress) => {
    setProgress(next);
    saveProgress(next, browserStorage());
  };
  const answer = (skill: SkillId, spot: string, right: boolean, canBeWrong: boolean) => {
    const counts = canBeWrong && !tried.current.has(spot);
    tried.current.add(spot);
    save(recordAnswer(progress, skill, { spot, right, counts, day: today() }));
  };

  switch (route.page) {
    case 'lesson':
      return <LessonPage skill={route.skill} />;
    case 'drill':
      return <DrillPage key={route.skill} skill={route.skill} progress={progress} onAnswer={answer} />;
    case 'charts':
      return <ChartsPage chartId={route.chart} />;
    case 'progress':
      return <ProgressPage progress={progress} onImport={save} />;
    case 'play':
      return <PlayPage />;
    case 'review':
      return <ReviewPage handAt={route.handAt} />;
    default:
      return <HomePage progress={progress} />;
  }
}
