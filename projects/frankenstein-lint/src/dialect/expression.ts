import type { SourceRange } from '../model/source.js';
import type { Lexeme } from './lexer.js';
import { dialectText, type DialectDetail } from './messages.js';

export interface ExpressionNode {
  kind: 'name' | 'literal' | 'unary' | 'binary' | 'call' | 'attribute' | 'subscript' | 'collection' | 'missing';
  range: SourceRange;
  value?: string;
  children: ExpressionNode[];
}
export interface ExpressionResult { node?: ExpressionNode; consumed: number; errors: { range: SourceRange; detail: DialectDetail }[]; unsupported: boolean }
const precedence: Record<string, number> = { or: 1, and: 2, in: 3, is: 3, '==': 3, '!=': 3, '<': 3, '>': 3, '<=': 3, '>=': 3,
  '|': 4, '^': 5, '&': 6, '<<': 7, '>>': 7, '+': 8, '-': 8, '*': 9, '/': 9, '//': 9, '%': 9, '@': 9, '**': 11 };

/** Editor grammar only. Values, calls, attributes and imports are never evaluated. */
export function parseExpression(input: Lexeme[], checkpoint?: () => void): ExpressionResult {
  const tokens = input.filter(token => token.kind !== 'newline' && token.kind !== 'comment');
  const errors: ExpressionResult['errors'] = [];
  let cursor = 0; let depth = 0; let visits = 0; let unsupported = false;
  const current = () => tokens[cursor];
  const at = (text: string) => current()?.text === text;
  const take = () => tokens[cursor++];
  const missingRange = (): SourceRange => ({ start: current()?.start ?? tokens.at(-1)?.end ?? 0, end: current()?.end ?? tokens.at(-1)?.end ?? 0 });
  const expect = (text: string) => {
    if (at(text)) { return take()!; }
    errors.push({ range: missingRange(), detail: dialectText('dialect.expectedToken', { token: text }) }); return undefined;
  };
  const make = (kind: ExpressionNode['kind'], start: number, children: ExpressionNode[], value?: string): ExpressionNode => ({ kind,
    range: { start, end: tokens[Math.max(0, cursor - 1)]?.end ?? start }, children, value });
  function sequence(close: string, dictionary = false): ExpressionNode[] {
    const items: ExpressionNode[] = [];
    while (current() && !at(close)) {
      const before = cursor;
      if (at('**') || at('*')) { take(); }
      if (at(':')) { take(); } else { items.push(expression(0)); }
      if (dictionary && at(':')) { take(); items.push(expression(0)); }
      if (at('for') || at('async')) {
        // Comprehension bindings require their own scope. Preserve the source without inventing symbol facts.
        unsupported = true;
        let nested = 0;
        while (current()) {
          if (!nested && at(close)) { break; }
          if (['(', '[', '{'].includes(current()!.text)) { nested++; }
          if ([')', ']', '}'].includes(current()!.text)) { nested--; }
          take();
        }
      }
      if (at(':')) { take(); if (current() && !at(',') && !at(close)) { items.push(expression(0)); } }
      if (at(',')) { take(); continue; }
      if (cursor === before) { take(); }
      break;
    }
    expect(close); return items;
  }
  function primary(): ExpressionNode {
    const token = take();
    if (!token) { errors.push({ range: missingRange(), detail: dialectText('dialect.expectedExpression') }); return { kind: 'missing', range: missingRange(), children: [] }; }
    if (['+', '-', '~', 'not', 'await'].includes(token.text)) { return make('unary', token.start, [expression(token.text === 'not' ? 3 : 10)], token.text); }
    if (token.text === 'lambda') {
      unsupported = true;
      while (current() && !at(':')) { take(); }
      expect(':'); return make('literal', token.start, current() ? [expression(0)] : [], 'lambda');
    }
    if (['(', '[', '{'].includes(token.text)) {
      const close = ({ '(': ')', '[': ']', '{': '}' } as Record<string, string>)[token.text]!;
      return make('collection', token.start, sequence(close, token.text === '{'), token.text);
    }
    if (token.kind === 'string' || token.kind === 'number' || ['True', 'False', 'None', '...'].includes(token.text)) {
      if (token.kind === 'string') { while (current()?.kind === 'string') { take(); } }
      return make('literal', token.start, [], token.text);
    }
    if (token.kind === 'name' && !['for', 'in', 'if', 'else'].includes(token.text)) { return make('name', token.start, [], token.text); }
    errors.push({ range: token, detail: dialectText('dialect.unexpectedToken', { token: token.text }) });
    return make('missing', token.start, [], token.text);
  }
  function expression(minimum: number): ExpressionNode {
    checkpoint?.();
    if (++depth > 128 || ++visits > 100000) { unsupported = true; cursor = tokens.length; depth--; return { kind: 'missing', range: missingRange(), children: [] }; }
    let node = primary();
    while (current()) {
      if (at('.')) {
        take(); const name = take();
        if (name?.kind !== 'name') { errors.push({ range: name ?? missingRange(), detail: dialectText('dialect.attributeName') }); }
        node = make('attribute', node.range.start, [node], name?.text); continue;
      }
      if (at('(')) {
        take(); const args: ExpressionNode[] = [node];
        while (current() && !at(')')) {
          const before = cursor;
          if (current()?.kind === 'name' && tokens[cursor + 1]?.text === '=') { take(); take(); }
          if (at('*') || at('**')) { take(); }
          args.push(expression(0));
          if (at(',')) { take(); continue; }
          if (cursor === before) { take(); }
          break;
        }
        expect(')'); node = make('call', node.range.start, args); continue;
      }
      if (at('[')) { take(); node = make('subscript', node.range.start, [node, ...sequence(']')]); continue; }
      if (at('if') && minimum === 0) {
        take(); const condition = expression(1); expect('else'); node = make('binary', node.range.start, [node, condition, expression(0)], 'if'); continue;
      }
      let operator = current()!.text;
      if (operator === 'not' && tokens[cursor + 1]?.text === 'in') { operator = 'in'; }
      const priority = precedence[operator];
      if (priority === undefined || priority < minimum) { break; }
      const original = take()!.text;
      if (original === 'not' || original === 'is' && at('not')) { take(); }
      node = make('binary', node.range.start, [node, expression(operator === '**' ? priority : priority + 1)], original);
    }
    depth--; return node;
  }
  const node = tokens.length ? expression(0) : undefined;
  return { node, consumed: cursor, errors, unsupported };
}
