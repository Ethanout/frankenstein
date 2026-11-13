import { createHash } from 'node:crypto';
import { assertCommandTree } from '../../version/commandTree.js';
import type { CommandGrammar } from '../../model/commands.js';

export { assertCommandTree } from '../../version/commandTree.js';
export function commandGrammar(version: string, tree: unknown): CommandGrammar {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) { throw Error('目标版本必须是明确的 Minecraft Java 正式版本号。'); }
  assertCommandTree(tree);
  return { version, tree, revision: createHash('sha256').update(JSON.stringify(tree)).digest('hex') };
}
