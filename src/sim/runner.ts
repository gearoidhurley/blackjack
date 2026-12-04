// Starts simulations in the background worker. Cancelling stops the worker
// outright (it's busy calculating, so it can't be asked politely) and a new
// one starts with the next run.
import type { SimConfig, SimResult } from './simulate';
import type { WorkerReply, WorkerRequest } from './sim.worker';

export interface Run {
  /** Results, in the same order as the jobs. Rejects with "cancelled" if cancelled. */
  results: Promise<SimResult[]>;
  cancel: () => void;
}

let worker: Worker | null = null;
let nextId = 1;

function getWorker(): Worker {
  worker ??= new Worker(new URL('./sim.worker.ts', import.meta.url), {
    type: 'module',
  });
  return worker;
}

export function runInBackground(jobs: SimConfig[], onProgress: (done: number) => void): Run {
  const id = nextId++;
  const w = getWorker();
  let settle: {
    resolve: (r: SimResult[]) => void;
    reject: (e: Error) => void;
  } | null = null;
  const results = new Promise<SimResult[]>((resolve, reject) => (settle = { resolve, reject }));
  const onMessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    if (reply.id !== id) return;
    if (reply.type === 'progress') onProgress(reply.done);
    else {
      w.removeEventListener('message', onMessage);
      if (reply.type === 'done') settle!.resolve(reply.results);
      else settle!.reject(new Error(reply.message));
    }
  };
  w.addEventListener('message', onMessage);
  w.postMessage({ id, jobs } satisfies WorkerRequest);
  return {
    results,
    cancel: () => {
      w.removeEventListener('message', onMessage);
      w.terminate();
      if (worker === w) worker = null;
      settle!.reject(new Error('cancelled'));
    },
  };
}
