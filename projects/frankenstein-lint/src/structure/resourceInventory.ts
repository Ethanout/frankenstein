import type { ParserCatalogs } from '../model/syntax.js';

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const id = /^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/;
const ids = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 100000 && value.every(item => typeof item === 'string' && id.test(item));

/** Reject malformed imported inventories before any language-service consumer receives them. */
export function validateResourceInventory(value: unknown, target: string): NonNullable<ParserCatalogs['resources']> {
  if (!object(value) || value.formatVersion !== 1 || value.target !== target || typeof value.source !== 'string'
    || !/^[a-f0-9]{64}$/.test(value.source) || !object(value.ids) || !object(value.tags) || typeof value.complete !== 'boolean'
    || !Array.isArray(value.limitations) || !value.limitations.every(item => typeof item === 'string')) { throw Error('Invalid resource inventory.'); }
  for (const [type, entries] of Object.entries(value.ids)) { if (!id.test(type) || !ids(entries) || new Set(entries).size !== entries.length) { throw Error('Invalid resource inventory IDs: ' + type); } }
  for (const [type, tags] of Object.entries(value.tags)) {
    if (!id.test(type) || !object(tags)) { throw Error('Invalid resource tag registry.'); }
    for (const [name, tag] of Object.entries(tags)) {
      if (!id.test(name) || !object(tag) || !Array.isArray(tag.values) || tag.replace !== undefined && typeof tag.replace !== 'boolean') { throw Error('Invalid builtin tag: ' + name); }
      for (const member of tag.values) {
        const value = object(member) ? member.id : member;
        if (typeof value !== 'string' || !id.test(value.replace(/^#/, '')) || object(member) && member.required !== undefined && typeof member.required !== 'boolean') { throw Error('Invalid builtin tag member.'); }
      }
    }
  }
  return value as unknown as NonNullable<ParserCatalogs['resources']>;
}
