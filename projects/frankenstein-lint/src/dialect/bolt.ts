import type { FileInput } from '../model/project.js';
import type { CommandGrammar } from '../model/commands.js';
import type { ParserBackend } from '../model/backend.js';
import { LineIndex, SourceMap, type MappingSegment, type SourceRange } from '../model/source.js';
import { lexDialect, lexicalTokens, pythonKeywords, type Lexeme } from './lexer.js';
import { parseExpression } from './expression.js';
import { dialectGap, dialectIssue, dialectText } from './messages.js';
import type { DialectCommand, DialectDocument, DialectSymbol } from './model.js';
import { expressionCommandHole } from './expressions.js';
import { parseDeclaration } from './declarations.js';
import { parseMacro, macroGrammar } from './macros.js';
import { commandInterpolations } from './interpolation.js';

export const boltRevision = 'owned-bolt-4';
interface Statement { start: number; end: number; line: number; indent: number; tokens: Lexeme[]; text: string }
interface Block { indent: number; bodyIndent: number; range: SourceRange; scope: SourceRange; prefix?: { text: string; segments: MappingSegment[] }; conditional: boolean }

function statements(file: FileInput, tokens: Lexeme[], checkpoint?: () => void): Statement[] {
  const index = new LineIndex(file.text); const result: Statement[] = [];
  let pending: Lexeme[] = []; let brackets = 0;
  const emit = () => {
    if (!pending.length) { return; }
    const start = pending[0]!.start; const end = index.lineRange(index.position(pending.at(-1)!.end).line).end;
    const line = index.position(start).line; const indent = start - index.starts[line]!;
    result.push({ start, end, line, indent, tokens: pending, text: file.text.slice(start, end) }); pending = []; brackets = 0;
  };
  for (const token of tokens) {
    checkpoint?.();
    if (token.kind === 'comment' && !pending.length) { continue; }
    if (token.kind === 'newline') {
      // A malformed open bracket cannot consume a later independent statement at the same indentation.
      const nextLine = index.position(token.end).line;
      const next = file.text.slice(index.starts[nextLine], index.lineRange(nextLine).end);
      const nextIndent = /^\s*/.exec(next)?.[0].length ?? 0;
      if (!brackets || next.trim() && !/^[)\]}]/.test(next.trimStart()) && nextIndent <= (pending[0] ? index.position(pending[0].start).character : 0)) { emit(); }
      continue;
    }
    if (token.kind === 'operator' && ['(', '[', '{'].includes(token.text)) { brackets++; }
    if (token.kind === 'operator' && [')', ']', '}'].includes(token.text)) { brackets = Math.max(0, brackets - 1); }
    pending.push(token);
  }
  emit(); return result;
}

/** Static Bolt frontend. Runtime macros and plugin-defined syntax remain explicit boundaries. */
export function parseBolt(file: FileInput, grammar?: CommandGrammar, parser?: ParserBackend, checkpoint?: () => void): DialectDocument {
  const document: DialectDocument = { revision: boltRevision, language: 'bolt', commands: [], symbols: [], tokens: [], findings: [], coverage: [] };
  if (file.text.length > 2 * 1024 * 1024) {
    document.coverage.push({ ...dialectGap({ start: 0, end: 0 }, dialectText('dialect.sourceBudget')), code: 'RESOURCE_LIMIT' }); return document;
  }
  const tokens = lexDialect(file.text, checkpoint); const groups = statements(file, tokens, checkpoint);
  if (tokens.length > 200000) { document.coverage.push({ ...dialectGap({ start: 0, end: 0 }, dialectText('dialect.tokenBudget')), code: 'RESOURCE_LIMIT' }); return document; }
  const index = new LineIndex(file.text);
  const rootScope = { start: 0, end: file.text.length };
  const blocks: Block[] = [{ indent: -1, bodyIndent: 0, range: rootScope, scope: rootScope, conditional: false }];
  const declarations = new Set<number>(); const commandRanges: SourceRange[] = [];
  const addSymbol = (token: Lexeme, kind: DialectSymbol['kind'], scope: SourceRange, detail?: string) => {
    declarations.add(token.start); document.symbols.push({ name: token.text, kind, range: { start: token.start, end: token.end }, scope, references: [], detail });
  };
  const expression = (values: Lexeme[], allowTuple = false) => {
    if (!values.length) { document.findings.push(dialectIssue({ start: 0, end: 0 }, dialectText('dialect.expectedExpression'))); return; }
    let remaining = values;
    do {
      const parsed = parseExpression(remaining, checkpoint);
      document.findings.push(...parsed.errors.map(error => dialectIssue(error.range, error.detail)));
      if (parsed.unsupported) { document.coverage.push(dialectGap({ start: remaining[0]!.start, end: remaining.at(-1)!.end }, dialectText('dialect.expressionBoundary'))); }
      if (parsed.consumed < remaining.length && allowTuple && remaining[parsed.consumed]?.text === ',') { remaining = remaining.slice(parsed.consumed + 1); }
      else {
        if (parsed.consumed < remaining.length) { document.findings.push(dialectIssue(remaining[parsed.consumed]!, dialectText('dialect.trailingExpression'))); }
        break;
      }
    } while (remaining.length);
  };
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
    checkpoint?.(); const group = groups[groupIndex]!;
    const significant = group.tokens.filter(token => token.kind !== 'comment');
    if (!significant.length) { continue; }
    while (blocks.length > 1 && group.indent <= blocks.at(-1)!.indent) { blocks.pop(); }
    const parent = blocks.at(-1)!;
    if (group.indent !== parent.bodyIndent) { document.findings.push(dialectIssue({ start: index.starts[group.line]!, end: group.start }, dialectText('dialect.indentation'))); }
    const first = significant[0]!; const head = first.text;
    const colon = significant.at(-1)?.text === ':';
    const headerRange = { start: group.start, end: group.end };
    const next = groups[groupIndex + 1];
    const end = groups.slice(groupIndex + 1).find(other => other.indent <= group.indent)?.start ?? file.text.length;
    const bodyScope = { start: group.start, end };
    const openBlock = (prefix?: Block['prefix'], conditional = true, lexical = false) => {
      if (!colon) { document.findings.push(dialectIssue(headerRange, dialectText('dialect.blockColon'))); }
      if (!next || next.indent <= group.indent) { document.findings.push(dialectIssue({ start: group.end, end: group.end }, dialectText('dialect.blockBody'))); }
      blocks.push({ indent: group.indent, bodyIndent: next?.indent ?? group.indent + 4, range: bodyScope, scope: lexical ? bodyScope : parent.scope, prefix, conditional: parent.conditional || conditional });
    };
    const boundName = document.symbols.some(symbol => symbol.name === head && symbol.scope.start <= group.start && group.start <= symbol.scope.end);
    const commandPrefix = significant.length === 1 && first.kind === 'name' && !boundName && !pythonKeywords.has(head)
      && Object.keys(grammar?.tree.children ?? {}).some(name => name.startsWith(head));
    const unknownTargetCommand = !grammar && first.kind === 'name' && !boundName && !pythonKeywords.has(head)
      && !['+', '-', '*', '/', '//', '%', '**', '==', '!=', '<', '>', '<=', '>=', 'and', 'or', 'is', 'in', ':='].includes(significant[1]?.text ?? '');
    const commandRoot = (!!grammar?.tree.children[head] && head !== 'return' || commandPrefix || unknownTargetCommand)
      && !['=', '+=', '-=', '(', '.', '['].includes(significant[1]?.text ?? '');
    const raw = file.text.slice(group.start, group.end);
    if (commandRoot) {
      if (colon) {
        if (head === 'execute') {
          const header = raw.slice(0, -1).trimEnd();
          const ancestor = parent.prefix;
          const offset = ancestor?.text.length ?? 0;
          const segments = [...ancestor?.segments ?? [], { generated: { start: offset, end: offset + header.length }, precision: 'exact' as const,
            sources: [{ uri: file.uri, range: { start: group.start, end: group.start + header.length } }] },
          { generated: { start: offset + header.length, end: offset + header.length + 5 }, precision: 'generated' as const, sources: [] }];
          const text = (ancestor?.text ?? '') + header + ' run ';
          openBlock({ text, segments });
          document.commands.push({ line: group.line, endLine: group.line, range: headerRange, text, map: new SourceMap(segments),
            kind: 'command', unfinishedContinuation: false, conditional: parent.conditional,
            holes: [{ range: { start: text.length, end: text.length }, source: { start: group.end, end: group.end }, reason: dialectText('dialect.nestedBody') }] });
        } else { openBlock(); document.coverage.push(dialectGap(headerRange, dialectText('dialect.nestedCommand'))); }
        commandRanges.push(headerRange); continue;
      }
      const prefix = parent.prefix;
      const offset = prefix?.text.length ?? 0;
      const text = (prefix?.text ?? '') + raw;
      const segments: MappingSegment[] = [...prefix?.segments ?? [], { generated: { start: offset, end: text.length }, precision: 'exact', sources: [{ uri: file.uri, range: headerRange }] }];
      const fragment: DialectCommand = { line: group.line, endLine: index.position(group.end).line, range: headerRange, text, map: new SourceMap(segments),
        kind: 'command', unfinishedContinuation: false, holes: [], conditional: parent.conditional };
      if (parser && grammar) {
        const parsed = parser.parseCommand(text, grammar, checkpoint);
        const known = document.symbols.filter(symbol => symbol.scope.start <= group.start && symbol.scope.end >= group.start).map(symbol => symbol.name);
        fragment.holes = commandInterpolations(significant, known, parsed.command, offset, group.start, checkpoint);
        const extension = file.dialectExtensions?.includes('bolt-expressions') ? expressionCommandHole(text, grammar, parser, checkpoint) : undefined;
        if (extension && (!fragment.holes[0] || extension.range.start < fragment.holes[0].range.start)) {
          fragment.holes = [{ ...extension, source: { start: group.start + extension.range.start - offset, end: group.start + extension.range.end - offset } }];
        }
      }
      document.commands.push(fragment); commandRanges.push(headerRange); continue;
    }
    if (head === '@') {
      expression(significant.slice(1));
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.decorators'), 'project')); continue;
    }
    if (head === 'def' || head === 'class') {
      const name = significant[1];
      if (name?.kind === 'name') { addSymbol(name, head === 'def' ? 'function' : 'class', parent.scope, raw); }
      else { document.findings.push(dialectIssue(headerRange, dialectText('dialect.declarationName'))); }
      const declaration = parseDeclaration(significant, expression);
      document.findings.push(...declaration.findings);
      declaration.parameters.forEach(token => addSymbol(token, 'parameter', bodyScope));
      openBlock(undefined, true, true); continue;
    }
    if (head === 'import' || head === 'from') {
      const start = head === 'from' ? significant.findIndex(token => token.text === 'import') + 1 : 1;
      if (start <= 0 || !significant[start]) { document.findings.push(dialectIssue(headerRange, dialectText('dialect.importTarget'))); continue; }
      let part: Lexeme[] = [];
      for (const token of [...significant.slice(start), { ...first, text: ',' }]) {
        if (token.text !== ',') { part.push(token); continue; }
        const alias = part.findIndex(item => item.text === 'as');
        const binding = alias >= 0 ? part[alias + 1] : part.find(item => item.kind === 'name');
        if (binding) { addSymbol(binding, 'import', parent.scope, raw); }
        part = [];
      }
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.imports'), 'project')); continue;
    }
    if (['if', 'elif', 'while', 'for', 'with', 'else', 'try', 'except', 'finally'].includes(head)) {
      const body = significant.slice(1, colon ? -1 : undefined);
      if (head === 'for') {
        const marker = body.findIndex(token => token.text === 'in');
        if (marker < 1) { document.findings.push(dialectIssue(headerRange, dialectText('dialect.forHeader'))); }
        else { for (const token of body.slice(0, marker).filter(token => token.kind === 'name')) { addSymbol(token, 'variable', parent.scope); } expression(body.slice(marker + 1)); }
      } else if (['if', 'elif', 'while'].includes(head)) { expression(body); }
      else if (head === 'with' || head === 'except') {
        body.forEach((token, index) => { if (token.text === 'as' && body[index + 1]?.kind === 'name') { addSymbol(body[index + 1]!, 'variable', parent.scope); } });
        document.coverage.push(dialectGap(headerRange, dialectText('dialect.contextBindings')));
      }
      openBlock(parent.prefix); continue;
    }
    if (head === 'macro') {
      const declaration = parseMacro(significant, file.text);
      const name = declaration.name;
      if (name) { addSymbol(name, 'macro', parent.scope, raw); }
      else { document.findings.push(dialectIssue(headerRange, dialectText('dialect.macroName'))); }
      declaration.parameters.forEach(token => addSymbol(token, 'parameter', bodyScope));
      document.findings.push(...declaration.findings);
      if (grammar) { grammar = macroGrammar(grammar, declaration); document.grammar = grammar; }
      if (declaration.procedural) { document.coverage.push(dialectGap(headerRange, dialectText('dialect.macroSignature'), 'project')); }
      openBlock(parent.prefix, true, true); continue;
    }
    if (head === 'memo') {
      if (significant.length > 2) { expression(significant.slice(1, colon ? -1 : undefined), true); }
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.memo'), 'effects'));
      openBlock(parent.prefix); continue;
    }
    if (['match', 'case', 'async'].includes(head)) {
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.compilerProfile')));
      if (colon) { openBlock(parent.prefix); } continue;
    }
    if (document.symbols.some(symbol => symbol.kind === 'macro' && symbol.name === head)) {
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.macroInvocation')));
      if (colon) { openBlock(parent.prefix); } continue;
    }
    if (document.symbols.some(symbol => symbol.kind === 'import' && symbol.name === head) && significant[1]
      && !['(', '.', '[', '+', '-', '*', '/', '==', '!=', '=', '+=', '-='].includes(significant[1].text)) {
      document.coverage.push(dialectGap(headerRange, dialectText('dialect.imports'), 'project'));
      if (colon) { openBlock(parent.prefix); } continue;
    }
    if (['pass', 'break', 'continue'].includes(head)) {
      if (significant.length > 1) { document.findings.push(dialectIssue(significant[1]!, dialectText('dialect.trailingStatement'))); } continue;
    }
    if (['return', 'yield', 'raise', 'assert', 'del', 'global', 'nonlocal'].includes(head)) {
      if (significant.length > 1) { expression(significant.slice(1), true); } continue;
    }
    const assignment = significant.findIndex(token => ['=', '+=', '-=', '*=', '/=', '//=', '%='].includes(token.text));
    if (assignment > 0) {
      const targets = significant.slice(0, assignment);
      if (targets.every(token => token.kind === 'name' || [',', '(', ')', '*'].includes(token.text))) {
        targets.filter(token => token.kind === 'name').forEach(token => addSymbol(token, 'variable', parent.scope));
      }
      expression(significant.slice(assignment + 1)); continue;
    }
    if (colon) { document.coverage.push(dialectGap(headerRange, dialectText('dialect.pluginBlock'))); openBlock(parent.prefix); continue; }
    expression(significant, true);
  }
  for (let line = 0; line < index.starts.length; line++) {
    const range = index.lineRange(line); const text = file.text.slice(range.start, range.end);
    if (text.trim()) { continue; }
    const point = range.end;
    document.commands.push({ line, endLine: line, range, text: '', kind: 'blank', unfinishedContinuation: false, holes: [], conditional: true,
      map: new SourceMap([{ generated: { start: 0, end: 0 }, precision: 'exact', sources: [{ uri: file.uri, range: { start: point, end: point } }] }]) });
  }
  document.commands.sort((a, b) => a.range.start - b.range.start);
  for (const token of tokens) {
    const command = document.commands.find(fragment => fragment.range.start <= token.start && token.start < fragment.range.end);
    if (command && !command.holes.some(hole => hole.source.start <= token.start && token.end <= hole.source.end)) { continue; }
    if (token.kind === 'string' && !token.closed) { document.findings.push(dialectIssue(token, dialectText('dialect.unclosedString'))); }
    if (token.kind !== 'name' || declarations.has(token.start) || pythonKeywords.has(token.text)) { continue; }
    const symbol = document.symbols.filter(symbol => symbol.name === token.text && symbol.scope.start <= token.start && token.end <= symbol.scope.end)
      .sort((a, b) => a.scope.end - a.scope.start - (b.scope.end - b.scope.start) || b.range.start - a.range.start)[0];
    symbol?.references.push({ start: token.start, end: token.end });
  }
  document.tokens = lexicalTokens(tokens).filter(token => !commandRanges.some(range => range.start <= token.range.start && token.range.start < range.end));
  if (groups.some(group => group.tokens[0]?.kind !== 'comment')) {
    document.coverage.push(dialectGap({ start: 0, end: 0 }, dialectText('dialect.boltEffects'), 'effects'));
  }
  return document;
}
