/** Composition for regression tests; production core has no default backend. */
import { Analyzer as CoreAnalyzer } from '../../src/rules/analyzer.js';
import { ownedBackend } from '../../src/parser/backend.js';
import { parseFrank as coreParseFrank, type FrankLine } from '../../src/frank/parser.js';
import { functionDoc as coreFunctionDoc, markdownFrank as coreMarkdownFrank } from '../../src/frank/documents.js';
import type { Identity } from '../../src/core/model.js';

export class Analyzer extends CoreAnalyzer { constructor() { super(ownedBackend); } }
export const parseFrank = (lines: FrankLine[], explicit: boolean) => coreParseFrank(lines, explicit, ownedBackend);
export const functionDoc = (lines: string[], resource?: Identity, explicit = false) => coreFunctionDoc(lines, resource, explicit, ownedBackend);
export const markdownFrank = (lines: string[]) => coreMarkdownFrank(lines, ownedBackend);
