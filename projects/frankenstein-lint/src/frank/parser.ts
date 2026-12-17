import type { Finding, HoverInfo, Span, FileReport } from '../core/model.js';
import type { ParserBackend } from '../model/backend.js';
import { msg, type MessageDescriptor } from '../model/messages.js';
import { messageFields, messageText, hoverFields } from '../model/text.js';
import { logicalFrankLines, type FrankLine } from './logical.js';
import { parseStatement, FrankSyntaxError } from './syntax.js';
import { FrankEvaluator, dataLocation, type EvaluatedStatement, type EvaluationContext } from './evaluate.js';
import { rationalText } from './numbers.js';
export type { FrankLine } from './logical.js';

export interface ExpressionReport extends Span {
  tag?: string; text: string; syntax: 'valid' | 'invalid' | 'unrecognized' | 'limited';
  validity: 'valid' | 'invalid' | 'unknown'; condition: 'true' | 'false' | 'unknown' | 'declaration' | 'error' | 'prose';
  type?: string; value?: string | boolean; reasons: MessageDescriptor[];
}
export interface FrankEntry { lines: FrankLine[]; evaluated: EvaluatedStatement; report: ExpressionReport }
export interface FrankResult {
  findings: Finding[]; hovers: HoverInfo[]; checked: number; prose: number; unchecked: number;
  coverage: NonNullable<FileReport['coverage']>; expressions: ExpressionReport[]; entries: FrankEntry[];
  condition: 'true' | 'false' | 'unknown' | 'error' | 'none';
}

export function groupSpan(group: FrankLine[], start = 0, end = group.map(line => line.text).join('\n').length): Span {
  const position = (offset: number) => {
    for (const line of group) { if (offset <= line.text.length) { return { line: line.line, character: line.column + offset }; } offset -= line.text.length + 1; }
    const last = group.at(-1)!; return { line: last.line, character: last.column + last.text.length };
  };
  const from = position(start); const to = position(end);
  return { line: from.line, start: from.character, endLine: to.line === from.line ? undefined : to.line, end: to.character };
}

/** Static parsing and constant evaluation only. Optional evidence is injected; this module performs no I/O. */
export function parseFrank(lines: FrankLine[], explicit: boolean, backend: ParserBackend, context: EvaluationContext = {}): FrankResult {
  const result: FrankResult = { findings: [], hovers: [], checked: 0, prose: 0, unchecked: 0, coverage: [], expressions: [], entries: [], condition: 'none' };
  const evaluator = new FrankEvaluator(backend);
  for (const group of logicalFrankLines(lines)) {
    const text = group.map(line => line.text).join('\n');
    if (!text.trim() || text.trimStart().startsWith('#')) { continue; }
    const range = groupSpan(group); const tag = group[0]!.tag;
    try {
      const statement = parseStatement(text); if (!statement) { continue; }
      const evaluated = evaluator.evaluate(statement, { ...context, sourceLine: range.line }, tag); const value = evaluated.value;
      const declaration = statement.kind !== 'expression' || !!dataLocation(statement.expression) && value.type !== 'bool'
        || statement.expression.kind === 'raw' && /^(?:return|macro|context)\0/.test(statement.expression.value);
      const condition = evaluated.issues.length ? 'error' : declaration ? 'declaration' : value.boolean === undefined ? 'unknown' : value.boolean ? 'true' : 'false';
      const report: ExpressionReport = { ...range, tag, text, syntax: 'valid', validity: evaluated.issues.length ? 'invalid' : 'valid', condition,
        type: value.type, value: value.number ? rationalText(value.number) : value.boolean ?? value.string, reasons: value.reasons };
      result.expressions.push(report); result.entries.push({ lines: group, evaluated, report }); result.checked++;
      for (const issue of evaluated.issues) { result.findings.push({ ...groupSpan(group, issue.node.start, issue.node.end), code: issue.checker ? 'FRANK_CHECKER' : 'FRANK', severity: 'error', ...messageFields(issue.message) }); }
      if (value.reasons.length && !evaluated.issues.length) {
        result.unchecked++;
        for (const reasonData of new Map(value.reasons.map(reason => [JSON.stringify(reason), reason])).values()) {
          result.coverage.push({ ...range, code: 'ENVIRONMENT', stage: 'contracts', affects: [], reason: messageText(reasonData), reasonData });
        }
        if (statement.expression.kind === 'raw' && /^(?:py|python|py_def)\0/.test(statement.expression.value) || statement.kind === 'type') {
          result.findings.push({ ...range, code: 'FRANK_UNCHECKED', severity: 'information', ...messageFields(value.reasons[0]!) });
        }
      }
      const conditionData = condition === 'error' ? msg('m6.invalid') : msg(('m6.' + condition) as 'm6.true' | 'm6.false' | 'm6.unknown' | 'm6.declaration');
      result.hovers.push({ ...range, ...hoverFields(msg('m6.result', { validity: msg(evaluated.issues.length ? 'm6.invalid' : 'm6.valid'), condition: conditionData,
        detail: value.reasons.length ? value.reasons[0]! : '' })) });
    } catch (error) {
      if (!(error instanceof FrankSyntaxError)) { throw error; }
      const suspicious = /(?:\b(?:score|storage|entity|block|tag|return|macro|context|exists|abs|py|python|add_type)\s*\(|[<>=]|&&|\|\|)/.test(text);
      const syntax = error.limited ? 'limited' : explicit ? 'invalid' : 'unrecognized';
      result.expressions.push({ ...range, tag, text, syntax, validity: explicit && !error.limited ? 'invalid' : 'unknown', condition: error.limited ? 'unknown' : explicit ? 'error' : 'prose', reasons: [] });
      if (error.limited) { result.unchecked++; } else { result.prose++; }
      if (explicit || suspicious || error.limited) {
        const descriptor = msg(error.limited ? 'm6.limit' : explicit ? 'm6.explicitSyntax' : 'm6.suspiciousSyntax', { detail: error.message });
        result.findings.push({ ...(group.length > 1 ? range : groupSpan(group, Math.min(error.offset, text.length), Math.min(error.offset + 1, text.length))),
          code: error.limited ? 'FRANK_LIMIT' : 'FRANK', severity: explicit && !error.limited ? 'error' : 'information', ...messageFields(descriptor) });
      }
      if (error.limited) { result.coverage.push({ ...range, code: 'RESOURCE_LIMIT', stage: 'contracts', affects: [], reason: error.message }); }
    }
  }
  const conditions = result.expressions.filter(item => !['declaration', 'prose'].includes(item.condition));
  result.condition = conditions.some(item => item.condition === 'error') ? 'error' : conditions.some(item => item.condition === 'false') ? 'false'
    : conditions.some(item => item.condition === 'unknown') ? 'unknown' : conditions.length ? 'true' : 'none';
  return result;
}
