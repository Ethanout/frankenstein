import type { CommandModel, CoverageGap } from './commands.js';
import type { MappingSegment, SourceDocument, SourceRange } from './source.js';

export type SemanticEvent =
  | { kind: 'score'; range: SourceRange; name: string; objective: string; read: boolean; write: boolean; definite: boolean; value?: string }
  | { kind: 'storage'; range: SourceRange; id: string; path?: string; precision: 'exact' | 'dynamic'; read: boolean; write: boolean; definite: boolean }
  | { kind: 'call'; range: SourceRange; target: string; timing: 'immediate' | 'deferred' }
  | { kind: 'return'; range: SourceRange; value: string }
  | { kind: 'unknown'; range: SourceRange; reason: string };
export interface ProgramIR { events: SemanticEvent[] }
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
