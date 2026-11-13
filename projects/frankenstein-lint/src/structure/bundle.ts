import type { CommandGrammar } from '../model/commands.js';
import type { FieldSchema } from './schema.js';
import { resourceSchema } from './catalog.js';

export interface StructureDescription {
  formatVersion: 1; target: string; source: string; revision: string;
  packFormat?: [number, number];
  evidence?: { sha256: string; probeSha256: string; serverSha1: string };
  componentValues?: FieldSchema;
  resources: Record<string, { format: string; schema: FieldSchema; coverage: 'partial' | 'complete'; references: string[]; constraints: string[] }>;
}

/** Imported descriptions are data, never executable validators or JavaScript expressions. */
export function validateStructureDescription(value: unknown, target: string): StructureDescription {
  const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  if (!record(value) || value.formatVersion !== 1 || value.target !== target || typeof value.source !== 'string' || !/^[a-f0-9]{64}$/.test(value.source)
    || typeof value.revision !== 'string' || !record(value.resources)) { throw Error('Invalid versioned structure description.'); }
  if (value.packFormat !== undefined && (!Array.isArray(value.packFormat) || value.packFormat.length !== 2 || !value.packFormat.every(item => Number.isSafeInteger(item) && item >= 0))) { throw Error('Invalid target pack format.'); }
  if (value.evidence !== undefined && (!record(value.evidence) || !/^[a-f0-9]{64}$/.test(String(value.evidence.sha256))
    || !/^[a-f0-9]{64}$/.test(String(value.evidence.probeSha256)) || !/^[a-f0-9]{40}$/.test(String(value.evidence.serverSha1)))) { throw Error('Invalid official structure evidence identity.'); }
  let visited = 0; let total = 0;
  const schema = (value: unknown, depth: number, definitions: Record<string, unknown>): void => {
    if (++visited > 100000 || ++total > 1000000 || depth > 128 || !record(value)) { throw Error('Invalid or oversized field schema.'); }
    const keys = ['kind', 'fields', 'required', 'items', 'values', 'min', 'max', 'alternatives', 'reference', 'tags', 'description', 'gap', 'dispatch', 'open', 'additional', 'keys', 'nbtTypes', 'use', 'definitions', 'minItems', 'maxItems', 'discardInvalid', 'fieldChoice', 'allOf', 'onMissing'];
    if (Object.keys(value).some(key => !keys.includes(key))) { throw Error('Unknown field schema property.'); }
    if (value.kind !== undefined && !['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].includes(String(value.kind))) { throw Error('Invalid schema kind.'); }
    for (const key of ['description', 'gap', 'reference', 'use']) { if (value[key] !== undefined && typeof value[key] !== 'string') { throw Error('Invalid schema text.'); } }
    if (value.use !== undefined && !Object.hasOwn(definitions, String(value.use))) { throw Error('Unresolved local schema reference: ' + value.use); }
    if (value.onMissing !== undefined && value.onMissing !== 'empty-object') { throw Error('Invalid missing-field behavior.'); }
    for (const key of ['minItems', 'maxItems']) { if (value[key] !== undefined && (!Number.isSafeInteger(value[key]) || Number(value[key]) < 0)) { throw Error('Invalid array length bound.'); } }
    if (value.minItems !== undefined && value.maxItems !== undefined && Number(value.minItems) > Number(value.maxItems)) { throw Error('Reversed array length bounds.'); }
    if (value.min !== undefined && value.max !== undefined && Number(value.min) > Number(value.max)) { throw Error('Reversed numeric bounds.'); }
    for (const key of ['open', 'tags', 'discardInvalid']) { if (value[key] !== undefined && typeof value[key] !== 'boolean') { throw Error('Invalid schema flag.'); } }
    for (const key of ['min', 'max']) { if (value[key] !== undefined && (typeof value[key] !== 'number' || !Number.isFinite(value[key]))) { throw Error('Invalid schema numeric bound.'); } }
    for (const key of ['required', 'nbtTypes']) { if (value[key] !== undefined && (!Array.isArray(value[key]) || !value[key].every(item => typeof item === 'string') || new Set(value[key]).size !== value[key].length)) { throw Error('Invalid schema list.'); } }
    if (Array.isArray(value.nbtTypes) && value.nbtTypes.some(type => !['byte','short','int','long','float','double','string','list','compound','byte_array','int_array','long_array'].includes(String(type)))) { throw Error('Unknown NBT tag constraint.'); }
    if (value.fields !== undefined) { if (!record(value.fields)) { throw Error('Invalid schema fields.'); } for (const child of Object.values(value.fields)) { schema(child, depth + 1, definitions); } }
    if (value.definitions !== undefined) { if (!record(value.definitions) || value.definitions !== definitions) { throw Error('Schema definitions must be declared at the resource root.'); } for (const child of Object.values(value.definitions)) { schema(child, depth + 1, definitions); } }
    for (const key of ['items', 'additional', 'keys']) { if (value[key] !== undefined) { schema(value[key], depth + 1, definitions); } }
    if (value.alternatives !== undefined) { if (!Array.isArray(value.alternatives) || !value.alternatives.length) { throw Error('Invalid schema alternatives.'); } for (const child of value.alternatives) { schema(child, depth + 1, definitions); } }
    if (value.allOf !== undefined) { if (!Array.isArray(value.allOf) || !value.allOf.length) { throw Error('Invalid schema intersection.'); } for (const child of value.allOf) { schema(child, depth + 1, definitions); } }
    if (value.values !== undefined && (!Array.isArray(value.values) || !value.values.every(item => ['string', 'number', 'boolean'].includes(typeof item)))) { throw Error('Invalid schema enum.'); }
    if (value.dispatch !== undefined) {
      if (!record(value.dispatch) || typeof value.dispatch.field !== 'string' || !record(value.dispatch.cases)) { throw Error('Invalid schema dispatch.'); }
      for (const child of Object.values(value.dispatch.cases)) { schema(child, depth + 1, definitions); }
    }
    if (value.fieldChoice !== undefined) {
      if (!record(value.fieldChoice) || typeof value.fieldChoice.field !== 'string') { throw Error('Invalid schema field choice.'); }
      schema(value.fieldChoice.present, depth + 1, definitions); schema(value.fieldChoice.absent, depth + 1, definitions);
    }
  };
  for (const [type, entry] of Object.entries(value.resources)) {
    if (!/^[a-z0-9_/.-]+$/.test(type) || !record(entry) || typeof entry.format !== 'string' || !['partial', 'complete'].includes(String(entry.coverage))
      || !Array.isArray(entry.references) || !entry.references.every(item => typeof item === 'string')
      || !Array.isArray(entry.constraints) || !entry.constraints.every(item => typeof item === 'string')) { throw Error('Invalid resource structure entry: ' + type); }
    const definitions = record(entry.schema) && record(entry.schema.definitions) ? entry.schema.definitions : {};
    visited = 0;
    schema(entry.schema, 0, definitions);
  }
  if (value.componentValues !== undefined) {
    visited = 0;
    const definitions = record(value.componentValues) && record(value.componentValues.definitions) ? value.componentValues.definitions : {};
    schema(value.componentValues, 0, definitions);
  }
  return value as unknown as StructureDescription;
}

export function versionedResourceSchema(grammar: CommandGrammar | undefined, type: string): FieldSchema {
  const structures = grammar?.catalogs?.structures;
  if (structures) { return structures.resources[type]?.schema ?? { gap: 'This exact version has no structure description for ' + type + '.', open: true }; }
  return resourceSchema(type, grammar?.version ?? '');
}
