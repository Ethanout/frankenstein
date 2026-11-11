/** 唯一的上游适配层。版本相关命令/schema 检查由 Spyglass VS Code 扩展提供。
 * 本层只调用公开导出，不依赖语言服务器内部对象，也不执行文档中的 Python。 */
import * as core from '@spyglassmc/core';
import * as mcdoc from '@spyglassmc/mcdoc';
import * as nbt from '@spyglassmc/nbt';
import * as mcfunction from '@spyglassmc/mcfunction';
import { TextDocument } from 'vscode-languageserver-textdocument';

const meta = new core.MetaRegistry();
mcdoc.initialize({ meta });
const snippetUri = 'file:///frank-expression';

/** 上游语法解析只需要当前片段，不向它开放磁盘、依赖下载或归档解压。
 * 这是 ParserContext 所需的只读文件服务，不创建完整的 Spyglass Project。 */
function snippetFiles(text: string): core.FileService {
  const ensureSnippet = (uri: string): void => { if (uri !== snippetUri) { throw new Error('此解析上下文仅包含当前 frank 片段。'); } };
  return {
    register() { throw new Error('片段文件服务只读，不支持注册外部协议。'); },
    unregister() { throw new Error('片段文件服务只读，不支持移除协议。'); },
    async hash(uri) { ensureSnippet(uri); return text; },
    async readFile(uri) { ensureSnippet(uri); return new TextEncoder().encode(text); },
    listFiles() { return [snippetUri]; }, listRoots() { return []; },
    async mapToDisk() { return undefined; }, mapFromDisk(uri) { return uri; },
  };
}

function context(text: string): core.ParserContext {
  return {
    config: core.VanillaConfig, doc: TextDocument.create(snippetUri, 'frank', 0, text),
    err: new core.ErrorReporter('Spyglass'), fs: snippetFiles(text), isDebugging: false, logger: core.Logger.noop(), meta,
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
