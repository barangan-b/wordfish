import type { Clue } from '../engine/clues.ts';
import type { MoveReview } from '../engine/review.ts';
import type { AnalyzerRequest, AnalyzerResponse } from './analyzer.worker.ts';

interface Pending {
  resolve: (review: MoveReview) => void;
  reject: (error: Error) => void;
}

const pending = new Map<number, Pending>();
let worker: Worker | null = null;
let nextId = 0;

/** Reviews one guess off the main thread. Rejects if the analysis fails. */
export function analyzeMove(clues: Clue[], played: Clue, isHard: boolean): Promise<MoveReview> {
  worker ??= startWorker();
  const request: AnalyzerRequest = { id: nextId++, clues, played, isHard };
  const result = new Promise<MoveReview>((resolve, reject) => {
    pending.set(request.id, { resolve, reject });
  });
  worker.postMessage(request);
  return result;
}

function startWorker(): Worker {
  const started = new Worker(new URL('./analyzer.worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<AnalyzerResponse>) => {
    const request = pending.get(data.id);
    pending.delete(data.id);
    if ('review' in data) request?.resolve(data.review);
    else request?.reject(new Error(data.error));
  };
  // The whole worker failed, for example because its file couldn't load. The next guess retries.
  started.onerror = () => {
    for (const { reject } of pending.values()) reject(new Error('The analyzer stopped'));
    pending.clear();
    worker = null;
  };
  return started;
}
