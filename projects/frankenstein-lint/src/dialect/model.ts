import type { SourceRange, MappingSegment } from '../model/source.js';
import type { Diagnostic } from '../model/reports.js';
import type { CoverageGap } from '../model/commands.js';
import type { SyntaxToken } from '../model/syntax.js';
import type { LogicalCommand } from '../parser/fragments.js';

export interface DialectSymbol {
  name: string;
  kind: 'variable' | 'function' | 'class' | 'import' | 'parameter' | 'macro';
  range: SourceRange;
  scope: SourceRange;
  references: SourceRange[];
  detail?: string;
}
export interface CommandHole { range: SourceRange; source: SourceRange; reason: import('./messages.js').DialectDetail }
export interface DialectCommand extends LogicalCommand {
  holes: CommandHole[];
  conditional: boolean;
  resource?: string;
}
export interface DialectDocument {
  revision: string;
  language: 'bolt' | 'python';
  commands: DialectCommand[];
  symbols: DialectSymbol[];
  tokens: SyntaxToken[];
  findings: Diagnostic[];
  coverage: CoverageGap[];
  /** File-local declarative macros extend command syntax without executing their bodies. */
  grammar?: import('../model/commands.js').CommandGrammar;
}
export interface StringValue { text: string; segments: MappingSegment[]; dynamic: boolean }
