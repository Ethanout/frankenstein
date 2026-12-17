import { qualifiedId, type ProjectResourceGraph } from '../project/resourceGraph.js';
import { dataValue } from '../structure/document.js';
import { parseSnbtDocument } from '../structure/snbt.js';
import type { EffectSite, FlowAction } from './model.js';

/** Reads never become function calls. Missing schemas do not erase the caller's values. */
export function resourceReads(graph: ProjectResourceGraph, caller: string, type: string, target: string, site: EffectSite): FlowAction[] {
  const actions: FlowAction[] = []; const active = new Set<string>(); let visits = 0;
  const gap = (limited = false) => actions.push({ kind: 'unknown', reason: limited ? 'flow.budget' : 'flow.resourceReads', affects: [], site });
  const visitResource = (kind: string, id: string, conditional = false): void => {
    const key = kind + ':' + qualifiedId(id);
    if (++visits > 1024) { gap(true); return; }
    if (active.has(key)) { gap(); return; }
    const definitions = graph.definitions(kind, id, caller);
    if (definitions.length !== 1) { gap(); return; }
    const entry = graph.entry(definitions[0]!.uri);
    if (!entry?.data?.complete) { gap(); return; }
    active.add(key); visit(dataValue(entry.data.root), kind, 0, conditional); active.delete(key);
  };
  const visit = (input: unknown, kind: string, depth = 0, conditional = false): void => {
    if (++visits > 1024 || depth > 64) { gap(true); return; }
    if (typeof input === 'number' || typeof input === 'bigint') { return; }
    if (typeof input === 'string') { visitResource(kind, input, conditional); return; }
    if (Array.isArray(input)) { input.forEach((value, index) => visit(value, kind, depth + 1, conditional || kind === 'predicate' && index > 0)); return; }
    if (!input || typeof input !== 'object') { gap(); return; }
    const value = input as Record<string, unknown>;
    const tag = typeof (value.type ?? value.condition) === 'string' ? qualifiedId(String(value.type ?? value.condition)) : '';
    if (tag === 'minecraft:constant') { return; }
    if (tag === 'minecraft:storage' && typeof value.storage === 'string' && typeof value.path === 'string') {
      actions.push({ kind: 'read', location: { kind: 'storage', id: qualifiedId(value.storage), path: value.path }, conditional, site });
      if (value.fallback !== undefined) { visit(value.fallback, kind, depth + 1, true); } return;
    }
    if (tag === 'minecraft:score' && typeof value.score === 'string') {
      const selector = value.target && typeof value.target === 'object' ? value.target as Record<string, unknown> : undefined;
      const name = selector?.type === 'minecraft:fixed' || selector?.type === 'fixed' ? selector.name : undefined;
      if (typeof name === 'string') { actions.push({ kind: 'read', location: { kind: 'score', holder: name, objective: value.score }, conditional, site }); }
      else { gap(); }
      if (value.fallback !== undefined) { visit(value.fallback, kind, depth + 1, true); } return;
    }
    if (tag === 'minecraft:reference') {
      const name = value.name;
      if (typeof name === 'string') { visitResource(kind, name, conditional); } else { gap(); } return;
    }
    if (tag === 'minecraft:inverted') { visit(value.term, 'predicate', depth + 1, conditional); return; }
    if (tag === 'minecraft:all_of' || tag === 'minecraft:any_of') { visit(value.terms, 'predicate', depth + 1, conditional); return; }
    if (tag === 'minecraft:value_check') { visit(value.value, kind, depth + 1, conditional); if (value.range && typeof value.range === 'object') { for (const bound of Object.values(value.range)) { visit(bound, kind, depth + 1, true); } } return; }
    // These providers are side-effect-free compositions. Only their provider-valued fields are visited.
    const composition = new Set(['abs', 'avg', 'binomial', 'sub', 'from_float', 'from_int', 'max', 'min', 'floor_mod', 'floor_div', 'mod', 'div', 'negate', 'pow', 'mul', 'add', 'uniform', 'ceil', 'cos', 'floor', 'length', 'round', 'sin', 'sqrt', 'truncate']);
    if (composition.has(tag.replace(/^minecraft:/, ''))) {
      const childKind = tag === 'minecraft:from_int' ? 'context_int_provider' : tag === 'minecraft:from_float' ? 'context_float_provider' : kind;
      for (const [key, child] of Object.entries(value)) { if (key !== 'type') { visit(child, childKind, depth + 1, conditional); } }
      return;
    }
    // World conditions and custom codecs remain explicit read-coverage boundaries.
    gap();
  };
  if (/^[{["']/.test(target)) {
    const document = graph.grammar ? parseSnbtDocument(target, graph.grammar.version) : undefined;
    if (document?.complete) { visit(dataValue(document.root), type); } else { gap(); }
  } else if (/^-?\d+(?:\.\d+)?[fFdD]?$/.test(target)) { /* Literal number provider. */ }
  else { visitResource(type, target); }
  return actions;
}
