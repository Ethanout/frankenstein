import type { Diagnostic } from '../model/reports.js';
import type { Lexeme } from './lexer.js';
import { dialectIssue, dialectText } from './messages.js';

/** Split only at the current grammar level. Defaults and annotations may contain collections. */
export function splitTopLevel(tokens: Lexeme[], separator: string): Lexeme[][] {
  const parts: Lexeme[][] = [[]]; let depth = 0;
  for (const token of tokens) {
    if (!depth && token.text === separator) { parts.push([]); continue; }
    parts.at(-1)!.push(token);
    if (['(', '[', '{'].includes(token.text)) { depth++; }
    if ([')', ']', '}'].includes(token.text)) { depth--; }
  }
  return parts;
}

export interface DeclarationResult { parameters: Lexeme[]; findings: Diagnostic[] }

/** Bolt's signature grammar differs from Python: default ordering is checked across '*'. */
export function parseDeclaration(tokens: Lexeme[], expression: (tokens: Lexeme[]) => void): DeclarationResult {
  const result: DeclarationResult = { parameters: [], findings: [] };
  const issue = (token: Lexeme, key: 'dialect.parameterOrder' | 'dialect.parameterMarker' | 'dialect.parameters' | 'dialect.trailingStatement') => result.findings.push(dialectIssue(token, dialectText(key)));
  const body = tokens.slice(2, tokens.at(-1)?.text === ':' ? -1 : undefined);
  if (tokens[0]?.text === 'class' && !body.length) { return result; }
  if (body[0]?.text !== '(') { issue(body[0] ?? tokens.at(-1)!, 'dialect.parameters'); return result; }
  let depth = 0; let close = -1;
  for (let i = 0; i < body.length; i++) {
    if (body[i]!.text === '(') { depth++; }
    if (body[i]!.text === ')' && !--depth) { close = i; break; }
  }
  if (close < 0) { issue(body.at(-1)!, 'dialect.parameters'); return result; }
  const groups = splitTopLevel(body.slice(1, close), ',');
  if (!groups.at(-1)?.length) { groups.pop(); }
  let positional = false; let variadic = false; let keywordRest = false; let defaultSeen = false; let needsNamed = false; let classKeyword = false;
  for (const group of groups) {
    const first = group[0];
    if (!first) { issue(body[0]!, 'dialect.parameters'); continue; }
    if (tokens[0]!.text === 'class') {
      const keyword = first.kind === 'name' && group[1]?.text === '=';
      if (!keyword && classKeyword) { issue(first, 'dialect.parameterOrder'); }
      classKeyword ||= keyword; expression(keyword ? group.slice(2) : group); continue;
    }
    if (keywordRest) { issue(first, 'dialect.parameterOrder'); }
    if (first.text === '/') {
      if (group.length !== 1 || positional || variadic || !result.parameters.length) { issue(first, 'dialect.parameterMarker'); }
      positional = true; continue;
    }
    const rest = first.text === '*' || first.text === '**';
    if (first.text === '*') {
      if (variadic) { issue(first, 'dialect.parameterMarker'); }
      variadic = true;
      if (group.length === 1) { needsNamed = true; continue; }
    }
    if (first.text === '**') { keywordRest = true; }
    const name = group[rest ? 1 : 0];
    if (!name || name.kind !== 'name') { issue(name ?? first, 'dialect.parameters'); continue; }
    result.parameters.push(name); if (!rest) { needsNamed = false; }
    const tail = group.slice(rest ? 2 : 1);
    const equalParts = splitTopLevel(tail, '=');
    if (equalParts.length > 2 || rest && equalParts.length > 1) { issue(name, 'dialect.parameterOrder'); }
    const annotation = equalParts[0]!;
    if (annotation.length) {
      if (annotation[0]?.text !== ':') { issue(annotation[0]!, 'dialect.parameters'); }
      else { expression(annotation.slice(1)); }
    }
    if (equalParts.length > 1) { defaultSeen = true; expression(equalParts[1]!); }
    else if (!rest && defaultSeen) { issue(name, 'dialect.parameterOrder'); }
  }
  if (needsNamed) { issue(body[close]!, 'dialect.parameterMarker'); }
  const tail = body.slice(close + 1);
  if (tail.length) {
    if (tokens[0]!.text === 'def' && tail[0]!.text === '->') { expression(tail.slice(1)); }
    else { issue(tail[0]!, 'dialect.trailingStatement'); }
  }
  return result;
}
