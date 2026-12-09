/**
 * The UI side of the engine worker: call engine functions as if they were
 * normal async functions. `engine.analyze(steps)` returns a Promise.
 */
import type { EngineApi } from './api';

type Async<T> = { [K in keyof T]: T[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<R> : never };

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const { id, result, error } = event.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (error !== undefined) p.reject(new Error(error));
    else p.resolve(result);
  };
  worker.onerror = (event) => {
    // A crashed worker fails every outstanding request instead of hanging forever.
    for (const p of pending.values()) p.reject(new Error(event.message || 'The maths engine stopped unexpectedly.'));
    pending.clear();
    worker = null;
  };
  return worker;
}

function call(fn: keyof EngineApi, args: unknown[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, fn, args });
  });
}

export const engine = new Proxy({} as Async<EngineApi>, {
  get: (_, fn: string) => (...args: unknown[]) => call(fn as keyof EngineApi, args),
});
