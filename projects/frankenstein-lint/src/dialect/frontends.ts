import type { FileInput } from '../model/project.js';
import type { CommandGrammar } from '../model/commands.js';
import type { ParserBackend } from '../model/backend.js';
import type { DialectDocument } from './model.js';
import { parseBolt, boltRevision } from './bolt.js';
import { parseBeetPython, pythonRevision } from './python.js';

/** Internal extension point. Public plugin compatibility is reserved for M8. */
export interface DialectFrontend {
  id: string;
  revision: string;
  matches(file: FileInput): boolean;
  parse(file: FileInput, context: { grammar?: CommandGrammar; parser: ParserBackend; checkpoint?: () => void }): DialectDocument;
}

export const builtinFrontends: readonly DialectFrontend[] = [
  { id: 'beet-python', revision: pythonRevision, matches: file => file.uri.endsWith('.py'),
    parse: (file, context) => parseBeetPython(file, context.checkpoint) },
  { id: 'bolt', revision: boltRevision, matches: file => file.syntax === 'bolt' || file.uri.endsWith('.bolt'),
    parse: (file, context) => parseBolt(file, context.grammar, context.parser, context.checkpoint) },
];

export const isDialect = (file: FileInput): boolean => builtinFrontends.some(frontend => frontend.matches(file));
