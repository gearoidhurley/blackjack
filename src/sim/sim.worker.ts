// Runs simulations in the background (a Web Worker), so the page stays
// responsive. Gets a list of jobs, reports progress, and sends back results.
import { simulate, type SimConfig, type SimResult } from './simulate';

export interface WorkerRequest {
  id: number;
  jobs: SimConfig[];
}

export type WorkerReply =
  | { id: number; type: 'progress'; done: number }
  | { id: number; type: 'done'; results: SimResult[] }
  | { id: number; type: 'error'; message: string };

const post = (reply: WorkerReply) => (self as unknown as { postMessage: (r: WorkerReply) => void }).postMessage(reply);

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, jobs } = event.data;
  try {
    const total = jobs.reduce((sum, job) => sum + job.hands, 0);
    let finished = 0;
    let lastSent = 0;
    const results = jobs.map((job) => {
      const result = simulate(job, (share) => {
        const done = (finished + share * job.hands) / total;
        // About 100 updates in all is plenty for a progress bar.
        if (done - lastSent >= 0.01) {
          lastSent = done;
          post({ id, type: 'progress', done });
        }
      });
      finished += job.hands;
      return result;
    });
    post({ id, type: 'done', results });
  } catch (error) {
    post({
      id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
