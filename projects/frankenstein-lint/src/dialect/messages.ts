import { message, msg, type MessageDescriptor } from '../model/messages.js';
import definitions from '../data/dialect-messages.json' with { type: 'json' };
import type { Diagnostic } from '../model/reports.js';
import type { CoverageGap } from '../model/commands.js';
import type { SourceRange } from '../model/source.js';

export type DialectDetail = string | MessageDescriptor;
export const dialectText = (key: keyof typeof definitions, args: MessageDescriptor['args'] = {}): MessageDescriptor => msg(key, args);
export function dialectIssue(range: SourceRange, detail: DialectDetail): Diagnostic {
  return { range, code: 'DIALECT_SYNTAX', severity: 'error', ...message('dialect.syntax', { detail }) };
}
export function dialectGap(range: SourceRange, detail: DialectDetail, stage: CoverageGap['stage'] = 'syntax'): CoverageGap {
  const reasonData = msg('dialect.unchecked', { detail });
  return { range, code: stage === 'effects' ? 'UNKNOWN_EFFECT' : 'UNSUPPORTED_PARSER', stage, affects: ['score', 'storage', 'calls', 'resources'],
    reason: message('dialect.unchecked', { detail }).message, reasonData };
}
