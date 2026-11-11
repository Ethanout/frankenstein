import { type Finding, type HoverInfo, type Span } from '../core/model.js';
import { isResource, words } from '../core/text.js';
import { checkNbtPath, describeNbtType, fitsNbtInteger, nbtType } from '../upstream/spyglass.js';

export interface FrankLine { text: string; line: number; column: number }
export interface FrankResult { findings: Finding[]; hovers: HoverInfo[]; checked: number; prose: number; unchecked: number }
type ValueType = 'number' | 'bool' | 'string' | 'unknown';
interface Node { kind: string; type: ValueType; start: number; end: number; value?: string; children?: Node[] }
interface Token { value: string; start: number; end: number; kind: 'name' | 'number' | 'string' | 'operator' | 'raw' }
const rawCalls = new Set(['score', 'storage', 'entity', 'block', 'tag', 'return', 'macro', 'context', 'py', 'python', 'py_def']);
const builtins = new Set(['any', 'bool', 'str', 'string', 'int', 'real', 'float', 'complex', 'quaternion', 'list', 'tuple', 'dict',
  'set', 'frozenset', 'bytes', 'bytearray', 'memoryview', 'range', 'slice', 'object', 'type', 'ndarray',
  'float16', 'float32', 'float64', 'int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64', 'bool_']);
const reserved = new Set([...rawCalls, ...builtins, 'true', 'false', 'and', 'or', 'not', 'exists', 'abs', 'add_type', 'np']);

class ParseFailure extends Error {
  constructor(message: string, readonly offset: number) { super(message); }
}
class Unsupported extends Error {}

/** 保留位置参数整体，将 Minecraft 选择器/NBT 路径的内部语法交给上游。 */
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
            if (open !== ({ ')': '(', ']': '[', '}': '{' })[c]) { throw new ParseFailure('括号未正确嵌套。', i - 1); }
          }
        }
        if (stack.length || quote) { throw new ParseFailure('缺少闭括号或闭引号。', start); }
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
        if (c === '\n') { throw new ParseFailure('字符串不能跨行。', start); }
        if (!escaped && c === '"') { break; }
        escaped = !escaped && c === '\\';
      }
      const value = text.slice(start, i);
      try { JSON.parse(value); } catch { throw new ParseFailure('字符串需要双引号和有效的 JSON 转义。', start); }
      tokens.push({ kind: 'string', value, start, end: i }); continue;
    }
    const operator = /^(?:<=|>=|==|!=|&&|\|\||\/\/|[+*/%<>=!(),|\-])/.exec(text.slice(i));
    if (!operator) { throw new ParseFailure(`不能识别字符 ${text[i]}。`, i); }
    i += operator[0].length;
    tokens.push({ kind: 'operator', value: operator[0], start, end: i });
  }
  return tokens;
}

class ExpressionParser {
  private cursor = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[], private readonly names: Map<string, ValueType>, private readonly issues: string[]) {}
  peek(): Token | undefined { return this.tokens[this.cursor]; }
  take(): Token {
    const token = this.tokens[this.cursor++];
    if (!token) { throw new ParseFailure('表达式缺少操作数。', this.tokens.at(-1)?.end ?? 0); }
    return token;
  }
  match(...values: string[]): boolean { if (values.includes(this.peek()?.value ?? '')) { this.cursor++; return true; } return false; }
  expect(value: string): void { if (!this.match(value)) { throw new ParseFailure(`缺少 ${value}。`, this.peek()?.start ?? this.tokens.at(-1)?.end ?? 0); } }
  parse(): Node {
    const node = this.binary(0);
    if (this.peek()) { throw new ParseFailure('表达式末尾还有未解析的内容。', this.peek()!.start); }
    return node;
  }
  private binary(precedence: number): Node {
    if (++this.depth > 128) { throw new Unsupported('表达式嵌套超过 128 层，未检查。'); }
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
        this.issues.push(`${operator.value} 两侧的已知类型不兼容。`);
      }
      left = { kind: operator.value, type: bool || comparison ? 'bool' : 'number', start: left.start, end: right.end, children: [left, right] };
      comparePrevious = right;
    }
    this.depth--;
    return left;
  }
  private require(node: Node, expected: ValueType, operator: string): void {
    if (node.type !== expected && node.type !== 'unknown') { this.issues.push(`${operator} 的操作数必须是${expected === 'bool' ? '布尔值' : '数值'}。`); }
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
      else if (!['score', 'storage', 'entity', 'block'].includes(child.kind)) { this.issues.push('exists() 需要 score/storage/entity/block 数据位置。'); }
      return { kind: value, type: value === 'abs' ? 'number' : 'bool', children: [child], start, end: this.tokens[this.cursor - 1]!.end };
    }
    if (token.kind === 'name') {
      if (!this.names.has(value)) { this.issues.push(`名称 '${value}' 尚未定义。`); }
      return { kind: 'name', type: this.names.get(value) ?? 'unknown', value, start, end };
    }
    throw new ParseFailure('此处需要数据位置、名称或字面量。', start);
  }
  private raw(token: Token): Node {
    const [name, body = ''] = token.value.split('\0');
    if (['py', 'python', 'py_def'].includes(name!)) { throw new Unsupported('嵌入 Python 尚未检查；扩展不执行文档代码。'); }
    if (name === 'return') {
      if (!/^(?:int|bool|void|any)(?:\s*\|\s*(?:int|bool|void|any))*$/.test(body.trim())) { this.issues.push('return() 只接受 int、bool、void、any，可用 | 连接。'); }
    } else if (name === 'macro') {
      if (!/^\s*[a-z][a-z0-9_]*(?:\s*,\s*[a-z][a-z0-9_]*)*\s*$/.test(body)) { this.issues.push('macro() 需要以逗号分隔的小写蛇形参数名。'); }
    } else if (name === 'context') {
      for (const item of words(body, 'comma')) {
        if (!/^\s*(?:as|at|positioned|rotated|facing|in|anchored)\s+\S/.test(item.value)) { this.issues.push('context() 每项应为 execute 上下文键和一个值。'); }
      }
      if (!body.trim()) { this.issues.push('context() 缺少上下文项。'); }
    } else {
      const args = words(body);
      const count = name === 'block' ? 4 : 2;
      if (args.length < count || (['score', 'tag'].includes(name!) && args.length !== count)) {
        this.issues.push(`${name}() 需要 ${count} 个位置参数。`);
      } else {
        if (name === 'storage' && !isResource(args[0]!.value)) { this.issues.push('storage() 的第一个参数必须是命名空间:角色。'); }
        if (['storage', 'entity', 'block'].includes(name!)) {
          const path = args.slice(count - 1).map(x => x.value).join('');
          this.issues.push(...checkNbtPath(path).map(x => `NBT 路径：${x.message}`));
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
export function parseFrank(lines: FrankLine[], explicit: boolean): FrankResult {
  const result: FrankResult = { findings: [], hovers: [], checked: 0, prose: 0, unchecked: 0 };
  const names = new Map<string, ValueType>();
  for (const group of logicalLines(lines)) {
    const text = group.map(x => x.text).join('\n');
    if (!text.trim() || text.trimStart().startsWith('#')) { continue; }
    const first = group[0]!;
    const last = group.at(-1)!;
    const range: Span = { line: first.line, start: first.column, endLine: last.line, end: last.column + last.text.length };
    const issues: string[] = [];
    const report = (message: string, severity: Finding['severity'] = 'error', offset?: number): void => {
      let at = range;
      if (offset !== undefined) {
        const prefix = text.slice(0, offset).split('\n');
        const source = group[Math.min(prefix.length - 1, group.length - 1)]!;
        at = { line: source.line, start: source.column + prefix.at(-1)!.length, end: source.column + prefix.at(-1)!.length + 1 };
      }
      result.findings.push({ ...at, code: 'FRANK', severity, message });
    };
    try {
      if (/^\s*add_type\b/.test(text)) { throw new Unsupported('自定义类型注册尚未检查；扩展不执行 Python 检查函数。'); }
      const tokens = tokenize(text);
      if (!tokens.length) { continue; }
      let name: string | undefined;
      let typeName: string | undefined;
      if (tokens[1]?.value === '=') { name = tokens.shift()!.value; tokens.shift(); }
      else if (tokens[2]?.value === '=' && tokens[0]?.kind === 'name' && tokens[1]?.kind === 'name') {
        typeName = tokens.shift()!.value; name = tokens.shift()!.value; tokens.shift();
      }
      const node = new ExpressionParser(tokens, names, issues).parse();
      let unverifiedType = false;
      if (name) {
        if (reserved.has(name) || name.startsWith('minecraft_') || name.includes('.')) { issues.push(`'${name}' 不能用作普通名称。`); }
        if (names.has(name)) { issues.push(`名称 '${name}' 重复定义。`); }
        const normalized = typeName?.replace(/^np\./, '');
        if (typeName && !builtins.has(normalized!) && !nbtType(typeName)) { unverifiedType = true; }
        let type = node.type;
        if (normalized === 'bool') { type = 'bool'; }
        else if (normalized === 'str' || normalized === 'string') { type = 'string'; }
        else if (normalized && /^(?:int|real|float\d*|u?int\d+|minecraft_(?:byte|short|int|long|float|double))$/.test(normalized)) { type = 'number'; }
        if (node.type !== 'unknown' && type !== node.type) { issues.push(`值的类型与 ${typeName} 不符。`); }
        const value = literal(node);
        if (typeName && value !== undefined && fitsNbtInteger(typeName, value) === false) { issues.push(`值 ${value} 不符合 ${typeName} 的整数范围。`); }
        if (normalized === 'int' && value?.includes('.')) { issues.push('int 声明需要整数。'); }
        if (!names.has(name) && !reserved.has(name)) { names.set(name, type); }
      }
      issues.forEach(x => report(x));
      result.checked++;
      if (unverifiedType || text.includes('$(')) { result.unchecked++; }
      if (unverifiedType) { report(`类型 '${typeName}' 的约束尚未检查。`, 'information'); }
      const typeDescription = typeName ? `；声明类型 ${typeName}${describeNbtType(typeName) ? `（mcdoc: ${describeNbtType(typeName)}）` : ''}` : '';
      result.hovers.push({ ...range, text: `${name ? `定义名称 ${name}` : `frank ${node.kind}`}${typeDescription}。${issues.length ? '存在名称、类型或位置错误。' : '语法检查通过。'}\n\n取值时机由所在标签决定；缺少游戏状态，条件与函数行为未检查。${unverifiedType ? '\n\n此声明类型尚未检查。' : ''}` });
    } catch (error) {
      if (error instanceof Unsupported) {
        result.unchecked++; report(error.message, 'information');
        const definition = /^\s*(?:[\w.]+\s+)?([A-Za-z_]\w*)\s*=(?!=)/.exec(text);
        if (definition && !names.has(definition[1]!) && !reserved.has(definition[1]!)) { names.set(definition[1]!, 'unknown'); }
        result.hovers.push({ ...range, text: error.message });
      } else if (error instanceof ParseFailure) {
        result.prose++;
        const suspicious = /(?:\b(?:score|storage|entity|block|tag|return|macro|context|exists)\s*\(|[<>=]|&&|\|\|)/.test(text);
        if (explicit || suspicious) { report(`${explicit ? '表达式错误' : '可能是表达式错误，已保留为说明，未参与检查'}：${error.message}`, explicit ? 'error' : 'information', error.offset); }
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
