// Starts work in a background worker. Cancelling stops the worker outright
// (it's busy calculating, so it can't be asked politely) and a new one starts
// with the next run.
//
// There are separate workers ("lanes") for the main simulations, for drawing
// possible sessions and for the Kelly slider, so one never cancels another.
import type { SessionOptions, SessionPaths } from './sessions';
import type { HandPool, SimConfig, SimResult } from './simulate';
import type { WorkerReply, WorkerRequest } from './sim.worker';

export type Lane = 'main' | 'sessions' | 'kelly';

export interface Task<T> {
  /** Rejects with "cancelled" if cancelled. */
  results: Promise<T>;
  cancel: () => void;
}

/** Same shape as before, for the simulation jobs. */
export type Run = Task<SimResult[]>;

const workers = new Map<Lane, Worker>();
let nextId = 1;

function getWorker(lane: Lane): Worker {
  let w = workers.get(lane);
  if (!w) {
    w = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    workers.set(lane, w);
  }
  return w;
}

type Body = { kind: 'sim'; jobs: SimConfig[] } | { kind: 'sessions'; pools: HandPool[]; options: SessionOptions };

function start<T>(
  lane: Lane,
  body: Body,
  onProgress: (done: number) => void,
  pick: (reply: WorkerReply) => T | undefined,
): Task<T> {
  const id = nextId++;
  const w = getWorker(lane);
  let settle: { resolve: (r: T) => void; reject: (e: Error) => void } | null = null;
  const results = new Promise<T>((resolve, reject) => (settle = { resolve, reject }));
  const onMessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    if (reply.id !== id) return;
    if (reply.type === 'progress') return onProgress(reply.done);
    w.removeEventListener('message', onMessage);
    if (reply.type === 'error') return settle!.reject(new Error(reply.message));
    const value = pick(reply);
    if (value === undefined) settle!.reject(new Error('Unexpected reply from the simulator.'));
    else settle!.resolve(value);
  };
  w.addEventListener('message', onMessage);
  w.postMessage({ id, ...body } as WorkerRequest);
  return {
    results,
    cancel: () => {
      w.removeEventListener('message', onMessage);
      w.terminate();
      if (workers.get(lane) === w) workers.delete(lane);
      settle!.reject(new Error('cancelled'));
    },
  };
}

export function runInBackground(jobs: SimConfig[], onProgress: (done: number) => void, lane: Lane = 'main'): Run {
  return start(lane, { kind: 'sim', jobs }, onProgress, (r) => (r.type === 'done' ? r.results : undefined));
}

export function sessionsInBackground(
  pools: HandPool[],
  options: SessionOptions,
  onProgress: (done: number) => void,
  lane: Lane = 'sessions',
): Task<SessionPaths[]> {
  return start(lane, { kind: 'sessions', pools, options }, onProgress, (r) =>
    r.type === 'sessions' ? r.paths : undefined,
  );
}
