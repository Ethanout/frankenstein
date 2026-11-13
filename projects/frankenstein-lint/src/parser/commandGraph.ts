import { msg } from '../model/messages.js';
import { definitionId, type CommandGrammar, type CommandTreeNode, type CommandCapture, type CommandModel } from '../model/commands.js';
import type { ExpectedArgument, ParseStatus, SyntaxNode, SyntaxToken } from '../model/syntax.js';
import { argumentDescription } from './primitives.js';
import { parameterSpec, validateProperties } from './arguments.js';
import { CommandReader, SyntaxFailure } from './reader.js';
import { parserLimits } from './budget.js';
import { messageFields, type MessageValue } from '../model/text.js';

export interface GraphBranch {
  node: CommandTreeNode; path: string[]; cursor: number;
  captures: CommandCapture[]; tokens: SyntaxToken[]; nodes: SyntaxNode[];
  redirected: boolean; trace: CommandModel['trace'];
  schemaGaps?: CommandReader['schemaGaps'];
}
export interface GraphOutcome extends GraphBranch {
  messageData?: import('../model/messages.js').MessageDescriptor;
  status: ParseStatus; message?: string; at?: number; expected: ExpectedArgument[];
  /** Brigadier orders parse results by exhaustion, then exceptions, then registration order. */
  hasExceptions?: boolean;
}
interface Frame {
  branch: GraphBranch; candidates: ExpectedArgument[]; children: [string, CommandTreeNode][];
  index: number; potentials: GraphOutcome[]; failures: GraphOutcome[]; redirect?: boolean;
}
const resourceArguments = new Set(['minecraft:context_int_provider', 'minecraft:context_float_provider', 'minecraft:loot_table',
  'minecraft:loot_predicate', 'minecraft:loot_modifier', 'minecraft:dialog', 'minecraft:slot_source', 'minecraft:feature']);

function atPath(grammar: CommandGrammar, path: string[]): CommandTreeNode | undefined {
  let node: CommandTreeNode | undefined = grammar.tree;
  for (const part of path) { node = node?.children?.[part]; }
  return node;
}
function expectations(grammar: CommandGrammar, branch: GraphBranch): ExpectedArgument[] {
  // Following redirects here supplies editor candidates only. It never makes a command executable.
  const seen = new Set<CommandTreeNode>();
  while (branch.node.redirect !== undefined && !seen.has(branch.node)) {
    seen.add(branch.node);
    const node = atPath(grammar, branch.node.redirect);
    if (!node) { break; }
    branch = { ...branch, node, path: branch.node.redirect };
  }
  return Object.entries(branch.node.children ?? {}).map(([name, child]) => {
    const spec = parameterSpec(child.parser);
    const registry = child.properties?.registry ?? spec?.registry;
    const values = child.type === 'literal' ? [name] : [...(spec?.values ?? []), ...(spec?.suggestions?.(child.properties ?? {}, { version: grammar.version, catalogs: grammar.catalogs }) ?? []),
      ...(typeof registry === 'string' ? grammar.catalogs?.registries[registry] ?? [] : [])];
    return { name, definitionId: definitionId([...branch.path, name]), parser: child.parser,
      range: { start: branch.cursor, end: branch.cursor }, values,
      description: spec ? argumentDescription(child, spec) : child.type === 'literal' ? '命令关键字' : `尚未支持：${child.parser}` };
  });
}
export function graphFailure(branch: GraphBranch, status: ParseStatus, value: MessageValue, at: number, expected: ExpectedArgument[] = []): GraphOutcome {
  return { ...branch, status, ...messageFields(value), at, expected, hasExceptions: true };
}
function terminal(text: string, branch: GraphBranch, grammar: CommandGrammar): GraphOutcome {
  const exhausted = branch.cursor === text.length;
  const at = exhausted ? branch.cursor : branch.cursor + 1;
  return { ...branch, status: exhausted && branch.node.executable ? 'valid' : 'incomplete',
    ...messageFields(msg('parser.commandIncomplete')), at, expected: expectations(grammar, { ...branch, cursor: Math.min(at, text.length) }), hasExceptions: false };
}
function frame(text: string, grammar: CommandGrammar, branch: GraphBranch): Frame {
  const children: [string, CommandTreeNode][] = branch.node.childOrder
    ? branch.node.childOrder.map(name => [name, branch.node.children![name]!]) : Object.entries(branch.node.children ?? {});
  const word = text.slice(branch.cursor).split(' ')[0];
  const literal = children.find(([name, child]) => child.type === 'literal' && name === word);
  return { branch, candidates: expectations(grammar, branch), children: literal ? [literal] : children.filter(([, child]) => child.type === 'argument'),
    index: 0, potentials: [], failures: [] };
}
function choose(text: string, current: Frame): GraphOutcome {
  if (current.potentials.length) {
    return current.potentials.sort((a, b) => Number(b.cursor === text.length) - Number(a.cursor === text.length)
      || Number(!!a.hasExceptions) - Number(!!b.hasExceptions))[0]!;
  }
  const failures = current.failures;
  // Unknown parser capabilities prevent proving which branch the official parser would select.
  const capability = failures.find(outcome => outcome.status === 'unsupported' || outcome.status === 'limited');
  const failure = capability ?? (failures.length === 1 ? failures[0] : undefined);
  return { ...(failure ?? graphFailure(current.branch, current.branch.cursor === text.length ? 'incomplete' : 'invalid',
    msg("parser.commandUnknown"), current.branch.cursor, current.candidates)),
    expected: failures.length ? failures.flatMap(outcome => outcome.expected) : current.candidates };
}
function parseChild(text: string, grammar: CommandGrammar, current: Frame, name: string, child: CommandTreeNode, checkpoint?: () => void): GraphBranch {
  const branch = current.branch;
  const input = new CommandReader(text, grammar.version, checkpoint); input.cursor = branch.cursor;
  const start = input.cursor; const path = [...branch.path, name]; const spec = parameterSpec(child.parser);
  try {
    if (child.type === 'literal') { input.cursor += name.length; }
    else {
      if (!spec || Object.keys(child.properties ?? {}).some(key => !spec.properties.includes(key))) {
        throw new SyntaxFailure(start, msg('parser.commandCapability', { parser: child.parser ?? '', properties: JSON.stringify(child.properties ?? {}) }), false, true);
      }
      validateProperties(spec, child.properties ?? {}, start);
      spec.parse(input, child.properties ?? {}, { version: grammar.version, catalogs: grammar.catalogs });
    }
    const end = input.cursor;
    if (!input.end && input.char !== ' ') { throw new SyntaxFailure(end, msg("parser.commandSpace")); }
    const value = text.slice(start, end);
    const capture: CommandCapture = { occurrence: branch.captures.length, path, definitionId: definitionId(path), name,
      text: value, range: { start, end }, kind: child.type === 'literal' ? 'literal'
        : child.parser?.includes('resource') || child.parser === 'minecraft:function'
          || (resourceArguments.has(child.parser ?? '') && /^(?:[a-z0-9_.-]+:)?[a-z_][a-z0-9_./-]*$/.test(value)) ? 'resource'
          : child.parser === 'minecraft:nbt_path' ? 'nbt-path' : 'opaque' };
    return { node: child, path, cursor: end, captures: [...branch.captures, capture], schemaGaps: [...(branch.schemaGaps ?? []), ...input.schemaGaps],
      tokens: [...branch.tokens, ...(input.tokens.length ? input.tokens : [{ range: capture.range, kind: spec?.kind ?? 'keyword' as const }])],
      nodes: [...branch.nodes, { kind: child.type === 'literal' ? 'literal' : 'argument', range: capture.range, definitionId: capture.definitionId, parser: child.parser,
        children: input.nodes.length ? input.nodes : undefined }],
      redirected: false, trace: [...branch.trace, { occurrence: capture.occurrence, definitionId: capture.definitionId, range: capture.range,
        transition: branch.redirected ? 'redirect' : branch.captures.length ? 'descend' : 'start' }] };
  } catch (error) {
    if (!(error instanceof SyntaxFailure)) { throw error; }
    const candidates = current.candidates.filter(candidate => candidate.definitionId === definitionId(path))
      .map(candidate => ({ ...candidate, range: { start, end: Math.max(start, input.cursor) } }));
    current.failures.push({ ...graphFailure(branch, error.limited ? 'limited' : error.unsupported ? 'unsupported' : error.incomplete ? 'incomplete' : 'invalid',
      error.messageData ?? error.message, error.offset, candidates), tokens: [...branch.tokens, ...input.tokens], schemaGaps: [...(branch.schemaGaps ?? []), ...input.schemaGaps],
      nodes: [...branch.nodes, { kind: 'argument', range: { start, end: Math.max(error.offset, input.cursor) }, definitionId: definitionId(path), parser: child.parser,
        children: [...input.nodes, { kind: error.incomplete ? 'missing' : 'error', range: { start: error.offset, end: Math.max(error.offset, input.cursor) } }] }] });
    throw error;
  }
}

/** Bounded stack machine matching Brigadier's parseNodes; editor recovery does not select a different branch. */
export function traverseCommand(text: string, grammar: CommandGrammar, initial: GraphBranch, checkpoint?: () => void): GraphOutcome {
  const stack = [frame(text, grammar, initial)]; let steps = 0;
  let returned: GraphOutcome | undefined;
  while (stack.length) {
    checkpoint?.();
    const current = stack.at(-1)!;
    if (++steps > parserLimits.graphSteps || current.branch.captures.length > parserLimits.captures) {
      return graphFailure(current.branch, 'limited', msg("parser.commandBudget"), current.branch.cursor);
    }
    if (returned) {
      if (current.redirect) { stack.pop(); continue; }
      current.potentials.push(returned); returned = undefined;
    }
    if (current.index >= current.children.length) { returned = choose(text, current); stack.pop(); continue; }
    const [name, child] = current.children[current.index++]!;
    let next: GraphBranch;
    try { next = parseChild(text, grammar, current, name, child, checkpoint); }
    catch (error) { if (error instanceof SyntaxFailure) { continue; } throw error; }
    const remaining = text.length - next.cursor;
    if (remaining < (child.redirect !== undefined ? 1 : 2)) { current.potentials.push(terminal(text, next, grammar)); continue; }
    next.cursor++; // Brigadier skips one separator, not arbitrary whitespace.
    if (child.redirect !== undefined) {
      const destination = atPath(grammar, child.redirect);
      if (!destination) { return graphFailure(next, 'unsupported', msg("parser.redirect"), next.cursor); }
      next = { ...next, node: destination, path: child.redirect, redirected: true };
      current.redirect = true;
    }
    stack.push(frame(text, grammar, next));
  }
  return returned!;
}
