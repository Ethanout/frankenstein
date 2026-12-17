import type { FileInput } from '../model/project.js';
import type { CommandGrammar } from '../model/commands.js';
import type { ParserBackend } from '../model/backend.js';
import type { Completion } from '../model/editor.js';
import type { SyntaxToken } from '../model/syntax.js';
import { LineIndex, mapLines, type SourceRange } from '../model/source.js';
import { renderMessage, msg, type Locale } from '../model/messages.js';
import { extractHeader, headerExpressionLines, documentTags } from './header.js';
import { parseFrank, type FrankEntry } from './parser.js';
import { builtinTypes, tokenizeFrank, rawCalls } from './syntax.js';
import { commandCompletions, commandHover } from '../parser/edits.js';
import { logicalFrankLines, type FrankLine } from './logical.js';
import { usageFragments } from './usage.js';
import { fragmentOffset } from '../parser/fragments.js';
import { commandSignatures, type CommandSignatures } from '../parser/signatures.js';
import { frankSignatures } from './signatures.js';

export interface FrankEditingContext {
  grammar?: CommandGrammar; locale: Locale; checkpoint?: () => void;
  projectCompletions?: (text: string, offset: number) => Completion[];
}
export class FrankEditing {
  readonly range: SourceRange;
  private readonly index: LineIndex;
  private readonly lines: string[];
  private readonly header: ReturnType<typeof extractHeader>;
  private readonly parsed: ReturnType<typeof parseFrank>;
  private readonly groups: FrankLine[][];
  constructor(private readonly file: FileInput, private readonly backend: ParserBackend, private readonly context: FrankEditingContext) {
    this.index = new LineIndex(file.text); this.lines = file.text.split(/\r\n|\r|\n/);
    this.header = extractHeader(this.lines);
    const standalone = file.uri.endsWith('.frank');
    this.range = standalone ? { start: 0, end: file.text.length } : this.header ? { start: this.index.offset({ line: this.header.first, character: 0 }), end: this.header.end === this.lines.length ? file.text.length : this.index.offset({ line: this.header.end, character: 0 }) } : { start: 0, end: 0 };
    const source = standalone ? this.lines.map((text, line) => ({ text, line, column: 0 })) : headerExpressionLines(this.header?.sections ?? []);
    this.groups = logicalFrankLines(source);
    this.parsed = parseFrank(source, standalone, backend, { grammar: context.grammar });
  }
  contains(offset: number): boolean { return this.range.end > this.range.start && this.range.start <= offset && (offset < this.range.end || offset === this.file.text.length && offset === this.range.end); }
  private mapped(entry: FrankEntry) { return mapLines({ ...this.file, language: 'frank' }, entry.lines); }
  private command(text: string, offset: number) {
    if (!this.context.grammar) { return { items: [], complete: false, reason: renderMessage(msg('editor.selectTarget'), this.context.locale) }; }
    const result = commandCompletions(text, offset, this.context.grammar, undefined, this.backend.parseCommand, this.context.checkpoint, this.context.locale);
    const project = this.context.projectCompletions?.(text, offset) ?? [];
    return { ...result, items: [...new Map([...result.items, ...project].map(item => [item.text, item])).values()].sort((a, b) => a.label.localeCompare(b.label, 'en')) };
  }
  completions(offset: number): { items: Completion[]; complete: boolean; reason?: string } {
    const position = this.index.position(offset); const raw = this.lines[position.line] ?? ''; const before = raw.slice(0, position.character);
    const group = this.groups.find(group => group[0]!.line <= position.line && group.at(-1)!.line >= position.line);
    const tag = /^#\s*(@[\w-]*)$/.exec(before);
    if (tag && this.header && !(group && group[0]!.line < position.line)) { return { complete: true, items: documentTags.filter(item => ('@' + item.name).startsWith(tag[1]!)).map(item => ({ label: '@' + item.name, text: '@' + item.name, range: { start: offset - tag[1]!.length, end: offset }, source: 'syntax', detail: renderMessage(item.description, this.context.locale) })) }; }
    const section = this.header?.sections.slice().reverse().find(item => item.line <= position.line);
    if (section?.tag === 'usage') {
      const fragment = usageFragments(this.file, section.content).find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
      const cursor = fragment && fragmentOffset(fragment, offset);
      if (!fragment || cursor === undefined || fragment.kind === 'comment') { return { items: [], complete: true }; }
      const result = this.command(fragment.text, cursor);
      return { ...result, items: result.items.flatMap(item => { const location = fragment.map.editable(item.range); return location ? [{ ...item, range: location.range }] : []; }) };
    }
    if (this.header && !['input', 'output', 'limitation', 'side_effect', 'context'].includes(section?.tag ?? '')) { return { items: [], complete: true }; }
    const contentStart = this.header ? /^#\s*(?:@[\w-]+\s*)?/.exec(raw)?.[0].length ?? 0 : 0;
    if (position.character < contentStart) { return { items: [], complete: true }; }
    const content = before.slice(contentStart);
    if (content.trimStart().startsWith('#') || /[^\x00-\x7F]/.test(content) && !/[=(<>]/.test(content)) { return { items: [], complete: true }; }
    const mapped = group && mapLines({ ...this.file, language: 'frank' }, group);
    const segment = mapped?.map.segments.find(segment => segment.sources.length === 1 && segment.sources[0]!.range.start <= offset && offset <= segment.sources[0]!.range.end);
    const logicalOffset = segment ? segment.generated.start + offset - segment.sources[0]!.range.start : undefined;
    const logical = mapped && logicalOffset !== undefined ? mapped.text.slice(0, logicalOffset) : content;
    const call = /\b(score|storage|entity|block|tag)\s*\(([^()]*)$/.exec(logical);
    if (call) {
      const prefix = call[1] === 'score' ? 'scoreboard players get ' : call[1] === 'tag' ? 'tag ' : 'data get ' + call[1] + ' ';
      const body = call[2]!; const result = this.command(prefix + body, prefix.length + body.length);
      const origin = (logicalOffset ?? content.length) - body.length;
      return { ...result, items: result.items.flatMap(item => {
        if (item.range.start < prefix.length) { return []; }
        const local = { start: origin + item.range.start - prefix.length, end: origin + item.range.end - prefix.length };
        const range = mapped ? mapped.map.editable(local)?.range : { start: offset - body.length + item.range.start - prefix.length, end: offset - body.length + item.range.end - prefix.length };
        return range ? [{ ...item, range }] : [];
      }) };
    }
    const prefix = /[A-Za-z_][\w.]*$/.exec(content)?.[0] ?? '';
    if (content.trim() && !prefix) { return { items: [], complete: true }; }
    if (prefix && /^[A-Za-z_]+\s+[A-Za-z_]+$/.test(content.trim()) && !builtinTypes.has(content.trim().split(/\s+/)[0]!)) { return { items: [], complete: true }; }
    const range = { start: offset - prefix.length, end: offset }; const items: Completion[] = [];
    const add = (label: string, detail: string, source: Completion['source'] = 'syntax') => { if (label.startsWith(prefix)) { items.push({ label, text: label, detail, range, source }); } };
    for (const type of [...builtinTypes].sort()) { add(type, this.context.locale === 'en' ? 'Type declaration' : '类型声明'); }
    for (const name of [...rawCalls, 'exists', 'abs', 'add_type', 'true', 'false', 'and', 'or', 'not']) { add(name, this.context.locale === 'en' ? 'frank expression' : 'frank 表达式'); }
    for (const entry of this.parsed.entries) {
      const name = entry.evaluated.statement.name; if (!name || entry.evaluated.issues.length) { continue; }
      const source = this.mapped(entry); const locations = source.map.locations({ start: 0, end: source.text.length });
      if ((locations.at(-1)?.range.end ?? Infinity) < range.start) { add(name, entry.evaluated.statement.declaredType ?? entry.evaluated.value.type, 'project'); }
    }
    return { items: [...new Map(items.map(item => [item.label, item])).values()].sort((a, b) => a.label.localeCompare(b.label, 'en')), complete: true };
  }
  tokens(): SyntaxToken[] {
    const highlights: SyntaxToken[] = [];
    for (const section of this.header?.sections ?? []) {
      const raw = this.lines[section.line]!; const match = /^#\s*(@[\w-]+)/.exec(raw);
      if (match) { const start = this.index.offset({ line: section.line, character: raw.indexOf('@') }); highlights.push({ kind: 'docTag', range: { start, end: start + match[1]!.length } }); }
      if (section.tag === 'usage' && this.context.grammar) {
        for (const fragment of usageFragments(this.file, section.content)) {
          for (const token of this.backend.parseCommand(fragment.text, this.context.grammar).command?.syntax?.tokens ?? []) {
            if (token.kind === 'keyword' || token.kind === 'type') { highlights.push(...fragment.map.locations(token.range).map(location => ({ kind: token.kind === 'keyword' ? 'docCall' as const : 'docType' as const, range: location.range }))); }
          }
        }
      }
    }
    if (this.header) { const raw = this.lines[this.header.first]!; const id = /^#>\s*(\S+)/.exec(raw); if (id) { const start = this.index.offset({ line: this.header.first, character: raw.indexOf(id[1]!) }); highlights.push({ kind: 'docResource', range: { start, end: start + id[1]!.length } }); } }
    for (const entry of this.parsed.entries) {
      const mapped = this.mapped(entry); const statement = entry.evaluated.statement;
      const emit = (range: SourceRange, kind: SyntaxToken['kind']) => highlights.push(...mapped.map.locations(range).map(location => ({ range: location.range, kind })));
      if (statement.typeRange) { emit(statement.typeRange, 'docType'); }
      if (statement.nameRange) { emit(statement.nameRange, 'docName'); }
      for (const token of tokenizeFrank(mapped.text)) {
        if (token.kind === 'raw') { emit({ start: token.start, end: token.start + token.value.length }, 'docCall'); }
        else if (token.kind === 'name' && token.start >= statement.expression.start) { emit(token, ['exists', 'abs'].includes(token.value) ? 'docCall' : ['true', 'false', 'and', 'or', 'not'].includes(token.value) ? 'docKeyword' : 'docName'); }
      }
    }
    const unique = [...new Map(highlights.map(token => [JSON.stringify(token.range), token])).values()].sort((a, b) => a.range.start - b.range.start);
    if (!this.header) { return unique; }
    const tokens: SyntaxToken[] = [];
    for (let line = this.header.first; line < this.header.end; line++) {
      const start = this.index.offset({ line, character: 0 }); const end = start + this.lines[line]!.length; let cursor = start;
      for (const token of unique.filter(token => token.range.start >= start && token.range.end <= end)) {
        if (token.range.start < cursor) { continue; }
        if (cursor < token.range.start) { tokens.push({ kind: 'comment', range: { start: cursor, end: token.range.start } }); }
        tokens.push(token); cursor = token.range.end;
      }
      if (cursor < end) { tokens.push({ kind: 'comment', range: { start: cursor, end } }); }
    }
    return tokens;
  }
  signatures(offset: number): CommandSignatures {
    const position = this.index.position(offset);
    const section = this.header?.sections.slice().reverse().find(item => item.line <= position.line);
    if (section?.tag !== 'usage') {
      if (this.header && !['input', 'output', 'limitation', 'side_effect', 'context'].includes(section?.tag ?? '')) { return { signatures: [], complete: true }; }
      const group = this.groups.find(group => group[0]!.line <= position.line && group.at(-1)!.line >= position.line);
      const mapped = group && mapLines({ ...this.file, language: 'frank' }, group);
      const cursor = mapped && fragmentOffset(mapped, offset);
      const result = mapped && cursor !== undefined ? frankSignatures(mapped.text.slice(0, cursor)) : { signatures: [], complete: true };
      return { ...result, reason: result.complete ? undefined : renderMessage(msg('editor.signatureLimit'), this.context.locale) };
    }
    if (!this.context.grammar) { return { signatures: [], complete: false, reason: renderMessage(msg('editor.selectTarget'), this.context.locale) }; }
    const fragment = usageFragments(this.file, section.content).find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
    const cursor = fragment && fragmentOffset(fragment, offset);
    if (!fragment || cursor === undefined || fragment.kind !== 'command') { return { signatures: [], complete: true }; }
    const text = fragment.text.slice(0, cursor); const command = this.backend.parseCommand(text, this.context.grammar, this.context.checkpoint).command;
    return command ? commandSignatures(text, cursor, command, this.context.grammar, this.context.locale, this.context.checkpoint) : { signatures: [], complete: false };
  }
  hover(offset: number): { range: SourceRange; text: string }[] {
    const position = this.index.position(offset); const section = this.header?.sections.slice().reverse().find(item => item.line <= position.line);
    if (section?.tag !== 'usage' || !this.context.grammar) { return []; }
    const fragment = usageFragments(this.file, section.content).find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
    const cursor = fragment && fragmentOffset(fragment, offset); if (!fragment || cursor === undefined) { return []; }
    const command = this.backend.parseCommand(fragment.text, this.context.grammar).command; const hover = command && commandHover(command, cursor, this.context.grammar, this.context.locale);
    return hover ? fragment.map.locations(hover.range).map(location => ({ range: location.range, text: hover.text })) : [];
  }
}
