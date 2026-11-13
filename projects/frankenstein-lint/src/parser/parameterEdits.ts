import type { CommandGrammar, JsonValue } from '../model/commands.js';
import type { Completion } from '../model/editor.js';
import { selectorOptions } from './selectors.js';
import { resourceId } from './registries.js';
import { delimiterFrames } from './lexical.js';
import { msg, type MessageDescriptor } from '../model/messages.js';

export interface ParameterCompletions { items: Completion[]; complete: boolean; reason?: string; reasonData?: MessageDescriptor }
export function nestedCompletions(parser: string, properties: Record<string, JsonValue>, text: string, cursor: number, grammar: CommandGrammar): ParameterCompletions | undefined {
  const prefix = text.slice(0, cursor); const stack = delimiterFrames(prefix); const frame = stack.at(-1);
  if (!frame) { return undefined; }
  let values: readonly string[] = []; let source: Completion['source'] = 'syntax'; let missing: string | undefined;
  let start = frame.segment + (/^\s*/.exec(prefix.slice(frame.segment))?.[0].length ?? 0);
  const segment = prefix.slice(start); const equals = segment.indexOf('=');
  if (['minecraft:entity', 'minecraft:game_profile', 'minecraft:score_holder'].includes(parser) && frame.open === '[' && stack.length === 1) {
    if (equals < 0) { values = selectorOptions.map(name => name + '='); }
    else {
      const key = segment.slice(0, equals).trim(); start += equals + 1;
      while (/\s|!/.test(prefix[start] ?? '') && start < cursor) { start++; }
      values = key === 'sort' ? ['nearest', 'furthest', 'random', 'arbitrary']
        : key === 'gamemode' ? ['survival', 'creative', 'adventure', 'spectator']
        : key === 'type' ? grammar.catalogs?.registries['minecraft:entity_type'] ?? [] : [];
      if (key === 'type') {
        source = 'registry'; if (prefix[start] === '#') { return { items: [], complete: false, reasonData: msg('editor.projectTags') }; }
        if (!grammar.catalogs?.registries['minecraft:entity_type']) { missing = 'minecraft:entity_type'; }
      }
    }
  } else if (['minecraft:block_state', 'minecraft:block_predicate'].includes(parser) && frame.open === '[' && stack.length === 1) {
    const id = resourceId(text.slice(0, frame.start)); const states = grammar.catalogs?.blocks?.[id];
    if (!grammar.catalogs?.blocks) { missing = 'block states'; }
    if (equals < 0) { values = Object.keys(states ?? {}).map(key => key + '='); }
    else { values = states?.[segment.slice(0, equals).trim()] ?? []; start += equals + 1; }
  } else if (['minecraft:item_stack', 'minecraft:item_predicate'].includes(parser) && frame.open === '[' && stack.length === 1) {
    if (equals < 0 && !segment.includes('~')) {
      if (prefix[start] === '!') { start++; }
      values = [...new Set([...(grammar.catalogs?.components ?? []), ...(parser === 'minecraft:item_predicate'
        ? [...(grammar.catalogs?.registries['minecraft:data_component_predicate_type'] ?? grammar.catalogs?.registries['minecraft:item_sub_predicate_type'] ?? []), 'minecraft:count'] : [])])]; source = 'registry';
      if (!grammar.catalogs?.components) { missing = 'components'; }
    }
  } else if (['minecraft:entity', 'minecraft:game_profile', 'minecraft:score_holder'].includes(parser) && stack[0]?.open === '[') {
    const selector = prefix.slice(stack[0].segment); const option = /^([a-z_]+)\s*=/.exec(selector)?.[1];
    if (frame.separator !== undefined && option === 'scores') { start = frame.separator + 1; values = ['0', '0..', '..0']; }
    else if (frame.separator !== undefined && option === 'advancements') { start = frame.separator + 1; values = ['true', 'false', ...(stack.length === 2 ? ['{}'] : [])]; }
    else if (frame.separator !== undefined && option === 'nbt') { start = frame.separator + 1; values = ['true', 'false', '{}', '[]', '0']; }
    while (/\s/.test(prefix[start] ?? '') && start < cursor) { start++; }
  } else if (frame.open === '{' || frame.open === '[') {
    if (frame.open === '[' || frame.separator !== undefined) {
      start = (frame.separator ?? frame.segment - 1) + 1;
      while (/\s/.test(prefix[start] ?? '') && start < cursor) { start++; }
      values = ['true', 'false', '{}', '[]', '0'];
    }
  }
  const fragment = prefix.slice(start);
  const end = cursor + (/^[a-zA-Z0-9_:./-]*/.exec(text.slice(cursor))?.[0].length ?? 0);
  return { items: values.filter(value => value.startsWith(fragment) || value.startsWith('minecraft:' + fragment))
    .map(value => ({ label: value, text: value, range: { start, end }, detail: `${parser}${properties.registry ? ' · ' + properties.registry : ''}`, source }))
    .sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0), complete: !missing, reasonData: missing ? msg('editor.catalogMissing', { catalog: missing }) : undefined };
}
