import type { ParserBackend } from '../model/backend.js';
import type { CommandGrammar } from '../model/commands.js';
import { words, isResource } from '../core/text.js';
import { msg, type MessageDescriptor } from '../model/messages.js';
import { builtinTypes, reservedNames, locationCalls, type Expression, type Statement } from './syntax.js';
import { decimal, rational, exactOperation, minecraftOperation, int32, type Rational } from './numbers.js';
import integerSemantics from '../data/integer-semantics.json' with { type: 'json' };

export interface DataLocation { kind: 'score' | 'storage' | 'entity' | 'block' | 'tag'; arguments: string[]; key: string }
export type Phase = 'before' | 'after' | 'unspecified';
export interface FrankValue {
  type: string; number?: Rational; boolean?: boolean; string?: string;
  tag?: string; exists?: boolean; location?: DataLocation; reasons: MessageDescriptor[];
  pythonRef?: string;
}
export interface EvaluationIssue { node: { start: number; end: number }; message: MessageDescriptor; checker?: boolean }
export interface EvaluatedStatement {
  statement: Statement; value: FrankValue; issues: EvaluationIssue[]; types: Map<Expression, string>;
  phase: Phase; tag?: string;
}
export interface EvaluationContext {
  grammar?: CommandGrammar;
  phase?: Phase;
  /** Pure supplied evidence. Missing evidence is unknown, never a zero or an absent tag. */
  read?: (location: DataLocation, phase: Phase) => FrankValue | undefined;
  python?: ReadonlyMap<string, FrankValue | { error: string }>;
  pythonResult?: (node: Expression, line?: number) => FrankValue | { error: string } | undefined;
  sourceLine?: number;
  operation?: (operator: string, values: FrankValue[]) => FrankValue | { error: string } | undefined;
  checkType?: (name: string, value: FrankValue) => boolean | { error: string } | undefined;
}
const numberTypes = new Set(['literal', 'int', 'real', 'minecraft_int', 'minecraft_byte', 'minecraft_short', 'minecraft_long', 'minecraft_float', 'minecraft_double',
  'float', 'complex', 'quaternion', 'float16', 'float32', 'float64', 'int8', 'int16', 'int32', 'int64', 'uint8', 'uint16', 'uint32', 'uint64']);
const exactTypes = new Set(['literal', 'int', 'real']);
const known = (value: FrankValue) => value.number !== undefined || value.boolean !== undefined || value.string !== undefined || value.pythonRef !== undefined;
export const unknownValue = (type: string, reason: MessageDescriptor): FrankValue => ({ type, reasons: [reason] });
export const phaseForTag = (tag?: string): Phase => ['input', 'limitation'].includes(tag ?? '') ? 'before' : ['output', 'side_effect'].includes(tag ?? '') ? 'after' : 'unspecified';
export function dataLocation(node: Expression): DataLocation | undefined {
  if (node.kind !== 'raw') { return undefined; }
  const [name, body = ''] = node.value.split('\0');
  if (![...locationCalls, 'tag'].includes(name!)) { return undefined; }
  const args = words(body).map(word => word.value);
  if (name === 'storage' && args[0] && !args[0].includes(':')) { args[0] = 'minecraft:' + args[0]; }
  return { kind: name as DataLocation['kind'], arguments: args, key: JSON.stringify([name, ...args]) };
}

/** One environment per document, shared across sections in physical order. Values never re-read on name use. */
export class FrankEvaluator {
  readonly names = new Map<string, FrankValue>();
  readonly customTypes = new Map<string, Expression>();
  private issues: EvaluationIssue[] = [];
  private types = new Map<Expression, string>();
  private version?: string;
  constructor(private readonly backend: ParserBackend) {}
  evaluate(statement: Statement, context: EvaluationContext = {}, tag?: string): EvaluatedStatement {
    this.issues = []; this.types = new Map(); this.version = context.grammar?.version; const phase = context.phase ?? phaseForTag(tag);
    let value = this.expression(statement.expression, { ...context, phase });
    if (statement.name) {
      const name = statement.name;
      if (reservedNames.has(name) || name.startsWith('minecraft_')) { this.issue(statement.nameRange!, msg('frank.reserved', { '0': name })); }
      const duplicate = statement.kind === 'type' ? this.customTypes.has(name) || builtinTypes.has(name) : this.names.has(name);
      if (duplicate) { this.issue(statement.nameRange!, msg('frank.duplicate', { '0': name })); }
      if (statement.kind === 'type') {
        const [call] = statement.expression.value.split('\0');
        if (statement.expression.kind !== 'raw' || !['py', 'python', 'py_def'].includes(call!)) { this.issue(statement.expression, msg('m6.checkerExpression')); }
        if (!duplicate && !reservedNames.has(name)) { this.customTypes.set(name, statement.expression); }
      } else {
        value = this.declare(statement.declaredType?.replace(/^np\./, '') ?? 'any', value, statement, context);
        if (!duplicate && !reservedNames.has(name)) { this.names.set(name, value); }
      }
    } else if (!['bool', 'any'].includes(value.type) && !dataLocation(statement.expression) && !(statement.expression.kind === 'raw' && /^(?:return|macro|context)\0/.test(statement.expression.value))) {
      this.issue(statement.expression, msg('m6.conditionRequired'));
    }
    return { statement, value, issues: this.issues, types: this.types, phase, tag };
  }
  private issue(node: { start: number; end: number }, message: MessageDescriptor, checker = false) { this.issues.push({ node, message, checker }); }
  private declare(type: string, value: FrankValue, statement: Statement, context: EvaluationContext): FrankValue {
    if (type === 'any') { return value.type === 'literal' ? { ...value, type: value.number?.denominator === 1n ? 'int' : 'real' } : value; }
    const node = statement.typeRange ?? statement;
    if (!builtinTypes.has(type) && !this.customTypes.has(type)) { this.issue(node, msg('m6.undefinedType', { type })); return value; }
    if (this.customTypes.has(type)) {
      const checked = known(value) ? context.checkType?.(type, value) : undefined;
      if (checked === false) { this.issue(node, msg('frank.type', { '0': type })); }
      if (checked && typeof checked === 'object') { this.issue(node, msg('m6.checkerError', { detail: checked.error }), true); }
      return { ...value, reasons: checked === undefined ? [...value.reasons, msg('m6.customUnknown', { type })] : value.reasons };
    }
    const normalized = type === 'string' ? 'str' : type;
    const numeric = numberTypes.has(type);
    if (known(value) && (numeric && !value.number && !(value.pythonRef && numberTypes.has(value.type)) || normalized === 'bool' && value.boolean === undefined || normalized === 'str' && value.string === undefined)) {
      this.issue(node, msg('frank.type', { '0': type }));
    }
    if (value.type !== 'any' && !numeric && !['bool', 'str'].includes(normalized) && normalized !== value.type) { this.issue(node, msg('frank.type', { '0': type })); }
    if (type.startsWith('minecraft_') && value.tag && type !== 'minecraft_' + value.tag) { this.issue(node, msg('m6.nbtTag', { expected: type, actual: value.tag })); }
    if (type.startsWith('minecraft_') && value.type !== 'any' && value.type !== 'literal' && !value.tag && value.type !== type) { this.issue(node, msg('m6.conversionUnknown', { type })); }
    if (value.number) {
      if ((type === 'int' || /^(?:minecraft_(?:byte|short|int|long)|u?int\d+)$/.test(type)) && value.number.denominator !== 1n) { this.issue(node, msg('frank.integer')); }
      if (type.startsWith('minecraft_') && value.number.denominator === 1n && this.backend.fitsNbtInteger(type, String(value.number.numerator)) === false) {
        this.issue(node, msg('frank.range', { '0': String(value.number.numerator), '1': type }));
      }
    }
    if (value.type === 'literal' || exactTypes.has(type) && exactTypes.has(value.type) || normalized === value.type || type.startsWith('minecraft_') && (value.type === 'any' || value.tag || value.type === type)) {
      return { ...value, type: normalized };
    }
    return { type: normalized, reasons: [...value.reasons, msg('m6.conversionUnknown', { type })] };
  }
  private expression(node: Expression, context: EvaluationContext): FrankValue {
    let value: FrankValue;
    if (node.kind === 'number') { value = { type: 'literal', number: decimal(node.value), reasons: [] }; }
    else if (node.kind === 'string') { value = { type: 'str', string: JSON.parse(node.value) as string, reasons: [] }; }
    else if (node.kind === 'bool') { value = { type: 'bool', boolean: node.value === 'true', reasons: [] }; }
    else if (node.kind === 'name') {
      value = this.names.get(node.value) ?? unknownValue('any', msg('frank.undefined', { '0': node.value }));
      if (!this.names.has(node.value)) { this.issue(node, msg('frank.undefined', { '0': node.value })); }
    } else if (node.kind === 'raw') { value = this.raw(node, context); }
    else {
      // Always visit all operands. Three-valued simplification never hides a static error.
      const children = node.children.map(child => this.expression(child, context));
      if (node.kind === 'compare') {
        const comparisons = (node.operators ?? []).map((op, index) => this.externalOperation(op, [children[index]!, children[index + 1]!], node, context) ?? this.compare(op, children[index]!, children[index + 1]!, node));
        value = comparisons.reduce((a, b) => this.logic('and', a, b, node), { type: 'bool', boolean: true, reasons: [] });
      } else if (node.kind === 'binary') {
        value = ['and', '&&', 'or', '||'].includes(node.value) ? this.logic(node.value, children[0]!, children[1]!, node) : this.externalOperation(node.value, children, node, context) ?? this.arithmetic(node.value, children[0]!, children[1]!, node);
      } else if (node.kind === 'unary') { value = this.externalOperation(node.value === '-' ? 'neg' : node.value === '+' ? 'pos' : node.value, children, node, context) ?? this.unary(node.value, children[0]!, node); }
      else if (node.value === 'exists') {
        if (!dataLocation(node.children[0]!) || dataLocation(node.children[0]!)!.kind === 'tag') { this.issue(node, msg('frank.exists')); }
        const child = children[0]!; value = { type: 'bool', boolean: child.exists, reasons: child.exists === undefined ? child.reasons : [] };
      } else { const child = children[0]!; this.requireNumber(child, node, 'abs'); value = this.externalOperation('abs', children, node, context) ?? (child.number ? { ...child, number: child.type === 'minecraft_int' ? rational(int32(child.number.numerator < 0n ? -child.number.numerator : child.number.numerator)) : rational(child.number.numerator < 0n ? -child.number.numerator : child.number.numerator, child.number.denominator) } : child); }
    }
    this.types.set(node, value.type); return value;
  }
  private externalOperation(operator: string, values: FrankValue[], node: Expression, context: EvaluationContext): FrankValue | undefined {
    if (!values.some(value => value.pythonRef) || values.some(value => value.type.startsWith('minecraft_')) || values.every(value => exactTypes.has(value.type))) { return undefined; }
    const supplied = context.operation?.(operator, values);
    if (supplied && 'error' in supplied) { this.issue(node, msg('m6.checkerError', { detail: supplied.error }), true); return unknownValue('any', msg('frank.python')); }
    return supplied;
  }
  private raw(node: Expression, context: EvaluationContext): FrankValue {
    const [name, body = ''] = node.value.split('\0');
    if (['py', 'python', 'py_def'].includes(name!)) {
      const supplied = context.pythonResult?.(node, context.sourceLine) ?? context.python?.get(node.value);
      if (supplied && 'error' in supplied) { this.issue(node, msg('m6.checkerError', { detail: supplied.error }), true); return unknownValue('any', msg('frank.python')); }
      return supplied ?? unknownValue('any', msg('frank.python'));
    }
    if (name === 'return') { if (!/^(?:int|bool|void|any)(?:\s*\|\s*(?:int|bool|void|any))*$/.test(body.trim())) { this.issue(node, msg('frank.return')); } return { type: 'any', reasons: [] }; }
    if (name === 'macro') { if (!/^\s*[a-z][a-z0-9_]*(?:\s*,\s*[a-z][a-z0-9_]*)*\s*$/.test(body)) { this.issue(node, msg('frank.macro')); } return { type: 'any', reasons: [] }; }
    if (name === 'context') { if (!body.trim() || words(body, 'comma').some(word => !/^\s*(?:as|at|positioned|rotated|facing|in|anchored)\s+\S/.test(word.value))) { this.issue(node, msg('frank.context')); } return { type: 'any', reasons: [] }; }
    const location = dataLocation(node)!; const args = location.arguments; const count = name === 'block' ? 4 : 2;
    if (args.length !== count) { this.issue(node, msg('frank.arguments', { '0': name!, '1': count })); }
    else {
      if (name === 'storage' && !isResource(args[0]!)) { this.issue(node, msg('frank.storage')); }
      if (['storage', 'entity', 'block'].includes(name!)) { this.backend.checkNbtPath(args.at(-1)!).forEach(issue => this.issue(node, msg('frank.nbtPath', { '0': issue.messageData ?? issue.message }))); }
      if (context.grammar) {
        const command = name === 'score' ? 'scoreboard players get ' + body.replace(/\s+/g, ' ').trim() : name === 'tag' ? `tag ${args[0]} add ${args[1]}` : 'data get ' + name + ' ' + body.replace(/\r?\n/g, ' ').trim();
        const parsed = this.backend.parseCommand(command, context.grammar);
        parsed.findings.filter(f => f.severity === 'error').forEach(f => this.issue(node, msg('m6.location', { detail: f.messageData ?? f.message })));
      }
    }
    const supplied = context.read?.(location, context.phase ?? 'unspecified');
    return supplied ? { ...supplied, location } : { ...unknownValue(name === 'score' ? 'minecraft_int' : name === 'tag' ? 'bool' : 'any', msg('m6.state', { kind: name!, phase: context.phase ?? 'unspecified' })), location };
  }
  private requireNumber(value: FrankValue, node: Expression, op: string) { if (value.type !== 'any' && !numberTypes.has(value.type)) { this.issue(node, msg('frank.numberOperand', { '0': op })); } }
  private requireBoolean(value: FrankValue, node: Expression, op: string) { if (value.type !== 'any' && value.type !== 'bool') { this.issue(node, msg('frank.booleanOperand', { '0': op })); } }
  private logic(op: string, a: FrankValue, b: FrankValue, node: Expression): FrankValue {
    this.requireBoolean(a, node, op); this.requireBoolean(b, node, op);
    const and = op === 'and' || op === '&&'; const decisive = and ? false : true;
    const boolean = a.boolean === decisive || b.boolean === decisive ? decisive : a.boolean !== undefined && b.boolean !== undefined ? !decisive : undefined;
    return { type: 'bool', boolean, reasons: boolean === undefined ? [...a.reasons, ...b.reasons] : [] };
  }
  private unary(op: string, value: FrankValue, node: Expression): FrankValue {
    if (op === 'not' || op === '!') { this.requireBoolean(value, node, op); return { type: 'bool', boolean: value.boolean === undefined ? undefined : !value.boolean, reasons: value.reasons }; }
    this.requireNumber(value, node, op);
    return value.number ? { ...value, number: op === '-' ? rational(value.type === 'minecraft_int' ? int32(-value.number.numerator) : -value.number.numerator, value.number.denominator) : value.number } : value;
  }
  private arithmeticType(a: FrankValue, b: FrankValue): string | undefined {
    if (exactTypes.has(a.type) && exactTypes.has(b.type)) { return a.type === 'real' || b.type === 'real' || a.type === 'literal' && a.number?.denominator !== 1n || b.type === 'literal' && b.number?.denominator !== 1n ? 'real' : 'int'; }
    if ((a.type === 'minecraft_int' && (b.type === 'minecraft_int' || b.type === 'literal' && b.number?.denominator === 1n)) || (b.type === 'minecraft_int' && a.type === 'literal' && a.number?.denominator === 1n)) { return 'minecraft_int'; }
    return undefined;
  }
  private arithmetic(op: string, a: FrankValue, b: FrankValue, node: Expression): FrankValue {
    this.requireNumber(a, node, op); this.requireNumber(b, node, op);
    if (['//', '%'].includes(op) && [a, b].some(value => value.type === 'complex')) { this.issue(node, msg('m6.unsupportedTypeOperation', { type: 'complex', operator: op })); }
    const type = this.arithmeticType(a, b);
    if (!type) { return { type: a.type === b.type ? a.type : 'any', reasons: [...a.reasons, ...b.reasons, msg('m6.mixed', { left: a.type, right: b.type })] }; }
    if (type === 'minecraft_int' && !integerSemantics.versions.includes(this.version ?? '')) { return unknownValue(type, msg('m6.integerVersion')); }
    if (['/', '//', '%'].includes(op) && b.number?.numerator === 0n) { return unknownValue(type, msg('m6.divisionZero')); }
    if (!a.number || !b.number) { return { type: op === '/' && type === 'int' ? 'real' : type, reasons: [...a.reasons, ...b.reasons] }; }
    if (type === 'minecraft_int' && [a, b].some(value => value.type === 'literal' && (value.number!.numerator < -2147483648n || value.number!.numerator > 2147483647n))) { return unknownValue(type, msg('m6.literalRange')); }
    try { return { type: op === '/' && type === 'int' ? 'real' : type, number: type === 'minecraft_int' ? rational(minecraftOperation(op, a.number.numerator, b.number.numerator)) : exactOperation(op, a.number, b.number), reasons: [] }; }
    catch { return unknownValue(type, msg('m6.divisionZero')); }
  }
  private compare(op: string, a: FrankValue, b: FrankValue, node: Expression): FrankValue {
    if (['<', '<=', '>', '>='].includes(op)) { for (const value of [a, b]) { if (['complex', 'quaternion'].includes(value.type)) { this.issue(node, msg('m6.unsupportedTypeOperation', { type: value.type, operator: op })); } } }
    const numeric = numberTypes.has(a.type) || numberTypes.has(b.type);
    if (numeric) { this.requireNumber(a, node, op); this.requireNumber(b, node, op); }
    else if (!['==', '!='].includes(op)) { this.requireNumber(a, node, op); this.requireNumber(b, node, op); }
    else if (a.type !== 'any' && b.type !== 'any' && a.type !== b.type) { this.issue(node, msg('frank.incompatible', { '0': op })); }
    if (numeric && !this.arithmeticType(a, b)) { return { type: 'bool', reasons: [...a.reasons, ...b.reasons, msg('m6.mixed', { left: a.type, right: b.type })] }; }
    let comparison: number | undefined;
    if (a.number && b.number) { const delta = a.number.numerator * b.number.denominator - b.number.numerator * a.number.denominator; comparison = delta < 0n ? -1 : delta > 0n ? 1 : 0; }
    else if (a.boolean !== undefined && b.boolean !== undefined) { comparison = a.boolean === b.boolean ? 0 : 1; }
    else if (a.string !== undefined && b.string !== undefined) { comparison = a.string === b.string ? 0 : 1; }
    const boolean = comparison === undefined ? undefined : ({ '<': comparison < 0, '<=': comparison <= 0, '>': comparison > 0, '>=': comparison >= 0, '==': comparison === 0, '!=': comparison !== 0 })[op];
    return { type: 'bool', boolean, reasons: boolean === undefined ? [...a.reasons, ...b.reasons] : [] };
  }
}
