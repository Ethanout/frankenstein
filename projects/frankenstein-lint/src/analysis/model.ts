import type { ParsedFunction } from '../core/mcfunction.js';
import type { Finding, PackageConfig } from '../core/model.js';
import type { SourceRange } from '../model/source.js';

export const analysisRevision = 'owned-flow-1';
export interface EffectSite { uri: string; line: number; range: SourceRange }
export type StateLocation =
  | { kind: 'score'; holder: string; objective: string; context?: string }
  | { kind: 'storage'; id: string; path: string; frame?: string }
  | { kind: 'tag'; selector: string; name: string; context?: string; dimension?: string };
export type ValueSource = { location: StateLocation } | { constant: string } | { result: true };
export type FlowAction =
  | { kind: 'read'; location: StateLocation; conditional?: boolean; site: EffectSite }
  | { kind: 'write'; location: StateLocation; source?: ValueSource; mode: 'set' | 'modify' | 'remove';
      calculation?: { operator: string; operand: ValueSource };
      mutation?: 'merge' | 'append' | 'prepend' | 'insert'; mayFail?: boolean; site: EffectSite }
  | { kind: 'swap'; left: StateLocation; right: StateLocation; site: EffectSite }
  | { kind: 'call'; target: string; deferred: boolean; returning?: boolean; site: EffectSite }
  | { kind: 'resource-read'; type: string; target: string; site: EffectSite }
  | { kind: 'callbacks'; type: 'advancement'; target: string; site: EffectSite }
  | { kind: 'capture-result'; source?: ValueSource; site: EffectSite }
  | { kind: 'unknown'; reason: string; affects: ('score' | 'storage' | 'tag' | 'calls')[]; site: EffectSite }
  | { kind: 'context'; selector?: string; dimension?: string; executor?: boolean; fork: boolean; site: EffectSite }
  | { kind: 'restore-context'; site: EffectSite }
  | { kind: 'stack'; id: string; path: string; operation: 'push' | 'pop'; site: EffectSite };
export type FlowTest = { kind: 'score'; left: StateLocation; range?: string; operator?: string; right?: StateLocation; negate: boolean }
  | { kind: 'unknown' } | { kind: 'result' };
export interface FlowNode {
  id: number; site: EffectSite;
  action?: FlowAction;
  test?: FlowTest;
  next?: number; alternate?: number;
  exit?: 'normal' | 'return' | 'failure';
}
export interface FunctionFlow {
  uri: string; entry: number; nodes: FlowNode[];
  revision: string; dependencies: string[];
}
export interface AnalysisUnit { parsed: ParsedFunction; config: PackageConfig; flow: FunctionFlow }
export interface FunctionSummary {
  uri: string; reads: StateLocation[]; writes: StateLocation[]; calls: string[];
  unknown: boolean; recursive: boolean; component: number; inputs: StateLocation[]; limited?: boolean;
}
export interface FlowAnalysisResult {
  findings: Map<string, Finding[]>;
  summaries: Map<string, FunctionSummary>;
  programs: Map<string, FunctionFlow>;
  analyzedFunctions: number;
}

const reachableCache = new WeakMap<FunctionFlow, FlowNode[]>();
export function reachableNodes(flow: FunctionFlow): FlowNode[] {
  const cached = reachableCache.get(flow); if (cached) { return cached; }
  const visited = new Set<number>(); const pending = [flow.entry]; const result: FlowNode[] = [];
  for (let index = 0; index < pending.length; index++) {
    const id = pending[index]!; if (visited.has(id)) { continue; }
    visited.add(id); const node = flow.nodes[id]!; result.push(node);
    if (node.next !== undefined) { pending.push(node.next); }
    if (node.alternate !== undefined) { pending.push(node.alternate); }
  }
  reachableCache.set(flow, result); return result;
}
