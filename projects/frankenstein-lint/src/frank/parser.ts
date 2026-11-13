import { type Finding, type HoverInfo, type Span } from '../core/model.js';
import { isResource, words } from '../core/text.js';
import type { ParserBackend } from '../model/backend.js';
import { isNbtType } from '../model/values.js';
import { msg, type MessageDescriptor } from '../model/messages.js';
import { messageFields, messageText, hoverFields, type MessageValue } from '../model/text.js';

export interface FrankLine { text: string; line: number; column: number }
export interface FrankResult { findings: Finding[]; hovers: HoverInfo[]; checked: number; prose: number; unchecked: number; coverage: NonNullable<import('../core/model.js').FileReport['coverage']> }
type ValueType = 'number' | 'bool' | 'string' | 'unknown';
interface Node { kind: string; type: ValueType; start: number; end: number; value?: string; children?: Node[] }
interface Token { value: string; start: number; end: number; kind: 'name' | 'number' | 'string' | 'operator' | 'raw' }
const rawCalls = new Set(['score', 'storage', 'entity', 'block', 'tag', 'return', 'macro', 'context', 'py', 'python', 'py_def']);
const builtins = new Set(['any', 'bool', 'str', 'string', 'int', 'real', 'float', 'complex', 'quaternion', 'list', 'tuple', 'dict',
  'set', 'frozenset', 'bytes', 'bytearray', 'memoryview', 'range', 'slice', 'object', 'type', 'ndarray',
  'float16', 'float32', 'float64', 'int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'bool_']);
const reserved = new Set([...rawCalls, ...builtins, 'true', 'false', 'and', 'or', 'not', 'exists', 'abs', 'add_type', 'np']);

class ParseFailure extends Error {
  readonly messageData?: MessageDescriptor;
  constructor(value: MessageValue, readonly offset: number) { const fields = messageFields(value); super(fields.message); this.messageData = fields.messageData; }
}
class Unsupported extends Error {
  readonly messageData?: MessageDescriptor;
  constructor(value: MessageValue) { const fields = messageFields(value); super(fields.message); this.messageData = fields.messageData; }
}

/** 保留位置参数整体，内部路径通过共享解析后端校验。 */
function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i]!)) { i++; continue; }
    if (text[i] === '#') { i = text.indexOf('\n', i); if (i < 0) { break; } continue; }
    const start = i;
    const name = /^[A-Za-z_][\w]*(?:\.\w+)?/.exec(text.slice(i));
    if (name) {
      i += name[0].length;
      const after = /^\s*\(/.exec(text.slice(i));
      if (rawCalls.has(name[0]) && after) {
        i += after[0].length;
        const bodyStart = i;
        const stack = ['('];
        let quote = '';
        let escaped = false;
        while (i < text.length && stack.length) {
          const c = text[i++]!;
          if (quote) {
            if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === quote) { quote = ''; }
          } else if (c === '"' || c === "'") { quote = c; }
          else if ('([{'.includes(c)) { stack.push(c); }
          else if (')]}'.includes(c)) {
            const open = stack.pop();
            if (open !== ({ ')': '(', ']': '[', '}': '{' })[c]) { throw new ParseFailure(msg("frank.brackets"), i - 1); }
          }
        }
        if (stack.length || quote) { throw new ParseFailure(msg("frank.closing"), start); }
        tokens.push({ kind: 'raw', value: `${name[0]}\0${text.slice(bodyStart, i - 1)}`, start, end: i });
      } else { tokens.push({ kind: 'name', value: name[0], start, end: i }); }
      continue;
    }
    const number = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(text.slice(i));
    if (number) { i += number[0].length; tokens.push({ kind: 'number', value: number[0], start, end: i }); continue; }
    if (text[i] === '"') {
      i++;
      let escaped = false;
      while (i < text.length) {
        const c = text[i++]!;
        if (c === '\n') { throw new ParseFailure(msg("frank.newline"), start); }
        if (!escaped && c === '"') { break; }
        escaped = !escaped && c === '\\';
      }
      const value = text.slice(start, i);
      try { JSON.parse(value); } catch { throw new ParseFailure(msg("frank.string"), start); }
      tokens.push({ kind: 'string', value, start, end: i }); continue;
    }
    const operator = /^(?:<=|>=|==|!=|&&|\|\||\/\/|[+*/%<>=!(),|\-])/.exec(text.slice(i));
    if (!operator) { throw new ParseFailure(msg("frank.character", {"0": text[i] ?? ''}), i); }
    i += operator[0].length;
    tokens.push({ kind: 'operator', value: operator[0], start, end: i });
  }
  return tokens;
}

class ExpressionParser {
  private cursor = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[], private readonly names: Map<string, ValueType>, private readonly issues: MessageValue[], private readonly backend: ParserBackend) {}
  peek(): Token | undefined { return this.tokens[this.cursor]; }
  take(): Token {
    const token = this.tokens[this.cursor++];
    if (!token) { throw new ParseFailure(msg("frank.operand"), this.tokens.at(-1)?.end ?? 0); }
    return token;
  }
  match(...values: string[]): boolean { if (values.includes(this.peek()?.value ?? '')) { this.cursor++; return true; } return false; }
  expect(value: string): void { if (!this.match(value)) { throw new ParseFailure(msg("frank.expected", {"0": value}), this.peek()?.start ?? this.tokens.at(-1)?.end ?? 0); } }
  parse(): Node {
    const node = this.binary(0);
    if (this.peek()) { throw new ParseFailure(msg("frank.trailing"), this.peek()!.start); }
    return node;
  }
  private binary(precedence: number): Node {
    if (++this.depth > 128) { throw new Unsupported(msg("frank.depth")); }
    let left: Node;
    if (precedence === 6) { left = this.primary(); }
    else if (precedence === 2 && this.match('not', '!')) {
      const child = this.binary(2);
      this.require(child, 'bool', 'not/!');
      left = { kind: 'not', type: 'bool', start: child.start, end: child.end, children: [child] };
    } else { left = this.binary(precedence + 1); }
    const operators = [['or', '||'], ['and', '&&'], [], ['<', '<=', '>', '>=', '==', '!='], ['+', '-'], ['*', '/', '//', '%']][precedence] ?? [];
    let comparePrevious = left;
    while (operators.includes(this.peek()?.value ?? '')) {
      const operator = this.take();
      const right = this.binary(precedence + 1);
      const bool = precedence < 3;
      const comparison = precedence === 3;
      if (bool) { this.require(left, 'bool', operator.value); this.require(right, 'bool', operator.value); }
      else if (!comparison || !['==', '!='].includes(operator.value)) {
        this.require(comparison ? comparePrevious : left, 'number', operator.value); this.require(right, 'number', operator.value);
      } else if (comparePrevious.type !== 'unknown' && right.type !== 'unknown' && comparePrevious.type !== right.type) {
        this.issues.push(msg("frank.incompatible", {"0": operator.value}));
      }
      left = { kind: operator.value, type: bool || comparison ? 'bool' : 'number', start: left.start, end: right.end, children: [left, right] };
      comparePrevious = right;
    }
    this.depth--;
    return left;
  }
  private require(node: Node, expected: ValueType, operator: string): void {
    if (node.type !== expected && node.type !== 'unknown') { this.issues.push(msg(expected === 'bool' ? 'frank.booleanOperand' : 'frank.numberOperand', { '0': operator })); }
  }
  private primary(): Node {
    const token = this.take();
    const { start, end, value } = token;
    if (value === '+' || value === '-') {
      const child = this.binary(6);
      this.require(child, 'number', value);
      return { kind: 'unary', type: child.type, value, children: [child], start, end: child.end };
    }
    if (value === '(') { const node = this.binary(0); this.expect(')'); return node; }
    if (token.kind === 'raw') { return this.raw(token); }
    if (token.kind === 'number' || token.kind === 'string') { return { kind: 'literal', type: token.kind === 'number' ? 'number' : 'string', value, start, end }; }
    if (value === 'true' || value === 'false') { return { kind: 'literal', type: 'bool', value, start, end }; }
    if (value === 'abs' || value === 'exists') {
      this.expect('(');
      const child = this.binary(0);
      this.expect(')');
      if (value === 'abs') { this.require(child, 'number', 'abs'); }
      else if (!['score', 'storage', 'entity', 'block'].includes(child.kind)) { this.issues.push(msg("frank.exists")); }
      return { kind: value, type: value === 'abs' ? 'number' : 'bool', children: [child], start, end: this.tokens[this.cursor - 1]!.end };
    }
    if (token.kind === 'name') {
      if (!this.names.has(value)) { this.issues.push(msg("frank.undefined", {"0": value})); }
      return { kind: 'name', type: this.names.get(value) ?? 'unknown', value, start, end };
    }
    throw new ParseFailure(msg("frank.primary"), start);
  }
  private raw(token: Token): Node {
    const [name, body = ''] = token.value.split('\0');
    if (['py', 'python', 'py_def'].includes(name!)) { throw new Unsupported(msg("frank.python")); }
    if (name === 'return') {
      if (!/^(?:int|bool|void|any)(?:\s*\|\s*(?:int|bool|void|any))*$/.test(body.trim())) { this.issues.push(msg("frank.return")); }
    } else if (name === 'macro') {
      if (!/^\s*[a-z][a-z0-9_]*(?:\s*,\s*[a-z][a-z0-9_]*)*\s*$/.test(body)) { this.issues.push(msg("frank.macro")); }
    } else if (name === 'context') {
      for (const item of words(body, 'comma')) {
        if (!/^\s*(?:as|at|positioned|rotated|facing|in|anchored)\s+\S/.test(item.value)) { this.issues.push(msg("frank.context")); }
      }
      if (!body.trim()) { this.issues.push(msg("frank.contextEmpty")); }
    } else {
      const args = words(body);
      const count = name === 'block' ? 4 : 2;
      if (args.length < count || (['score', 'tag'].includes(name!) && args.length !== count)) {
        this.issues.push(msg("frank.arguments", {"0": name ?? '', "1": count}));
      } else {
        if (name === 'storage' && !isResource(args[0]!.value)) { this.issues.push(msg("frank.storage")); }
        if (['storage', 'entity', 'block'].includes(name!)) {
          const path = args.slice(count - 1).map(x => x.value).join('');
          this.issues.push(...this.backend.checkNbtPath(path).map(x => msg('frank.nbtPath', { '0': x.messageData ?? x.message })));
        }
      }
    }
    return { kind: name!, value: body.trim(), type: name === 'tag' ? 'bool' : name === 'score' ? 'number' : 'unknown', start: token.start, end: token.end };
  }
}

function literal(node: Node): string | undefined {
  if (node.kind === 'literal' && node.type === 'number') { return node.value; }
  if (node.kind === 'unary') { const value = literal(node.children![0]!); return value === undefined ? undefined : `${node.value}${value}`; }
  return undefined;
}

/** 按物理顺序检查整个片段，保证跨标签的“先定义后使用”，并保留原始行列映射。 */
export function parseFrank(lines: FrankLine[], explicit: boolean, backend: ParserBackend): FrankResult {
  const result: FrankResult = { findings: [], hovers: [], checked: 0, prose: 0, unchecked: 0, coverage: [] };
  const names = new Map<string, ValueType>();
  for (const group of logicalLines(lines)) {
    const text = group.map(x => x.text).join('\n');
    if (!text.trim() || text.trimStart().startsWith('#')) { continue; }
    const first = group[0]!;
    const last = group.at(-1)!;
    const range: Span = { line: first.line, start: first.column, endLine: last.line, end: last.column + last.text.length };
    const issues: MessageValue[] = [];
    const report = (value: MessageValue, severity: Finding['severity'] = 'error', offset?: number): void => {
      let at = range;
      if (offset !== undefined) {
        const prefix = text.slice(0, offset).split('\n');
        const source = group[Math.min(prefix.length - 1, group.length - 1)]!;
        at = { line: source.line, start: source.column + prefix.at(-1)!.length, end: source.column + prefix.at(-1)!.length + 1 };
      }
      result.findings.push({ ...at, code: 'FRANK', severity, ...messageFields(value),
        coverage: severity === 'information' ? { code: 'ENVIRONMENT', stage: 'syntax', affects: [], reason: messageText(value), reasonData: typeof value === 'string' ? undefined : value } : undefined });
    };
    try {
      if (/^\s*add_type\b/.test(text)) { throw new Unsupported(msg("frank.addType")); }
      const tokens = tokenize(text);
      if (!tokens.length) { continue; }
      let name: string | undefined;
      let typeName: string | undefined;
      if (tokens[1]?.value === '=') { name = tokens.shift()!.value; tokens.shift(); }
      else if (tokens[2]?.value === '=' && tokens[0]?.kind === 'name' && tokens[1]?.kind === 'name') {
        typeName = tokens.shift()!.value; name = tokens.shift()!.value; tokens.shift();
      }
      const node = new ExpressionParser(tokens, names, issues, backend).parse();
      let unverifiedType = false;
      if (name) {
        if (reserved.has(name) || name.startsWith('minecraft_') || name.includes('.')) { issues.push(msg("frank.reserved", {"0": name ?? ''})); }
        if (names.has(name)) { issues.push(msg("frank.duplicate", {"0": name ?? ''})); }
        const normalized = typeName?.replace(/^np\./, '');
        if (typeName && !builtins.has(normalized!) && !isNbtType(typeName)) { unverifiedType = true; }
        let type = node.type;
        if (normalized === 'bool') { type = 'bool'; }
        else if (normalized === 'str' || normalized === 'string') { type = 'string'; }
        else if (normalized && /^(?:int|real|float\d*|u?int\d+|minecraft_(?:byte|short|int|long|float|double))$/.test(normalized)) { type = 'number'; }
        if (node.type !== 'unknown' && type !== node.type) { issues.push(msg("frank.type", {"0": typeName ?? ''})); }
        const value = literal(node);
        if (typeName && value !== undefined && backend.fitsNbtInteger(typeName, value) === false) { issues.push(msg("frank.range", {"0": value, "1": typeName})); }
        if (normalized === 'int' && value?.includes('.')) { issues.push(msg("frank.integer")); }
        if (!names.has(name) && !reserved.has(name)) { names.set(name, type); }
      }
      issues.forEach(x => report(x));
      result.checked++;
      if (node.type === 'bool' || node.type === 'unknown' || ['score','storage','entity','block','return','context','macro'].includes(node.kind)) {
        result.coverage.push({ ...range, code: 'ENVIRONMENT', stage: 'contracts', affects: [], reason: messageText(msg('frank.contractGap')), reasonData: msg('frank.contractGap') });
      }
      if (unverifiedType || text.includes('$(')) { result.unchecked++; }
      if (unverifiedType) { report(msg("frank.typeGap", {"0": typeName ?? ''}), 'information'); }
      const typeDescription = typeName ? msg('frank.declaredType', { '0': typeName, nbt: backend.describeNbtType(typeName) ? ' (NBT: ' + backend.describeNbtType(typeName) + ')' : '' }) : '';
      result.hovers.push({ ...range, ...hoverFields(msg('frank.hover', { name: name ? msg('frank.name', { '0': name }) : msg('frank.kind', { '0': node.kind }), type: typeDescription, result: msg(issues.length ? 'frank.invalid' : 'frank.valid'), gap: unverifiedType ? msg('frank.hoverGap') : '' })) });
    } catch (error) {
      if (error instanceof Unsupported) {
        result.unchecked++; report(error.messageData ?? error.message, 'information');
        const definition = /^\s*(?:[\w.]+\s+)?([A-Za-z_]\w*)\s*=(?!=)/.exec(text);
        if (definition && !names.has(definition[1]!) && !reserved.has(definition[1]!)) { names.set(definition[1]!, 'unknown'); }
        result.hovers.push({ ...range, ...hoverFields(error.messageData ?? error.message) });
      } else if (error instanceof ParseFailure) {
        result.prose++;
        const suspicious = /(?:\b(?:score|storage|entity|block|tag|return|macro|context|exists)\s*\(|[<>=]|&&|\|\|)/.test(text);
        if (explicit || suspicious) { report(msg(explicit ? 'frank.error' : 'frank.suspicious', { '0': error.messageData ?? error.message }), explicit ? 'error' : 'information', error.offset); }
      } else { throw error; }
    }
  }
  return result;
}

/** 括号内的物理行组成逻辑行；位置参数中的 # 保留，普通行尾 # 是注释。 */
function logicalLines(lines: FrankLine[]): FrankLine[][] {
  const groups: FrankLine[][] = [];
  let pending: FrankLine[] = [];
  const stack: { closing: string; raw: boolean }[] = [];
  let quote = '';
  let escaped = false;
  for (const line of lines) {
    pending.push(line);
    for (let i = 0; i < line.text.length; i++) {
      const c = line.text[i]!;
      if (quote) { if (escaped) { escaped = false; } else if (c === '\\') { escaped = true; } else if (c === quote) { quote = ''; } }
      else if (c === '#' && !stack.some(x => x.raw)) { break; }
      else if (c === '"' || c === "'") { quote = c; }
      else if ('([{'.includes(c)) {
        const call = /([A-Za-z_]\w*)\s*$/.exec(line.text.slice(0, i))?.[1];
        stack.push({ closing: ({ '(': ')', '[': ']', '{': '}' })[c]!, raw: c === '(' && rawCalls.has(call ?? '') });
      } else if (')]}'.includes(c)) { stack.pop(); }
    }
    // 错误后在标签/空行边界恢复，独立表达式仍可继续检查。
    if (stack.length === 0 || !line.text.trim() || pending.length >= 256) { groups.push(pending); pending = []; stack.length = 0; quote = ''; }
  }
  if (pending.length) { groups.push(pending); }
  return groups;
}
