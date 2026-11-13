import { msg } from '../model/messages.js';
import type { CommandGrammar, CommandModel } from '../model/commands.js';
import type { ParsedCommand } from '../model/backend.js';
import { schemaParameters } from './capabilities.js';
import { macroParameters } from './values.js';
import { graphFailure, traverseCommand, type GraphBranch, type GraphOutcome } from './commandGraph.js';
import { parserLimits } from './budget.js';
import type { SyntaxNode } from '../model/syntax.js';
import { messageFields } from '../model/text.js';


/** Traverse immutable command definitions; redirects are edges, never expanded trees. */
export function parseOwnedCommand(text: string, grammar: CommandGrammar, checkpoint?: () => void): ParsedCommand {
  checkpoint?.();
  const initial: GraphBranch = { node: grammar.tree, path: [], cursor: 0,
    captures: [], tokens: [], nodes: [], redirected: false, trace: [] };
  if (text.length > parserLimits.input) { return result(text, graphFailure(initial, 'limited', msg("parser.commandLength"), parserLimits.input)); }
  if (text.trimStart().startsWith('$')) {
    const macro = macroParameters(text);
    if (macro.issues.length) { return result(text, graphFailure(initial, 'invalid', macro.issues[0]!.messageData ?? macro.issues[0]!.message, macro.issues[0]!.start)); }
    const holes = [...text.matchAll(/\$\(([^)]*)\)/g)].map(match => ({ kind: 'macro' as const, range: { start: match.index!, end: match.index! + match[0].length } }));
    const staticStart = initial.cursor + 1;
    const holeStart = holes[0]!.range.start;
    const boundary = text.lastIndexOf(' ', holeStart) + 1;
    const prefix = parseOwnedCommand(text.slice(staticStart, Math.max(staticStart, boundary)), grammar, checkpoint).command;
    const shift = (range: { start: number; end: number }) => ({ start: range.start + staticStart, end: range.end + staticStart });
    const shiftNode = (node: SyntaxNode): SyntaxNode => ({ ...node, range: shift(node.range), children: node.children?.map(shiftNode) });
    const captures = prefix?.captures.map(capture => ({ ...capture, range: shift(capture.range) })) ?? [];
    return result(text, { ...initial, captures, trace: prefix?.trace.map(step => ({ ...step, range: shift(step.range) })) ?? [],
      status: 'dynamic', nodes: [...(prefix?.syntax?.nodes.filter(node => node.kind === 'literal' || node.kind === 'argument') ?? []).map(shiftNode), ...holes],
      tokens: [...(prefix?.syntax?.tokens ?? []).map(token => ({ ...token, range: shift(token.range) })), ...holes.map(hole => ({ range: hole.range, kind: 'macro' as const }))], expected: [],
      ...messageFields(msg('parser.macroDynamic')), at: initial.cursor });
  }
  return result(text, traverseCommand(text, grammar, initial, checkpoint));
}

function result(text: string, outcome: GraphOutcome): ParsedCommand {
  const complete = outcome.status === 'valid';
  const unsupported = ['unsupported', 'limited', 'dynamic'].includes(outcome.status);
  const at = outcome.at ?? text.length;
  const findings: ParsedCommand['findings'] = complete || unsupported ? [] : [{ code: 'MC_SYNTAX', severity: 'error',
    range: { start: at, end: at }, message: outcome.message ?? '命令无效。', messageData: outcome.messageData }];
  const nodes = [...outcome.nodes];
  if (!complete && !unsupported) { nodes.push({ kind: outcome.status === 'incomplete' ? 'missing' : 'error', range: { start: at, end: text.length } }); }
  const command: CommandModel = { complete, captures: outcome.captures, trace: outcome.trace,
    diagnostics: findings.map(f => ({ range: f.range, message: f.message, messageData: f.messageData, severity: f.severity })),
    syntax: { status: outcome.status, consumed: outcome.cursor, nodes, tokens: outcome.tokens, expected: outcome.expected } };
  return { complete, command, findings, schemaGaps: [...(outcome.schemaGaps ?? []), ...outcome.nodes.filter(node => node.parser && schemaParameters.has(node.parser)
    && !(node.parser.startsWith('minecraft:context_') && outcome.captures.some(capture => capture.range.start === node.range.start && capture.kind === 'resource'))).map(node => ({ ...node.range,
    reason: messageFields(msg('parser.schemaUnchecked', { parser: node.parser! })).message, reasonData: msg('parser.schemaUnchecked', { parser: node.parser! }) }))], unchecked: unsupported ? outcome.message : undefined, uncheckedData: unsupported ? outcome.messageData : undefined,
    coverageCode: outcome.status === 'dynamic' ? 'DYNAMIC_MACRO' : outcome.status === 'limited' ? 'RESOURCE_LIMIT' : unsupported ? 'UNSUPPORTED_PARSER' : undefined };
}
