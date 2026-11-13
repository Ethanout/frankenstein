import type { CommandGrammar, CommandTreeNode } from '../model/commands.js';
import type { CommandHole } from './model.js';
import { lexDialect } from './lexer.js';
import { parseExpression } from './expression.js';
import type { ParserBackend } from '../model/backend.js';
import { dialectText } from './messages.js';

const grammars = new WeakMap<CommandGrammar, CommandGrammar>();
const sourceParser = 'bolt_expressions:source';

/** Mirror the upstream data-driven source alternatives; evaluation remains an explicit build task. */
export function expressionCommandGrammar(grammar: CommandGrammar): CommandGrammar {
  const cached = grammars.get(grammar); if (cached) { return cached; }
  const tree = structuredClone(grammar.tree);
  const walk = (node: CommandTreeNode, ancestors: CommandTreeNode[], parsers: (string | undefined)[]) => {
    for (const child of Object.values(node.children ?? {})) {
      const chain = [...ancestors, node]; const ids = [...parsers, child.parser];
      let parent: CommandTreeNode | undefined;
      if (ids.at(-2) === 'minecraft:score_holder' && ids.at(-1) === 'minecraft:objective') { parent = chain.at(-2); }
      if (['minecraft:entity', 'minecraft:block_pos', 'minecraft:resource_location'].includes(ids.at(-2) ?? '') && ids.at(-1) === 'minecraft:nbt_path' && ids.at(-3) === undefined) { parent = chain.at(-3); }
      walk(child, chain, ids);
      if (parent?.children && !parent.children.var) {
        parent.children.var = { type: 'literal', children: { sourceValue: { ...structuredClone(child), parser: sourceParser, properties: {} } } };
        if (parent.childOrder) { parent.childOrder.push('var'); }
      }
    }
  };
  walk(tree, [], []);
  const value = { ...grammar, tree, revision: grammar.revision + ':bolt-expressions-1' }; grammars.set(grammar, value); return value;
}

export function expressionCommandHole(text: string, grammar: CommandGrammar, parser: ParserBackend, checkpoint?: () => void): CommandHole | undefined {
  const parsed = parser.parseCommand(text, expressionCommandGrammar(grammar), checkpoint);
  const node = parsed.command?.syntax?.nodes.find(node => node.parser === sourceParser);
  if (!node) { return undefined; }
  const tail = lexDialect(text.slice(node.range.start), checkpoint); const expression = parseExpression(tail, checkpoint);
  const end = tail[Math.max(0, expression.consumed - 1)]?.end ?? 0;
  return { range: { start: node.range.start, end: node.range.start + end }, source: { start: node.range.start, end: node.range.start + end },
    reason: dialectText('dialect.expressionHole') };
}
