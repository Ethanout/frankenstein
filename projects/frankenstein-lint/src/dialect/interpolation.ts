import type { Lexeme } from './lexer.js';
import type { CommandModel } from '../model/commands.js';
import type { CommandHole } from './model.js';
import { parseExpression } from './expression.js';
import { dialectText } from './messages.js';

/** Preserve the actual expression, including nested JSON/SNBT values; never insert a dummy value. */
export function commandInterpolations(tokens: Lexeme[], known: string[], parsed: CommandModel | undefined, offset: number, start: number, checkpoint?: () => void): CommandHole[] {
  const holes: CommandHole[] = []; let depth = 0;
  for (let i = 1; i < tokens.length; i++) {
    checkpoint?.(); const token = tokens[i]!; const previous = tokens[i - 1]!.text; const next = tokens[i + 1]?.text;
    const nestedValue = depth > 0 && [':', '=', '[', ','].includes(previous) && ![':', '='].includes(next ?? '');
    const range = { start: offset + token.start - start, end: offset + token.end - start };
    const captured = parsed?.captures.some(capture => (capture.range.start < range.start || capture.kind === 'literal')
      && capture.range.start <= range.start && range.end <= capture.range.end);
    const value = (token.kind === 'name' && known.includes(token.text) || token.kind === 'string' && token.prefix?.toLowerCase().includes('f'))
      && (nestedValue || !captured && !['@', ':', '.'].includes(previous) && ![':', '='].includes(next ?? ''));
    if (value) {
      const expression = parseExpression(tokens.slice(i), checkpoint);
      const endIndex = i + Math.max(1, expression.consumed) - 1;
      const end = tokens[endIndex]?.end ?? token.end;
      holes.push({ range: { start: range.start, end: offset + end - start }, source: { start: token.start, end }, reason: dialectText('dialect.boltHole') });
      i = endIndex; continue;
    }
    if (['(', '[', '{'].includes(token.text)) { depth++; }
    if ([')', ']', '}'].includes(token.text)) { depth--; }
  }
  return holes;
}
