import { Worker } from 'node:worker_threads';
import type { AnalyzeRequest, AnalyzeResponse } from '../core/model.js';

type Result = Exclude<AnalyzeResponse, { error: string }>;
export class WorkerClient {
  private readonly worker: Worker;
  private sequence = 0;
  private stopped = false;
  private failure?: Error;
  private readonly pending = new Map<number, { resolve: (response: Result) => void; reject: (error: Error) => void }>();
  constructor(path: string) {
    this.worker = new Worker(path);
    this.worker.on('message', (response: AnalyzeResponse) => {
      const pending = this.pending.get(response.id);
      if (!pending) { return; }
      this.pending.delete(response.id);
      if ('error' in response) { pending.reject(new Error(response.error)); }
      else { pending.resolve(response); }
    });
    this.worker.on('error', error => this.fail(error));
    this.worker.on('exit', code => { if (!this.stopped) { this.fail(new Error(`检查 Worker 意外退出（${code}）。请重新加载窗口。`)); } });
  }
  analyze(request: Omit<AnalyzeRequest, 'id'>): Promise<Result> {
    if (this.failure) { return Promise.reject(this.failure); }
    if (this.stopped) { return Promise.reject(new Error('检查器已经停止。')); }
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try { this.worker.postMessage({ ...request, id }); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }
  private fail(error: Error): void {
    this.failure = error;
    for (const pending of this.pending.values()) { pending.reject(error); }
    this.pending.clear();
  }
  async dispose(): Promise<void> {
    this.stopped = true;
    this.fail(new Error('检查器已经停止。'));
    await this.worker.terminate();
  }
}
