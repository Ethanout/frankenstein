import type { FieldSchema } from './schema.js';
import { compareVersions } from '../version/minecraftVersion.js';
import type { CommandGrammar } from '../model/commands.js';
import { childSchema } from './schema.js';

/** Explicit component constraints. Missing entries remain unchecked instead of accepting arbitrary values. */
export function componentSchema(id: string, version: string, grammar?: CommandGrammar): FieldSchema {
  const root = grammar?.catalogs?.structures?.componentValues;
  if (root) {
    const field = childSchema(root, { kind: 'object', range: { start: 0, end: 0 } }, id);
    if (field) { return { ...field, definitions: root.definitions }; }
  }
  return reviewedComponentSchema(id, version) ?? { gap: 'No verified component value description for ' + id + ' in ' + version + '.', open: true };
}

export function reviewedComponentSchema(id: string, version: string): FieldSchema | undefined {
  const modern = compareVersions(version, '1.21.5') >= 0;
  switch (id) {
    case 'minecraft:custom_data': return { alternatives: [{ kind: 'object', nbtTypes: ['compound'], open: true },
      { kind: 'string', gap: 'The custom_data string must decode to a compound SNBT value.' }] };
    case 'minecraft:damage': case 'minecraft:max_damage': case 'minecraft:repair_cost':
      return { gap: 'Numeric component bounds and NBT coercion require exact-version Codec evidence.' };
    case 'minecraft:max_stack_size': return { gap: 'Stack size bounds and NBT coercion require exact-version Codec evidence.' };
    case 'minecraft:custom_name': case 'minecraft:item_name':
      return modern ? { alternatives: [{ kind: 'string' }, { kind: 'object', gap: 'Text component variants require exact-version validation.' }, { kind: 'array', gap: 'Text component elements require exact-version validation.' }] }
        : { kind: 'string', gap: 'Embedded JSON text component constraints require exact-version validation.' };
    case 'minecraft:lore': return { kind: 'array', nbtTypes: ['list'], items: { gap: 'Lore text component constraints require exact-version validation.' } };
    default: return undefined;
  }
}
