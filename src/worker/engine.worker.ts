/// <reference lib="webworker" />
/**
 * The background thread that runs the maths engine.
 * Messages in:  { id, fn, args }   Messages out: { id, result } or { id, error }
 */
import { engineApi, type EngineApi } from './api';

interface Request {
  id: number;
  fn: keyof EngineApi;
  args: unknown[];
}

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, fn, args } = event.data;
  try {
    const method = engineApi[fn] as (...a: unknown[]) => unknown;
    if (typeof method !== 'function') throw new Error(`Unknown engine function "${String(fn)}"`);
    self.postMessage({ id, result: method(...args) });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
