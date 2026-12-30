import { useEffect, useRef, useState } from 'react';
import type { BrowserResult, LifeReply, LifeRequest } from './worker';

type Progress = Extract<LifeReply, { type: 'progress' }>['progress'];
type ErrorState = Exclude<Extract<LifeReply, { type: 'error' }>['reason'], 'cancelled'> | 'timeout';
type Job =
  | { state: 'idle' }
  | { state: 'working'; progress: Progress; cancelling: boolean }
  | { state: 'finished'; result: BrowserResult }
  | { state: 'error'; reason: ErrorState }
  | { state: 'cancelled' };

const MAX_JOB_MS = 60_000;

export function useLifeAnalysis() {
  const worker = useRef<Worker | null>(null);
  const sequence = useRef(0);
  const active = useRef<{ id: number; timer: number; cancelled: boolean } | null>(null);
  const [ready, setReady] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [job, setJob] = useState<Job>({ state: 'idle' });

  function resetActive() {
    if (active.current) clearTimeout(active.current.timer);
    active.current = null;
  }

  useEffect(() => {
    let current: Worker;
    try {
      current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setReady('failed');
      return;
    }
    worker.current = current;
    current.onmessage = ({ data }: MessageEvent<LifeReply>) => {
      if (worker.current !== current) return;
      if (data.type === 'ready') {
        setReady(data.supported ? 'ready' : 'failed');
        return;
      }
      const running = active.current;
      if (!running || data.id !== running.id) return;
      if (data.type === 'progress') {
        if (!running.cancelled) setJob({ state: 'working', progress: data.progress, cancelling: false });
        return;
      }
      resetActive();
      if (running.cancelled) {
        setJob({ state: 'cancelled' });
      } else if (data.type === 'result') {
        setJob({ state: 'finished', result: data.result });
      } else if (data.reason === 'cancelled') {
        setJob({ state: 'cancelled' });
      } else {
        setJob({ state: 'error', reason: data.reason });
      }
    };
    function failWorker() {
      if (worker.current !== current) return;
      if (active.current) setJob({ state: 'error', reason: 'failed' });
      resetActive();
      current.terminate();
      worker.current = null;
      setReady('failed');
    }
    current.onerror = failWorker;
    current.onmessageerror = failWorker;
    return () => {
      resetActive();
      current.terminate();
      if (worker.current === current) worker.current = null;
    };
  }, []);

  function analyze(file: File) {
    const current = worker.current;
    if (ready !== 'ready' || !current || active.current) return;
    const id = ++sequence.current;
    const timer = window.setTimeout(() => {
      if (active.current?.id !== id) return;
      const cancelled = active.current.cancelled;
      resetActive();
      current.terminate();
      worker.current = null;
      setReady('failed');
      setJob(cancelled ? { state: 'cancelled' } : { state: 'error', reason: 'timeout' });
    }, MAX_JOB_MS);
    active.current = { id, timer, cancelled: false };
    setJob({ state: 'working', progress: { stage: 'decode' }, cancelling: false });
    try {
      current.postMessage({ type: 'analyze', id, file } satisfies LifeRequest);
    } catch {
      resetActive();
      setJob({ state: 'error', reason: 'failed' });
    }
  }

  function cancel() {
    const running = active.current;
    if (!running || running.cancelled) return;
    running.cancelled = true;
    setJob(previous => previous.state === 'working' ? { ...previous, cancelling: true } : previous);
    worker.current?.postMessage({ type: 'cancel', id: running.id } satisfies LifeRequest);
  }

  function clear() {
    if (!active.current) setJob({ state: 'idle' });
  }

  return { ready, job, analyze, cancel, clear };
}
