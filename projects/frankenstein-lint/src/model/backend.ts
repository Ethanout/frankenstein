import type { Diagnostic } from './reports.js';
import type { CommandGrammar, CommandModel, CoverageGap } from './commands.js';

export interface ParsedCommand {
  command?: CommandModel;
  findings: Diagnostic[];
  complete: boolean;
  unchecked?: string;
  uncheckedData?: import('./messages.js').MessageDescriptor;
  coverageCode?: CoverageGap['code'];
  schemaGaps?: { start: number; end: number; reason: string; reasonData?: import('./messages.js').MessageDescriptor }[];
}
export interface ValueIssue { start: number; end: number; message: string; messageData?: import('./messages.js').MessageDescriptor }
export interface ParserBackend {
  readonly revision?: string;
  parseCommand(text: string, grammar: CommandGrammar, checkpoint?: () => void): ParsedCommand;
  macroParameters(text: string): { names: string[]; issues: ValueIssue[] };
  checkNbtPath(text: string): ValueIssue[];
  nbtPathKeys(text: string): string[] | undefined;
  describeNbtType(name: string): string | undefined;
  fitsNbtInteger(typeName: string, literal: string): boolean | undefined;
}
