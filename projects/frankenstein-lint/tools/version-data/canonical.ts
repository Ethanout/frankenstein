import { parse, stringify, isLosslessNumber } from 'lossless-json';

/** Preserve exact numeric lexemes and array order; only object key order is irrelevant. */
export function canonicalRaw(text: string): string {
  const order = (value: unknown): unknown => {
    if (!value || typeof value !== 'object' || isLosslessNumber(value)) { return value; }
    if (Array.isArray(value)) { return value.map(order); }
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, order((value as Record<string, unknown>)[key])]));
  };
  return stringify(order(parse(text))) + '\n';
}
export const canonical = (value: unknown): string => canonicalRaw(JSON.stringify(value));

/** 1.20.5 emits component maps as entry arrays in hash iteration order. Values retain array semantics. */
export function canonicalReport(name: string, text: string): string {
  if (name !== 'reports/items.json') { return canonicalRaw(text); }
  const items = parse(text) as Record<string, { components?: { type: string }[] }>;
  for (const item of Object.values(items)) {
    if (!Array.isArray(item.components)) { continue; }
    if (item.components.some(c => !c || typeof c.type !== 'string') || new Set(item.components.map(c => c.type)).size !== item.components.length) {
      throw Error('组件条目数组不满足唯一 type 键约定，不能将其视为无序映射。');
    }
    item.components.sort((a, b) => a.type < b.type ? -1 : a.type > b.type ? 1 : 0);
  }
  return canonicalRaw(stringify(items)!);
}
