import type { FieldSchema } from '../../src/structure/schema.js';
import { compactSchema } from './compactSchema.js';

/** Overlay reviewed constraints on Codec composition while retaining nested fields and branches. */
export function mergeSchema(official: FieldSchema, reviewed: FieldSchema): FieldSchema {
  const definitions: Record<string, FieldSchema> = { ...official.definitions, ...reviewed.definitions };
  const pairs = new WeakMap<FieldSchema, WeakMap<FieldSchema, string>>();
  const fieldOverlays = new WeakMap<FieldSchema, FieldSchema>();
  let sequence = 0;
  const resolve = (input: FieldSchema): FieldSchema => {
    const gaps = new Set<string>(); const active = new Set<string>();
    let schema = input;
    let discardInvalid = schema.discardInvalid;
    let onMissing = schema.onMissing;
    while (schema.use && !active.has(schema.use) && Object.hasOwn(definitions, schema.use)) {
      if (schema.gap) { gaps.add(schema.gap); }
      active.add(schema.use); schema = definitions[schema.use]!;
      discardInvalid ||= schema.discardInvalid;
      onMissing ??= schema.onMissing;
    }
    if (schema.gap) { gaps.add(schema.gap); }
    return { ...schema, discardInvalid, onMissing, gap: [...gaps].join(' ') || undefined };
  };
  const kind = (schema: FieldSchema) => resolve(schema).kind;
  const compatible = (a: FieldSchema, b: FieldSchema) => !kind(a) || !kind(b) || kind(a) === kind(b);
  const variants = (input: FieldSchema, active = new Set<FieldSchema>()): FieldSchema[] => {
    if (active.has(input) || active.size > 128) { return [input]; }
    const schema = resolve(input);
    if (!schema.alternatives) { return [input]; }
    active = new Set(active).add(input);
    return schema.alternatives.flatMap(child => variants(child, active));
  };
  const merge = (a: FieldSchema, b: FieldSchema, depth: number): FieldSchema => {
    let existing = pairs.get(a);
    const known = existing?.get(b); if (known) { return { use: known }; }
    if (depth > 128 || sequence >= 24000) { return { ...b, gap: 'Schema composition exceeds its bounded traversal; reviewed constraints only.' }; }
    const name = 'frank_merge_' + sequence++;
    if (!existing) { existing = new WeakMap(); pairs.set(a, existing); }
    existing.set(b, name); definitions[name] = {};
    const left = resolve(a); const right = resolve(b);
    const gaps = [...new Set([left.gap, right.gap].filter(Boolean))].join(' ') || undefined;
    let value: FieldSchema;
    if (left.alternatives || right.alternatives) {
      const rightConstrainsShape = !!(right.alternatives || right.kind || right.fields);
      const primary = rightConstrainsShape ? variants(b) : variants(a);
      const secondary = rightConstrainsShape ? variants(a) : [b];
      const alternatives = primary.map(branch => {
        const match = secondary.find(candidate => kind(candidate) && kind(candidate) === kind(branch))
          ?? secondary.find(candidate => compatible(candidate, branch));
        return match ? rightConstrainsShape ? merge(match, branch, depth + 1) : merge(branch, match, depth + 1) : branch;
      });
      value = { alternatives, gap: gaps };
    } else {
      value = { ...left, ...right, discardInvalid: left.discardInvalid || right.discardInvalid,
        onMissing: right.onMissing ?? left.onMissing, gap: gaps };
      delete value.use; delete value.definitions;
      if (left.fields || right.fields) {
        value.fields = { ...left.fields, ...right.fields };
        for (const [key, child] of Object.entries(right.fields ?? {})) {
          if (Object.hasOwn(left.fields ?? {}, key)) { value.fields[key] = merge(left.fields![key]!, child, depth + 1); }
        }
      }
      value.required = [...new Set([...(left.required ?? []), ...(right.required ?? [])])];
      if (left.items && right.items) { value.items = merge(left.items, right.items, depth + 1); }
      if (left.additional && right.additional) { value.additional = merge(left.additional, right.additional, depth + 1); }
      if (left.keys && right.keys) { value.keys = merge(left.keys, right.keys, depth + 1); }
      // Branch selection must not replace reviewed field constraints with the raw Codec fields.
      let overlay = b;
      if (right.dispatch || right.fieldChoice) {
        overlay = fieldOverlays.get(b) ?? { fields: right.fields, required: right.required };
        fieldOverlays.set(b, overlay);
      }
      const hasFieldConstraints = !!right.fields || !!right.required?.length;
      if (left.fieldChoice && (hasFieldConstraints || right.fieldChoice)) {
        const choice = left.fieldChoice;
        const other = right.fieldChoice?.field === choice.field ? right.fieldChoice : undefined;
        value.fieldChoice = { field: choice.field,
          present: merge(choice.present, other ? merge(overlay, other.present, depth + 1) : overlay, depth + 1),
          absent: merge(choice.absent, other ? merge(overlay, other.absent, depth + 1) : overlay, depth + 1) };
      }
      if (left.dispatch && hasFieldConstraints) {
        value.dispatch = { field: left.dispatch.field, cases: Object.fromEntries(Object.entries(left.dispatch.cases)
          .map(([key, branch]) => [key, merge(branch, overlay, depth + 1)])) };
      }
      if (left.dispatch && right.dispatch && left.dispatch.field === right.dispatch.field) {
        value.dispatch = { field: left.dispatch.field, cases: { ...left.dispatch.cases, ...value.dispatch?.cases, ...right.dispatch.cases } };
        for (const [key, branch] of Object.entries(right.dispatch.cases)) {
          if (Object.hasOwn(left.dispatch.cases, key)) { value.dispatch.cases[key] = merge(merge(left.dispatch.cases[key]!, overlay, depth + 1), branch, depth + 1); }
        }
      }
    }
    definitions[name] = value;
    return { use: name };
  };
  const result = merge(official, reviewed, 0);
  return compactSchema({ ...result, definitions });
}
