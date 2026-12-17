import type { ParsedFunction } from '../core/mcfunction.js';
import type { CommandCapture } from '../model/commands.js';
import { selectorReads, scoreLocation, storageLocation, terminalEffects } from './effects.js';
import { analysisRevision, type EffectSite, type FlowAction, type FlowNode, type FlowTest, type FunctionFlow, type StateLocation, type ValueSource } from './model.js';

interface Store { location: StateLocation; site: EffectSite; success: boolean; exact: boolean }

/** A function CFG follows command redirects and named captures, never physical-line token guesses. */
export function functionFlow(parsed: ParsedFunction): FunctionFlow {
  const nodes: FlowNode[] = [];
  const site: EffectSite = { uri: parsed.file.uri, line: 0, range: { start: 0, end: 0 } };
  const node = (properties: Omit<FlowNode, 'id'>): number => { const id = nodes.length; nodes.push({ id, ...properties }); return id; };
  const normalExit = node({ site, exit: 'normal' });
  const actions = (values: FlowAction[], next: number): number => {
    for (const action of [...values].reverse()) { next = node({ action, site: action.site, next }); }
    return next;
  };
  const stores = (values: Store[], next: number, result?: ValueSource, failed = false): number => actions(values.map(store => ({
    kind: 'write', location: store.location, mode: 'set', source: failed ? { constant: '0' }
      : store.success ? undefined : store.exact ? result : undefined, site: store.site,
  })), next);
  const complete = (values: Store[], next: number, at: EffectSite, result?: ValueSource, failed = false, capture = false) => {
    if (!values.length && !capture) { return next; }
    const after = stores(values, next, { result: true }, failed);
    return actions([{ kind: 'capture-result', source: failed ? { constant: '0' } : result, site: at }], after);
  };

  const compile = (captures: CommandCapture[], at: EffectSite, next: number, skip: number, callbacks: Store[] = [], returning = false): number => {
    if (!captures.length) { return stores(callbacks, next); }
    const root = captures[0]!;
    if (root.name === 'return') {
      const argument = captures[1];
      const exit = node({ site: { ...at, range: argument?.range ?? root.range }, exit: argument?.name === 'fail' ? 'failure' : 'return' });
      // Reaching return run discards the function frame before the nested chain is evaluated.
      if (argument?.name === 'run') { return compile(captures.slice(2), at, exit, exit, callbacks, true); }
      return complete(callbacks, exit, at, argument?.name === 'value' ? { constant: argument.text } : undefined, argument?.name === 'fail', true);
    }
    if (root.name !== 'execute') {
      const componentNodes = parsed.commands.get(at.line)?.syntax?.nodes.filter(node => node.parser === 'minecraft:component') ?? [];
      const effect = terminalEffects(captures, at, parsed.grammarVersion, captures.filter(capture => componentNodes.some(node => node.definitionId === capture.definitionId && node.range.start === capture.range.start)), parsed.effectDescription);
      const functionCall = root.name === 'function';
      const completion = complete(callbacks, next, at, effect.result, false, returning);
      const after = functionCall && !returning && callbacks.length ? node({ site: at, test: { kind: 'result' }, next: completion, alternate: next }) : completion;
      return actions(effect.actions.map(action => action.kind === 'call' && functionCall ? { ...action, returning } : action), after);
    }
    const parts: CommandCapture[][] = [];
    let terminal: CommandCapture[] = [];
    for (let index = 1; index < captures.length; index++) {
      const capture = captures[index]!;
      if (capture.path.length === 1) { terminal = captures.slice(index); break; }
      if (capture.path.length === 2) { parts.push([capture]); }
      else { parts.at(-1)?.push(capture); }
    }
    const compileParts = (index: number, registered: Store[]): number => {
      const part = parts[index];
      if (!part || part[0]!.name === 'run') { return compile(terminal, at, next, skip, registered, returning); }
      const first = part[0]!; const partSite = { ...at, range: first.range };
      const name = first.name;
      if (name === 'store') {
        const location = scoreLocation(part) ?? storageLocation(part);
        const scale = part.find(capture => capture.name === 'scale')?.text;
        return location ? compileParts(index + 1, [...registered, { location, site: partSite,
          success: part.some(capture => capture.name === 'success'), exact: scale === undefined || scale === '1' }])
          : actions([{ kind: 'unknown', reason: 'flow.entityStore', affects: ['tag'], site: partSite }], compileParts(index + 1, registered));
      }
      const after = compileParts(index + 1, registered);
      const alternate = stores(registered, skip, undefined, true);
      if (name === 'if' || name === 'unless') {
        const conditional = part[1]?.name;
        const guardActions: FlowAction[] = selectorReads(part, at);
        let test: FlowTest = { kind: 'unknown' };
        if (conditional === 'score') {
          const left = scoreLocation(part);
          const source = part.find(capture => capture.name === 'source');
          const objective = part.find(capture => capture.name === 'sourceObjective');
          const right: StateLocation | undefined = source && objective ? { kind: 'score', holder: source.text, objective: objective.text } : undefined;
          if (left) { guardActions.push({ kind: 'read', location: left, site: partSite }); }
          if (right) { guardActions.push({ kind: 'read', location: right, site: partSite }); }
          if (left) { test = { kind: 'score', left, right, range: part.find(capture => capture.name === 'range')?.text,
            operator: part.find(capture => ['<', '<=', '=', '>=', '>'].includes(capture.name))?.name, negate: name === 'unless' }; }
        } else if (conditional === 'data') {
          const source = storageLocation(part, true);
          if (source) { guardActions.push({ kind: 'read', location: source, site: partSite }); }
        } else if (conditional === 'function') {
          const target = part.find(capture => capture.name === 'name');
          if (target) { guardActions.push({ kind: 'call', target: target.text, deferred: false, site: { ...at, range: target.range } }); }
        } else if (conditional === 'predicate') {
          const predicate = part.find(capture => capture.name === 'predicate');
          if (predicate) { guardActions.push({ kind: 'resource-read', type: 'predicate', target: predicate.text, site: { ...at, range: predicate.range } }); }
        }
        return actions(guardActions, node({ test, site: partSite, next: after, alternate }));
      }
      const selector = part.find(capture => ['targets', 'target', 'entities'].includes(capture.name))?.text;
      const context = ['as', 'on', 'summon'].includes(name);
      const canSkip = context || ['at', 'positioned', 'rotated', 'facing', 'in'].includes(name);
      let start = after;
      if (context || name === 'in' || name === 'at') { start = actions([{ kind: 'context', selector: name === 'as' ? selector : undefined,
        executor: context, dimension: name === 'in' ? part.find(capture => capture.name === 'dimension')?.text : name === 'at' ? 'unknown' : undefined,
        fork: selector !== '@s', site: partSite }], after); }
      if (canSkip) { start = node({ test: { kind: 'unknown' }, site: partSite, next: start, alternate }); }
      return actions(selectorReads(part, at), start);
    };
    return compileParts(0, callbacks);
  };
  let entry = normalExit;
  for (const [line, facts] of [...parsed.facts].reverse()) {
    const fragment = parsed.fragments.get(line)!;
    const at = { uri: parsed.file.uri, line, range: { start: 0, end: fragment.text.length } };
    const command = parsed.commands.get(line);
    const next = entry;
    if (!command?.complete || command.captures.length > 1024 || facts.events.some(event => event.kind === 'unknown') && !command.captures.length) {
      entry = actions([{ kind: 'unknown', reason: command && command.captures.length > 1024 ? 'flow.budget' : 'flow.incompleteCommand', affects: ['score', 'storage', 'tag', 'calls'], site: at }], next);
    } else { entry = compile(command.captures, at, next, next); }
    entry = actions([{ kind: 'restore-context', site: at }], entry);
  }
  return { uri: parsed.file.uri, entry, nodes, revision: analysisRevision,
    dependencies: [...new Set(nodes.flatMap(node => node.action?.kind === 'call' ? [node.action.target] : []))] };
}
