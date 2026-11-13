import type { CommandGrammar, CommandModel } from '../model/commands.js';
import type { SourceRange } from '../model/source.js';
import { parseOwnedCommand } from './commands.js';
import { parameterSpec } from './arguments.js';
import type { SyntaxToken } from '../model/syntax.js';
import type { Completion } from '../model/editor.js';
import type { ParserBackend } from '../model/backend.js';
import type { CommandTreeNode } from '../model/commands.js';
import { msg, renderMessage, type Locale, type MessageKey } from '../model/messages.js';

export interface CommandCompletions { items: Completion[]; complete: boolean; reason?: string }
export function commandCompletions(text: string, offset: number, grammar: CommandGrammar, parsed?: CommandModel,
  parse: ParserBackend['parseCommand'] = parseOwnedCommand, checkpoint?: () => void, locale: Locale = 'zh-cn'): CommandCompletions {
  const cursor = Math.max(0, Math.min(offset, text.length));
  const command = parsed ?? parse(text, grammar, checkpoint).command;
  const capture = command?.captures.find(capture => capture.range.start <= cursor && cursor <= capture.range.end);
  const argument = capture?.kind !== 'literal' && capture ? capture : command?.syntax?.expected.find(candidate => candidate.parser && candidate.range.start <= cursor);
  if (argument) {
    let definition: CommandTreeNode | undefined = grammar.tree;
    for (const part of JSON.parse(argument.definitionId) as string[]) { definition = definition?.children?.[part]; }
    if (definition?.parser) {
      const nested = parameterSpec(definition.parser)?.complete?.(text.slice(argument.range.start), cursor - argument.range.start, definition.properties ?? {}, grammar);
      if (nested) { return { ...nested, items: nested.items.map(item => ({ ...item, range: { start: item.range.start + argument.range.start, end: item.range.end + argument.range.start } })),
        reason: nested.reasonData ? renderMessage(nested.reasonData, locale) : nested.reason,
        complete: nested.complete && !['unsupported', 'limited', 'dynamic'].includes(command?.syntax?.status ?? 'unsupported') }; }
    }
  }
  const start = capture?.range.start ?? (text.slice(0, cursor).search(/\S*$/));
  const end = capture?.range.end ?? cursor + (/^[^\s]*/.exec(text.slice(cursor))?.[0].length ?? 0);
  const prefix = text.slice(start, cursor);
  const result = parse(text.slice(0, start), grammar, checkpoint);
  const candidates = result.command?.syntax?.expected ?? [];
  const items = new Map<string, Completion>();
  for (const candidate of candidates) {
    const spec = parameterSpec(candidate.parser);
    const registryValues = candidate.values.filter(value => value.includes(':'));
    for (const value of candidate.values) {
      if (!value.startsWith(prefix) && !(value.startsWith('minecraft:') && value.slice(10).startsWith(prefix))) { continue; }
      items.set(value, { label: value, text: value, range: { start, end }, detail: candidate.parser ? parameterDescription(candidate.parser, locale) : candidate.description,
        source: registryValues.includes(value) ? 'registry' : 'syntax' });
    }
    const definition = JSON.parse(candidate.definitionId) as string[];
    let node: CommandTreeNode | undefined = grammar.tree;
    for (const part of definition) { node = node?.children?.[part]; }
    const registry = node?.properties?.registry ?? spec?.registry;
    if (registry && !grammar.catalogs?.registries[String(registry)]) { return { items: [...items.values()], complete: false, reason: renderMessage(msg('editor.catalogMissing', { catalog: String(registry) }), locale) }; }
  }
  return { items: [...items.values()].sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
    complete: !['unsupported', 'limited', 'dynamic'].includes(result.command?.syntax?.status ?? 'unsupported'),
    reason: result.uncheckedData ? renderMessage(result.uncheckedData, locale) : result.unchecked };
}
export function commandHover(command: CommandModel, offset: number, grammar: CommandGrammar, locale: Locale = 'zh-cn'): { range: SourceRange; text: string } | undefined {
  const node = command.syntax?.nodes.find(node => node.range.start <= offset && offset < node.range.end);
  if (!node) { return undefined; }
  const capture = command.captures.find(capture => capture.definitionId === node.definitionId && capture.range.start === node.range.start);
  const spec = parameterSpec(node.parser);
  let definition: CommandTreeNode | undefined = grammar.tree;
  const path = node.definitionId ? JSON.parse(node.definitionId) as string[] : capture?.path ?? [];
  for (const part of path) { definition = definition?.children?.[part]; }
  const constraints = Object.entries(definition?.properties ?? {}).map(([name, value]) => `${name}: ${JSON.stringify(value)}`).join('；');
  return { range: node.range, text: `${capture?.name ?? path.at(-1) ?? renderMessage(msg('editor.command'), locale)}${spec ? ' · ' + parameterDescription(node.parser!, locale) : ''}\nMinecraft ${grammar.version}${node.parser ? '\n' + node.parser : ''}${constraints ? '\n' + constraints : ''}\n${renderMessage(msg('editor.usage', { path: path.join(' ') }), locale)}` };
}
function parameterDescription(id: string, locale: Locale): string { return renderMessage(msg(('argument.' + id) as MessageKey), locale); }
export function commandTokens(command: CommandModel): SyntaxToken[] { return command.syntax?.tokens ?? []; }
