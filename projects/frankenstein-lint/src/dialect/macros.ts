import type { CommandGrammar, CommandTreeNode, JsonValue } from '../model/commands.js';
import type { Diagnostic } from '../model/reports.js';
import type { Lexeme } from './lexer.js';
import { dialectIssue, dialectText } from './messages.js';

interface MacroPart { name: string; parser?: string; properties?: Record<string, JsonValue>; subcommand?: boolean }
export interface MacroDeclaration { name?: Lexeme; parameters: Lexeme[]; parts: MacroPart[]; procedural: boolean; findings: Diagnostic[] }

/** Declarative matches become an ordinary local command tree. No expansion is evaluated. */
export function parseMacro(tokens: Lexeme[], source: string): MacroDeclaration {
  const result: MacroDeclaration = { name: tokens[1], parameters: [], parts: [], procedural: false, findings: [] };
  const values = tokens.slice(1, tokens.at(-1)?.text === ':' ? -1 : undefined);
  const invalid = (token: Lexeme) => result.findings.push(dialectIssue(token, dialectText('dialect.macroPattern')));
  if (!values.length) { invalid(tokens[0]!); return result; }
  if (values.at(-3)?.text === '(' && values.at(-2)?.text === 'stream' && values.at(-1)?.text === ')') {
    result.procedural = true; values.splice(-3); result.parameters.push(tokens.at(-3)!);
  }
  const groups: Lexeme[][] = []; let depth = 0;
  for (const token of values) {
    const last = groups.at(-1)?.at(-1);
    if (!last || !depth && /\s/.test(source.slice(last.end, token.start))) { groups.push([]); }
    groups.at(-1)!.push(token);
    if (['{', '[', '('].includes(token.text)) { depth++; }
    if (['}', ']', ')'].includes(token.text)) { depth--; }
  }
  for (const [index, group] of groups.entries()) {
    const first = group[0]!; const text = source.slice(first.start, group.at(-1)!.end);
    const match = /^([\p{ID_Start}_][\p{ID_Continue}_]*)=([a-z0-9_.:/-]+)([\s\S]*)$/u.exec(text);
    if (match && index > 0 && !result.procedural) {
      const id = match[2]!; const subcommand = id === 'subcommand';
      let properties: Record<string, JsonValue> | undefined;
      if (match[3]) {
        try {
          const parsed: unknown = JSON.parse(match[3]);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { throw Error(); }
          properties = parsed as Record<string, JsonValue>;
          if (subcommand && properties.redirect !== undefined && (!Array.isArray(properties.redirect) || properties.redirect.some(value => typeof value !== 'string'))) { throw Error(); }
        } catch { invalid(first); }
      }
      result.parts.push({ name: match[1]!, parser: id.includes(':') ? id : 'minecraft:' + id, properties, subcommand });
      result.parameters.push(first);
      if (subcommand && index !== groups.length - 1) { invalid(first); }
    } else if (/^[^#:\s()]+$/.test(text) && !['macro', 'from'].includes(text)) { result.parts.push({ name: text }); }
    else { invalid(first); }
  }
  return result;
}

export function macroGrammar(grammar: CommandGrammar, declaration: MacroDeclaration): CommandGrammar {
  if (declaration.procedural || declaration.findings.length || !declaration.parts.length) { return grammar; }
  const tree = { ...grammar.tree, children: { ...grammar.tree.children } };
  let parent: CommandTreeNode = tree;
  for (const [index, part] of declaration.parts.entries()) {
    if (part.subcommand) { parent.redirect = (part.properties?.redirect as string[] | undefined) ?? []; break; }
    const children = parent.children ??= {};
    const previous = children[part.name];
    const node: CommandTreeNode = { ...previous, type: part.parser ? 'argument' : 'literal', parser: part.parser, properties: part.properties,
      children: { ...previous?.children } };
    if (index === declaration.parts.length - 1 && !part.subcommand) { node.executable = true; }
    children[part.name] = node; parent = node;
  }
  return { ...grammar, tree, revision: grammar.revision + '\0macro:' + JSON.stringify(declaration.parts) };
}
