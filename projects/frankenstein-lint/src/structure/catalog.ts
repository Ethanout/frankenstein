import type { FieldSchema } from './schema.js';
import { childSchema as child, applicableSchema } from './schema.js';
import { structureTemplateSchema } from './structureTemplate.js';
import { lootSchema } from './loot.js';

const string: FieldSchema = { kind: 'string' };
const number: FieldSchema = { kind: 'number' };
const boolean: FieldSchema = { kind: 'boolean' };
const object = (fields: Record<string, FieldSchema>, required: string[] = [], gap?: string): FieldSchema => ({ kind: 'object', fields, required, gap });
const array = (items: FieldSchema): FieldSchema => ({ kind: 'array', items });
const ref = (reference: string, tags = false): FieldSchema => ({ kind: 'string', reference, tags });
const dynamic = (description: string): FieldSchema => ({ gap: description, open: true });
const text: FieldSchema = { alternatives: [string, array(dynamic('Text component element constraints require a versioned Codec.')), object({ text: string, translate: string, fallback: string, color: string, bold: boolean, italic: boolean, underlined: boolean, strikethrough: boolean, obfuscated: boolean }, [], 'Text component variants and event constraints are not fully verified.')] };

/** Descriptions are authored constraints, never inferred from example values. */
export function resourceSchema(type: string, version: string): FieldSchema {
  if (['loot_table', 'item_modifier', 'predicate'].includes(type)) { return lootSchema(type, version === '26.3'); }
  if (type.startsWith('tags/')) {
    return object({ replace: boolean, values: array({ alternatives: [ref(type.slice(5), true), object({ id: ref(type.slice(5), true), required: boolean }, ['id'])] }) }, ['values']);
  }
  switch (type) {
    case 'pack.mcmeta': return object({
      pack: object({ description: text, pack_format: { kind: 'integer', min: 0 }, supported_formats: dynamic('Pack format intervals are version-dependent.'), min_format: dynamic('Pack format bounds are version-dependent.'), max_format: dynamic('Pack format bounds are version-dependent.') }),
      features: object({ enabled: array(string) }),
      filter: object({ block: array(object({ namespace: string, path: string })) }),
      overlays: object({ entries: array(object({ directory: string, formats: dynamic('Overlay applicability requires the target data pack format.'), min_format: dynamic('Inclusive exact-version lower bound.'), max_format: dynamic('Inclusive exact-version upper bound.') }, ['directory'])) }),
    }, ['pack'], 'Pack format and overlay compatibility require exact target format metadata.');
    case 'advancement': return object({
      parent: ref('advancement'), display: object({ title: text, description: text, icon: object({ id: ref('item'), item: ref('item'), count: { kind: 'integer', min: 1 } }), background: string, frame: string, show_toast: boolean, announce_to_chat: boolean, hidden: boolean }, ['title', 'description', 'icon']),
      criteria: object({}, [], 'Criterion names, trigger dispatch and conditions require a versioned trigger description.'), requirements: array(array(string)), sends_telemetry_event: boolean,
      rewards: object({ function: ref('function'), recipes: array(ref('recipe')), loot: array(ref('loot_table')), experience: { kind: 'integer' } }),
    }, ['criteria']);
    case 'recipe': return object({ type: string, group: string, category: string, show_notification: boolean }, ['type'], 'Recipe fields depend on the target recipe serializer.');
    case 'worldgen/density_function': return { alternatives: [number, ref('worldgen/density_function'), {
      ...object({ type: string }, ['type']), dispatch: { field: 'type', cases: {
        'minecraft:constant': version === '26.3' ? object({ value: number }, ['value']) : object({}, [], 'Constant fields require official evidence for this exact version.'),
      } },
    }] };
    case 'damage_type': return object({ message_id: string, scaling: string, exhaustion: number, effects: string, death_message_type: string }, ['message_id', 'scaling', 'exhaustion'], 'Damage scaling and effects depend on version-specific enums.');
    case 'dimension': return object({ type: { alternatives: [ref('dimension_type'), dynamic('Inline dimension type structure is not verified.')] }, generator: object({ type: string }, ['type'], 'Chunk generator dispatch and registry constraints are not fully verified.') }, ['type', 'generator']);
    case 'dimension_type': return object({ ultrawarm: boolean, natural: boolean, coordinate_scale: number, has_skylight: boolean, has_ceiling: boolean, ambient_light: number, min_y: { kind: 'integer' }, height: { kind: 'integer' }, logical_height: { kind: 'integer' }, infiniburn: ref('block', true), effects: string }, [], 'Dimension type required fields and vertical bounds differ by version.');
    case 'enchantment': return object({ description: text, supported_items: { alternatives: [ref('item', true), array(ref('item'))] }, primary_items: { alternatives: [ref('item', true), array(ref('item'))] }, exclusive_set: { alternatives: [ref('enchantment', true), array(ref('enchantment'))] }, weight: { kind: 'integer' }, max_level: { kind: 'integer' }, anvil_cost: { kind: 'integer' }, slots: array(string), effects: object({}, [], 'Enchantment effect component structures require a versioned Codec.') }, [], 'Enchantment costs, slots and required fields differ by version.');
    case 'jukebox_song': return object({ sound_event: { alternatives: [ref('sound_event'), object({ sound_id: string, range: number }, ['sound_id'])] }, description: text, length_in_seconds: number, comparator_output: { kind: 'integer' } }, ['sound_event', 'description', 'length_in_seconds', 'comparator_output']);
    case 'function': return {};
    case 'structure': return structureTemplateSchema();
    case 'banner_pattern': return version === '26.3'
      ? object({ asset_id: string, translation_key: string }, ['asset_id', 'translation_key'], 'Asset identifiers require resource-pack visibility; unknown fields remain unchecked.')
      : object({ asset_id: string, translation_key: string }, [], 'Exact-version banner pattern Codec constraints require verification.');
    default: return dynamic('No verified field description for resource type ' + type + ' in ' + version + '.');
  }
}

export function schemaAtPath(root: FieldSchema, node: import('./document.js').DataNode, path: string[]): FieldSchema | undefined {
  let current: FieldSchema | undefined = root; let value = node;
  let discardInvalid = false;
  for (const key of path) {
    discardInvalid ||= !!applicableSchema(current, value, root)?.discardInvalid;
    current = child(current, value, key, root);
    if (current && discardInvalid) { current = { ...current, discardInvalid: true }; }
    value = value.kind === 'array' ? value.items?.[Number(key)]! : value.properties?.find(p => p.key === key)?.value!;
    if (!value) { return current; }
  }
  return current;
}
