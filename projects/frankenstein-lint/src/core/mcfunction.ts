import { type FileInput, type Identity, identity } from './model.js';
import { type Word, words } from './text.js';
import { functionDoc, type FunctionDoc } from '../frank/documents.js';
import type { ParserBackend } from '../model/backend.js';
import { grammarKey, type CommandGrammar, type CommandModel, type CoverageGap, type EffectDescription } from '../model/commands.js';
import { commandEffects, supportsEffects } from './commandEffects.js';
import type { Finding } from './model.js';
import { commandFragments, type LogicalCommand } from '../parser/fragments.js';
import { trimFunctionEnd } from '../parser/lexical.js';
import { LineIndex } from '../model/source.js';
import type { Span } from './model.js';
import { msg } from '../model/messages.js';
import { messageFields, type MessageValue } from '../model/text.js';

export interface ScoreUse { name: string; objective: string; write: boolean; read: boolean; value?: string; token: Word; definite: boolean }
export interface StorageUse { id: string; path?: string; token: Word; read: boolean; write: boolean; definite: boolean }
export interface ResourceUse { type: string; token: Word }
export type CommandEvent = { kind: 'score'; use: ScoreUse } | { kind: 'storage'; use: StorageUse }
  | { kind: 'call'; token: Word; deferred: boolean } | { kind: 'unknown'; reason: string };
export interface CommandFacts {
  tokens: Word[];
  calls: Word[];
  references: ResourceUse[];
  scores: ScoreUse[];
  storages: StorageUse[];
  tags: Word[];
  objectives: Word[];
  namedResources: Word[];
  macros: string[];
  events: CommandEvent[];
  unchecked: string[];
  returnValue?: Word;
}
export interface ParsedFunction {
  file: FileInput;
  resource?: Identity;
  lines: string[];
  facts: Map<number, CommandFacts>;
  commands: Map<number, CommandModel>;
  fragments: Map<number, LogicalCommand>;
  doc: FunctionDoc;
  cache: Map<string, CachedLine>;
  syntaxFindings: Finding[];
  grammarIdentity?: string;
  grammarVersion?: string;
  effectDescription?: EffectDescription;
}
interface CachedLine { facts: CommandFacts; findings: Finding[]; command?: CommandModel }

function uncheckedFinding(value: MessageValue, text: string, code: CoverageGap['code'], line = 0): Finding {
  const fields = messageFields(value);
  return { line, start: 0, end: text.length, code: 'MC_UNCHECKED', severity: 'information', ...fields,
    coverage: { code, stage: code === 'UNKNOWN_EFFECT' ? 'effects' : 'syntax', affects: ['score', 'storage', 'calls', 'resources'], reason: fields.message, reasonData: fields.messageData } };
}

function parseLine(text: string, grammar: CommandGrammar | undefined, parser: ParserBackend): CachedLine {
  let facts: CommandFacts = { tokens: words(text), calls: [], references: [], scores: [], storages: [],
    tags: [], objectives: [], namedResources: [], macros: parser.macroParameters(text).names, events: [], unchecked: [] };
  if (!grammar) {
    facts.events.push({ kind: 'unknown', reason: '缺少目标版本的命令数据。' });
    return { facts, findings: [] };
  }
  try {
    const command = parser.parseCommand(text, grammar);
    if (command.complete && command.command && supportsEffects(grammar.version)) {
      facts = { ...commandEffects(text, command.command, grammar.effects), macros: facts.macros };
    }
    const findings: Finding[] = command.findings.map(f => ({ code: f.code, message: f.message, messageData: f.messageData, severity: f.severity,
      line: 0, start: f.range.start, end: f.range.end,
      fix: f.fix ? { title: f.fix.title, titleData: f.fix.titleData, text: f.fix.text, span: { line: 0, start: f.fix.range.start, end: f.fix.range.end } } : undefined }));
    for (const gap of command.schemaGaps ?? []) {
      findings.push({ line: 0, start: gap.start, end: gap.end, code: 'MC_UNCHECKED', severity: 'information', message: gap.reason, messageData: gap.reasonData,
        coverage: { code: 'SCHEMA_UNCHECKED', stage: 'schema', affects: ['resources'], reason: gap.reason, reasonData: gap.reasonData } });
    }
    if (!command.complete && !command.unchecked) { facts.unchecked.push('命令解析不完整，状态效果未知。'); }
    if (command.complete && !supportsEffects(grammar.version)) { facts.unchecked.push('目标版本的命令状态效果尚未建模。'); }
    for (const message of [...facts.unchecked, ...(command.unchecked ? [command.unchecked] : [])]) {
      facts.events.push({ kind: 'unknown', reason: message });
      const code = message === command.unchecked ? command.coverageCode ?? 'PARSE_ERROR' : command.complete ? 'UNKNOWN_EFFECT' : 'PARSE_ERROR';
      const descriptor = message === command.unchecked ? command.uncheckedData : message === '命令解析不完整，状态效果未知。' ? msg('parser.effectsIncomplete')
        : message === '目标版本的命令状态效果尚未建模。' ? msg('parser.effectsVersion') : undefined;
      findings.push(uncheckedFinding(descriptor ?? message, text, code));
    }
    return { facts, findings, command: command.command };
  } catch (error) {
    facts.events.push({ kind: 'unknown', reason: '命令解析失败，状态效果未知。' });
    return { facts, findings: [uncheckedFinding(msg('parser.failed', { detail: error instanceof Error ? error.message : String(error) }), text, 'PARSE_ERROR')] };
  }
}

export function parseFunction(file: FileInput, previous: ParsedFunction | undefined, grammar: CommandGrammar | undefined, parser: ParserBackend): { value: ParsedFunction; parsedLines: number } {
  const lines = file.text.split(/\r\n|\r|\n/);
  const facts = new Map<number, CommandFacts>();
  const commands = new Map<number, CommandModel>();
  const cache = new Map<string, CachedLine>();
  let parsedLines = 0;
  const fragments = new Map<number, LogicalCommand>();
  const syntaxFindings: Finding[] = [];
  for (const fragment of commandFragments(file)) {
    // Bolt 的 Python 字符串、缩进和动态资源交给 Aegis，不推测原版命令事实。
    if (file.syntax === 'bolt' || file.uri.endsWith('.bolt')) { break; }
    const { line, text } = fragment;
    fragments.set(line, fragment);
    if (fragment.kind !== 'command') { continue; }
    // Cache keys include the target command-tree revision. Version changes invalidate facts.
    const cacheKey = parser.revision + '\0' + grammarKey(grammar) + '\0' + fragment.unfinishedContinuation + '\0' + text;
    let parsed = cache.get(cacheKey) ?? previous?.cache.get(cacheKey);
    if (!parsed) {
      parsed = parseLine(trimFunctionEnd(text), grammar, parser); parsedLines++;
      if (fragment.unfinishedContinuation) {
        const reason = '续行标记后缺少下一物理行，命令及效果未检查。';
        parsed = { facts: { ...parsed.facts, calls: [], references: [], scores: [], storages: [], tags: [], objectives: [], namedResources: [],
          events: [{ kind: 'unknown', reason }], unchecked: [reason] }, findings: [uncheckedFinding(msg('parser.continuation'), text, 'CONTINUATION')],
          command: parsed.command ? { ...parsed.command, complete: false,
            syntax: parsed.command.syntax ? { ...parsed.command.syntax, status: 'incomplete' } : undefined } : undefined };
      }
    }
    syntaxFindings.push(...parsed.findings.map(finding => ({ ...finding, ...fragmentSpan(file, fragment, finding.start, finding.end),
      fix: finding.fix && fragment.map.editable({ start: finding.fix.span.start, end: finding.fix.span.end })
        ? { ...finding.fix, span: fragmentSpan(file, fragment, finding.fix.span.start, finding.fix.span.end) } : undefined })));
    cache.set(cacheKey, parsed);
    facts.set(line, parsed.facts);
    if (parsed.command) { commands.set(line, parsed.command); }
  }
  const resource = file.syntax === 'bolt' ? undefined : identity(file.uri);
  // 文档后面的空行也影响 D3，故头文档按文件重取；命令事实仍逐行复用。
  const doc = functionDoc(lines, resource, false, parser, grammar);
  return { value: { file, resource, lines, facts, commands, fragments, doc, cache, syntaxFindings, grammarIdentity: grammarKey(grammar), grammarVersion: grammar?.version,
    effectDescription: grammar?.effects }, parsedLines };
}

function fragmentSpan(file: FileInput, fragment: LogicalCommand, start: number, end: number): Span {
  const locations = fragment.map.locations({ start, end });
  const index = new LineIndex(file.text);
  const from = index.position(locations[0]?.range.start ?? fragment.range.start);
  const to = index.position(locations.at(-1)?.range.end ?? fragment.range.end);
  return { line: from.line, start: from.character, end: to.character, endLine: to.line === from.line ? undefined : to.line };
}

export function commandSpan(parsed: ParsedFunction, line: number, start: number, end: number): Span {
  const fragment = parsed.fragments.get(line);
  return fragment ? fragmentSpan(parsed.file, fragment, start, end) : { line, start, end };
}
