import type { CommandCapture, EffectDescription } from '../model/commands.js';
import { qualifiedId } from '../project/resourceGraph.js';
import { parseSnbtDocument } from '../structure/snbt.js';
import { dataValue, property, walkData } from '../structure/document.js';
import type { EffectSite, FlowAction, StateLocation, ValueSource } from './model.js';
import { describedEffects } from './describedEffects.js';

export interface TerminalEffects { actions: FlowAction[]; result?: ValueSource }
export const noTrackedStateRoots = new Set([
  'say', 'tell', 'msg', 'w', 'me', 'help', 'list', 'seed', 'ban', 'ban-ip', 'banlist', 'deop', 'op', 'pardon', 'pardon-ip',
  'whitelist', 'save-all', 'save-off', 'save-on', 'stop', 'perf', 'debug', 'jfr', 'difficulty', 'gamerule', 'weather', 'time',
  'worldborder', 'setworldspawn', 'spawnpoint', 'setidletimeout', 'publish', 'forceload', 'transfer',
  'spectate', 'defaultgamemode', 'playsound', 'stopsound', 'sound', 'particle',
  'rotate', 'setblock', 'fill', 'clone', 'fillbiome', 'locate', 'spreadplayers', 'tick',
  'team', 'teammsg', 'tm', 'bossbar', 'dialog', 'tellraw', 'title',
]);
export const worldCallbackRoots = new Set(['gamemode', 'experience', 'xp', 'recipe', 'tp', 'teleport', 'ride']);
const value = (captures: CommandCapture[], name: string) => captures.find(capture => capture.name === name && capture.kind !== 'literal');
const at = (base: EffectSite, capture?: CommandCapture): EffectSite => capture ? { ...base, range: capture.range } : base;
const location = (holder?: CommandCapture, objective?: CommandCapture): StateLocation | undefined => holder && objective
  ? { kind: 'score', holder: holder.text, objective: objective.text } : undefined;
const read = (actions: FlowAction[], target: StateLocation | undefined, site: EffectSite): void => {
  if (target) { actions.push({ kind: 'read', location: target, site }); }
};

export function scoreLocation(captures: CommandCapture[]): StateLocation | undefined {
  return location(value(captures, 'targets') ?? value(captures, 'target'), value(captures, 'objective') ?? value(captures, 'targetObjective'));
}
export function storageLocation(captures: CommandCapture[], source = false): Extract<StateLocation, { kind: 'storage' }> | undefined {
  const type = captures.findIndex(capture => capture.kind === 'literal' && capture.name === 'storage');
  if (type < 0) { return undefined; }
  const id = captures.slice(type + 1).find(capture => capture.name === (source ? 'source' : 'target'));
  const path = captures.slice(type + 1).find(capture => capture.kind === 'nbt-path');
  return id ? { kind: 'storage', id: qualifiedId(id.text), path: path?.text ?? '' } : undefined;
}
export function selectorReads(captures: CommandCapture[], site: EffectSite): FlowAction[] {
  const actions: FlowAction[] = [];
  for (const capture of captures) {
    if (!/^@[paresn](?:\[|$)/.test(capture.text)) { continue; }
    // Parse only top-level selector options; JSON/NBT strings cannot manufacture a tag read.
    let depth = 0; let quote = ''; let start = capture.text.indexOf('[') + 1;
    for (let index = start; start > 0 && index <= capture.text.length; index++) {
      const char = capture.text[index] ?? ']';
      if (quote) { if (char === '\\') { index++; } else if (char === quote) { quote = ''; } continue; }
      if (char === '"' || char === "'") { quote = char; continue; }
      if ('{['.includes(char)) { depth++; }
      if ((char === ',' || char === ']') && depth === 0) {
        const match = /^\s*tag\s*=\s*!?\s*(.*?)\s*$/.exec(capture.text.slice(start, index));
        if (match?.[1]) { read(actions, { kind: 'tag', selector: capture.text, name: match[1] }, at(site, capture)); }
        start = index + 1;
      }
      if ('}]'.includes(char)) { depth--; }
    }
  }
  return actions;
}

export function terminalEffects(captures: CommandCapture[], site: EffectSite, version?: string, components: CommandCapture[] = [], description?: EffectDescription): TerminalEffects {
  const actions = selectorReads(captures, site);
  const root = captures[0]?.name;
  const literal = (name: string) => captures.some(capture => capture.kind === 'literal' && capture.name === name);
  const unknown = (reason: string, affects: ('score' | 'storage' | 'tag' | 'calls')[] = ['score', 'storage', 'tag', 'calls']) => {
    actions.push({ kind: 'unknown', reason, affects, site });
  };
  for (const capture of components) {
    try { componentReads(JSON.parse(capture.text), actions, at(site, capture)); }
    catch {
      const parsed = version ? parseSnbtDocument(capture.text, version) : undefined;
      if (parsed?.complete) { componentReads(dataValue(parsed.root), actions, at(site, capture)); }
      else { unknown('flow.componentReads', []); }
    }
  }
  for (const provider of captures.filter(capture => capture.name === 'provider')) {
    actions.push({ kind: 'resource-read', type: captures.some(capture => capture.name === 'float') ? 'context_float_provider' : 'context_int_provider', target: provider.text, site: at(site, provider) });
  }
  if (root === 'function') {
    const target = value(captures, 'name');
    const source = storageLocation(captures, true);
    read(actions, source, at(site, target));
    if (target) { actions.push({ kind: 'call', target: target.text, deferred: false, site: at(site, target) }); }
    else { unknown('flow.dynamicCall'); }
    return { actions, result: { result: true } };
  } else if (root === 'schedule') {
    const target = value(captures, 'function');
    if (literal('function') && target) { actions.push({ kind: 'call', target: target.text, deferred: true, site: at(site, target) }); }
  } else if (root === 'advancement') {
    if (literal('grant')) {
      const advancement = value(captures, 'advancement');
      if (literal('only') && advancement) { actions.push({ kind: 'callbacks', type: 'advancement', target: advancement.text, site: at(site, advancement) }); }
      else { unknown('flow.callbackEffects'); }
    }
  } else if (root === 'scoreboard' && captures[1]?.name === 'players') {
    const operation = captures[2]?.name; const target = scoreLocation(captures);
    const targetSite = at(site, value(captures, 'targets') ?? value(captures, 'target'));
    const source = location(value(captures, 'source'), value(captures, 'sourceObjective'));
    if (operation === 'get') { read(actions, target, targetSite); return { actions, result: target ? { location: target } : undefined }; }
    if (operation === 'operation') {
      const operator = value(captures, 'operation')?.text;
      read(actions, source, at(site, value(captures, 'source')));
      if (operator !== '=') { read(actions, target, targetSite); }
      if (target && source && operator === '><') { actions.push({ kind: 'swap', left: target, right: source, site: targetSite }); }
      else if (target) { actions.push({ kind: 'write', location: target, mode: operator === '=' ? 'set' : 'modify', source: operator === '=' && source ? { location: source } : undefined,
        calculation: operator && source && operator !== '=' ? { operator: operator.replace('=', ''), operand: { location: source } } : undefined,
        mayFail: operator === '/=' || operator === '%=', site: targetSite }); }
    } else if (target && operation === 'set') {
      actions.push({ kind: 'write', location: target, source: { constant: value(captures, 'score')?.text ?? '?' }, mode: 'set', site: targetSite });
    } else if (target && operation === 'reset') {
      actions.push({ kind: 'write', location: target, mode: 'remove', site: targetSite });
    } else if (target && ['add', 'remove'].includes(operation ?? '')) {
      read(actions, target, targetSite); actions.push({ kind: 'write', location: target, mode: 'modify', calculation: { operator: operation === 'add' ? '+' : '-', operand: { constant: value(captures, 'score')?.text ?? '?' } }, site: targetSite });
    } else if (operation === 'reset') {
      const holder = value(captures, 'targets');
      if (holder) { actions.push({ kind: 'write', location: { kind: 'score', holder: holder.text, objective: '*' }, mode: 'remove', site: at(site, holder) }); }
      else { unknown('flow.scoreResetAll', ['score']); }
    }
    else if (!['list', 'enable', 'display'].includes(operation ?? '')) { unknown('flow.scoreOperation', ['score']); }
  } else if (root === 'scoreboard') {
    if (literal('remove')) {
      const objective = value(captures, 'objective');
      if (objective) { actions.push({ kind: 'write', location: { kind: 'score', holder: '*', objective: objective.text }, mode: 'remove', site: at(site, objective) }); }
      else { unknown('flow.objectiveRemoval', ['score']); }
    }
  } else if (root === 'data') {
    const operation = captures[1]?.name;
    const inputIndex = captures.findIndex(capture => ['from', 'string', 'value', 'compute'].includes(capture.name) && capture.kind === 'literal');
    const targetPart = inputIndex < 0 ? captures : captures.slice(0, inputIndex);
    const target = storageLocation(targetPart);
    const source = storageLocation(captures.filter(capture => capture.path.includes('from') || capture.path.includes('string')), true);
    const targetSite = at(site, value(captures, 'targetPath') ?? value(captures, 'path') ?? value(captures, 'target'));
    if (operation === 'get') { read(actions, target, targetSite); return { actions, result: target ? { location: target } : undefined }; }
    read(actions, source, at(site, value(captures, 'sourcePath') ?? value(captures, 'source')));
    if (!target) {
      if (operation !== 'get') { unknown('flow.entityNbt', ['tag']); }
    } else if (operation === 'remove') {
      actions.push({ kind: 'write', location: target, mode: 'remove', site: targetSite });
      if (target.path.endsWith('[-1]') && target.id.endsWith(':ins')) {
        actions.push({ kind: 'stack', id: target.id, path: target.path.slice(0, -4), operation: 'pop', site: targetSite });
      }
    } else {
      const set = literal('set');
      if (!set) { read(actions, target, targetSite); }
      const input = value(captures, 'value');
      if (literal('append') && input?.text === '{}' && target.id.endsWith(':ins')) {
        actions.push({ kind: 'stack', id: target.id, path: target.path, operation: 'push', site: targetSite });
        actions.push({ kind: 'write', location: { ...target, path: target.path + '[-1]' }, source: { constant: '{}' }, mode: 'set', site: targetSite });
        return { actions };
      }
      const mutation = (['append', 'prepend', 'insert', 'merge'] as const).find(literal) ?? (operation === 'merge' ? 'merge' : undefined);
      actions.push({ kind: 'write', location: target, mode: set ? 'set' : 'modify', mutation, mayFail: !!source,
        source: set && source && literal('from') ? { location: source } : input && set ? { constant: input.text } : undefined, site: targetSite });
    }
  } else if (root === 'tag') {
    const target = value(captures, 'targets'); const tag = value(captures, 'name');
    if (target && tag) {
      actions.push({ kind: 'write', location: { kind: 'tag', selector: target.text, name: tag.text }, mode: literal('remove') ? 'remove' : 'set', site: at(site, tag) });
    }
  } else if (root === 'summon') {
    const nbt = value(captures, 'nbt');
    if (nbt && version) {
      const document = parseSnbtDocument(nbt.text, version);
      if (!document.complete) { unknown('flow.spawnTags', ['tag']); }
      else { walkData(document.root, node => {
        for (const tag of property(node, 'Tags')?.items ?? []) {
          if (tag.kind === 'string') { actions.push({ kind: 'write', mode: 'set', location: { kind: 'tag', selector: 'spawn:' + JSON.stringify(site), name: String(tag.value) }, site: { ...site, range: { start: nbt.range.start + tag.range.start, end: nbt.range.start + tag.range.end } } }); }
        }
      }); }
    }
  } else if (root === 'compute') {
    // Resource reads above never become a call or invalidate caller temporaries.
  } else if (worldCallbackRoots.has(root ?? '')) {
    unknown('flow.worldCallbacks');
  } else if (!noTrackedStateRoots.has(root ?? '')) {
    const described = describedEffects(captures, description, site);
    if (described) { actions.push(...described); } else { unknown('flow.commandEffects'); }
  }
  return { actions };
}

function componentReads(component: unknown, actions: FlowAction[], site: EffectSite, depth = 0): void {
  if (depth > 64) { actions.push({ kind: 'unknown', reason: 'flow.budget', affects: ['score', 'storage'], site }); return; }
  if (Array.isArray(component)) { component.forEach(child => componentReads(child, actions, site, depth + 1)); return; }
  if (!component || typeof component !== 'object') { return; }
  const value = component as Record<string, unknown>;
  if (value.score && typeof value.score === 'object') {
    const score = value.score as Record<string, unknown>;
    if (typeof score.name === 'string' && typeof score.objective === 'string') { read(actions, { kind: 'score', holder: score.name, objective: score.objective }, site); }
  }
  if (typeof value.storage === 'string' && typeof value.nbt === 'string') { read(actions, { kind: 'storage', id: qualifiedId(value.storage), path: value.nbt }, site); }
  for (const name of ['extra', 'with', 'separator']) { if (value[name]) { componentReads(value[name], actions, site, depth + 1); } }
}
