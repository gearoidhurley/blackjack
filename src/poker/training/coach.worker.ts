// Runs the coach in the background, so its calculations never freeze the page.
import { answer, type CoachRequest } from './coachRequests';

self.onmessage = (event: MessageEvent<{ id: number; request: CoachRequest }>) => {
  const { id, request } = event.data;
  try {
    self.postMessage({ id, result: answer(request) });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
