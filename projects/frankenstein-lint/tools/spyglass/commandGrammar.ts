import { createHash } from 'node:crypto';
import * as core from '@spyglassmc/core';
import { dependency } from '@spyglassmc/java-edition';
import { minecraftCapabilities } from '../../src/version/minecraftVersion.js';
import type { CommandGrammar } from '../../src/model/commands.js';
import { assertCommandTree as assertOwnedTree } from '../../src/version/commandTree.js';
export { grammarKey } from '../../src/model/commands.js';
export type { CommandGrammar } from '../../src/model/commands.js';

/** Structured-cloneable command data. The revision identifies content, not a fetch time. */
export type GrammarResult = { grammar: CommandGrammar; reason?: never } | { grammar?: never; reason: string };
type SummaryLoader = (version: string) => Promise<{ commands?: unknown }>;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function isReleaseVersion(version: string): version is dependency.ReleaseVersion {
  return /^\d+\.\d+(?:\.\d+)?$/.test(version);
}

/** Validate external data before passing it to the version patches in Java Edition. */
export function assertCommandTree(value: unknown): asserts value is dependency.McmetaCommands {
  let count = 0;
  const visit = (node: unknown, depth: number, rootChild = false): void => {
    if (++count > 100_000 || depth > 128) { throw new Error('命令树超过结构上限。'); }
    if (!record(node) || !['root', 'literal', 'argument'].includes(String(node.type))) { throw new Error('命令树节点类型无效。'); }
    if (rootChild && node.type !== 'literal') { throw new Error('命令树根节点的子项必须是 literal。'); }
    if (depth > 0 && node.type === 'root') { throw new Error('命令树只允许一个根节点。'); }
    if (node.type === 'argument' && (typeof node.parser !== 'string' || !node.parser)) { throw new Error('命令参数缺少 parser。'); }
    if (node.executable !== undefined && typeof node.executable !== 'boolean') { throw new Error('命令树 executable 必须是布尔值。'); }
    if (node.redirect !== undefined && (!Array.isArray(node.redirect) || node.redirect.length !== 1 || typeof node.redirect[0] !== 'string')) {
      throw new Error('命令树 redirect 必须包含一个目标名称。');
    }
    if (node.properties !== undefined && !record(node.properties)) { throw new Error('命令参数 properties 必须是对象。'); }
    if (node.children !== undefined) {
      if (!record(node.children)) { throw new Error('命令树 children 必须是对象。'); }
      for (const child of Object.values(node.children)) { visit(child, depth + 1, depth === 0); }
    }
  };
  if (!record(value) || value.type !== 'root' || !record(value.children) || !Object.keys(value.children).length) {
    throw new Error('命令树必须包含非空的 root.children。');
  }
  visit(value, 0);
}

export function commandGrammar(version: string, tree: unknown): CommandGrammar {
  if (!isReleaseVersion(version)) { throw new Error('目标版本必须是明确的 Minecraft Java 正式版本号。'); }
  assertCommandTree(tree);
  assertOwnedTree(tree);
  return { version, tree, revision: createHash('sha256').update(JSON.stringify(tree)).digest('hex') };
}

/** Validation and conversion to the temporary upstream contract stay inside this adapter. */
export function upstreamGrammar(grammar: CommandGrammar): dependency.McmetaCommands {
  const tree: unknown = grammar.tree;
  assertCommandTree(tree);
  return tree;
}

/** Successful loads are shared for this session; failures may be retried on the next scan. */
export class CommandGrammarLoader {
  private readonly pending = new Map<string, Promise<GrammarResult>>();
  private readonly loadSummary: SummaryLoader;

  constructor(externals: core.Externals, loadSummary?: SummaryLoader) {
    this.loadSummary = loadSummary ?? (version => dependency.getMcmetaSummary(externals, core.Logger.noop(), version));
  }

  load(version: string): Promise<GrammarResult> {
    if (!version) { return Promise.resolve({ reason: '未设置 frankenstein.minecraftVersion，命令语法和命令相关规范未检查。' }); }
    if (!isReleaseVersion(version)) { return Promise.resolve({ reason: `目标版本 '${version}' 尚无适用的命令适配；命令相关检查未执行。请指定明确的正式版本号。` }); }
    if (!minecraftCapabilities(version)) { return Promise.resolve({ reason: `Minecraft ${version} 不在目标范围 1.20.5–1.21.11 或 26.1–26.3 内，命令相关检查未执行。` }); }
    const existing = this.pending.get(version);
    if (existing) { return existing; }
    const result = Promise.resolve().then(() => this.fetchVersion(version));
    this.pending.set(version, result);
    return result;
  }

  private async fetchVersion(version: string): Promise<GrammarResult> {
    try { return { grammar: commandGrammar(version, (await this.loadSummary(version)).commands) }; }
    catch (error) {
      this.pending.delete(version);
      return { reason: `无法加载 Minecraft ${version} 的命令数据：${error instanceof Error ? error.message : String(error)}。命令相关检查未执行。` };
    }
  }
}
