import type { SourceRange } from '../model/source.js';

export const locationCalls = ['score', 'storage', 'entity', 'block'] as const;
export const rawCalls = new Set<string>([...locationCalls, 'tag', 'return', 'macro', 'context', 'py', 'python', 'py_def']);
export const builtinTypes = new Set(['any', 'bool', 'str', 'string', 'int', 'real', 'float', 'complex', 'quaternion', 'list', 'tuple', 'dict',
  'set', 'frozenset', 'bytes', 'bytearray', 'memoryview', 'range', 'slice', 'object', 'type', 'ndarray',
  'float16', 'float32', 'float64', 'int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'bool_',
  ...['byte', 'short', 'int', 'long', 'float', 'double', 'string', 'list', 'compound', 'byte_array', 'int_array', 'long_array'].map(name => 'minecraft_' + name)]);
export const reservedNames = new Set([...rawCalls, ...builtinTypes, 'true', 'false', 'and', 'or', 'not', 'exists', 'abs', 'add_type', 'np']);
export interface Expression extends SourceRange {
  kind: 'number' | 'string' | 'bool' | 'name' | 'raw' | 'unary' | 'binary' | 'compare' | 'call';
  value: string; children: Expression[]; operators?: string[];
}
export interface Statement extends SourceRange {
  kind: 'expression' | 'definition' | 'type'; expression: Expression; name?: string; declaredType?: string;
  nameRange?: SourceRange; typeRange?: SourceRange;
}
export interface FrankToken extends SourceRange { kind: 'name' | 'number' | 'string' | 'operator' | 'raw'; value: string; body?: string }
export class FrankSyntaxError extends Error { constructor(message: string, readonly offset: number, readonly limited = false) { super(message); } }

/** Raw game arguments retain their own #, brackets and quoting. Python is never evaluated here. */
export function tokenizeFrank(text: string): FrankToken[] {
  if (text.length > 262144) { throw new FrankSyntaxError('Expression exceeds the input budget.', 0, true); }
  const result: FrankToken[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (result.length > 16384) { throw new FrankSyntaxError('Expression exceeds the token budget.', cursor, true); }
    const start = cursor; const char = text[cursor]!;
    if (/\s/.test(char)) { cursor++; continue; }
    if (char === '#') { const end = text.indexOf('\n', cursor); if (end < 0) { break; } cursor = end + 1; continue; }
    const name = /^[A-Za-z_]\w*(?:\.\w+)?/.exec(text.slice(cursor))?.[0];
    if (name) {
      cursor += name.length;
      const opening = /^\s*\(/.exec(text.slice(cursor));
      if (rawCalls.has(name) && opening) {
        cursor += opening[0].length; const bodyStart = cursor;
        cursor = rawEnd(text, cursor, ['py', 'python', 'py_def'].includes(name));
        result.push({ kind: 'raw', value: name, body: text.slice(bodyStart, cursor - 1), start, end: cursor });
      } else if (['py', 'python'].includes(name) && /^\s+\S/.test(text.slice(cursor))) {
        const body = text.slice(cursor).trimStart(); result.push({ kind: 'raw', value: name, body, start, end: text.length }); cursor = text.length;
      } else { result.push({ kind: 'name', value: name, start, end: cursor }); }
      continue;
    }
    const number = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(text.slice(cursor))?.[0];
    if (number) {
      if (number.length > 4096) { throw new FrankSyntaxError('Number exceeds the precision budget.', cursor, true); }
      cursor += number.length; result.push({ kind: 'number', value: number, start, end: cursor }); continue;
    }
    if (char === '"') {
      cursor++;
      while (cursor < text.length) { const c = text[cursor++]!; if (c === '\n' || c === '\r') { throw new FrankSyntaxError('String cannot span physical lines.', start); } if (c === '\\') { cursor++; } else if (c === '"') { break; } }
      const value = text.slice(start, cursor);
      try { JSON.parse(value); } catch { throw new FrankSyntaxError('Invalid JSON string.', start); }
      result.push({ kind: 'string', value, start, end: cursor }); continue;
    }
    const operator = /^(?:<=|>=|==|!=|&&|\|\||\/\/|[+*/%<>=!(),|\-])/.exec(text.slice(cursor))?.[0];
    if (!operator) { throw new FrankSyntaxError('Unexpected character: ' + char, cursor); }
    cursor += operator.length; result.push({ kind: 'operator', value: operator, start, end: cursor });
  }
  return result;
}

function rawEnd(text: string, cursor: number, python: boolean): number {
  const stack = ['(']; let quote = ''; let triple = false;
  while (cursor < text.length) {
    const c = text[cursor++]!;
    if (quote) {
      if (c === '\\') { cursor++; }
      else if (c === quote && (!triple || text.slice(cursor - 1, cursor + 2) === quote.repeat(3))) { if (triple) { cursor += 2; } quote = ''; }
    } else if (python && c === '#') { const end = text.indexOf('\n', cursor); cursor = end < 0 ? text.length : end + 1; }
    else if (c === '"' || c === "'") { quote = c; triple = python && text.slice(cursor, cursor + 2) === c.repeat(2); if (triple) { cursor += 2; } }
    else if ('([{'.includes(c)) { stack.push(c); }
    else if (')]}'.includes(c)) {
      if (stack.pop() !== ({ ')': '(', ']': '[', '}': '{' })[c]) { throw new FrankSyntaxError('Mismatched bracket.', cursor - 1); }
      if (!stack.length) { return cursor; }
    }
  }
  throw new FrankSyntaxError('Missing closing bracket or quote.', cursor);
}

export function parseStatement(text: string): Statement | undefined {
  const tokens = tokenizeFrank(text); if (!tokens.length) { return undefined; }
  let kind: Statement['kind'] = 'expression'; let name: FrankToken | undefined; let type: FrankToken | undefined;
  if (tokens[0]?.value === 'add_type') { kind = 'type'; tokens.shift(); name = tokens.shift(); }
  else if (tokens[1]?.value === '=') { kind = 'definition'; name = tokens.shift(); tokens.shift(); }
  else if (tokens[2]?.value === '=' && tokens[0]?.kind === 'name' && tokens[1]?.kind === 'name') { kind = 'definition'; type = tokens.shift(); name = tokens.shift(); tokens.shift(); }
  if (name && (name.kind !== 'name' || !/^[A-Za-z_]\w*$/.test(name.value))) { throw new FrankSyntaxError('Invalid definition name.', name.start); }
  if (kind === 'type' && !name) { throw new FrankSyntaxError('Missing type name.', text.length); }
  const parser = new SyntaxParser(tokens); const expression = parser.parse();
  return { kind, name: name?.value, nameRange: name && { start: name.start, end: name.end }, declaredType: type?.value,
    typeRange: type && { start: type.start, end: type.end }, expression, start: 0, end: text.length };
}

class SyntaxParser {
  private cursor = 0; private depth = 0;
  constructor(private readonly tokens: FrankToken[]) {}
  private peek() { return this.tokens[this.cursor]; }
  private take() { const token = this.tokens[this.cursor++]; if (!token) { throw new FrankSyntaxError('Missing operand.', this.tokens.at(-1)?.end ?? 0); } return token; }
  private match(...values: string[]) { if (values.includes(this.peek()?.value ?? '')) { this.cursor++; return true; } return false; }
  private expect(value: string) { if (!this.match(value)) { throw new FrankSyntaxError('Expected ' + value, this.peek()?.start ?? this.tokens.at(-1)?.end ?? 0); } }
  parse(): Expression { const node = this.binary(0); if (this.peek()) { throw new FrankSyntaxError('Trailing expression input.', this.peek()!.start); } return node; }
  private binary(level: number): Expression {
    if (++this.depth > 128) { throw new FrankSyntaxError('Expression exceeds the nesting budget.', this.peek()?.start ?? 0, true); }
    let left: Expression;
    if (level === 6) { left = this.primary(); }
    else if (level === 2 && ['not', '!'].includes(this.peek()?.value ?? '')) { const op = this.take(); const child = this.binary(2); left = { kind: 'unary', value: op.value, children: [child], start: op.start, end: child.end }; }
    else { left = this.binary(level + 1); }
    const operators = [['or', '||'], ['and', '&&'], [], ['<', '<=', '>', '>=', '==', '!='], ['+', '-'], ['*', '/', '//', '%']][level] ?? [];
    const comparisons = [left]; const chain: string[] = [];
    while (operators.includes(this.peek()?.value ?? '')) {
      const op = this.take(); const right = this.binary(level + 1);
      if (level === 3) { comparisons.push(right); chain.push(op.value); }
      else { left = { kind: 'binary', value: op.value, children: [left, right], start: left.start, end: right.end }; }
    }
    if (chain.length) { left = { kind: 'compare', value: '', operators: chain, children: comparisons, start: left.start, end: comparisons.at(-1)!.end }; }
    this.depth--; return left;
  }
  private primary(): Expression {
    const token = this.take(); const { start, end, value } = token;
    if (value === '+' || value === '-') { const child = this.binary(6); return { kind: 'unary', value, children: [child], start, end: child.end }; }
    if (value === '(') { const node = this.binary(0); this.expect(')'); return { ...node, start, end: this.tokens[this.cursor - 1]!.end }; }
    if (token.kind === 'raw') { return { kind: 'raw', value: value + '\0' + token.body, children: [], start, end }; }
    if (value === 'true' || value === 'false') { return { kind: 'bool', value, children: [], start, end }; }
    if (value === 'abs' || value === 'exists') { this.expect('('); const child = this.binary(0); this.expect(')'); return { kind: 'call', value, children: [child], start, end: this.tokens[this.cursor - 1]!.end }; }
    if (token.kind === 'number' || token.kind === 'string' || token.kind === 'name') { return { kind: token.kind, value, children: [], start, end }; }
    throw new FrankSyntaxError('Expected an expression.', start);
  }
}
