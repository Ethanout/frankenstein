import { msg, renderMessage, type MessageKey, type MessageDescriptor } from '../model/messages.js';
import { Worker } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import type { AnalysisRequest as AnalyzeRequest, AnalysisResponse as AnalyzeResponse } from '../model/reports.js';
import type { EditorRequest, EditorResponse, EditorResult } from '../model/editor.js';
import type { FileInput, EditorSettings, GeneratedSnapshot } from '../model/project.js';
import type { ContractProof, ProofOptions, ProofResponse } from '../model/contracts.js';

type Result = Exclude<AnalyzeResponse, { error: string }>;
export class WorkerClient {
  private readonly worker: Worker;
  private sequence = 0;
  private readonly sessionId = randomUUID();
  private contextRevision = 0;
  private contextIdentity = '';
  private contextSettings?: Record<string, EditorSettings>;
  private stopped = false;
  private failure?: Error;
  private readonly pending = new Map<number, { resolve: (response: Result) => void; reject: (error: Error) => void }>();
  private readonly queries = new Map<number, { resolve: (result: EditorResult | undefined) => void; reject: (error: Error) => void }>();
  private readonly versions = new Map<string, number>();
  private readonly proofs = new Map<number, { resolve: (value: ContractProof | undefined) => void; reject: (error: Error) => void }>();
  private readonly updates = new Map<number, { resolve: () => void; reject: (error: Error) => void }>();
  constructor(path: string) {
    this.worker = new Worker(path);
    this.worker.on('message', (response: AnalyzeResponse | EditorResponse | ProofResponse) => {
      if ('kind' in response) {
        if (response.kind === 'proof') { const proof = this.proofs.get(response.id); this.proofs.delete(response.id); if (response.error) { proof?.reject(new Error(response.error)); } else { proof?.resolve(response.stale ? undefined : response.result); } return; }
        if (response.kind === 'update') {
          const update = this.updates.get(response.id); this.updates.delete(response.id);
          if (response.error) { update?.reject(this.responseError(response)); } else { update?.resolve(); }
          return;
        }
        const query = this.queries.get(response.id); if (!query) { return; } this.queries.delete(response.id);
        if (response.error) { query.reject(this.responseError(response)); } else { query.resolve(response.stale ? undefined : response.result); }
        return;
      }
      const pending = this.pending.get(response.id);
      if (!pending) { return; }
      this.pending.delete(response.id);
      if ('error' in response) { pending.reject(this.responseError(response)); }
      else { pending.resolve(response); }
    });
    this.worker.on('error', error => this.fail(error));
    this.worker.on('exit', code => { if (!this.stopped) { this.fail(new Error(this.ui("ui.workerExit", {"0": code}))); } });
  }
  prove(uri: string, version: number, options: ProofOptions = {}, signal?: AbortSignal): Promise<ContractProof | undefined> {
    if (this.failure) { return Promise.reject(this.failure); }
    if (this.stopped || signal?.aborted) { return Promise.resolve(undefined); }
    const id = ++this.sequence; const revision = this.contextRevision; const cancellation = new SharedArrayBuffer(4);
    return new Promise((resolve, reject) => {
      const cleanup = () => signal?.removeEventListener('abort', abort);
      const abort = () => { Atomics.store(new Int32Array(cancellation), 0, 1); this.proofs.delete(id); cleanup(); resolve(undefined); };
      this.proofs.set(id, { resolve: value => { cleanup(); resolve(value && value.version === version && this.versions.get(uri) === version && revision === this.contextRevision && value.contextRevision === revision && value.sessionId === this.sessionId ? value : undefined); }, reject: error => { cleanup(); reject(error); } });
      signal?.addEventListener('abort', abort, { once: true });
      this.worker.postMessage({ kind: 'proof', id, uri, version, sessionId: this.sessionId, contextRevision: revision, cancellation, options });
    });
  }
  query(request: Pick<EditorRequest, 'kind' | 'uri' | 'version' | 'offset' | 'newName'>, signal?: AbortSignal): Promise<EditorResult | undefined> {
    if (this.failure) { return Promise.reject(this.failure); }
    if (this.stopped || signal?.aborted) { return Promise.resolve(undefined); }
    const id = ++this.sequence;
    const contextRevision = this.contextRevision;
    const cancellation = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
    return new Promise((resolve, reject) => {
      const abort = () => { Atomics.store(new Int32Array(cancellation), 0, 1); this.queries.delete(id); cleanup(); resolve(undefined); };
      const cleanup = () => signal?.removeEventListener('abort', abort);
      this.queries.set(id, { resolve: result => {
        cleanup();
        resolve(result && result.sessionId === this.sessionId && result.contextRevision === contextRevision
          && this.contextRevision === contextRevision && this.versions.get(request.uri) === request.version && result.version === request.version ? result : undefined);
      }, reject: error => { cleanup(); reject(error); } });
      signal?.addEventListener('abort', abort, { once: true });
      try { this.worker.postMessage({ ...request, id, sessionId: this.sessionId, contextRevision: this.contextRevision, cancellation }); }
      catch (error) { this.queries.delete(id); cleanup(); reject(error); }
    });
  }
  update(files: FileInput[], settings?: Record<string, EditorSettings>, generated?: GeneratedSnapshot, reset = false): Promise<void> {
    if (this.failure) { throw this.failure; }
    if (this.stopped) { throw new Error(this.ui("ui.stopped")); }
    const changed = settings && this.setContext(settings) ? settings : undefined;
    if (reset) { this.versions.clear(); }
    this.rememberFiles(files);
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.updates.set(id, { resolve: () => { if (generated) { this.rememberFiles(generated.files); } resolve(); }, reject });
      try { this.worker.postMessage({ kind: 'update', id, sessionId: this.sessionId,
        contextRevision: this.contextRevision, files, deleted: [], settings: changed, generated, reset }); }
      catch (error) { this.updates.delete(id); reject(error); }
    });
  }
  private setContext(settings: Record<string, EditorSettings>): boolean {
    if (settings === this.contextSettings) { return false; }
    const identity = JSON.stringify(settings);
    this.contextSettings = settings;
    if (identity === this.contextIdentity) { return false; }
    this.contextIdentity = identity; this.contextRevision++; return true;
  }
  private ui(key: MessageKey, args: MessageDescriptor['args'] = {}): string {
    const locale = Object.values(this.contextSettings ?? {})[0]?.locale ?? 'zh-cn';
    return renderMessage(msg(key, args), locale);
  }
  private responseError(response: { error?: string; errorData?: MessageDescriptor }): Error {
    return new Error(response.errorData ? this.ui(response.errorData.key as MessageKey, response.errorData.args) : response.error);
  }
  private rememberFiles(files: FileInput[]): void {
    for (const file of files) {
      if (file.version >= 0 && (this.versions.get(file.uri) ?? -1) > file.version) { continue; }
      this.versions.set(file.uri, file.version);
    }
  }
  analyze(request: Omit<AnalyzeRequest, 'id'>): Promise<Result> {
    if (this.failure) { return Promise.reject(this.failure); }
    if (this.stopped) { return Promise.reject(new Error(this.ui("ui.stopped"))); }
    const id = ++this.sequence;
    const changed = this.setContext(request.settings);
    const contextRevision = this.contextRevision;
    if (request.reset) { this.versions.clear(); }
    for (const uri of request.deleted) { this.versions.delete(uri); }
    this.rememberFiles(request.files);
    if (request.generated) { this.rememberFiles(request.generated.files); }
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: response => resolve(this.contextRevision === contextRevision ? response : { ...response, stale: true }), reject });
      try { this.worker.postMessage({ ...request, settings: changed ? request.settings : undefined, id, sessionId: this.sessionId, contextRevision: this.contextRevision }); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }
  private fail(error: Error): void {
    this.failure = error;
    for (const pending of this.pending.values()) { pending.reject(error); }
    this.pending.clear();
    for (const query of this.queries.values()) { query.reject(error); } this.queries.clear();
    for (const update of this.updates.values()) { update.reject(error); } this.updates.clear();
    for (const proof of this.proofs.values()) { proof.reject(error); } this.proofs.clear();
  }
  async dispose(): Promise<void> {
    this.stopped = true;
    this.fail(new Error(this.ui("ui.stopped")));
    await this.worker.terminate();
  }
}
