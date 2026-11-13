import type { FieldSchema } from './schema.js';

/** Versioned field layout is separate from the command parser and schema interpreter. */
export function lootSchema(type: string, modern: boolean): FieldSchema {
  const string: FieldSchema = { kind: 'string' }; const number: FieldSchema = { kind: 'number' };
  const array = (items: FieldSchema): FieldSchema => ({ kind: 'array', items });
  const use = (use: string): FieldSchema => ({ use });
  const ref = (reference: string, tags = false): FieldSchema => ({ kind: 'string', reference, tags });
  const object = (fields: Record<string, FieldSchema>, required: string[] = [], gap?: string): FieldSchema => ({ kind: 'object', fields, required, gap });
  const set = (type: string): FieldSchema => ({ alternatives: [ref(type, true), array(ref(type))] });
  const discriminator = modern ? 'type' : 'condition'; const functionKey = modern ? 'type' : 'function';
  const conditions = modern ? 'condition' : 'conditions'; const modifiers = modern ? 'modifier' : 'functions';
  const definitionGap = 'Discriminator branches, permitted context keys and registry-dependent values are not fully verified.';
  const definitions: Record<string, FieldSchema> = {
    number: { alternatives: [number, object({ type: string }, ['type'], 'Number provider variants and required context keys remain unchecked.')] },
    condition: modern ? { alternatives: [ref('predicate'), use('condition_object')] } : use('condition_object'),
    condition_object: object({ [discriminator]: string }, [discriminator], definitionGap),
    modifier: modern ? { alternatives: [ref('item_modifier'), use('modifier_object')] } : use('modifier_object'),
    modifier_object: object({ [functionKey]: string, [conditions]: modern ? use('condition') : array(use('condition')) }, [functionKey], definitionGap),
    modifiers: { alternatives: [use('modifier'), array(use('modifier'))] },
    entry: object({ type: string, weight: number, quality: number, [conditions]: modern ? use('condition') : array(use('condition')), [modifiers]: modern ? use('modifiers') : array(use('modifier')) }, ['type'], definitionGap),
    table: object({ type: string, random_sequence: string, [modifiers]: modern ? use('modifiers') : array(use('modifier')),
      pools: array(object({ rolls: use('number'), bonus_rolls: use('number'), entries: array(use('entry')), [conditions]: modern ? use('condition') : array(use('condition')), [modifiers]: modern ? use('modifiers') : array(use('modifier')) }, ['rolls', 'entries'])),
    }, [], 'Loot context compatibility and defaults require semantic validation.'),
  };
  definitions.condition_object!.dispatch = { field: discriminator, cases: {
    'minecraft:reference': object({ name: ref('predicate') }),
    'minecraft:inverted': object({ term: use('condition') }),
    'minecraft:any_of': object({ terms: array(use('condition')) }),
    'minecraft:all_of': object({ terms: array(use('condition')) }),
  } };
  definitions.modifier_object!.dispatch = { field: functionKey, cases: {
    'minecraft:reference': object({ name: ref('item_modifier') }),
    'minecraft:filtered': object({ modifier: use('modifiers') }),
    'minecraft:sequence': object({ functions: array(use('modifier')) }),
    'minecraft:set_loot_table': object({ name: ref('loot_table') }),
  } };
  definitions.entry!.dispatch = { field: 'type', cases: {
    'minecraft:item': object({ name: ref('item') }, ['name']),
    'minecraft:tag': modern ? object({ items: set('item') }, ['items']) : object({ name: ref('tags/item') }, ['name']),
    'minecraft:loot_table': object({ name: ref('loot_table'), value: { alternatives: [ref('loot_table'), use('table')] } }),
    ...Object.fromEntries(['group', 'alternatives', 'sequence'].map(name => ['minecraft:' + name, object({ children: array(use('entry')) }, ['children'])])),
  } };
  const root = type === 'loot_table' ? use('table') : type === 'item_modifier' ? use('modifiers')
    : { alternatives: [use('condition'), array(use('condition'))] };
  return { ...root, definitions };
}
