import type { FileInput } from '../model/project.js';
import type { CommandGrammar } from '../model/commands.js';
import { grammarKey } from '../model/commands.js';
import type { ParserBackend, ParsedCommand } from '../model/backend.js';
import type { Diagnostic } from '../model/reports.js';
import type { SourceRange } from '../model/source.js';
import type { SyntaxToken } from '../model/syntax.js';
import { builtinFrontends, type DialectFrontend } from './frontends.js';
import { dialectGap, dialectText } from './messages.js';
import type { DialectCommand, DialectDocument } from './model.js';
import { exactLocations, staticCommandText } from './queries.js';
import { embeddedStructures } from '../structure/embedded.js';
import { expressionCommandGrammar } from './expressions.js';

export { isDialect } from './frontends.js';
export interface DialectAnalysis { document: DialectDocument; grammar?: CommandGrammar; parsed: Map<DialectCommand, ParsedCommand>; findings: Diagnostic[]; tokens: SyntaxToken[] }
export class DialectService {
  private readonly documents = new Map<string, { key: string; value: DialectAnalysis }>();
  constructor(private readonly parser: ParserBackend, private readonly frontends: readonly DialectFrontend[] = builtinFrontends) {
    if (new Set(frontends.map(frontend => frontend.id)).size !== frontends.length) { throw Error('Duplicate dialect frontend identity.'); }
  }
  remove(uri: string): void { this.documents.delete(uri); }
  clear(): void { this.documents.clear(); }
  analyze(file: FileInput, grammar?: CommandGrammar, checkpoint?: () => void): DialectAnalysis {
    const frontend = this.frontends.find(frontend => frontend.matches(file));
    if (!frontend) { throw Error('No static dialect frontend matches ' + file.uri); }
    const key = `${file.version}\0${file.syntax}\0${JSON.stringify(file.dialectExtensions)}\0${grammarKey(grammar)}\0${this.parser.revision}\0${frontend.id}\0${frontend.revision}\0${file.text}`;
    const cached = this.documents.get(file.uri); if (cached?.key === key) { return cached.value; }
    const document = frontend.parse(file, { grammar, parser: this.parser, checkpoint });
    grammar = document.grammar ?? grammar;
    if (grammar && file.dialectExtensions?.includes('bolt-expressions')) { grammar = expressionCommandGrammar(grammar); }
    const result: DialectAnalysis = { document, grammar, parsed: new Map(), findings: [...document.findings], tokens: [...document.tokens] };
    for (const fragment of document.commands) {
      checkpoint?.(); if (fragment.kind !== 'command') { continue; }
      if (!grammar) { document.coverage.push({ ...dialectGap(fragment.range, dialectText('dialect.selectTarget')), code: 'NO_VERSION' }); continue; }
      const firstHole = fragment.holes[0];
      const parsed = this.parser.parseCommand(staticCommandText(fragment), grammar, checkpoint);
      result.parsed.set(fragment, parsed);
      const mapRange = (range: SourceRange) => fragment.map.locations(range).filter(location => location.uri === file.uri);
      if (firstHole) {
        document.coverage.push({ ...dialectGap(firstHole.source, firstHole.reason), code: 'DYNAMIC_MACRO' });
      }
      if (parsed.unchecked) {
        document.coverage.push({ ...dialectGap(fragment.range, parsed.unchecked), code: parsed.coverageCode ?? 'UNSUPPORTED_PARSER', reasonData: parsed.uncheckedData });
      }
      for (const finding of parsed.findings) {
        if (firstHole && finding.range.end >= firstHole.range.start) { continue; }
        if (document.language === 'bolt' && document.coverage.some(gap => gap.stage === 'syntax' && gap.range.start === fragment.range.start && gap.range.end === fragment.range.end)) { continue; }
        for (const location of mapRange(finding.range)) {
          result.findings.push({ ...finding, range: location.range,
            fix: finding.fix && fragment.map.editable(finding.fix.range) ? { ...finding.fix, range: fragment.map.editable(finding.fix.range)!.range } : undefined });
        }
      }
      for (const gap of parsed.schemaGaps ?? []) {
        for (const location of mapRange({ start: gap.start, end: gap.end })) {
          document.coverage.push({ code: 'SCHEMA_UNCHECKED', stage: 'schema', range: location.range, reason: gap.reason, reasonData: gap.reasonData, affects: ['resources'] });
        }
      }
      for (const token of parsed.command?.syntax?.tokens ?? []) {
        for (const location of exactLocations(fragment, token.range)) { if (location.uri === file.uri) { result.tokens.push({ kind: token.kind, range: location.range }); } }
      }
      if (!firstHole && parsed.complete && parsed.command) {
        const structures = embeddedStructures(fragment.text, parsed.command, grammar);
        result.findings.push(...structures.findings.flatMap(issue => mapRange(issue.range).map(location => ({ ...issue, range: location.range,
          fix: issue.fix && fragment.map.editable(issue.fix.range) ? { ...issue.fix, range: fragment.map.editable(issue.fix.range)!.range } : undefined }))));
        document.coverage.push(...structures.gaps.flatMap(gap => mapRange(gap.range).map(location => ({ ...gap, range: location.range,
          code: 'SCHEMA_UNCHECKED' as const, stage: 'schema' as const, affects: ['resources' as const] }))));
      }
      for (const hole of fragment.holes) { result.tokens.push({ kind: 'variable', range: hole.source }); }
    }
    result.tokens.sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end);
    const ranges = new Set<string>();
    result.tokens = result.tokens.filter(token => {
      const key = `${token.range.start}:${token.range.end}`;
      if (token.range.end <= token.range.start || ranges.has(key)) { return false; }
      ranges.add(key); return true;
    });
    this.documents.set(file.uri, { key, value: result }); return result;
  }
}
