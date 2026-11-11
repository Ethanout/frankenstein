import { type FileInput, type Identity, identity } from './model.js';
import { commandSegments, type Word, words } from './text.js';
import { functionDoc, type FunctionDoc } from '../frank/documents.js';
import { macroParameters } from '../upstream/spyglass.js';

export interface ScoreUse { name: string; objective: string; write: boolean; read: boolean; value?: string; token: Word; definite: boolean; beforeCall: boolean }
export interface StorageUse { id: string; path?: string; token: Word }
export interface CommandFacts {
  tokens: Word[];
  calls: Word[];
  scores: ScoreUse[];
  storages: StorageUse[];
  tags: Word[];
  objectives: Word[];
  namedResources: Word[];
  macros: string[];
  returnValue?: Word;
}
export interface ParsedFunction {
  file: FileInput;
  resource?: Identity;
  lines: string[];
  facts: Map<number, CommandFacts>;
  doc: FunctionDoc;
  cache: Map<string, CommandFacts>;
}

export function parseFunction(file: FileInput, previous?: ParsedFunction): { value: ParsedFunction; parsedLines: number } {
  const lines = file.text.split(/\r?\n/);
  const facts = new Map<number, CommandFacts>();
  const cache = new Map<string, CommandFacts>();
  let parsedLines = 0;
  let continued = false;
  for (const [line, text] of lines.entries()) {
    // Bolt 的 Python 字符串、缩进和动态资源交给 Aegis，不推测原版命令事实。
    if (file.syntax === 'bolt' || file.uri.endsWith('.bolt')) { break; }
    // 续行由 Spyglass 检查；不从物理行的片段猜测调用或数据访问。
    const isContinuation = text.trimEnd().endsWith('\\');
    if (continued || isContinuation) { continued = isContinuation; continue; }
    if (!text.trim() || text.trimStart().startsWith('#')) { continue; }
    let parsed = previous?.cache.get(text);
    if (!parsed) { parsed = commandFacts(text); parsedLines++; }
    cache.set(text, parsed);
    facts.set(line, parsed);
  }
  const resource = file.syntax === 'bolt' ? undefined : identity(file.uri);
  // 文档后面的空行也影响 D3，故头文档按文件重取；命令事实仍逐行复用。
  const doc = functionDoc(lines, resource);
  return { value: { file, resource, lines, facts, doc, cache }, parsedLines };
}

function commandFacts(text: string): CommandFacts {
  const tokens = words(text);
  const result: CommandFacts = { tokens, calls: [], scores: [], storages: [], tags: [], objectives: [], namedResources: [], macros: macroParameters(text).names };
  for (const segment of commandSegments(tokens)) {
    const command = segment[0]!.value.replace(/^\$/, '');
    const get = (i: number): string => segment[i]?.value ?? '';
    const score = (i: number, write: boolean, read: boolean, value?: string): void => {
      if (!segment[i] || !segment[i + 1]) { return; }
      result.scores.push({ name: get(i), objective: get(i + 1), write, read, value, token: segment[i]!,
        definite: segment[0] === tokens[0] && command !== 'execute', beforeCall: command === 'execute' && read });
    };
    if (command === 'function' && segment[1]) { result.calls.push(segment[1]); }
    if (command === 'schedule' && get(1) === 'function' && segment[2]) { result.calls.push(segment[2]); }
    if (command === 'execute') {
      for (let i = 1; i < segment.length; i++) {
        if (get(i) === 'function' && ['if', 'unless'].includes(get(i - 1)) && segment[i + 1]) { result.calls.push(segment[i + 1]!); }
        if (get(i) === 'score' && ['if', 'unless'].includes(get(i - 1))) {
          score(i + 1, false, true);
          if (get(i + 3) !== 'matches') { score(i + 4, false, true); }
        }
        if (get(i) === 'score' && ['result', 'success'].includes(get(i - 1))) { score(i + 1, true, false); }
        if (get(i) === 'storage' && ['data', 'result', 'success'].includes(get(i - 1)) && segment[i + 1]) {
          result.storages.push({ id: get(i + 1), path: get(i + 2), token: segment[i + 1]! });
        }
        if (get(i) === 'run') { break; }
      }
    }
    if (command === 'scoreboard' && get(1) === 'players') {
      const action = get(2);
      if (['set', 'add', 'remove', 'reset', 'enable', 'operation', 'get'].includes(action)) {
        score(3, action !== 'get', !['set', 'reset', 'enable'].includes(action), action === 'set' ? get(5) : undefined);
        if (action === 'operation') { score(6, get(5) === '><', true); }
      }
    }
    if (command === 'scoreboard' && get(1) === 'objectives' && get(2) === 'add' && segment[3]) { result.objectives.push(segment[3]); }
    if (command === 'tag' && get(2) === 'add' && segment[3]) { result.tags.push(segment[3]); }
    if (command === 'team' && get(1) === 'add' && segment[2]) { result.namedResources.push(segment[2]); }
    if (command === 'bossbar' && get(1) === 'add' && segment[2]) { result.namedResources.push(segment[2]); }
    if (command === 'return' && segment[1] && get(1) !== 'run') { result.returnValue = segment[1]; }
    if (command === 'data' && ['get', 'remove', 'merge', 'modify'].includes(get(1))) {
      if (get(2) === 'storage' && segment[3]) { result.storages.push({ id: get(3), path: get(1) === 'merge' ? undefined : get(4), token: segment[3] }); }
      // 只识别 data modify 的 source 子句，SNBT/JSON 参数整体不拆开。
      const from = segment.findIndex(x => x.value === 'from');
      if (from >= 0 && get(from + 1) === 'storage' && segment[from + 2]) {
        result.storages.push({ id: get(from + 2), path: get(from + 3), token: segment[from + 2]! });
      }
    }
    if (command === 'function') {
      const withIndex = segment.findIndex(x => x.value === 'with');
      if (withIndex >= 0 && get(withIndex + 1) === 'storage' && segment[withIndex + 2]) {
        result.storages.push({ id: get(withIndex + 2), path: get(withIndex + 3), token: segment[withIndex + 2]! });
      }
    }
  }
  return result;
}
