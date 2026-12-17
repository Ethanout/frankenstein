import { functionFlow } from '../analysis/flow.js';
import type { FunctionFlow, FlowTest, FlowAction, StateLocation, ValueSource } from '../analysis/model.js';
import type { ParsedFunction } from '../core/mcfunction.js';
import { LineIndex, type SourceLocation } from '../model/source.js';
import { dataLocation, type DataLocation } from '../frank/evaluate.js';
import type { Expression } from '../frank/syntax.js';
import { Terms, numeric, term } from './terms.js';
import { conjunction, type Term, type Sort } from './model.js';
import type { ProofOptions } from '../model/contracts.js';

export interface ProofSource { target: ParsedFunction; resolve: (caller: ParsedFunction, target: string) => { functions: ParsedFunction[]; complete: boolean } }
export interface SymbolicPath {
  cells: Map<string, Term>; locations: Map<string, DataLocation>; conditions: string[];
  trace: SourceLocation[]; reasons: string[]; havoc: Set<string>; result?: Term;
  dynamicContext?: boolean; storageWrites: Set<string>;
  exit?: 'normal' | 'return' | 'failure';
}
const clone = (path: SymbolicPath): SymbolicPath => ({ ...path, cells: new Map(path.cells), locations: new Map(path.locations), conditions: [...path.conditions], trace: [...path.trace], reasons: [...path.reasons], havoc: new Set(path.havoc), storageWrites: new Set(path.storageWrites) });
export const emptyPath = (): SymbolicPath => ({ cells: new Map(), locations: new Map(), conditions: [], trace: [], reasons: [], havoc: new Set(), storageWrites: new Set() });
export function flowLocation(location: StateLocation): DataLocation | undefined {
  if (location.kind === 'score' && (location.holder === '@s' || !/[@*]/.test(location.holder)) && location.objective !== '*') {
    const args = [location.holder, location.objective]; return { kind: 'score', arguments: args, key: JSON.stringify(['score', ...args]) };
  }
  if (location.kind === 'storage' && /^(?:[A-Za-z_]\w*)(?:\.[A-Za-z_]\w*)*$/.test(location.path)) {
    const args = [location.id, location.path]; return { kind: 'storage', arguments: args, key: JSON.stringify(['storage', ...args]) };
  }
  return undefined;
}

/** Finite path expansion over the same CFG used by lifetime analysis. Unknown writes become nondeterministic. */
export class SymbolicPaths {
  readonly before = emptyPath(); private steps = 0; private count = 0; private readonly flows = new Map<ParsedFunction, FunctionFlow>();
  constructor(readonly terms: Terms, private readonly source: ProofSource, private readonly options: ProofOptions = {}, private readonly checkpoint?: () => void) {}
  readExpression(node: Expression, path: SymbolicPath, desired?: Sort): Term {
    const location = dataLocation(node)!;
    if (location.kind === 'score' && location.arguments.length === 2 && (location.arguments[0] === '@s' || !/[@*]/.test(location.arguments[0]!))) { return this.read(path, location, 'BV32'); }
    if (location.kind === 'storage' && /^(?:[A-Za-z_]\w*)(?:\.[A-Za-z_]\w*)*$/.test(location.arguments[1] ?? '')) { return this.read(path, location, desired ?? this.before.cells.get(location.key)?.sort ?? 'Int'); }
    return this.terms.unknown(desired ?? 'Int', 'dynamic-or-unsupported-location');
  }
  read(path: SymbolicPath, location: DataLocation, sort: Sort): Term {
    if (path.dynamicContext && location.kind === 'score') { return this.terms.unknown(sort, 'executor-or-fork-context'); }
    const current = path.cells.get(location.key); if (current) { return this.terms.coerce(current, sort); }
    if (location.kind === 'storage' && [...path.storageWrites].some(key => {
      const other = path.locations.get(key)!;
      return other.arguments[0] === location.arguments[0] && (location.arguments[1]!.startsWith(other.arguments[1] + '.') || other.arguments[1]!.startsWith(location.arguments[1] + '.'));
    })) { const value = this.terms.unknown(sort, 'structural-storage-alias'); path.cells.set(location.key, value); path.locations.set(location.key, location); return value; }
    let initial = this.before.cells.get(location.key);
    if (!initial) {
      initial = this.terms.fresh(sort, `${location.kind}(${location.arguments.join(' ')})`);
      this.before.cells.set(location.key, initial); this.before.locations.set(location.key, location);
    }
    const value = path.havoc.has(location.kind) ? this.terms.unknown(sort, 'unmodeled-' + location.kind + '-effect') : this.terms.coerce(initial, sort);
    path.cells.set(location.key, value); path.locations.set(location.key, location); return value;
  }
  private write(path: SymbolicPath, location: StateLocation, value?: Term) {
    if (path.dynamicContext) { this.havoc(path, [location.kind], 'executor-or-fork-context'); return; }
    const exact = flowLocation(location);
    if (!exact) { this.havoc(path, [location.kind], 'dynamic-write-or-alias'); return; }
    if (exact.kind === 'storage') {
      path.storageWrites.add(exact.key);
      for (const [key, other] of path.locations) {
        if (key !== exact.key && other.kind === 'storage' && other.arguments[0] === exact.arguments[0]
          && (other.arguments[1]!.startsWith(exact.arguments[1] + '.') || exact.arguments[1]!.startsWith(other.arguments[1] + '.'))) {
          path.cells.set(key, this.terms.unknown(path.cells.get(key)!.sort, 'structural-storage-alias'));
        }
      }
    }
    path.locations.set(exact.key, exact); path.cells.set(exact.key, value ?? this.terms.unknown(exact.kind === 'score' ? 'BV32' : path.cells.get(exact.key)?.sort ?? 'Int', 'unmodeled-write'));
  }
  private havoc(path: SymbolicPath, kinds: string[], reason: string) {
    kinds.forEach(kind => path.havoc.add(kind));
    for (const [key, location] of path.locations) { if (kinds.includes(location.kind)) { path.cells.set(key, this.terms.unknown(path.cells.get(key)!.sort, reason)); } }
  }
  private sourceValue(source: ValueSource | undefined, path: SymbolicPath, sort: Sort): Term {
    if (source && 'constant' in source && /^-?\d+$/.test(source.constant)) { return numeric(source.constant, sort); }
    if (source && 'location' in source) { const location = flowLocation(source.location); if (location) { return this.read(path, location, source.location.kind === 'score' ? 'BV32' : sort); } }
    if (source && 'result' in source && path.result) { return this.terms.coerce(path.result, sort); }
    return this.terms.unknown(sort, 'unsupported-value-source');
  }
  private guard(test: FlowTest, path: SymbolicPath): Term {
    if (test.kind === 'result') { return this.terms.fresh('Bool', 'callback-result', ['unmodeled-result-callback']); }
    if (test.kind !== 'score') { return this.terms.unknown('Bool', 'world-dependent-guard'); }
    const location = flowLocation(test.left); if (!location) { return this.terms.unknown('Bool', 'dynamic-score-guard'); }
    const left = this.read(path, location, 'BV32'); let result: Term;
    if (test.range) {
      const [minimum, maximum] = test.range.includes('..') ? test.range.split('..') : [test.range, test.range]; const conditions: Term[] = [];
      if (minimum) { conditions.push(this.terms.binary('>=', left, numeric(minimum, 'BV32'))); }
      if (maximum) { conditions.push(this.terms.binary('<=', left, numeric(maximum, 'BV32'))); }
      result = term(conjunction(conditions.map(condition => condition.text)), 'Bool', conditions.flatMap(condition => condition.reasons));
    } else if (test.right) { const right = flowLocation(test.right); result = right ? this.terms.binary(test.operator ?? '=', left, this.read(path, right, 'BV32')) : this.terms.unknown('Bool', 'dynamic-score-guard'); }
    else { result = this.terms.unknown('Bool', 'unsupported-score-guard'); }
    return test.negate ? this.terms.unary('not', result) : result;
  }
  private action(action: FlowAction, path: SymbolicPath): void {
    if (action.kind === 'write') {
      const exact = flowLocation(action.location);
      const sort: Sort = action.location.kind === 'score' ? 'BV32' : exact && (path.cells.get(exact.key)?.sort ?? this.before.cells.get(exact.key)?.sort) || 'Int';
      if (action.calculation) {
        const location = flowLocation(action.location); const left = location && this.read(path, location, sort);
        const right = this.sourceValue(action.calculation.operand, path, sort); const op = action.calculation.operator;
        let value = left ? this.terms.binary(op, left, right) : undefined;
        if (left && ['<', '>'].includes(op)) { value = term(`(ite ${this.terms.binary(op, left, right).text} ${left.text} ${right.text})`, sort, [...left.reasons, ...right.reasons]); }
        this.write(path, action.location, value); return;
      }
      this.write(path, action.location, action.mode === 'set' ? this.sourceValue(action.source, path, sort) : undefined); return;
    }
    if (action.kind === 'swap') {
      const a = flowLocation(action.left); const b = flowLocation(action.right);
      if (!a || !b) { this.havoc(path, ['score', 'storage'], 'dynamic-swap'); return; }
      const left = this.read(path, a, 'BV32'); const right = this.read(path, b, 'BV32'); this.write(path, action.left, right); this.write(path, action.right, left); return;
    }
    if (action.kind === 'capture-result') { path.result = this.sourceValue(action.source, path, 'BV32'); }
    if (action.kind === 'unknown') { this.havoc(path, action.affects.includes('calls') ? ['score', 'storage', 'tag'] : action.affects, action.reason); }
    if (action.kind === 'callbacks') { this.havoc(path, ['score', 'storage', 'tag'], 'world-dependent-callback'); }
    if (action.kind === 'context' && (action.executor || action.fork)) {
      this.havoc(path, ['score', 'storage'], 'executor-context-change'); path.dynamicContext = true;
      path.reasons.push('executor-context-change');
    }
  }
  run(): SymbolicPath[] { return this.execute(this.source.target, emptyPath(), []); }
  private execute(parsed: ParsedFunction, initial: SymbolicPath, stack: string[]): SymbolicPath[] {
    if (stack.includes(parsed.file.uri) || stack.length >= 32) { const path = clone(initial); this.havoc(path, ['score', 'storage', 'tag'], 'recursive-or-deep-call'); path.reasons.push('recursive-or-deep-call'); return [path]; }
    let flow = this.flows.get(parsed); if (!flow) { flow = functionFlow(parsed); this.flows.set(parsed, flow); }
    const frame = clone(initial); delete frame.result; delete frame.exit;
    const pending: { id: number; path: SymbolicPath; visited: Set<number> }[] = [{ id: flow.entry, path: frame, visited: new Set() }]; const exits: SymbolicPath[] = [];
    const locate = (line: number, range: { start: number; end: number }): SourceLocation => {
      const fragment = parsed.fragments.get(line); return { uri: parsed.file.uri, range: fragment?.map.locations(range)[0]?.range ?? { start: new LineIndex(parsed.file.text).offset({ line, character: 0 }), end: new LineIndex(parsed.file.text).offset({ line, character: 0 }) } };
    };
    while (pending.length) {
      this.checkpoint?.(); const current = pending.pop()!; const { id, path, visited } = current;
      if (++this.steps > (this.options.maxSteps ?? 20000) || ++this.count > (this.options.maxPaths ?? 256) * 1024 || visited.has(id) || pending.length + exits.length > (this.options.maxPaths ?? 256)) {
        this.havoc(path, ['score', 'storage', 'tag'], 'proof-path-budget'); path.reasons.push('proof-path-budget'); exits.push(path); continue;
      }
      visited.add(id); const node = flow.nodes[id]!;
      const at = locate(node.site.line, node.site.range);
      if (!path.trace.length || JSON.stringify(path.trace.at(-1)) !== JSON.stringify(at)) { path.trace.push(at); }
      if (node.exit) {
        path.exit = node.exit;
        if (node.exit === 'normal') { path.result = this.terms.unknown('BV32', 'function-fallthrough-result-outside-proof-subset'); }
        exits.push(path); continue;
      }
      if (node.test) {
        const guard = this.guard(node.test, path); const alternate = clone(path);
        path.conditions.push(guard.text); alternate.conditions.push(`(not ${guard.text})`); path.reasons.push(...guard.reasons); alternate.reasons.push(...guard.reasons);
        if (node.alternate !== undefined) { pending.push({ id: node.alternate, path: alternate, visited: new Set(visited) }); }
        if (node.next !== undefined) { pending.push({ id: node.next, path, visited }); } continue;
      }
      const action = node.action;
      if (action?.kind === 'write' && action.calculation && ['/', '%'].includes(action.calculation.operator) && node.next !== undefined) {
        const divisor = this.sourceValue(action.calculation.operand, path, 'BV32'); const zero = this.terms.binary('=', divisor, numeric('0', 'BV32'));
        const failed = clone(path); failed.conditions.push(zero.text); failed.reasons.push(...divisor.reasons);
        pending.push({ id: node.next, path: failed, visited: new Set(visited) });
        path.conditions.push(`(not ${zero.text})`); path.reasons.push(...divisor.reasons);
      }
      if (action?.kind === 'call' && !action.deferred) {
        const resolution = this.source.resolve(parsed, action.target); let paths = [path];
        if (!resolution.complete || action.target.startsWith('#')) { this.havoc(path, ['score', 'storage', 'tag'], action.target.startsWith('#') ? 'function-tag-return-semantics-outside-proof-subset' : 'unresolved-call'); path.result = this.terms.unknown('BV32', 'unmodeled-call-result'); path.reasons.push(action.target.startsWith('#') ? 'function-tag-return-semantics-outside-proof-subset' : 'unresolved-call'); }
        else {
          for (const callee of resolution.functions) {
            paths = paths.flatMap(caller => this.execute(callee, caller, [...stack, parsed.file.uri]));
            if (paths.length > (this.options.maxPaths ?? 256)) { paths = [clone(path)]; this.havoc(paths[0]!, ['score', 'storage', 'tag'], 'proof-path-budget'); paths[0]!.reasons.push('proof-path-budget'); break; }
          }
        }
        for (const caller of paths) {
          if (action.returning && caller.exit === 'failure') { exits.push(caller); }
          else if (node.next !== undefined) { delete caller.exit; pending.push({ id: node.next, path: caller, visited: new Set(visited) }); }
        }
      } else { if (action?.kind === 'restore-context') { path.dynamicContext = initial.dynamicContext; } else if (action) { this.action(action, path); } if (node.next !== undefined) { pending.push({ id: node.next, path, visited }); } }
    }
    return exits;
  }
}
