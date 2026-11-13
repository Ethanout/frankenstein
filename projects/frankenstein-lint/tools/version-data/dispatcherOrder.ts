import type { CommandTreeNode } from '../../src/model/commands.js';

/** Literal lookup is exact; only competing argument children participate in ordered fallback. */
export function normalizedChildOrder(node: CommandTreeNode, registered: string[]): string[] {
  const literals = registered.filter(name => node.children?.[name]?.type === 'literal').sort();
  const argumentsInOrder = registered.filter(name => node.children?.[name]?.type === 'argument');
  return [...literals, ...argumentsInOrder];
}
