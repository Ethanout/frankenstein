import type { DataNode, DataIssue } from './document.js';
import { property } from './document.js';
import { message, msg, renderMessage, type MessageDescriptor } from '../model/messages.js';
import { constraintMessage } from './constraints.js';

export interface FieldSchema {
  kind?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  fields?: Record<string, FieldSchema>; required?: string[]; items?: FieldSchema;
  values?: readonly (string | number | boolean)[]; min?: number; max?: number;
  alternatives?: FieldSchema[]; reference?: string; tags?: boolean; description?: string;
  /** Open or context-sensitive parts stay explicit and are never counted as verified. */
  gap?: string; dispatch?: { field: string; cases: Record<string, FieldSchema> };
  open?: boolean;
  additional?: FieldSchema;
  keys?: FieldSchema;
  /** Local, declarative recursion; references never resolve files or network URLs. */
  use?: string; definitions?: Record<string, FieldSchema>;
  minItems?: number; maxItems?: number;
  nbtTypes?: import('../parser/structures.js').NbtShape[];
  /** Some official optional codecs discard invalid input instead of rejecting the resource. */
  discardInvalid?: boolean;
  fieldChoice?: { field: string; present: FieldSchema; absent: FieldSchema };
  /** Each branch constrains the same value, as in a composed MapCodec. */
  allOf?: FieldSchema[];
  /** The official decoder substitutes an empty map before validating a missing field. */
  onMissing?: 'empty-object';
}
export interface StructureGap { range: DataNode['range']; reason: string; reasonData?: MessageDescriptor }
export interface SchemaResult { issues: DataIssue[]; gaps: StructureGap[] }
interface NavigationBudget { remaining: number }

const own = <T>(record: Record<string, T> | undefined, key: string): T | undefined => record && Object.hasOwn(record, key) ? record[key] : undefined;

function resolveSchema(schema: FieldSchema, root: FieldSchema): FieldSchema | undefined {
  const active = new Set<string>();
  const constraints = new Set<string>();
  let discardInvalid = schema.discardInvalid;
  let onMissing = schema.onMissing;
  while (schema.use) {
    if (schema.gap) { constraints.add(schema.gap); }
    if (active.has(schema.use) || active.size >= 256) { return undefined; }
    active.add(schema.use);
    const definition = own(root.definitions, schema.use);
    if (!definition) { return undefined; }
    schema = definition;
    discardInvalid ||= schema.discardInvalid;
    onMissing ??= schema.onMissing;
  }
  if (schema.gap) { constraints.add(schema.gap); }
  return { ...schema, discardInvalid, onMissing, gap: constraints.size ? [...constraints].join(' ') : undefined };
}

/** Merge a discriminator branch once so validation, completion and references use the same fields. */
function selectedSchema(schema: FieldSchema, node: DataNode, root: FieldSchema): FieldSchema {
  if (schema.fieldChoice && node.kind === 'object') {
    const choice = schema.fieldChoice;
    const branch = resolveSchema(property(node, choice.field) ? choice.present : choice.absent, root);
    if (branch) { return { ...schema, ...branch, fieldChoice: branch.fieldChoice,
      discardInvalid: schema.discardInvalid || branch.discardInvalid,
      gap: [...new Set([schema.gap, branch.gap].filter(Boolean))].join(' ') || undefined,
      fields: { ...schema.fields, ...branch.fields }, required: [...new Set([...(schema.required ?? []), ...(branch.required ?? [])])] }; }
  }
  if (!schema.dispatch || node.kind !== 'object') { return schema; }
  const value = String(property(node, schema.dispatch.field)?.value ?? '');
  const candidate = own(schema.dispatch.cases, value.includes(':') ? value : 'minecraft:' + value);
  const branch = candidate && resolveSchema(candidate, root);
  if (!branch) { return schema; }
  return { ...schema, ...branch, dispatch: branch.dispatch,
    discardInvalid: schema.discardInvalid || branch.discardInvalid,
    gap: [...new Set([schema.gap, branch.gap].filter(Boolean))].join(' ') || undefined,
    fields: { ...schema.fields, ...branch.fields }, required: [...new Set([...(schema.required ?? []), ...(branch.required ?? [])])] };
}

export function validateStructure(node: DataNode, schema: FieldSchema, checkpoint?: () => void): SchemaResult {
  const issues: DataIssue[] = []; const gaps: SchemaResult['gaps'] = []; let visited = 0; let limited = false;
  const navigation: NavigationBudget = { remaining: 100000 };
  const check = (node: DataNode, schema: FieldSchema, depth: number): void => {
    checkpoint?.();
    if (limited) { return; }
    if (++visited > 100000 || depth > 128) { limited = true; issues.push({ code: 'DATA_LIMIT', range: node.range, ...message('data.limit') }); return; }
    if (node.kind === 'missing') { return; }
    const resolved = resolveSchema(schema, rootSchema);
    if (!resolved) { const reasonData = msg('data.localUnresolved', { name: schema.use ?? '' }); gaps.push({ range: node.range, reason: renderMessage(reasonData, 'en'), reasonData }); return; }
    schema = resolved;
    if (schema.discardInvalid) {
      const beforeIssues = issues.length;
      check(node, { ...schema, discardInvalid: false }, depth + 1);
      if (!limited && issues.length > beforeIssues) {
        issues.splice(beforeIssues);
        const reason = 'Invalid optional input is discarded by the official Codec; its resulting default remains unchecked.';
        gaps.push({ range: node.range, reason, reasonData: constraintMessage(reason) });
      }
      return;
    }
    if (schema.gap) { gaps.push({ range: node.range, reason: schema.gap, reasonData: constraintMessage(schema.gap) }); }
    if (schema.allOf) {
      const before = gaps.length;
      for (const part of schema.allOf) { check(node, part, depth + 1); }
      if (limited) { return; }
      const effective = applicableSchema(schema, node, rootSchema, 0, navigation);
      if (navigation.remaining < 0) { limited = true; issues.push({ code: 'DATA_LIMIT', range: node.range, ...message('data.limit') }); return; }
      const known = new Set(Object.keys(effective?.fields ?? {}));
      const covered = (node.properties ?? []).filter(member => known.has(member.key) || effective?.open).map(member => member.value.range);
      const additions = gaps.splice(before).filter(gap => gap.reasonData?.key !== 'data.fieldUnknown'
        || !covered.some(range => range.start === gap.range.start && range.end === gap.range.end));
      gaps.push(...additions);
      schema = { ...schema, allOf: undefined, open: true };
    }
    if (schema.alternatives) {
      const candidates = schema.alternatives.map(s => resolveSchema(s, rootSchema) ?? s).filter(s => !s.kind || s.kind === node.kind || s.kind === 'integer' && node.kind === 'number'
        || s.kind === 'boolean' && node.kind === 'number' && node.nbtType === 'byte');
      if (!candidates.length) { issues.push({ code: 'DATA_TYPE', range: node.range, ...message('data.type', { type: schema.alternatives.map(s => s.kind ?? 'value').join(' | ') }) }); return; }
      if (candidates.length === 1) { check(node, candidates[0]!, depth + 1); }
      else {
        const trials = candidates.map(candidate => {
          const beforeIssues = issues.length; const beforeGaps = gaps.length;
          check(node, candidate, depth + 1);
          return { issues: issues.splice(beforeIssues), gaps: gaps.splice(beforeGaps) };
        });
        const best = trials.sort((a, b) => a.issues.length - b.issues.length || a.gaps.length - b.gaps.length)[0]!;
        issues.push(...best.issues); gaps.push(...best.gaps);
        if (limited && !issues.some(issue => issue.code === 'DATA_LIMIT')) { issues.push({ code: 'DATA_LIMIT', range: node.range, ...message('data.limit') }); }
      }
      return;
    }
    const selected = selectedSchema(schema, node, rootSchema);
    if (selected !== schema) { check(node, selected, depth + 1); return; }
    if (schema.nbtTypes && node.nbtType && !schema.nbtTypes.includes(node.nbtType)) { issues.push({ code: 'DATA_NBT_TYPE', range: node.range, ...message('data.nbtType', { type: schema.nbtTypes.join(' | ') }) }); return; }
    const nbtBoolean = schema.kind === 'boolean' && node.kind === 'number' && node.nbtType === 'byte';
    if (schema.kind && schema.kind !== node.kind && !nbtBoolean && !(schema.kind === 'integer' && node.kind === 'number' && exactInteger(node) !== undefined)) {
      issues.push({ code: 'DATA_TYPE', range: node.range, ...message('data.type', { type: schema.kind }) }); return;
    }
    if (schema.values && !schema.values.includes(node.value as string | number | boolean)) { issues.push({ code: 'DATA_VALUE', range: node.range, ...message('data.value', { values: schema.values.join(', ') }) }); }
    if (schema.reference && node.kind === 'string') {
      const value = String(node.value); const raw = value.replace(/^#/, '');
      if (value.startsWith('#') && !schema.tags || !/^(?:[a-z0-9_.-]*:)?[a-z0-9_./-]+$/.test(raw)) {
        issues.push({ code: 'RESOURCE_ID', range: node.range, ...message('resource.id', { id: value }) });
      }
    }
    const integer = node.kind === 'number' ? exactInteger(node) : undefined;
    const below = (bound: number) => integer !== undefined && Number.isSafeInteger(bound) ? integer < BigInt(bound) : Number(node.value) < bound;
    const above = (bound: number) => integer !== undefined && Number.isSafeInteger(bound) ? integer > BigInt(bound) : Number(node.value) > bound;
    if (node.kind === 'number' && ((schema.min !== undefined && below(schema.min)) || (schema.max !== undefined && above(schema.max)))) {
      issues.push({ code: 'DATA_RANGE', range: node.range, ...message('data.range', { min: schema.min ?? '-∞', max: schema.max ?? '∞' }) });
    }
    if (node.kind === 'object') {
      for (const name of schema.required ?? []) { if (!property(node, name)) { issues.push({ code: 'DATA_REQUIRED', range: { start: node.range.start, end: Math.min(node.range.end, node.range.start + 1) }, ...message('data.required', { field: name }) }); } }
      for (const [name, field] of Object.entries(schema.fields ?? {})) {
        if (!property(node, name) && resolveSchema(field, rootSchema)?.onMissing === 'empty-object') {
          check({ kind: 'object', properties: [], range: { start: node.range.start, end: Math.min(node.range.end, node.range.start + 1) } }, field, depth + 1);
        }
      }
      for (const member of node.properties ?? []) {
        if (schema.keys) { check({ kind: 'string', value: member.key, range: member.keyRange }, schema.keys, depth + 1); }
        const field = own(schema.fields, member.key) ?? schema.additional;
        if (field) { check(member.value, field, depth + 1); }
        else if (!schema.open) { const reasonData = msg('data.fieldUnknown', { field: member.key }); gaps.push({ range: member.value.range, reason: renderMessage(reasonData, 'en'), reasonData }); }
      }
      if (schema.dispatch) {
        const selector = property(node, schema.dispatch.field); const value = String(selector?.value ?? '');
        const selected = own(schema.dispatch.cases, value.includes(':') ? value : 'minecraft:' + value);
        if (!selected && selector) { const reasonData = msg('data.dispatchUnknown', { value }); gaps.push({ range: selector.range, reason: renderMessage(reasonData, 'en'), reasonData }); }
      }
    }
    if (node.kind === 'array') {
      const length = node.items?.length ?? 0;
      if (length < (schema.minItems ?? 0) || length > (schema.maxItems ?? Infinity)) { issues.push({ code: 'DATA_LENGTH', range: node.range, ...message('data.length', { min: schema.minItems ?? 0, max: schema.maxItems ?? '∞' }) }); }
      if (schema.items) { for (const item of node.items ?? []) { check(item, schema.items, depth + 1); } }
    }
  };
  const rootSchema = schema;
  check(node, schema, 0); return { issues, gaps };
}

export function childSchema(schema: FieldSchema | undefined, node: DataNode, key: string, root = schema, depth = 0, budget: NavigationBudget = { remaining: 10000 }): FieldSchema | undefined {
  if (--budget.remaining < 0 || depth > 128) { return undefined; }
  if (!schema) { return undefined; }
  schema = resolveSchema(schema, root!); if (!schema) { return undefined; }
  if (schema.allOf) { schema = applicableSchema(schema, node, root, depth + 1, budget); if (!schema) { return undefined; } }
  if (schema.alternatives) { return schema.alternatives.map(s => resolveSchema(s, root!)).filter(s => s && (!s.kind || s.kind === node.kind)).map(s => childSchema(s, node, key, root, depth + 1, budget)).find(Boolean); }
  if (node.kind === 'array') { return schema.items && resolveSchema(schema.items, root!); }
  const selected = selectedSchema(schema, node, root!);
  if (selected !== schema) { return childSchema(selected, node, key, root, depth + 1, budget); }
  const child = own(selected.fields, key) ?? selected.additional;
  return child && resolveSchema(child, root!);
}

/** Decimal spelling remains exact even beyond the JavaScript safe-integer boundary. */
export function exactInteger(node: DataNode): bigint | undefined {
  if (node.kind !== 'number') { return undefined; }
  if (node.nbtType && ['byte', 'short', 'int', 'long'].includes(node.nbtType)) {
    try { return BigInt(String(node.value)); } catch { return undefined; }
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(node.raw ?? String(node.value));
  if (!match) { return undefined; }
  const exponent = Number(match[4] ?? 0) - (match[3]?.length ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 10000) { return undefined; }
  const digits = (match[2]! + (match[3] ?? ''));
  if (exponent < 0 && !digits.endsWith('0'.repeat(-exponent))) { return undefined; }
  return BigInt(match[1] + (exponent < 0 ? digits.slice(0, exponent) || '0' : digits + '0'.repeat(exponent)));
}

export function applicableSchema(schema: FieldSchema | undefined, node: DataNode, root = schema, depth = 0, budget: NavigationBudget = { remaining: 10000 }): FieldSchema | undefined {
  if (--budget.remaining < 0 || depth > 128) { return undefined; }
  schema = schema && resolveSchema(schema, root!);
  if (!schema) { return undefined; }
  if (schema.allOf) {
    const parts = schema.allOf.map(part => applicableSchema(part, node, root, depth + 1, budget));
    if (parts.some(part => !part)) { return undefined; }
    let combined: FieldSchema = {};
    for (const part of [...parts, { ...schema, allOf: undefined }]) {
      if (!part) { continue; }
      const fields = { ...combined.fields };
      for (const [key, child] of Object.entries(part.fields ?? {})) {
        const previous = fields[key] && resolveSchema(fields[key]!, root!);
        const next = resolveSchema(child, root!) ?? child;
        fields[key] = { ...previous, ...next, onMissing: next.onMissing ?? previous?.onMissing };
      }
      combined = { ...combined, ...part, fields, required: [...new Set([...(combined.required ?? []), ...(part.required ?? [])])],
        discardInvalid: combined.discardInvalid || part.discardInvalid,
        gap: [...new Set([combined.gap, part.gap].filter(Boolean))].join(' ') || undefined };
    }
    return applicableSchema(combined, node, root, depth + 1, budget);
  }
  if (!schema.alternatives) {
    const selected = selectedSchema(schema, node, root!);
    return selected === schema ? schema : applicableSchema(selected, node, root, depth + 1, budget);
  }
  const candidates = schema.alternatives.map(candidate => resolveSchema(candidate, root!)).filter(candidate => candidate && (!candidate.kind || candidate.kind === node.kind))
    .map(candidate => applicableSchema(candidate, node, root, depth + 1, budget)).filter((candidate): candidate is FieldSchema => !!candidate);
  const score = (candidate: FieldSchema) => (candidate.required ?? []).filter(key => !property(node, key)).length * 100
    - (node.properties ?? []).filter(member => own(candidate.fields, member.key)).length;
  return candidates.sort((first, second) => score(first) - score(second))[0];
}
