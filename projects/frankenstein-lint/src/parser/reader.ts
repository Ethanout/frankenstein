import { msg } from '../model/messages.js';
import type { SyntaxNode, SyntaxToken, TokenKind } from '../model/syntax.js';
import { versionSyntax } from './versionSyntax.js';
import { wordCharacter } from './lexical.js';
import { parserLimits } from './budget.js';
import { unicodeCodePoint } from './unicodeNames.js';
import { messageFields, type MessageValue } from '../model/text.js';

export class SyntaxFailure extends Error {
  readonly messageData?: import('../model/messages.js').MessageDescriptor;
  constructor(readonly offset: number, value: MessageValue, readonly incomplete = false, readonly unsupported = false, readonly limited = false) {
    const fields = messageFields(value); super(fields.message); this.messageData = fields.messageData;
  }
}
export class CommandReader {
  cursor = 0;
  readonly tokens: SyntaxToken[] = [];
  readonly nodes: SyntaxNode[] = [];
  readonly schemaGaps: { start: number; end: number; reason: string }[] = [];
  private readonly parents: SyntaxNode[] = [];
  private nextCheckpoint = 0;
  readonly syntax;
  constructor(readonly text: string, readonly version = '26.3', private readonly checkpoint?: () => void) { this.syntax = versionSyntax(version); }
  get end(): boolean {
    if (this.checkpoint && this.cursor >= this.nextCheckpoint) { this.checkpoint(); this.nextCheckpoint = this.cursor + 4096; }
    return this.cursor >= this.text.length;
  }
  get char(): string { return this.text[this.cursor] ?? ''; }
  peek(): string { return this.char; }
  fail(message: MessageValue, offset = this.cursor): never { throw new SyntaxFailure(offset, message, offset >= this.text.length); }
  skipSpace(): void { while (/\s/.test(this.char) && !this.end) { this.cursor++; } }
  unverified(start: number, reason: string): void { this.schemaGaps.push({ start, end: this.cursor, reason }); }
  token(start: number, kind: TokenKind): void {
    if (this.cursor <= start) { return; }
    const last = this.tokens.at(-1);
    if (last?.range.start === start && last.range.end === this.cursor) { last.kind = kind; }
    else { this.tokens.push({ range: { start, end: this.cursor }, kind }); }
  }
  nbtType(type: import('./structures.js').NbtShape): void {
    const node = this.parents.at(-1); if (node) { node.nbtType = type; }
  }
  reference(start: number, type: string, id: string): void {
    const tag = id.startsWith('#');
    (this.parents.at(-1)?.children ?? this.nodes).push({ kind: 'value', range: { start: start + Number(tag), end: this.cursor },
      resource: { type, id: id.replace(/^#/, ''), tag } });
  }
  node<T>(kind: SyntaxNode['kind'], parse: () => T): T {
    if (this.parents.length >= parserLimits.nesting) { throw new SyntaxFailure(this.cursor, msg("parser.nesting"), false, false, true); }
    const node: SyntaxNode = { kind, range: { start: this.cursor, end: this.cursor }, children: [] };
    (this.parents.at(-1)?.children ?? this.nodes).push(node); this.parents.push(node);
    try { return parse(); }
    catch (error) {
      if (error instanceof SyntaxFailure) {
        node.range.end = Math.max(error.offset, this.cursor);
        node.children!.push({ kind: error.incomplete ? 'missing' : 'error', range: { start: error.offset, end: node.range.end } });
      }
      throw error;
    } finally { node.range.end = Math.max(node.range.end, this.cursor); this.parents.pop(); }
  }
  expect(char: string): void { if (this.char !== char) { this.fail(msg('parser.expected', { value: char })); } const start = this.cursor++; this.token(start, 'operator'); }
  word(pattern = /[^\s]/, allowEmpty = false): string {
    const start = this.cursor;
    while (!this.end && pattern.test(this.char)) { this.cursor++; }
    if (start === this.cursor && !allowEmpty) { this.fail(msg("parser.argument")); }
    return this.text.slice(start, this.cursor);
  }
  quoted(single = true, extended = false, allowEmpty = false): string {
    const start = this.cursor; const quote = this.char;
    if (quote !== '"' && !(single && quote === "'")) { return this.word(wordCharacter, allowEmpty); }
    this.cursor++;
    let value = '';
    while (!this.end) {
      const char = this.char; this.cursor++;
      if (char === quote) { this.token(start, 'string'); return value; }
      if (char === '\\') {
        if (this.end) { this.fail(msg("parser.escapeEnd")); }
        const escaped = this.char; this.cursor++;
        if (escaped === quote || escaped === '\\' || (extended && ['"', "'"].includes(escaped))) { value += escaped; }
        else if (extended && 'bfnrt'.includes(escaped)) { value += ({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' } as Record<string, string>)[escaped]; }
        else if (extended && escaped === 'N') {
          if (this.char !== '{') { this.fail(msg("parser.unicodeOpen")); }
          const startName = ++this.cursor; const endName = this.text.indexOf('}', startName);
          if (endName < 0) { this.cursor = this.text.length; const closingQuote = this.text.lastIndexOf(quote); this.fail(msg("parser.unicodeClose"), closingQuote >= startName ? closingQuote : this.cursor); }
          const point = unicodeCodePoint(this.text.slice(startName, endName), this.version.startsWith('26.'));
          this.cursor = endName + 1;
          if (point === undefined) { this.fail(msg("parser.unicodeName")); }
          value += String.fromCodePoint(point);
        } else if (extended && ['x', 'u', 'U'].includes(escaped)) {
          const width = escaped === 'x' ? 2 : escaped === 'u' ? 4 : 8;
          const digits = this.text.slice(this.cursor, this.cursor + width);
          if (digits.length !== width || !/^[a-fA-F0-9]+$/.test(digits) || parseInt(digits, 16) > 0x10ffff) { this.fail(msg("parser.unicodeEscape")); }
          this.cursor += width; value += String.fromCodePoint(parseInt(digits, 16));
        } else { this.fail(msg("parser.escape"), this.cursor - 1); }
      } else { value += char; }
    }
    this.fail(msg("parser.quote"));
  }
}
