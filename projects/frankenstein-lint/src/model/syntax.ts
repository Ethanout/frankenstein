import type { SourceRange } from './source.js';

export type ParseStatus = 'valid' | 'incomplete' | 'invalid' | 'dynamic' | 'unsupported' | 'limited';
export type TokenKind = 'keyword' | 'number' | 'string' | 'operator' | 'variable' | 'type' | 'property' | 'comment' | 'macro'
  | 'docTag' | 'docType' | 'docCall' | 'docName' | 'docResource' | 'docKeyword';
export interface SyntaxToken { range: SourceRange; kind: TokenKind }
export interface SyntaxNode {
  kind: 'literal' | 'argument' | 'missing' | 'error' | 'macro' | 'compound' | 'list' | 'property' | 'value';
  range: SourceRange;
  definitionId?: string;
  parser?: string;
  nbtType?: import('../parser/structures.js').NbtShape;
  resource?: { type: string; id: string; tag?: boolean };
  children?: SyntaxNode[];
}
export interface ExpectedArgument { definitionId: string; name: string; parser?: string; range: SourceRange; values: string[]; description: string }
export interface SyntaxDetails { status: ParseStatus; consumed: number; nodes: SyntaxNode[]; tokens: SyntaxToken[]; expected: ExpectedArgument[] }
export interface ParserCatalogs {
  structures?: import('../structure/bundle.js').StructureDescription;
  registries: Record<string, readonly string[]>;
  components: readonly string[];
  blocks?: Record<string, Record<string, readonly string[]>>;
  resources?: { formatVersion: 1; target: string; source: string; ids: Record<string, string[]>; tags: Record<string, Record<string, unknown>>; complete: boolean; limitations: string[] };
}
