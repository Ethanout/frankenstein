import type { FieldSchema } from '../../src/structure/schema.js';
import { canonical } from './canonical.js';

/** Reduce decoder wrappers without flattening recursive value trees or discarding unknown constraints. */
export function compactSchema(input: FieldSchema): FieldSchema {
  const definitions = input.definitions ?? {};
  const alias = (source: FieldSchema): FieldSchema => {
    let schema = source; const active = new Set<string>(); const gaps = new Set<string>();
    let discardInvalid = schema.discardInvalid;
    let onMissing = schema.onMissing;
    while (schema.use) {
      if (schema.gap) { gaps.add(schema.gap); }
      if (active.has(schema.use) || !Object.hasOwn(definitions, schema.use)) { break; }
      const next = definitions[schema.use]!;
      if (!next.use) { break; }
      active.add(schema.use); schema = next;
      discardInvalid ||= schema.discardInvalid;
      onMissing ??= schema.onMissing;
    }
    return { ...schema, ...(discardInvalid ? { discardInvalid } : {}), ...(onMissing ? { onMissing } : {}), ...(gaps.size ? { gap: [...gaps].join(' ') } : {}) };
  };
  const transform = (schema: FieldSchema): FieldSchema => {
    const result = alias(schema); delete result.definitions;
    if (result.fields) { result.fields = Object.fromEntries(Object.entries(result.fields).map(([name, child]) => [name, transform(child)])); }
    if (result.items) { result.items = transform(result.items); }
    if (result.additional) { result.additional = transform(result.additional); }
    if (result.keys) { result.keys = transform(result.keys); }
    if (result.alternatives) { result.alternatives = result.alternatives.map(transform); }
    if (result.allOf) { result.allOf = result.allOf.map(transform); }
    if (result.dispatch) { result.dispatch = { field: result.dispatch.field, cases: Object.fromEntries(Object.entries(result.dispatch.cases).map(([name, child]) => [name, transform(child)])) }; }
    if (result.fieldChoice) { result.fieldChoice = { field: result.fieldChoice.field, present: transform(result.fieldChoice.present), absent: transform(result.fieldChoice.absent) }; }
    return result;
  };
  const root = transform(input); const selected: Record<string, FieldSchema> = {};
  const pending = [root];
  while (pending.length) {
    const schema = pending.pop()!;
    if (schema.use && !Object.hasOwn(selected, schema.use) && Object.hasOwn(definitions, schema.use)) {
      const value = transform(definitions[schema.use]!); selected[schema.use] = value; pending.push(value);
    }
    pending.push(...Object.values(schema.fields ?? {}), ...schema.alternatives ?? [], ...schema.allOf ?? [], ...Object.values(schema.dispatch?.cases ?? {}), ...schema.fieldChoice ? [schema.fieldChoice.present, schema.fieldChoice.absent] : [],
      ...schema.items ? [schema.items] : [], ...schema.additional ? [schema.additional] : [], ...schema.keys ? [schema.keys] : []);
  }
  // Identical leaf/composition descriptions share one name. Several passes collapse newly equal parents.
  let redirects = new Map<string, string>();
  const rewrite = (schema: FieldSchema): void => {
    if (schema.use) { while (redirects.has(schema.use)) { schema.use = redirects.get(schema.use)!; } }
    for (const child of [...Object.values(schema.fields ?? {}), ...schema.alternatives ?? [], ...schema.allOf ?? [], ...Object.values(schema.dispatch?.cases ?? {}), ...schema.fieldChoice ? [schema.fieldChoice.present, schema.fieldChoice.absent] : [], ...schema.items ? [schema.items] : [], ...schema.additional ? [schema.additional] : [], ...schema.keys ? [schema.keys] : []]) { rewrite(child); }
  };
  for (let pass = 0; pass < 12; pass++) {
    const identities = new Map<string, string>(); redirects = new Map();
    for (const [name, schema] of Object.entries(selected)) {
      const identity = canonical(schema); const existing = identities.get(identity);
      if (existing) { redirects.set(name, existing); } else { identities.set(identity, name); }
    }
    if (!redirects.size) { break; }
    rewrite(root); for (const schema of Object.values(selected)) { rewrite(schema); }
    for (const name of redirects.keys()) { delete selected[name]; }
  }
  return { ...root, definitions: selected };
}
