import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { parseFrank, type FrankResult, type FrankLine } from '../../frank/parser.js';
import { rational } from '../../frank/numbers.js';
import type { FrankValue, DataLocation, EvaluationContext } from '../../frank/evaluate.js';
import type { ParserBackend } from '../../model/backend.js';

type CheckedValue = FrankValue | { error: string };
interface Reply { value?: unknown; error?: string }
export interface PythonCheckOptions {
  python: string; bridge: string; allowCode: boolean; timeoutMs?: number; signal?: AbortSignal;
  reads?: { location: DataLocation; phase?: string; snbt?: string; score?: string }[];
}
export interface PythonCheckResult {
  status: 'complete' | 'unchecked'; reason?: string; report: FrankResult;
  environment?: { python: string; numpy: string; nbtlib: string; names: string[] };
}

/** One explicit, disposable process. No project module is imported implicitly. */
class PythonSession {
  private readonly child: ChildProcessWithoutNullStreams;
  private pending?: { resolve: (reply: Reply) => void; reject: (error: Error) => void };
  private failed?: Error;
  private bytes = 0;
  private readonly timer: ReturnType<typeof setTimeout>;
  constructor(options: PythonCheckOptions) {
    this.child = spawn(options.python, ['-I', '-u', options.bridge], { windowsHide: true, signal: options.signal, stdio: 'pipe' });
    const lines = createInterface({ input: this.child.stdout });
    lines.on('line', line => {
      if ((this.bytes += Buffer.byteLength(line)) > 4 * 1024 * 1024) { this.fail(Error('python-output-budget')); return; }
      try { const reply: Reply = JSON.parse(line); const pending = this.pending; this.pending = undefined; pending?.resolve(reply); }
      catch { this.fail(Error('invalid-python-response')); }
    });
    this.child.stderr.on('data', chunk => { if ((this.bytes += chunk.length) > 4 * 1024 * 1024) { this.fail(Error('python-output-budget')); } });
    this.child.on('error', error => this.fail(error));
    this.child.on('exit', code => this.fail(Error('python-process-exit:' + code)));
    this.child.stdin.on('error', error => this.fail(error));
    this.timer = setTimeout(() => this.fail(Error('python-timeout')), options.timeoutMs ?? 10000);
  }
  private fail(error: Error): void { this.failed ??= error; this.pending?.reject(this.failed); this.pending = undefined; this.child.kill(); }
  request(message: object): Promise<Reply> {
    if (this.failed) { return Promise.reject(this.failed); }
    return new Promise((resolve, reject) => { this.pending = { resolve, reject }; this.child.stdin.write(JSON.stringify(message) + '\n'); });
  }
  dispose(): void { clearTimeout(this.timer); this.child.kill(); }
}

const wire = (value: FrankValue): object | undefined => value.pythonRef ? { pythonRef: value.pythonRef }
  : value.number ? value.number.denominator === 1n ? { integer: String(value.number.numerator) } : { decimal: String(Number(value.number.numerator) / Number(value.number.denominator)) }
  : value.boolean !== undefined ? { boolean: value.boolean } : value.string !== undefined ? { string: value.string } : undefined;
function value(reply: Reply): CheckedValue {
  if (reply.error) { return { error: reply.error }; }
  const data = reply.value as FrankValue & { integer?: string };
  return { ...data, number: data.integer === undefined ? undefined : rational(BigInt(data.integer)), reasons: [] };
}

/** Reuses the owned evaluator. Only opaque Python operations cross the process boundary. */
export async function checkPythonExpressions(lines: FrankLine[], explicit: boolean, backend: ParserBackend, options: PythonCheckOptions, context: EvaluationContext = {}): Promise<PythonCheckResult> {
  const initial = parseFrank(lines, explicit, backend, context);
  if (!options.allowCode) { return { status: 'unchecked', reason: 'python-code-not-enabled', report: initial }; }
  if (options.signal?.aborted) { return { status: 'unchecked', reason: 'cancelled', report: initial }; }
  const timeout = options.timeoutMs ?? 10000;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 300000) { return { status: 'unchecked', reason: 'invalid-timeout', report: initial }; }
  let session: PythonSession | undefined; let report = initial; let environment: PythonCheckResult['environment'];
  try {
    session = new PythonSession(options);
    const reply = await session.request({ action: 'environment' });
    if (reply.error) { throw Error(reply.error); }
    environment = reply.value as NonNullable<PythonCheckResult['environment']>;
    const python = new Map<string, CheckedValue>(); const reads = new Map<string, FrankValue>();
    for (const evidence of options.reads ?? []) {
      const checked = value(await session.request({ action: 'read', snbt: evidence.snbt, score: evidence.score }));
      if ('error' in checked) { throw Error(checked.error); }
      if (evidence.location.kind === 'score') { checked.type = 'minecraft_int'; }
      reads.set((evidence.phase ?? 'unspecified') + ':' + evidence.location.key, checked);
    }
    const registered = new Set<string>();
    for (const entry of initial.entries) {
      const nodes = [entry.evaluated.statement.expression];
      while (nodes.length) {
        const node = nodes.shift()!; nodes.push(...node.children);
        if (node.kind !== 'raw' || !/^(?:py|python|py_def)\0/.test(node.value)) { continue; }
        const [call, body] = node.value.split('\0'); const key = entry.report.line + ':' + node.start;
        let result = value(await session.request({ action: 'evaluate', call, body }));
        if (entry.evaluated.statement.kind === 'type' && entry.evaluated.statement.name && !registered.has(entry.evaluated.statement.name) && !('error' in result)) {
          const registration = await session.request({ action: 'register', name: entry.evaluated.statement.name, reference: result.pythonRef });
          if (registration.error) { result = { error: registration.error }; } else { registered.add(entry.evaluated.statement.name); }
        }
        python.set(key, result);
      }
    }
    const results = new Map<string, CheckedValue | boolean>();
    for (let round = 0; round < 128; round++) {
      const pending = new Map<string, object>();
      const cached = (message: object) => { const key = JSON.stringify(message); if (!results.has(key)) { pending.set(key, message); } return results.get(key); };
      report = parseFrank(lines, explicit, backend, { ...context,
        read: (location, phase) => reads.get(phase + ':' + location.key) ?? reads.get('unspecified:' + location.key) ?? context.read?.(location, phase),
        pythonResult: (node, line) => python.get(line + ':' + node.start),
        checkType: (name, input) => {
          const concrete = wire(input); if (!concrete || !registered.has(name)) { return undefined; }
          const checked = cached({ action: 'check', name, value: concrete });
          return typeof checked === 'boolean' || checked && 'error' in checked ? checked : undefined;
        },
        operation: (operator, inputs) => {
          // Cross-family conversions have no normative policy yet.
          if (inputs.some(input => !input.pythonRef && input.type !== 'literal')) { return undefined; }
          const values = inputs.map(wire); if (values.some(item => !item)) { return undefined; }
          const result = cached({ action: 'operate', operator, values }); return typeof result === 'object' ? result : undefined;
        },
      });
      if (!pending.size) { return { status: 'complete', report, environment }; }
      for (const [key, message] of pending) { const response = await session.request(message); results.set(key, (message as { action: string }).action === 'check' ? response.error ? { error: response.error } : response.value as boolean : value(response)); }
    }
    return { status: 'unchecked', reason: 'python-evaluation-budget', report, environment };
  } catch (error) { return { status: 'unchecked', reason: options.signal?.aborted ? 'cancelled' : error instanceof Error ? error.message : String(error), report, environment }; }
  finally { session?.dispose(); }
}
