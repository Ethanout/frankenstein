import type { SyntaxToken } from './syntax.js';
import type { SourceRange } from './source.js';
import type { FileInput, EditorSettings } from './project.js';
export interface Completion { label: string; text: string; range: SourceRange; detail: string; source: 'syntax' | 'registry' | 'schema' | 'project' }

export interface QueryIdentity { uri: string; version: number; contextRevision: number; dataIdentity?: string; sessionId?: string }
export interface CompletionResult extends QueryIdentity { items: Completion[]; complete: boolean; reason?: string }
export interface SemanticResult extends QueryIdentity { tokens: SyntaxToken[] }
export interface HoverResult extends QueryIdentity { entries: { range: SourceRange; text: string }[] }
export interface Signature { label: string; documentation: string; parameters: { label: [number, number]; documentation: string }[]; activeParameter?: number }
export interface SignatureResult extends QueryIdentity { signatures: Signature[]; complete: boolean; reason?: string }
export interface CapabilityResult extends QueryIdentity { target?: string; state: 'pending' | 'disabled' | 'checked'; next?: string; stages: { stage: import('./commands.js').CoverageGap['stage']; complete: boolean; gaps: { code: string; reason: string; next: string }[] }[] }
export interface LocationResult extends QueryIdentity { locations: import('./source.js').SourceLocation[]; complete: boolean; reason?: string }
export type RenameResult = QueryIdentity & import('./resources.js').ResourceRename;
export type EditorResult = CompletionResult | SemanticResult | HoverResult | LocationResult | RenameResult | SignatureResult | CapabilityResult;
export interface EditorRequest {
  kind: 'completion' | 'tokens' | 'hover' | 'signature' | 'capabilities' | 'definition' | 'references' | 'rename'; id: number; sessionId: string;
  uri: string; version: number; contextRevision: number; offset?: number;
  cancellation?: SharedArrayBuffer;
  newName?: string;
}
export interface ServiceUpdate {
  kind: 'update'; id: number; sessionId: string; contextRevision: number;
  files: FileInput[]; deleted: string[]; settings?: Record<string, EditorSettings>;
  generated?: import('./project.js').GeneratedSnapshot;
  reset?: boolean;
}
export type EditorResponse = { kind: 'query'; id: number; result?: EditorResult; stale?: boolean; error?: string; errorData?: import('./messages.js').MessageDescriptor }
  | { kind: 'update'; id: number; error?: string; errorData?: import('./messages.js').MessageDescriptor };
