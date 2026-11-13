/** Temporary value parser adapter. No editor extension or project code is executed. */
import * as core from '@spyglassmc/core';
import * as mcdoc from '@spyglassmc/mcdoc';
import * as nbt from '@spyglassmc/nbt';
import * as mcfunction from '@spyglassmc/mcfunction';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { snippetFiles } from './snippetFiles.js';

const meta = new core.MetaRegistry();
mcdoc.initialize({ meta });
const snippetUri = 'file:///frank-expression';

function context(text: string): core.ParserContext {
  return {
    config: core.VanillaConfig, doc: TextDocument.create(snippetUri, 'frank', 0, text),
    err: new core.ErrorReporter('Spyglass'), fs: snippetFiles(snippetUri, text), isDebugging: false, logger: core.Logger.noop(), meta,
    profilers: core.ProfilerFactory.noop(), project: {}, roots: [],
  };
}

export interface UpstreamIssue { start: number; end: number; message: string }
export function checkNbtPath(text: string): UpstreamIssue[] {
  // 带宏的路径依赖替换后的参数；不将临时占位写法误判为合法的实际 NBT 路径。
  if (text.includes('$(')) { return []; }
  const ctx = context(text);
  const src = new core.Source(text);
  nbt.parser.path(src, ctx);
  src.skipWhitespace();
  const issues = ctx.err.errors.map(e => ({ ...e.range, message: e.message }));
  if (src.canRead()) { issues.push({ start: src.cursor, end: text.length, message: 'NBT 路径未完整解析。' }); }
  return issues;
}

/** Return exact compound-key paths only. Filters and list indices need runtime alias analysis. */
export function nbtPathKeys(text: string): string[] | undefined {
  if (text.includes('$(')) { return undefined; }
  const ctx = context(text);
  const src = new core.Source(text);
  const node = nbt.parser.path(src, ctx);
  src.skipWhitespace();
  if (typeof node !== 'object' || src.canRead() || ctx.err.errors.length || !node.children.length
    || node.children.some(child => child.type !== 'nbt:path/key')) { return undefined; }
  return node.children.map(child => (child as nbt.NbtPathKeyNode).children[0].value);
}

export function macroParameters(text: string): { names: string[]; issues: UpstreamIssue[] } {
  if (!text.trimStart().startsWith('$')) { return { names: [], issues: [] }; }
  const ctx = context(text);
  const node = mcfunction.macro()(new core.Source(text.trimStart()), ctx);
  const names = new Set<string>();
  const visit = (ast: core.AstNode): void => {
    if (ast.type === 'mcfunction:macro/argument') {
      const source = text.trimStart().slice(ast.range.start, ast.range.end);
      names.add(source.replace(/^\$\(/, '').replace(/\)$/, ''));
    }
    ast.children?.forEach(visit);
  };
  visit(node);
  return { names: [...names], issues: ctx.err.errors.map(e => ({ ...e.range, message: e.message })) };
}

const nbtTypes: Record<string, mcdoc.McdocType> = {
  byte: { kind: 'byte' }, short: { kind: 'short' }, int: { kind: 'int' }, long: { kind: 'long' },
  float: { kind: 'float' }, double: { kind: 'double' }, string: { kind: 'string' },
  list: { kind: 'list', item: { kind: 'any' } }, compound: { kind: 'struct', fields: [] },
  byte_array: { kind: 'byte_array' }, int_array: { kind: 'int_array' }, long_array: { kind: 'long_array' },
};

export function nbtType(name: string): mcdoc.McdocType | undefined {
  return name.startsWith('minecraft_') ? nbtTypes[name.slice(10)] : undefined;
}
export function describeNbtType(name: string): string | undefined {
  const type = nbtType(name);
  return type ? mcdoc.McdocType.toString(type) : undefined;
}

/** mcdoc 的 NBT 数值类别/范围模型负责界限比较；不把数学 real 改为浮点求值。 */
export function fitsNbtInteger(typeName: string, literal: string): boolean | undefined {
  const type = nbtType(typeName);
  if (!type || !['byte', 'short', 'int', 'long'].includes(type.kind)) { return undefined; }
  if (!/^[+-]?\d+$/.test(literal)) { return false; }
  const bits = { byte: 8n, short: 16n, int: 32n, long: 64n }[type.kind as 'int'];
  const half = 1n << (bits - 1n);
  return mcdoc.NumericRange.isInRange({ kind: 0b00, min: -half, max: half - 1n }, BigInt(literal));
}
