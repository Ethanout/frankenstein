import { parser } from '@lezer/python';
import { dialectText, type DialectDetail } from './messages.js';
import type { FileInput } from '../model/project.js';
import type { StringValue } from './model.js';
import { concatenateStrings, stringValue } from './strings.js';

type Node = ReturnType<typeof parser.parse>['topNode'];
type Binding = ({ kind: 'constructor' | 'module' | 'container' } | { kind: 'strings'; values: StringValue[]; mutable: boolean }) & { invalid?: boolean };
type Scope = Map<string, Binding | undefined>;
export interface PythonCommandSource { values: StringValue[]; start: number; end: number }
export interface PythonExtraction { commands: PythonCommandSource[]; gaps: { start: number; end: number; detail: DialectDetail }[]; recognized: boolean }

const children = (node: Node): Node[] => {
  const result: Node[] = []; for (let child = node.firstChild; child; child = child.nextSibling) { result.push(child); } return result;
};

/** Python owns scopes and expression boundaries; frank owns only Beet-specific provenance. */
export function pythonCommandSources(file: FileInput, checkpoint?: () => void): PythonExtraction {
  const result: PythonExtraction = { commands: [], gaps: [], recognized: false };
  const tree = parser.parse(file.text); let visits = 0;
  const source = (node: Node) => file.text.slice(node.from, node.to);
  const gap = (node: Node, detail: DialectDetail) => result.gaps.push({ start: node.from, end: node.to, detail });
  const tick = () => { checkpoint?.(); if (++visits > 200000) { throw Error('PYTHON_BUDGET'); } };
  let stringDepth = 0;
  const strings = (node: Node | undefined, scope: Scope): StringValue[] | undefined => {
    if (!node) { return undefined; } tick();
    if (++stringDepth > 128) { stringDepth--; throw Error('PYTHON_BUDGET'); }
    try { return stringContents(node, scope); } finally { stringDepth--; }
  };
  const stringContents = (node: Node, scope: Scope): StringValue[] | undefined => {
    if (node.name === 'VariableName') {
      const value = scope.get(source(node));
      return value?.kind === 'strings' && !value.invalid ? value.values.map(value => ({ ...value, segments: value.segments.map(segment => ({ ...segment,
        precision: segment.precision === 'exact' ? 'approximate' : segment.precision })) })) : undefined;
    }
    if (node.name === 'String' || node.name === 'FormatString') {
      const raw = source(node); const opening = /^([rRuUbBfF]*)("""|'''|"|')/.exec(raw);
      if (!opening || opening[1]!.toLowerCase().includes('b')) { return undefined; }
      const start = node.from + opening[0].length; const closed = raw.endsWith(opening[2]!); const end = node.to - (closed ? opening[2]!.length : 0);
      if (node.name !== 'FormatString') { return [stringValue(file.uri, file.text, { kind: 'string', text: raw, start: node.from, end: node.to,
        prefix: opening[1], content: { start, end }, closed })]; }
      const values: StringValue[] = []; let cursor = start;
      const literal = (to: number) => { if (cursor >= to) { return; } values.push(stringValue(file.uri, file.text, { kind: 'string', text: '', start: cursor, end: to,
        prefix: opening[1], content: { start: cursor, end: to }, closed: true })); };
      for (const replacement of children(node).filter(child => child.name === 'FormatReplacement')) {
        literal(replacement.from); const text = source(replacement);
        values.push({ text, dynamic: true, segments: [{ generated: { start: 0, end: text.length }, precision: 'hole', sources: [{ uri: file.uri, range: { start: replacement.from, end: replacement.to } }] }] });
        cursor = replacement.to;
      }
      literal(end);
      if (!values.length) { values.push(stringValue(file.uri, file.text, { kind: 'string', text: raw, start: node.from, end: node.to,
        prefix: opening[1], content: { start, end }, closed })); }
      return [concatenateStrings(values)];
    }
    if (node.name === 'BinaryExpression') {
      const parts = children(node); const left = strings(parts[0], scope); const right = strings(parts[2], scope);
      return parts[1] && source(parts[1]) === '+' && left?.length === 1 && right?.length === 1 ? [concatenateStrings([...left, ...right])] : undefined;
    }
    if (node.name === 'ContinuedString') {
      const values = children(node).map(child => strings(child, scope));
      return values.every(value => value?.length === 1) ? [concatenateStrings(values.flatMap(value => value!))] : undefined;
    }
    if (node.name === 'ParenthesizedExpression') { return strings(children(node).find(child => !['(', ')'].includes(child.name)), scope); }
    if (['ArrayExpression', 'TupleExpression'].includes(node.name)) {
      const values: StringValue[] = [];
      for (const child of children(node).filter(child => !['[', ']', '(', ')', ','].includes(child.name))) {
        const value = strings(child, scope); if (!value || value.length !== 1) { return undefined; } values.push(...value);
      }
      return values;
    }
    return undefined;
  };
  const binding = (node: Node | undefined, scope: Scope, depth = 0): Binding | undefined => {
    if (!node) { return undefined; } tick(); if (depth > 128) { throw Error('PYTHON_BUDGET'); }
    if (node.name === 'VariableName') { const value = scope.get(source(node)); return value?.invalid ? undefined : value; }
    const parts = children(node);
    if (node.name === 'MemberExpression' && parts[0] && source(parts.at(-1)!) === 'Function' && binding(parts[0], scope, depth + 1)?.kind === 'module') { return { kind: 'constructor' }; }
    const values = strings(node, scope); return values ? { kind: 'strings', values, mutable: node.name === 'ArrayExpression' } : undefined;
  };
  const invalidate = (node: Node, scope: Scope, depth = 0): void => {
    tick(); if (depth > 128) { throw Error('PYTHON_BUDGET'); }
    if (node.name === 'CallExpression') {
      for (const child of children(node).filter(child => child.name === 'ArgList')) { invalidate(child, scope, depth + 1); }
      return;
    }
    if (node.name === 'VariableName') {
      const value = scope.get(source(node));
      if (value && (value.kind !== 'strings' || value.mutable)) { value.invalid = true; }
    }
    for (const child of children(node)) { invalidate(child, scope, depth + 1); }
  };
  const emit = (node: Node, scope: Scope) => {
    const values = strings(node, scope); result.recognized = true;
    if (values) { result.commands.push({ values, start: node.from, end: node.to }); }
    else { gap(node, dialectText('dialect.dynamicContainer')); }
  };
  const call = (node: Node, scope: Scope): Binding | undefined => {
    const parts = children(node); const callee = parts[0]; const args = parts.find(child => child.name === 'ArgList');
    if (!callee || !args) { return undefined; }
    const values = children(args).filter(child => !['(', ')', ','].includes(child.name));
    let contents = values[0];
    if (values[1]?.name === 'AssignOp') {
      if (!['source', 'lines'].includes(contents ? source(contents) : '')) { contents = undefined; }
      else { contents = values[2]; }
    }
    if (contents?.name === 'KeywordArg') { contents = children(contents).at(-1); }
    if (binding(callee, scope)?.kind === 'constructor') { if (contents) { emit(contents, scope); } result.recognized = true; return { kind: 'container' }; }
    if (callee.name !== 'MemberExpression') {
      invalidate(args, scope);
      // Opaque calls can mutate captured/global lists even without an explicit argument.
      for (const value of scope.values()) { if (value?.kind === 'strings' && value.mutable) { value.invalid = true; } }
      return undefined;
    }
    const member = children(callee); const method = source(member.at(-1)!); let receiver = member[0];
    const lines = receiver?.name === 'MemberExpression' && source(children(receiver).at(-1)!) === 'lines';
    if (lines) { receiver = children(receiver!)[0]; }
    if (binding(receiver, scope)?.kind === 'container' && (['append', 'prepend'].includes(method) || lines && method === 'extend') && contents) { emit(contents, scope); }
    else { invalidate(callee, scope); invalidate(args, scope); }
    return undefined;
  };
  const importBindings = (node: Node, scope: Scope) => {
    const parts = children(node); const from = parts[0]?.name === 'from'; const marker = parts.findIndex(child => child.name === 'import');
    const module = from ? parts.slice(1, marker).map(source).join('') : undefined;
    for (let i = marker + 1; i < parts.length; i++) {
      const item = parts[i]!; if (item.name !== 'VariableName') { continue; }
      const imported = source(item); const alias = parts[i + 1]?.name === 'as' ? parts[i + 2] : item;
      if (!alias) { continue; }
      scope.set(source(alias), from ? module === 'beet' && imported === 'Function' ? { kind: 'constructor' } : undefined
        : imported === 'beet' ? { kind: 'module' } : undefined);
      if (module === 'beet' || imported === 'beet') { result.recognized = true; }
      if (alias !== item) { i += 2; }
    }
  };
  const assignedNames = (node: Node, names = new Set<string>(), depth = 0): Set<string> => {
    tick(); if (depth > 128) { throw Error('PYTHON_BUDGET'); }
    if (['FunctionDefinition', 'ClassDefinition'].includes(node.name)) { const name = children(node).find(child => child.name === 'VariableName'); if (name) { names.add(source(name)); } return names; }
    if (node.name === 'AssignStatement' || node.name === 'UpdateStatement') {
      for (const child of children(node)) { if (['AssignOp', 'UpdateOp'].includes(child.name)) { break; } if (child.name === 'VariableName') { names.add(source(child)); } }
    }
    if (node.name === 'ForStatement') { for (const child of children(node).slice(1)) { if (child.name === 'in') { break; } if (child.name === 'VariableName') { names.add(source(child)); } } }
    if (node.name === 'WithStatement') { const parts = children(node); parts.forEach((child, index) => { if (child.name === 'as' && parts[index + 1]?.name === 'VariableName') { names.add(source(parts[index + 1]!)); } }); }
    if (node.name === 'ImportStatement') { const bindings: Scope = new Map(); importBindings(node, bindings); bindings.forEach((_value, name) => names.add(name)); }
    for (const child of children(node)) { assignedNames(child, names, depth + 1); } return names;
  };
  const walk = (node: Node, scope: Scope, depth: number) => {
    tick(); if (depth > 128) { gap(node, dialectText('dialect.pythonDepth')); return; }
    if (node.type.isError) { return; } // General Python syntax diagnostics belong to the Python language service.
    if (node.name === 'ImportStatement') { importBindings(node, scope); return; }
    if (node.name === 'AssignStatement') {
      const parts = children(node); const value = parts.at(-1);
      const resolved = value?.name === 'CallExpression' ? call(value, scope) : binding(value, scope);
      if (!resolved && value?.name === 'CallExpression') { for (const child of children(value)) { walk(child, scope, depth + 1); } }
      for (const child of parts.slice(0, -1)) {
        if (child.name === 'VariableName') { scope.set(source(child), resolved); }
        else if (child.name === 'MemberExpression') { invalidate(child, scope); }
      } return;
    }
    if (node.name === 'UpdateStatement') { const name = children(node)[0]; if (name?.name === 'VariableName') { scope.set(source(name), undefined); } return; }
    if (node.name === 'FunctionDefinition' || node.name === 'ClassDefinition' || node.name === 'LambdaExpression') {
      const parts = children(node); const name = parts.find(child => child.name === 'VariableName'); if (name) { scope.set(source(name), undefined); }
      const body = parts.find(child => child.name === 'Body'); if (!body) { return; }
      const local = new Map(scope); for (const name of assignedNames(body)) { local.set(name, undefined); }
      const params = parts.find(child => child.name === 'ParamList');
      for (const param of params ? children(params).filter(child => child.name === 'VariableName') : []) { local.set(source(param), undefined); }
      walk(body, local, depth + 1); return;
    }
    if (['IfStatement', 'ForStatement', 'WhileStatement', 'TryStatement', 'WithStatement', 'MatchStatement'].includes(node.name)) {
      for (const body of children(node).filter(child => child.name === 'Body')) {
        const local = new Map(scope);
        if (node.name === 'ForStatement' || node.name === 'WithStatement') { for (const name of assignedNames(node)) { local.set(name, undefined); } }
        walk(body, local, depth + 1);
      }
      for (const name of assignedNames(node)) { scope.set(name, undefined); } return;
    }
    if (node.name === 'CallExpression') { if (!call(node, scope)) { for (const child of children(node)) { walk(child, scope, depth + 1); } } return; }
    for (const child of children(node)) { walk(child, scope, depth + 1); }
  };
  try { walk(tree.topNode, new Map(), 0); }
  catch (error) { if (!(error instanceof Error) || error.message !== 'PYTHON_BUDGET') { throw error; } gap(tree.topNode, dialectText('dialect.pythonTraversal')); }
  return result;
}
