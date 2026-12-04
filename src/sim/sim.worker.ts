// Runs simulations in the background (a Web Worker), so the page stays
// responsive. Two kinds of work: simulations (a list of jobs), and possible
// sessions built from simulated hands. Reports progress, sends back results.
import { playSessions, type SessionOptions, type SessionPaths } from './sessions';
import { simulate, type HandPool, type SimConfig, type SimResult } from './simulate';

export type WorkerRequest =
  { id: number; kind: 'sim'; jobs: SimConfig[] } | { id: number; kind: 'sessions'; pools: HandPool[]; options: SessionOptions };

export type WorkerReply =
  | { id: number; type: 'progress'; done: number }
  | { id: number; type: 'done'; results: SimResult[] }
  | { id: number; type: 'sessions'; paths: SessionPaths[] }
  | { id: number; type: 'error'; message: string };

const post = (reply: WorkerReply, transfer: Transferable[] = []) =>
  (self as unknown as { postMessage: (r: WorkerReply, t: Transferable[]) => void }).postMessage(reply, transfer);

/** Sends progress about 100 times in all (plenty for a progress bar). */
function progressSender(id: number) {
  let lastSent = 0;
  return (done: number) => {
    if (done - lastSent >= 0.01) {
      lastSent = done;
      post({ id, type: 'progress', done });
    }
  };
}

function runJobs(id: number, jobs: SimConfig[]) {
  const total = jobs.reduce((sum, job) => sum + job.hands, 0);
  const progress = progressSender(id);
  let finished = 0;
  const results = jobs.map((job) => {
    const result = simulate(job, (share) => progress((finished + share * job.hands) / total));
    finished += job.hands;
    return result;
  });
  // Hand-by-hand results can be large: hand them over instead of copying.
  const transfer = results.flatMap((r) => (r.pool ? [r.pool.results.buffer, r.pool.shoeStarts.buffer] : []));
  post({ id, type: 'done', results }, transfer);
}

function runSessions(id: number, pools: HandPool[], options: SessionOptions) {
  const progress = progressSender(id);
  const paths = pools.map((pool, i) =>
    // Different random shoes for each setup, but the same choice every time for the same seed.
    playSessions(pool, { ...options, seed: options.seed + i * 7919 }, (done) => progress((i + done) / pools.length)),
  );
  post({ id, type: 'sessions', paths });
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.kind === 'sim') runJobs(request.id, request.jobs);
    else runSessions(request.id, request.pools, request.options);
  } catch (error) {
    post({ id: request.id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
