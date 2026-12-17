import type { ProjectResourceGraph } from '../project/resourceGraph.js';
import { qualifiedId } from '../project/resourceGraph.js';
import { coversLocation, locationKey, mayOverlap, preciseLocation } from './locations.js';
import { resourceReads } from './resourceReads.js';
import { property } from '../structure/document.js';
import type { AnalysisUnit, EffectSite, FlowAction, FunctionSummary, StateLocation } from './model.js';
import { reachableNodes } from './model.js';

export interface CallResolution { units: AnalysisUnit[]; complete: boolean; reason?: string }
export class FunctionCallGraph {
  readonly summaries = new Map<string, FunctionSummary>();
  readonly callers = new Map<string, Set<string>>();
  private readonly units: Map<string, AnalysisUnit>;
  private readonly resolutions = new Map<string, CallResolution>();
  private readonly edges = new Map<string, Set<string>>();
  constructor(units: AnalysisUnit[], private readonly graphFor: (uri: string) => ProjectResourceGraph, checkpoint?: () => void, previous?: FunctionCallGraph) {
    this.units = new Map(units.map(unit => [unit.parsed.file.uri, unit]));
    const edges = this.edges;
    for (const unit of units) {
      checkpoint?.();
      const targets = new Set<string>();
      for (const node of reachableNodes(unit.flow)) {
        const action = node.action;
        if (action?.kind !== 'call' && action?.kind !== 'callbacks') { continue; }
        const called = action.kind === 'call' ? this.resolve(unit, action.target).units
          : this.callbackTargets(unit, action.type, action.target).targets.flatMap(target => this.resolve(unit, target).units);
        for (const target of called) {
          const uri = target.parsed.file.uri;
          const callers = this.callers.get(uri) ?? new Set<string>(); callers.add(unit.parsed.file.uri); this.callers.set(uri, callers);
          if (action.kind === 'callbacks' || !action.deferred) { targets.add(uri); }
        }
      }
      edges.set(unit.parsed.file.uri, targets);
    }
    const components = stronglyConnected(edges);
    const dirty = new Set(units.filter(unit => {
      const uri = unit.parsed.file.uri; const old = previous?.units.get(uri);
      return old?.flow !== unit.flow || JSON.stringify([...(previous?.edges.get(uri) ?? [])].sort()) !== JSON.stringify([...edges.get(uri)!].sort());
    }).map(unit => unit.parsed.file.uri));
    const changed = [...dirty, ...[...previous?.units.keys() ?? []].filter(uri => !this.units.has(uri))];
    for (let index = 0; index < changed.length; index++) {
      for (const caller of new Set([...(this.callers.get(changed[index]!) ?? []), ...(previous?.callers.get(changed[index]!) ?? [])])) {
        if (!dirty.has(caller)) { dirty.add(caller); changed.push(caller); }
      }
    }
    for (const [component, members] of components.entries()) {
      for (const uri of members) {
        const unit = this.units.get(uri)!;
        const reusable = previous?.summaries.get(uri);
        if (reusable && !dirty.has(uri)) {
          this.summaries.set(uri, { ...reusable, component, recursive: members.length > 1 || !!edges.get(uri)?.has(uri) }); continue;
        }
        const reads: StateLocation[] = []; const writes: StateLocation[] = []; const calls: string[] = []; let unknown = false;
        for (const node of reachableNodes(unit.flow)) {
          const action = node.action;
          if (action?.kind === 'read') { reads.push(action.location); }
          if (action?.kind === 'write') { writes.push(action.location); }
          if (action?.kind === 'swap') { reads.push(action.left, action.right); writes.push(action.left, action.right); }
          if (action?.kind === 'unknown' && action.affects.length) { unknown = true; }
          if (action?.kind === 'resource-read') {
            for (const effect of this.resourceReads(unit, action.type, action.target, action.site)) {
              if (effect.kind === 'read') { reads.push(effect.location); }
            }
          }
          if (action?.kind === 'callbacks') {
            const resolution = this.callbackTargets(unit, action.type, action.target); calls.push(...resolution.targets); unknown ||= !resolution.complete;
          }
          if (action?.kind === 'call' && !action.deferred) {
            calls.push(action.target); if (!this.resolve(unit, action.target).complete) { unknown = true; }
          }
        }
        this.summaries.set(uri, { uri, reads: unique(reads), writes: unique(writes), calls, unknown, inputs: [],
          recursive: members.length > 1 || !!edges.get(uri)?.has(uri), component });
      }
    }
    // Finite may-effect sets converge across recursive components without traversing call stacks.
    const pending = [...this.summaries.keys()].filter(uri => dirty.has(uri)); const queued = new Set(pending); let visits = 0;
    for (let index = 0; index < pending.length; index++) {
      checkpoint?.(); const uri = pending[index]!; queued.delete(uri);
      const summary = this.summaries.get(uri)!;
      const previous = signature(summary);
      for (const target of edges.get(uri) ?? []) {
        const dependency = this.summaries.get(target)!;
        summary.reads = unique([...summary.reads, ...dependency.reads]);
        summary.writes = unique([...summary.writes, ...dependency.writes]); summary.unknown ||= dependency.unknown; summary.limited ||= dependency.limited;
      }
      summary.inputs = functionInputs(this.units.get(uri)!, this);
      if (++visits > 100000 || summary.reads.length + summary.writes.length > 10000) {
        for (const value of this.summaries.values()) { value.unknown = true; value.limited = true; } break;
      }
      if (signature(summary) === previous) { continue; }
      for (const caller of this.callers.get(uri) ?? []) { if (!queued.has(caller)) { pending.push(caller); queued.add(caller); } }
    }
  }
  resourceReads(caller: AnalysisUnit, type: string, target: string, site: EffectSite): FlowAction[] {
    return resourceReads(this.graphFor(caller.parsed.file.uri), caller.parsed.file.uri, type, target, site);
  }
  callbackTargets(caller: AnalysisUnit, type: string, target: string): { targets: string[]; complete: boolean } {
    const graph = this.graphFor(caller.parsed.file.uri); const definitions = graph.definitions(type, target, caller.parsed.file.uri);
    if (definitions.length !== 1) { return { targets: [], complete: false }; }
    const data = graph.entry(definitions[0]!.uri)?.data;
    if (!data?.complete) { return { targets: [], complete: false }; }
    const reward = property(data.root, 'rewards'); const callback = reward && property(reward, 'function');
    return { targets: callback?.kind === 'string' ? [String(callback.value)] : [], complete: !callback || callback.kind === 'string' };
  }
  resolve(caller: AnalysisUnit, target: string): CallResolution {
    const key = JSON.stringify([caller.parsed.file.uri, target]); const cached = this.resolutions.get(key);
    if (cached) { return cached; }
    let result: CallResolution;
    if (target.includes('$(')) { result = { units: [], complete: false, reason: 'flow.dynamicCall' }; }
    else {
      const graph = this.graphFor(caller.parsed.file.uri);
      const tag = target.startsWith('#'); const id = qualifiedId(target.replace(/^#/, ''));
      const expansion = tag ? graph.expandTag('function', id, caller.parsed.file.uri) : undefined;
      let complete = expansion?.complete ?? true;
      const resolved: AnalysisUnit[] = [];
      for (const member of expansion?.ids ?? [id]) {
        const definitions = graph.definitions('function', member, caller.parsed.file.uri);
        if (definitions.length !== 1) { complete = false; continue; }
        const unit = this.units.get(definitions[0]!.uri);
        if (unit) { resolved.push(unit); } else { complete = false; }
      }
      result = { units: resolved, complete, reason: complete ? undefined : expansion?.cycles.length ? 'flow.tagCycle' : 'flow.missingCall' };
    }
    this.resolutions.set(key, result); return result;
  }
}

function unique(values: StateLocation[]): StateLocation[] { return [...new Map(values.map(value => [locationKey(value), value])).values()]; }
function signature(summary: FunctionSummary): string { return JSON.stringify([summary.unknown, summary.limited, summary.reads.map(locationKey).sort(), summary.writes.map(locationKey).sort(), summary.inputs.map(locationKey).sort()]); }

function functionInputs(unit: AnalysisUnit, graph: FunctionCallGraph): StateLocation[] {
  const states = new Map<number, Map<string, StateLocation>>([[unit.flow.entry, new Map()]]);
  const pending = [unit.flow.entry]; const inputs: StateLocation[] = [];
  for (let index = 0; index < pending.length; index++) {
    if (index >= 50000) {
      const summary = graph.summaries.get(unit.parsed.file.uri)!; summary.unknown = true; summary.limited = true;
      return unique([...inputs, ...summary.reads]);
    }
    const id = pending[index]!; const node = unit.flow.nodes[id]!; const defined = new Map(states.get(id)); const action = node.action;
    const read = (location: StateLocation) => { if (![...defined.values()].some(value => coversLocation(value, location))) { inputs.push(location); } };
    if (action?.kind === 'read') { read(action.location); }
    if (action?.kind === 'swap') { read(action.left); read(action.right); }
    if (action?.kind === 'write') {
      if (action.mode === 'set' && !action.mayFail && !action.mutation && preciseLocation(action.location)) { defined.set(locationKey(action.location), action.location); }
      else if (action.mode === 'remove' || action.mutation) { for (const [key, location] of defined) { if (mayOverlap(location, action.location)) { defined.delete(key); } } }
    }
    if (action?.kind === 'unknown') { for (const [key, location] of defined) { if (action.affects.includes(location.kind)) { defined.delete(key); } } }
    if (action?.kind === 'call' && !action.deferred) { for (const target of graph.resolve(unit, action.target).units) { for (const location of graph.summaries.get(target.parsed.file.uri)?.inputs ?? []) { read(location); } } }
    if (action?.kind === 'callbacks') { for (const id of graph.callbackTargets(unit, action.type, action.target).targets) { for (const target of graph.resolve(unit, id).units) { for (const location of graph.summaries.get(target.parsed.file.uri)?.inputs ?? []) { read(location); } } } }
    if (action?.kind === 'resource-read') { for (const effect of graph.resourceReads(unit, action.type, action.target, action.site)) { if (effect.kind === 'read') { read(effect.location); } } }
    for (const next of new Set([node.next, node.alternate])) {
      if (next === undefined) { continue; }
      const before = states.get(next); const joined = before ? new Map([...before].filter(([key]) => defined.has(key))) : defined;
      if (!before || before.size !== joined.size) { states.set(next, joined); pending.push(next); }
    }
  }
  return unique(inputs);
}

/** Iterative Kosaraju avoids a JS recursion limit on long call chains. */
function stronglyConnected(edges: Map<string, Set<string>>): string[][] {
  const visited = new Set<string>(); const order: string[] = [];
  for (const start of edges.keys()) {
    if (visited.has(start)) { continue; }
    const pending: { uri: string; exit: boolean }[] = [{ uri: start, exit: false }];
    while (pending.length) {
      const frame = pending.pop()!;
      if (frame.exit) { order.push(frame.uri); continue; }
      if (visited.has(frame.uri)) { continue; }
      visited.add(frame.uri); pending.push({ ...frame, exit: true });
      for (const target of edges.get(frame.uri) ?? []) { if (!visited.has(target)) { pending.push({ uri: target, exit: false }); } }
    }
  }
  const reverse = new Map<string, Set<string>>();
  for (const [source, targets] of edges) { for (const target of targets) { const sources = reverse.get(target) ?? new Set<string>(); sources.add(source); reverse.set(target, sources); } }
  const assigned = new Set<string>(); const components: string[][] = [];
  for (const start of order.reverse()) {
    if (assigned.has(start)) { continue; }
    const members: string[] = []; const pending = [start];
    while (pending.length) {
      const uri = pending.pop()!; if (assigned.has(uri)) { continue; }
      assigned.add(uri); members.push(uri); pending.push(...reverse.get(uri) ?? []);
    }
    components.push(members);
  }
  return components;
}
