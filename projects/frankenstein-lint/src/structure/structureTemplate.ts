import type { FieldSchema } from './schema.js';

/** Structure templates are binary NBT. Entity/block-entity payloads retain explicit dynamic boundaries. */
export function structureTemplateSchema(): FieldSchema {
  const int: FieldSchema = { kind: 'integer', nbtTypes: ['int'] };
  const vector = (items: FieldSchema): FieldSchema => ({ kind: 'array', nbtTypes: ['list'], items, minItems: 3, maxItems: 3 });
  const state: FieldSchema = { kind: 'object', nbtTypes: ['compound'], required: ['Name'], fields: {
    Name: { kind: 'string', reference: 'block' }, Properties: { kind: 'object', additional: { kind: 'string' }, gap: 'Block state property names and values depend on the selected block and target version.' },
  } };
  return { kind: 'object', nbtTypes: ['compound'], fields: {
    DataVersion: int, size: vector(int),
    palette: { kind: 'array', nbtTypes: ['list'], items: state },
    palettes: { kind: 'array', nbtTypes: ['list'], items: { kind: 'array', nbtTypes: ['list'], items: state } },
    blocks: { kind: 'array', nbtTypes: ['list'], items: { kind: 'object', fields: {
      pos: vector(int), state: int, nbt: { kind: 'object', nbtTypes: ['compound'], gap: 'Block entity NBT depends on the selected palette entry and data version.' },
    } } },
    entities: { kind: 'array', nbtTypes: ['list'], items: { kind: 'object', fields: {
      pos: vector({ kind: 'number', nbtTypes: ['double'] }), blockPos: vector(int),
      nbt: { kind: 'object', nbtTypes: ['compound'], gap: 'Entity NBT and nested resources depend on the entity type and data version.' },
    } } },
  }, gap: 'Structure loading defaults, palette indices, data fixing and entity/block-entity payloads require versioned semantic validation.' };
}
