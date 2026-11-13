/** Constraints intentionally owned by the later schema/resource service, not grammar. */
export const schemaParameters = new Set(['minecraft:resource', 'minecraft:resource_or_tag', 'minecraft:resource_selector',
  'minecraft:component', 'minecraft:style',
  'minecraft:item_stack', 'minecraft:item_predicate', 'minecraft:block_state', 'minecraft:block_predicate', 'minecraft:particle',
  'minecraft:loot_table', 'minecraft:loot_predicate', 'minecraft:loot_modifier', 'minecraft:dialog',
  'minecraft:context_int_provider', 'minecraft:context_float_provider', 'minecraft:feature', 'minecraft:slot_source']);
