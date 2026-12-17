import { commandSpan, type ParsedFunction } from '../core/mcfunction.js';
import type { Finding, PackageConfig } from '../core/model.js';
import { messageFields, messageText } from '../model/text.js';
import { msg, type MessageKey } from '../model/messages.js';
import type { ProjectResourceGraph } from '../project/resourceGraph.js';
import { isPrivate, methodId } from '../project/resources.js';
import { FunctionCallGraph } from './callGraph.js';
import { functionFlow } from './flow.js';
import { displayLocation, isTemporary, preciseLocation } from './locations.js';
import type { AnalysisUnit, EffectSite, FlowAction, FlowAnalysisResult, FlowTest, FunctionFlow, StateLocation } from './model.js';
import { accessTag, methodOwner, tagExitIssues, type TagIssue } from './tags.js';
import { transferWrite } from './transfers.js';
import { bindLocation, cloneState, emptyState, forgetAffected, invalidateTemporary, joinStates, readValues, sameOrigin,
  sourceValues, stateIdentity, writeValues, type AbstractState, type ValueFact } from './state.js';

interface CachedResult { signature: string; findings: Map<string, Finding[]> }
const siteKey = (site: EffectSite) => JSON.stringify(site);

/** Retains syntax/CFG caches; dependent reports are invalidated when any reachable body changes. */
export class LifetimeAnalyzer {
  private readonly flows = new WeakMap<ParsedFunction, FunctionFlow>();
  private readonly cache = new Map<string, CachedResult>();
  private identities = new Map<string, string>();
  private environment?: string;
  private graph?: FunctionCallGraph;
  analyze(sources: { parsed: ParsedFunction; config: PackageConfig }[], graphFor: (uri: string) => ProjectResourceGraph,
    environment: string, checkpoint?: () => void): FlowAnalysisResult {
    const units = sources.map(source => {
      let flow = this.flows.get(source.parsed);
      if (!flow) { flow = functionFlow(source.parsed); this.flows.set(source.parsed, flow); }
      return { ...source, flow };
    });
    const byUri = new Map(units.map(unit => [unit.parsed.file.uri, unit]));
    const graph = new FunctionCallGraph(units, graphFor, checkpoint, this.environment === environment ? this.graph : undefined);
    this.graph = graph;
    const identities = new Map(units.map(unit => [unit.parsed.file.uri, JSON.stringify([unit.parsed.file.text,
      unit.parsed.grammarIdentity, unit.config.style, [...unit.config.tempTags], unit.flow.dependencies.map(target => {
        const resolved = graph.resolve(unit, target); return [target, resolved.complete, resolved.units.map(dependency => dependency.parsed.file.uri)];
      })])]));
    const dirty = new Set([...identities].filter(([uri, identity]) => this.environment !== environment || this.identities.get(uri) !== identity).map(([uri]) => uri));
    const changed = [...dirty];
    for (let index = 0; index < changed.length; index++) {
      for (const caller of graph.callers.get(changed[index]!) ?? []) { if (!dirty.has(caller)) { dirty.add(caller); changed.push(caller); } }
    }
    this.environment = environment;
    const findings = new Map<string, Finding[]>(); let analyzedFunctions = 0;
    for (const unit of units) {
      checkpoint?.(); const uri = unit.parsed.file.uri;
      const signature = identities.get(uri)!;
      let cached = this.cache.get(uri);
      if (cached?.signature !== signature || dirty.has(uri)) {
        const interpreter = new FlowInterpreter(graph, byUri, checkpoint);
        interpreter.run(unit, emptyState(), [], []);
        cached = { signature, findings: interpreter.findings }; this.cache.set(uri, cached); analyzedFunctions++;
      }
      for (const [target, issues] of cached.findings) { findings.set(target, [...findings.get(target) ?? [], ...issues]); }
    }
    this.identities = identities;
    for (const uri of this.cache.keys()) { if (!byUri.has(uri)) { this.cache.delete(uri); } }
    return { findings, summaries: graph.summaries, programs: new Map(units.map(unit => [unit.parsed.file.uri, unit.flow])), analyzedFunctions };
  }
}

class FlowInterpreter {
  readonly findings = new Map<string, Finding[]>();
  private visits = 0;
  private readonly emitted = new Map<string, Finding>();
  constructor(private readonly graph: FunctionCallGraph, private readonly units: Map<string, AnalysisUnit>, private readonly checkpoint?: () => void) {}

  run(unit: AnalysisUnit, initial: AbstractState, active: string[], trace: EffectSite[]): AbstractState {
    const uri = unit.parsed.file.uri; const entryContext = { executor: initial.executor, dimension: initial.dimension };
    const states = new Map<number, AbstractState>([[unit.flow.entry, cloneState(initial)]]); const pending = [unit.flow.entry];
    if (this.graph.summaries.get(uri)?.limited) { this.gap(unit, unit.flow.nodes[unit.flow.entry]!.site, 'flow.budget', trace, true); }
    let returned: AbstractState | undefined;
    for (let index = 0; index < pending.length; index++) {
      this.checkpoint?.(); const id = pending[index]!; const node = unit.flow.nodes[id]!; let state = cloneState(states.get(id)!);
      if (++this.visits > 50000 || active.length >= 64 || state.cells.size > 2048) {
        this.gap(unit, node.site, 'flow.budget', trace, true); forgetAffected(state, ['score', 'storage', 'tag']); return state;
      }
      if (node.exit) {
        state.returned = node.exit !== 'normal';
        if (node.exit === 'normal') { state.result = undefined; state.hasResult = false; }
        else if (state.hasResult === false || node.exit === 'failure') { state.result = [{ status: 'valid', origin: 'constant:0', constant: '0' }]; state.hasResult = true; }
        const caller = this.units.get(active.at(-1) ?? '');
        if ((!caller || methodOwner(caller) !== methodOwner(unit)) && unit.parsed.resource!.parts.length <= 2) {
          for (const issue of tagExitIssues(unit, state, node.site)) { this.tagIssue(unit, issue, trace); }
        }
        for (const [key, frames] of state.frames) {
          if (frames.length > (initial.frames.get(key)?.length ?? 0)) { this.issue(unit, 'LIFETIME_STACK', 'flow.stackLeak', {}, node.site, trace, 'information'); }
        }
        returned = returned ? joinStates(returned, state) : state; continue;
      }
      if (node.action) {
        if (node.action.kind === 'restore-context') { Object.assign(state, entryContext); state.result = undefined; state.hasResult = false; state.returned = false; }
        else { state = this.action(unit, node.action, state, [...active, uri], trace); }
      }
      const outcome = node.test ? evaluateTest(node.test, state) : true;
      const successors = outcome === undefined ? [node.next, node.alternate] : [outcome ? node.next : node.alternate];
      for (const next of new Set(successors)) {
        if (next === undefined) { continue; }
        const outgoing = cloneState(state);
        if (outcome === undefined && node.next !== node.alternate) {
          outgoing.guards ??= new Map(); outgoing.guards.set(JSON.stringify([uri, id, trace]), next === node.next);
        }
        const before = states.get(next); const joined = before ? joinStates(before, outgoing) : outgoing;
        if (!before || stateIdentity(before) !== stateIdentity(joined)) { states.set(next, joined); pending.push(next); }
      }
    }
    return returned ?? initial;
  }

  private action(unit: AnalysisUnit, action: FlowAction, state: AbstractState, active: string[], trace: EffectSite[]): AbstractState {
    const site = action.site;
    if (action.kind === 'capture-result') { state.result = sourceValues(state, action.source, site); state.hasResult = true; return state; }
    if (action.kind === 'context') {
      if (action.dimension) { state.dimension = action.dimension; }
      if (action.executor && action.selector !== '@s') { state.executor = action.selector ? `set:${action.selector}@${siteKey(site)}` : 'unknown'; }
      return state;
    }
    if (action.kind === 'resource-read') {
      const effects = this.graph.resourceReads(unit, action.type, action.target, site);
      for (const effect of effects) { if (effect.kind === 'read') { this.read(unit, bindLocation(effect.location, state), site, state, trace, effect.conditional); }
        else if (effect.kind === 'unknown') { this.gap(unit, site, effect.reason as MessageKey, trace); } }
      return state;
    }
    if (action.kind === 'callbacks') {
      const callbacks = this.graph.callbackTargets(unit, action.type, action.target);
      let executed = cloneState(state);
      executed.guards ??= new Map(); executed.guards.set('callback:' + siteKey(site), true);
      if (!callbacks.complete) {
        this.gap(unit, site, 'flow.callbackEffects', trace); forgetAffected(executed, ['score', 'storage', 'tag']);
      }
      for (const target of callbacks.targets) { executed = this.call(unit, { kind: 'call', target, deferred: false, site }, executed, active, trace); }
      return joinStates(state, executed);
    }
    if (action.kind === 'unknown') {
      this.gap(unit, site, action.reason as MessageKey, trace); forgetAffected(state, action.affects); return state;
    }
    if (action.kind === 'stack') {
      const key = action.id + '\0' + action.path; const frames = [...state.frames.get(key) ?? []];
      if (action.operation === 'push') { frames.push(siteKey(site) + ':' + active.length + ':' + frames.length); }
      else { frames.pop(); }
      state.frames.set(key, frames); return state;
    }
    if (action.kind === 'call') { return this.call(unit, action, state, active, trace); }
    if (action.kind === 'restore-context') { return state; }
    if (action.kind === 'swap') {
      const left = bindLocation(action.left, state); const right = bindLocation(action.right, state);
      const a = readValues(state, left); const b = readValues(state, right);
      this.read(unit, left, site, state, trace); this.read(unit, right, site, state, trace);
      writeValues(state, left, b); writeValues(state, right, a); return state;
    }
    const location = bindLocation(action.location, state);
    if (location.kind === 'tag') {
      for (const issue of accessTag(unit, state, location, action.kind === 'read' ? 'read' : action.mode === 'remove' ? 'remove' : 'set', site)) { this.tagIssue(unit, issue, trace); }
      return state;
    }
    const definiteScoreRemoval = action.kind === 'write' && action.mode === 'remove' && location.kind === 'score' && !location.holder.startsWith('@');
    if (!preciseLocation(location) && !definiteScoreRemoval) { this.gap(unit, site, 'flow.alias', trace); }
    if (action.kind === 'read') { this.read(unit, location, site, state, trace); return state; }
    const transferred = transferWrite(state, action, location);
    if (transferred.structural) { this.gap(unit, site, 'flow.storageMutation', trace); }
    return transferred.state;
  }

  private read(unit: AnalysisUnit, location: StateLocation, site: EffectSite, state: AbstractState, trace: EffectSite[], conditional = false): void {
    conditional ||= !!state.guards?.size;
    const values = readValues(state, location); const name = displayLocation(location);
    for (const value of values) {
      if (value.borrowed && value.status === 'valid' && isTemporary(location)) {
        const caller = this.units.get(value.borrowed.uri) ?? unit;
        const possible = conditional || !values.every(other => other.status === 'valid' && other.borrowed && siteKey(other.borrowed) === siteKey(value.borrowed!));
        this.issue(caller, location.kind === 'score' ? 'V4' : 'LIFETIME_INPUT', 'flow.tempInput', { name }, value.borrowed, [site, ...trace],
          location.kind !== 'score' ? 'information' : possible ? 'warning' : 'error', possible ? 'possible' : 'certain');
      }
      if (value.privateChange) { this.issue(unit, 'LIFETIME_PRIVATE', 'flow.privateChanged', { name }, site, [value.privateChange, ...trace], 'information'); }
    }
    if (isTemporary(location) && values.some(value => value.status === 'expired')) {
      const certain = !conditional && values.every(value => value.status === 'expired');
      this.issue(unit, 'V7', certain ? 'flow.tempRead' : 'flow.possibleRead', { name }, site,
        [...values.flatMap(value => value.cause ? [value.cause] : []), ...trace], certain ? 'error' : 'warning', certain ? 'certain' : 'possible');
    }
    if (values.some(value => value.status === 'removed')) { this.issue(unit, 'LIFETIME_REMOVED', 'flow.removedRead', { name }, site,
      values.flatMap(value => value.cause ? [value.cause] : []), 'information'); }
  }

  private call(unit: AnalysisUnit, action: Extract<FlowAction, { kind: 'call' }>, state: AbstractState, active: string[], trace: EffectSite[]): AbstractState {
    const resolution = this.graph.resolve(unit, action.target);
    if (action.deferred) {
      for (const target of resolution.units) {
        for (const location of this.graph.summaries.get(target.parsed.file.uri)?.inputs ?? []) {
          if (isTemporary(location) && readValues(state, location).some(value => value.status === 'valid')) {
            this.issue(unit, 'LIFETIME_TICK', 'flow.deferredRead', { name: displayLocation(location) }, action.site, trace, 'information');
          }
        }
      }
      if (!resolution.complete) { this.gap(unit, action.site, resolution.reason as MessageKey, trace); }
      return state;
    }
    if (!resolution.complete) {
      this.gap(unit, action.site, resolution.reason as MessageKey, trace);
      const before = cloneState(state); forgetAffected(state, ['score', 'storage', 'tag']);
      if (!virtualInternal(unit, action.target)) {
        for (const [key, cell] of before.cells) { if (isTemporary(cell.location)) { state.cells.set(key, cell); } }
        invalidateTemporary(state, action.site);
      } else {
        for (const [key, cell] of before.cells) { if (cell.location.kind === 'score' && cell.location.holder.startsWith('##')) { state.cells.set(key, cell); } }
        invalidateTemporary(state, action.site, true);
      }
      state.result = [{ status: 'unknown' }]; state.hasResult = undefined; state.returned = undefined; return state;
    }
    const results: { values: ValueFact[] | undefined; present: boolean | undefined }[] = [];
    let possibleReturn: AbstractState | undefined;
    for (const target of resolution.units) {
      const internal = safeInternal(unit, target); const before = cloneState(state);
      state.result = undefined; state.hasResult = false; state.returned = false;
      if (!internal) {
        for (const [key, cell] of state.cells) { if (isTemporary(cell.location)) { state.cells.set(key, { ...cell, values: cell.values.map(value => ({ ...value, borrowed: action.site })) }); } }
      }
      if (active.includes(target.parsed.file.uri)) {
        const summary = this.graph.summaries.get(target.parsed.file.uri)!;
        this.gap(unit, action.site, 'flow.recursion', trace);
        for (const location of summary.inputs) { this.read(unit, bindLocation(location, state), action.site, state, trace, true); }
        for (const location of summary.writes) { writeValues(state, bindLocation(location, state), [{ status: 'unknown' }]); }
        if (summary.unknown) { forgetAffected(state, ['score', 'storage', 'tag']); }
        state.result = [{ status: 'unknown' }]; state.hasResult = undefined; state.returned = undefined;
      } else { state = this.run(target, state, active, [...trace, action.site]); }
      state.executor = before.executor; state.dimension = before.dimension;
      if (!internal) { invalidateTemporary(state, action.site); }
      else {
        const privateCall = isPrivate(target.parsed.resource!.method) && methodId(unit.parsed.resource!) !== methodId(target.parsed.resource!);
        if (privateCall) {
          for (const cell of before.cells.values()) {
            if (!isTemporary(cell.location) || !cell.values.some(value => value.status === 'valid')) { continue; }
            const after = readValues(state, cell.location);
            if (!sameOrigin(cell.values, after) && !after.every(value => value.status === 'unknown')) {
              writeValues(state, cell.location, after.map(value => ({ ...value, privateChange: action.site })));
            }
          }
        }
        invalidateTemporary(state, action.site, true);
      }
      for (const [key, cell] of state.cells) { state.cells.set(key, { ...cell, values: cell.values.map(value =>
        value.borrowed && siteKey(value.borrowed) === siteKey(action.site) ? { ...value, borrowed: undefined } : value) }); }
      results.push({ values: state.result, present: state.hasResult });
      if (action.returning) {
        if (state.returned === true) { break; }
        if (state.returned === undefined) { possibleReturn = possibleReturn ? joinStates(possibleReturn, state) : cloneState(state); }
      }
    }
    if (possibleReturn) { state = joinStates(possibleReturn, state); this.gap(unit, action.site, 'flow.tagReturn', trace); }
    if (!action.returning && resolution.units.length > 1) {
      const summed = sumResults(results); state.result = summed.values; state.hasResult = summed.present;
    } else if (!resolution.units.length) { state.result = undefined; state.hasResult = false; }
    if (action.returning && state.hasResult === false) { state.result = [{ status: 'valid', origin: 'constant:0', constant: '0' }]; state.hasResult = true; }
    // A tag invocation is still an immediate invocation even when its member list is empty.
    invalidateTemporary(state, action.site, true);
    return state;
  }

  private gap(unit: AnalysisUnit, site: EffectSite, key: MessageKey, trace: EffectSite[], limited = false): void {
    const messageData = msg(key); const reason = messageText(messageData);
    this.issue(unit, 'MC_UNCHECKED', key, {}, site, trace, 'information', undefined,
      { code: limited || key === 'flow.budget' ? 'RESOURCE_LIMIT' : 'UNKNOWN_EFFECT', stage: 'effects', affects: ['score', 'storage', 'calls', 'resources'], reason, reasonData: messageData });
  }
  private tagIssue(unit: AnalysisUnit, issue: TagIssue, trace: EffectSite[]): void {
    this.issue(unit, issue.code, issue.key, { name: issue.name }, issue.site, [...issue.related, ...trace], 'information');
  }
  private issue(unit: AnalysisUnit, code: string, key: MessageKey, args: Record<string, string>, site: EffectSite,
    related: EffectSite[], severity: Finding['severity'], certainty?: Finding['certainty'], coverage?: Finding['coverage']): void {
    if (!unit.config.style && code !== 'MC_UNCHECKED') { return; }
    const source = this.units.get(site.uri)?.parsed ?? unit.parsed;
    const finding: Finding = { ...commandSpan(source, site.line, site.range.start, site.range.end), code, severity, certainty,
      ...messageFields(msg(key, args)), coverage,
      related: [...new Map(related.filter(item => this.units.has(item.uri)).map(item => [siteKey(item), item])).values()].slice(-24)
        .map(item => ({ uri: item.uri, span: commandSpan(this.units.get(item.uri)!.parsed, item.line, item.range.start, item.range.end), ...messageFields(msg('flow.trace')) })) };
    const identity = JSON.stringify([site, code, args.name ?? key]);
    const previous = this.emitted.get(identity); const issues = this.findings.get(site.uri) ?? [];
    if (previous) {
      if (previous.certainty !== 'certain' || certainty !== 'possible') { return; }
      issues.splice(issues.indexOf(previous), 1);
    }
    this.emitted.set(identity, finding); issues.push(finding); this.findings.set(site.uri, issues);
  }
}

function safeInternal(caller: AnalysisUnit, callee: AnalysisUnit): boolean {
  const a = caller.parsed.resource!; const b = callee.parsed.resource!;
  return a.packRoot === b.packRoot && a.namespace === b.namespace && ((b.parts.length > 2 && methodId(a) === methodId(b))
    || (a.className === b.className || a.className.startsWith(b.className + '.')) && isPrivate(b.method) && caller.parsed.file.uri !== callee.parsed.file.uri);
}
function virtualInternal(caller: AnalysisUnit, target: string): boolean {
  if (target.startsWith('#')) { return false; }
  const a = caller.parsed.resource!; const parts = target.split(':'); const path = parts[1]?.split('/') ?? [];
  return parts[0] === a.namespace && (path.length > 2 && `${parts[0]}:${path.slice(0, 2).join('/')}` === methodId(a)
    || path[0] === a.className && isPrivate(path[1] ?? ''));
}
function evaluateTest(test: FlowTest, state: AbstractState): boolean | undefined {
  if (test.kind === 'result') { return state.hasResult; }
  if (test.kind !== 'score') { return undefined; }
  const constant = (location: StateLocation) => {
    const values = readValues(state, bindLocation(location, state));
    const constants = new Set(values.filter(value => value.status === 'valid').map(value => value.constant));
    const value = [...constants][0]; return values.every(value => value.status === 'valid') && constants.size === 1 && value !== undefined && /^-?\d+$/.test(value) ? BigInt(value) : undefined;
  };
  const left = constant(test.left); if (left === undefined) { return undefined; }
  let outcome: boolean | undefined;
  if (test.range) {
    const [min, max] = test.range.includes('..') ? test.range.split('..') : [test.range, test.range];
    outcome = (!min || left >= BigInt(min)) && (!max || left <= BigInt(max));
  } else if (test.right) {
    const right = constant(test.right); if (right === undefined) { return undefined; }
    outcome = test.operator === '<' ? left < right : test.operator === '<=' ? left <= right : test.operator === '=' ? left === right
      : test.operator === '>=' ? left >= right : test.operator === '>' ? left > right : undefined;
  }
  return outcome === undefined ? undefined : test.negate ? !outcome : outcome;
}

function sumResults(results: { values: ValueFact[] | undefined; present: boolean | undefined }[]): { values: ValueFact[] | undefined; present: boolean | undefined } {
  const contributors = results.filter(result => result.present !== false);
  if (!contributors.length) { return { values: undefined, present: false }; }
  const present = contributors.some(result => result.present === true) ? true : undefined;
  if (contributors.every(result => result.present === true && result.values?.length === 1 && result.values[0]!.status === 'valid'
    && /^-?\d+$/.test(result.values[0]!.constant ?? ''))) {
    const constant = String(BigInt.asIntN(32, contributors.reduce((sum, result) => sum + BigInt(result.values![0]!.constant!), 0n)));
    return { present, values: [{ status: 'valid', constant, origin: 'constant:' + constant }] };
  }
  return { present, values: [{ status: 'unknown' }, ...contributors.flatMap(result => result.values?.filter(value => value.status === 'expired') ?? [])] };
}
