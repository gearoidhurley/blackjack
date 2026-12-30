// Sends questions to the coach's background worker.
import { answer, type CoachAnswers, type CoachRequest } from '../training/coachRequests';

type Waiting = { request: CoachRequest; resolve: (result: never) => void; reject: (error: Error) => void };

let worker: Worker | null | undefined;
let nextId = 0;
const waiting = new Map<number, Waiting>();

function start(): Worker | null {
  try {
    const started = new Worker(new URL('../training/coach.worker.ts', import.meta.url), { type: 'module' });
    started.onmessage = ({ data }: MessageEvent<{ id: number; result?: never; error?: string }>) => {
      const asked = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) asked?.reject(new Error(data.error));
      else asked?.resolve(data.result as never);
    };
    // If the worker can't run, do the work on the page instead. It is only a few milliseconds per question.
    started.onerror = () => {
      worker = null;
      for (const asked of waiting.values()) answerHere(asked);
      waiting.clear();
    };
    return started;
  } catch {
    return null;
  }
}

function answerHere({ request, resolve, reject }: Waiting) {
  try {
    resolve(answer(request) as never);
  } catch (error) {
    reject(error as Error);
  }
}

export function askCoach<R extends CoachRequest>(request: R): Promise<CoachAnswers[R['type']]> {
  if (worker === undefined) worker = start();
  return new Promise((resolve, reject) => {
    const asked: Waiting = { request, resolve, reject };
    if (!worker) return answerHere(asked);
    waiting.set(nextId, asked);
    worker.postMessage({ id: nextId++, request });
  });
}
