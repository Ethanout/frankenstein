import type { SourceRange } from './source.js';
import type { ParserCatalogs, SyntaxDetails } from './syntax.js';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export interface CommandTreeNode {
  type: 'root' | 'literal' | 'argument';
  executable?: boolean;
  parser?: string;
  properties?: Record<string, JsonValue>;
  redirect?: string[];
  children?: Record<string, CommandTreeNode>;
  childOrder?: string[];
  [field: string]: unknown;
}
export interface CommandTree extends CommandTreeNode { type: 'root'; children: Record<string, CommandTreeNode> }
export interface EffectRule {
  path: string; kind: string; name?: string; value?: string; nbtPath?: string;
  read?: boolean; write?: boolean; readUnlessSet?: boolean; resourceType?: string; deferred?: boolean;
  writeMode?: 'set' | 'modify' | 'remove'; terminal?: string;
}
export interface EffectDescription { schemaVersion: number; source?: string; rules: EffectRule[]; reviewedNoTemporaryEffects: string[] }
export interface CommandGrammar { version: string; tree: CommandTree; revision: string; effects?: EffectDescription; effectRevision?: string; catalogs?: ParserCatalogs; syntaxRevision?: string; dataIdentity?: string }
export const grammarKey = (grammar?: CommandGrammar): string => grammar ? `${grammar.version}\0${grammar.revision}\0${grammar.effectRevision ?? ''}\0${grammar.syntaxRevision ?? ''}\0${grammar.dataIdentity ?? ''}` : 'unversioned';

export interface CommandDefinition {
  id: string;
  path: string[];
  kind: CommandTreeNode['type'];
  parser?: string;
  properties?: Record<string, JsonValue>;
  executable: boolean;
  children: string[];
  redirect?: string;
}
export const definitionId = (path: readonly string[]): string => JSON.stringify(path);

export function commandDefinitions(tree: CommandTree): CommandDefinition[] {
  const result: CommandDefinition[] = [];
  function visit(node: CommandTreeNode, path: string[]): void {
    result.push({ id: definitionId(path), path, kind: node.type, parser: node.parser, properties: node.properties,
      executable: !!node.executable, children: Object.keys(node.children ?? {}).map(name => definitionId([...path, name])),
      redirect: node.redirect === undefined ? undefined : definitionId(node.redirect) });
    for (const [name, child] of Object.entries(node.children ?? {})) { visit(child, [...path, name]); }
  }
  visit(tree, []);
  const ids = new Set(result.map(d => d.id));
  for (const definition of result) {
    if (definition.redirect !== undefined && !ids.has(definition.redirect)) { throw new Error(`Missing command redirect: ${definition.redirect}`); }
  }
  return result;
}

export interface CommandCapture {
  occurrence: number;
  definitionId: string;
  path: string[];
  name: string;
  text: string;
  range: SourceRange;
  kind: 'literal' | 'scalar' | 'resource' | 'nbt-path' | 'opaque';
}
export interface CommandModel {
  syntax?: SyntaxDetails;
  captures: CommandCapture[]; complete: boolean;
  trace: { occurrence: number; definitionId: string; range: SourceRange; transition: 'descend' | 'redirect' | 'start' }[];
  diagnostics: { range: SourceRange; message: string; messageData?: import('./messages.js').MessageDescriptor; severity: 'error' | 'warning' | 'information' }[];
}
export interface CoverageGap {
  reasonData?: import('./messages.js').MessageDescriptor;
  code: 'NO_VERSION' | 'UNSUPPORTED_PARSER' | 'DYNAMIC_MACRO' | 'CONTINUATION' | 'UNKNOWN_EFFECT' | 'PARSE_ERROR' | 'ENVIRONMENT' | 'DISABLED' | 'RESOURCE_LIMIT' | 'SCHEMA_UNCHECKED' | 'CATALOG_MISSING';
  stage: 'syntax' | 'effects' | 'project' | 'schema' | 'contracts';
  range: SourceRange;
  affects: ('score' | 'storage' | 'calls' | 'resources')[];
  reason: string;
}
