import type { CommandModel, CoverageGap } from './commands.js';
import type { MappingSegment, SourceDocument, SourceRange, SourceLocation } from './source.js';
import type { FlowAction, FlowNode, FunctionSummary } from '../analysis/model.js';

export type SemanticEvent =
  | { kind: 'score'; range: SourceRange; name: string; objective: string; read: boolean; write: boolean; definite: boolean; value?: string }
  | { kind: 'storage'; range: SourceRange; id: string; path?: string; precision: 'exact' | 'dynamic'; read: boolean; write: boolean; definite: boolean }
  | { kind: 'call'; range: SourceRange; target: string; timing: 'immediate' | 'deferred' }
  | { kind: 'return'; range: SourceRange; value: string }
  | { kind: 'unknown'; range: SourceRange; reason: string };
type LocatedAction<T = FlowAction> = T extends FlowAction ? Omit<T, 'site'> & { locations: SourceLocation[] } : never;
export interface ProgramFlow {
  entry: number; revision: string; dependencies: string[];
  nodes: (Omit<FlowNode, 'site' | 'action'> & { locations: SourceLocation[]; action?: LocatedAction })[];
}
export interface ProgramIR { events: SemanticEvent[]; flow?: ProgramFlow; summary?: FunctionSummary }
export interface DocumentFragment {
  range: SourceRange;
  text: string;
  map: readonly MappingSegment[];
  command?: CommandModel;
}
export interface DocumentModel {
  source: SourceDocument;
  fragments: DocumentFragment[];
  tags: { name: string; range: SourceRange }[];
  references: { type: string; target: string; range: SourceRange }[];
  coverage: CoverageGap[];
  program: ProgramIR;
}
