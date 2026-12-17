import type { SourceLocation, SourceRange } from './source.js';
import type { QueryIdentity } from './editor.js';
import type { MessageDescriptor } from './messages.js';

export interface ExpressionResult {
  range: SourceRange; tag?: string; text: string;
  syntax: 'valid' | 'invalid' | 'unrecognized' | 'limited'; validity: 'valid' | 'invalid' | 'unknown';
  condition: 'true' | 'false' | 'unknown' | 'declaration' | 'error' | 'prose'; type?: string; value?: string | boolean;
  reasons: MessageDescriptor[];
}
export type ProofStatus = 'proved' | 'counterexample' | 'unknown' | 'inconsistent' | 'unreachable' | 'invalid';
export interface ProofObligation {
  range: SourceRange; tag: string; text: string; status: ProofStatus; reason?: string;
  counterexample?: { inputs: { name: string; type: string; value: string; location?: SourceLocation }[]; path: SourceLocation[] };
}
export interface ContractProof extends QueryIdentity {
  status: ProofStatus; obligations: ProofObligation[]; assumptions: string[]; reasons: string[];
  engine: string; elapsedMs: number; paths: number;
}
export interface ProofOptions { timeoutMs?: number; maxPaths?: number; maxSteps?: number }
export interface ProofQuery {
  kind: 'proof'; id: number; sessionId: string; uri: string; version: number; contextRevision: number;
  cancellation?: SharedArrayBuffer; options?: ProofOptions;
}
export type ProofResponse = { kind: 'proof'; id: number; result?: ContractProof; stale?: boolean; error?: string };
