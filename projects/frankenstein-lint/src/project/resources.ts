import type { Identity } from '../core/model.js';

export interface ResourceIdentity extends Identity { type: string; folder: string }

/** Resource type directories do not count toward the ID's class/method/process depth. */
export function resourceIdentity(uri: string): ResourceIdentity | undefined {
  let decoded: string;
  try { decoded = decodeURIComponent(uri); } catch { return undefined; }
  const match = /^(.*)\/data\/([^/]+)\/(.+)\.(mcfunction|json|nbt)$/.exec(decoded);
  if (!match) { return undefined; }
  const location = match[3]!.split('/');
  let typeParts = location[0] === 'tags' ? 2 : 1;
  if (location[typeParts - 1] === 'worldgen') { typeParts++; }
  if (location.length <= typeParts) { return undefined; }
  const type = location.slice(0, typeParts).join('/').replace(/^functions$/, 'function').replace(/^tags\/functions$/, 'tags/function');
  const path = location.slice(typeParts).join('/');
  const parts = path.replace(/\/$/, '').split('/');
  // Slice the original URI so encoded Windows drive letters retain their identity.
  const prefix = /^(.*)\/data\/[^/]+\//.exec(uri)?.[1];
  if (!prefix) { return undefined; }
  const folder = location.slice(0, -1).join('/') + '/';
  return { id: `${match[2]}:${path}`, namespace: match[2]!, packRoot: prefix, parts,
    className: parts[0]!, method: parts[1] ?? '', isEntry: parts.length === 2, type, folder };
}

export function isAutomatic(name: string): boolean { return /^__.+__$/.test(name); }
export function isPrivate(name: string): boolean { return name.startsWith('__') && !isAutomatic(name); }
export function isEventTag(id: string): boolean { return isAutomatic(id.replace(/\/$/, '').split(/[:/]/).at(-1) ?? ''); }

/** Callback names decorate the triggering resource's final component exactly once (N22). */
export function callbackId(id: string): string {
  const separator = Math.max(id.lastIndexOf('/'), id.indexOf(':'));
  const name = id.slice(separator + 1);
  return id.slice(0, separator + 1) + (isAutomatic(name) ? name : `__${name}__`);
}

export function methodId(resource: Identity): string {
  return `${resource.namespace}:${resource.parts.slice(0, Math.min(2, resource.parts.length)).join('/')}`;
}

export function tagValues(json: unknown): string[] {
  if (!json || typeof json !== 'object' || !Array.isArray((json as { values?: unknown }).values)) { return []; }
  return ((json as { values: unknown[] }).values).flatMap(value => {
    if (typeof value === 'string') { return [value]; }
    if (value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string') { return [(value as { id: string }).id]; }
    return [];
  });
}
