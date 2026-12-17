import type { SourceLocation, SourceRange } from '../model/source.js';
import type { ProofOptions, ProofStatus } from '../model/contracts.js';

export type Sort = 'Bool' | 'Int' | 'Real' | 'BV32';
export interface Term { text: string; sort: Sort; constant?: boolean; literal?: boolean; reasons: string[]; requirements?: string[] }
export interface ProofVariable { id: string; sort: Sort; name: string; location?: SourceLocation }
export interface SolverCase { condition: string; assertion: string; domain?: string; path: SourceLocation[]; reasons: string[] }
export interface SolverGoal { range: SourceRange; tag: string; text: string; cases: SolverCase[]; reason?: string; invalid?: boolean }
export interface ProofProblem { variables: ProofVariable[]; assumptions: string[]; assumptionReasons: string[]; goals: SolverGoal[]; paths: number; reasons: string[] }
export interface SolverAnswer {
  status: ProofStatus; goals: { status: ProofStatus; reason?: string; inputs?: { id: string; value: string }[]; path?: SourceLocation[] }[];
  reason?: string; elapsedMs: number; engine: string;
}
export interface ProofBackend { solve(problem: ProofProblem, options?: ProofOptions, signal?: AbortSignal): Promise<SolverAnswer>; dispose?(): void }
export const conjunction = (items: string[]) => items.length ? items.length === 1 ? items[0]! : `(and ${items.join(' ')})` : 'true';
export const sortText = (sort: Sort) => sort === 'BV32' ? '(_ BitVec 32)' : sort;
