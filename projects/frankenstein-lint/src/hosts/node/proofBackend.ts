import { Worker } from 'node:worker_threads';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProofBackend, ProofProblem, SolverAnswer } from '../../proof/model.js';
import type { ProofOptions } from '../../model/contracts.js';

export class Z3ProofBackend implements ProofBackend {
  private readonly running = new Set<Worker>();
  private stopped = false;
  constructor(private readonly workerFile = typeof __dirname === 'string' ? path.join(__dirname, 'proof-worker.cjs') : fileURLToPath(new URL('./proofWorker.js', import.meta.url))) {}
  solve(problem: ProofProblem, options: ProofOptions = {}, signal?: AbortSignal): Promise<SolverAnswer> {
    const started = performance.now();
    const unknown = (reason: string): SolverAnswer => ({ status: 'unknown', engine: 'z3-wasm-5.4.1', elapsedMs: performance.now() - started, reason, goals: problem.goals.map(() => ({ status: 'unknown', reason })) });
    if (signal?.aborted || this.stopped) { return Promise.resolve(unknown('cancelled')); }
    const timeoutMs = options.timeoutMs ?? 2000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) { return Promise.resolve(unknown('invalid-timeout')); }
    return new Promise(resolve => {
      const worker = new Worker(this.workerFile); this.running.add(worker); let settled = false;
      const finish = (answer: SolverAnswer) => {
        if (settled) { return; } settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
        this.running.delete(worker); void worker.terminate(); resolve({ ...answer, elapsedMs: performance.now() - started });
      };
      const abort = () => finish(unknown('cancelled'));
      const timer = setTimeout(() => finish(unknown('timeout')), timeoutMs);
      signal?.addEventListener('abort', abort, { once: true });
      worker.once('message', finish); worker.once('error', error => finish(unknown('solver-unavailable: ' + error.message)));
      worker.once('exit', code => finish(unknown('solver-worker-exit:' + code)));
      worker.postMessage({ problem, options: { ...options, timeoutMs } });
    });
  }
  dispose(): void { this.stopped = true; for (const worker of this.running) { void worker.terminate(); } this.running.clear(); }
}
