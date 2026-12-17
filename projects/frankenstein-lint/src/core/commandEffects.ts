import type { CommandCapture, CommandModel, EffectDescription, EffectRule } from '../model/commands.js';
import metadata from '../data/command-effects.json' with { type: 'json' };
import targets from '../../data/version-data/targets.json' with { type: 'json' };
import type { CommandEvent, CommandFacts, ScoreUse, StorageUse } from './mcfunction.js';
import type { Word } from './text.js';
import { words } from './text.js';

export type { EffectRule } from '../model/commands.js';
export const effectRules: readonly EffectRule[] = metadata.rules;
export const supportsEffects = (version: string): boolean => targets.includes(version);

/** Owned definition patterns support literal segments, alternatives and **. */
export function matchesEffectPath(pattern: string, path: readonly string[]): boolean {
  const parts = pattern.split('/');
  const memo = new Map<string, boolean>();
  function match(p: number, n: number): boolean {
    const key = `${p}:${n}`; const cached = memo.get(key);
    if (cached !== undefined) { return cached; }
    const part = parts[p];
    const result = part === undefined ? n === path.length : part === '**'
      ? match(p + 1, n) || (n < path.length && match(p, n + 1))
      : n < path.length && (part === path[n] || (part.startsWith('{') && part.endsWith('}') && part.slice(1, -1).split('|').includes(path[n]!))) && match(p + 1, n + 1);
    memo.set(key, result); return result;
  }
  return match(0, 0);
}
const word = (capture: CommandCapture): Word => ({ value: capture.text, ...capture.range });
const equalPath = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((s, i) => s === b[i]);

export function effectBinding(command: Pick<CommandModel, 'captures'>, at: CommandCapture, relative?: string): CommandCapture | undefined {
  if (!relative) { return undefined; }
  const path = [...at.path];
  for (const part of relative.split('/')) { if (part === '..') { path.pop(); } else if (part !== '.') { path.push(part); } }
  if (path.length < at.path.length) {
    return command.captures.slice(0, command.captures.indexOf(at)).reverse().find(c => equalPath(c.path, path));
  }
  for (const capture of command.captures.slice(command.captures.indexOf(at) + 1)) {
    if (!at.path.every((name, i) => capture.path[i] === name) || capture.path.length <= at.path.length) { break; }
    if (equalPath(capture.path, path)) { return capture; }
  }
  return undefined;
}
const binding = effectBinding;

export function commandEffects(text: string, command: CommandModel, description: EffectDescription = metadata): CommandFacts {
  const result: CommandFacts = { tokens: words(text), calls: [], references: [], scores: [], storages: [], tags: [], objectives: [], namedResources: [], macros: [], events: [], unchecked: [] };
  const events: { order: number; event: CommandEvent }[] = [];
  const access = (kind: 'score' | 'storage', use: ScoreUse | StorageUse, at: CommandCapture): void => {
    if (use.read) { events.push({ order: at.range.start, event: { kind, use: { ...use, write: false } } as CommandEvent }); }
    if (use.write) { events.push({ order: text.length + at.range.start, event: { kind, use: { ...use, read: false } } as CommandEvent }); }
  };
  const recognizedRoots = new Set<number>();
  const roots = command.captures.filter(c => c.path.length === 1);
  for (const [captureIndex, node] of command.captures.entries()) {
    for (const rule of description.rules) {
      if (!matchesEffectPath(rule.path, node.path)) { continue; }
      const root = roots.filter(c => c.range.start <= node.range.start).at(-1);
      if (root) { recognizedRoots.add(root.range.start); }
      const at = word(node);
      const definite = !command.captures.some(c => c.path[0] === 'execute' && c.range.start < node.range.start);
      switch (rule.kind) {
        case 'call': {
          result.calls.push(at);
          const descendants: CommandCapture[] = [];
          for (const capture of command.captures.slice(captureIndex + 1)) {
            if (!node.path.every((s, i) => capture.path[i] === s) || capture.path.length <= node.path.length) { break; }
            descendants.push(capture);
          }
          events.push({ order: Math.max(node.range.end, ...descendants.map(c => c.range.end)) + 0.5,
            event: { kind: 'call', token: at, deferred: !!rule.deferred } });
          break;
        }
        case 'score': {
          const name = binding(command, node, rule.name);
          if (!name) { result.unchecked.push(`缺少分数参数绑定：${node.definitionId}`); break; }
          const operator = command.captures.find(c => equalPath(c.path, ['scoreboard', 'players', 'operation', 'targets', 'targetObjective', 'operation']))?.text;
          const target = node.name === 'targetObjective' && node.path[0] === 'scoreboard';
          const use: ScoreUse = { name: name.text, objective: at.value, token: word(name),
            read: target && operator === '=' ? false : !!rule.read,
            write: !!rule.write || (node.name === 'sourceObjective' && operator === '><'), definite,
            value: binding(command, node, rule.value)?.text };
          result.scores.push(use); access('score', use, node); break;
        }
        case 'storage': {
          const pathNode = binding(command, node, rule.nbtPath);
          const set = command.captures.some(c => c.kind === 'literal' && c.name === 'set' && node.path.every((s, i) => c.path[i] === s));
          const use: StorageUse = { id: at.value, path: pathNode?.kind === 'nbt-path' ? pathNode.text : undefined, token: at,
            read: !!rule.read || (!!rule.readUnlessSet && !set && node.path[1] === 'modify'), write: !!rule.write,
            definite: definite && node.path[1] === 'modify' && set };
          result.storages.push(use); access('storage', use, node); break;
        }
        case 'objective': result.objectives.push(at); break;
        case 'tag': result.tags.push(at); break;
        case 'namedResource': result.namedResources.push(at); break;
        case 'return': result.returnValue = at; break;
        case 'reference':
          if (node.kind === 'resource') { result.references.push({ type: rule.resourceType!, token: at }); }
          else { result.unchecked.push(`内联 ${rule.resourceType} 的资源引用和数据读取尚未检查。`); }
          break;
      }
    }
  }
  if (roots.some(root => !recognizedRoots.has(root.range.start) && !description.reviewedNoTemporaryEffects.includes(root.text)
    // execute/return wrappers are covered by their nested command; an unmodelled terminal is still a gap.
    && !roots.some(nested => nested.range.start > root.range.start && ['execute', 'return'].includes(root.text)))) {
    result.unchecked.push('此命令的状态效果尚未建模。');
  }
  result.events = events.sort((a, b) => a.order - b.order).map(item => item.event);
  for (const call of result.calls) { result.references.push({ type: call.value.startsWith('#') ? 'tags/function' : 'function', token: call }); }
  return result;
}
