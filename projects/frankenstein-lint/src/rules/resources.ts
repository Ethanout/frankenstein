import { enclosedRegex, resourcePattern } from '../project/config.js';
import type { FileInput, Finding, PackageConfig } from '../core/model.js';
import { span } from '../core/model.js';
import { callbackId, isAutomatic, isEventTag, isPrivate, methodId, resourceIdentity, tagValues, type ResourceIdentity } from '../project/resources.js';
import { isResource } from '../core/text.js';
import { msg } from '../model/messages.js';
import { messageFields, type MessageValue } from '../model/text.js';

export interface ResourceEntry { file: FileInput; identity: ResourceIdentity; json?: unknown }
export interface ResourceFinding { file: FileInput; finding: Finding }
interface Reference { id: string; type: string; callback?: boolean }
const key = (root: string, id: string): string => root + '/' + id.replace(/\/$/, '');

/** Retain parsed resource JSON across incremental worker requests. */
export class ResourceIndex {
  readonly entries = new Map<string, ResourceEntry>();
  private readonly ids = new Set<string>();

  update(files: Iterable<FileInput>): void {
    const retained = new Set<string>();
    this.ids.clear();
    for (const file of files) {
      const resource = file.syntax === 'bolt' ? undefined : this.entries.get(file.uri)?.identity ?? resourceIdentity(file.uri);
      if (!resource) { continue; }
      retained.add(file.uri);
      let entry = this.entries.get(file.uri);
      if (!entry || entry.file.text !== file.text) {
        let json: unknown;
        if (file.uri.endsWith('.json')) {
          try { json = JSON.parse(file.text); } catch { /* JSON syntax belongs to the selected language service. */ }
        }
        entry = { file, identity: resource, json };
        this.entries.set(file.uri, entry);
      } else { entry.file = file; }
      this.ids.add(key(resource.packRoot, resource.id));
    }
    for (const uri of this.entries.keys()) { if (!retained.has(uri)) { this.entries.delete(uri); } }
  }

  has(root: string, id: string): boolean { return this.ids.has(key(root, id)); }

  check(configFor: (file: FileInput) => PackageConfig): ResourceFinding[] {
    const result: ResourceFinding[] = [];
    const normalized = new Map<string, Set<string>>();
    const owners = new Map<string, Set<string>>();
    const callbackEntries = new Set<string>();
    for (const entry of this.entries.values()) {
      const r = entry.identity;
      const name = r.id.replace(/[:/]/g, '.').replace(/\.$/, '');
      const ids = normalized.get(name) ?? new Set<string>();
      ids.add(r.id.replace(/\/$/, '')); normalized.set(name, ids);
      if (r.type !== 'tags/function') {
        const roots = owners.get(r.namespace) ?? new Set<string>();
        roots.add(r.packRoot); owners.set(r.namespace, roots);
      }
      for (const ref of jsonReferences(entry)) { if (ref.callback) { callbackEntries.add(key(r.packRoot, callbackId(r.id))); } }
    }
    for (const entry of this.entries.values()) {
      const config = configFor(entry.file);
      if (!config.style) { continue; }
      const r = entry.identity;
      const add = (code: string, value: MessageValue, token?: string, severity: Finding['severity'] = 'warning'): void => {
        const offset = token ? entry.file.text.indexOf(token) : -1;
        const before = entry.file.text.slice(0, Math.max(0, offset));
        const line = before.split('\n').length - 1;
        const start = offset < 0 ? 0 : offset - before.lastIndexOf('\n') - 1;
        result.push({ file: entry.file, finding: { ...span(line, start, start + (token?.length ?? 1)), code, severity, ...messageFields(value) } });
      };
      if ((normalized.get(r.id.replace(/[:/]/g, '.').replace(/\.$/, ''))?.size ?? 0) > 1) {
        add('N4', msg("rule.resourceCollision", {"0": r.id}), undefined, 'information');
      }
      if (r.type !== 'function' && !r.parts.every((part, i) => (i === 1 ? /^[a-z0-9_]+$/ : /^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/).test(part))) {
        add('N2', msg("rule.resourceCase", {"0": r.id}), undefined, 'error');
      }
      if (r.type !== 'function' && r.parts.length === 1 && !['minecraft', 'load'].includes(r.namespace)
        && !isAutomatic(r.className) && !isDeclared(config, r)) {
        add('N19', msg("rule.resourceLayout", {"0": r.id}));
      }
      if (r.parts.length > 2 && !this.has(r.packRoot, methodId(r))
        && !callbackEntries.has(key(r.packRoot, methodId(r))) && !isDeclared(config, r)) {
        add('N24', msg("rule.resourceEntry", {"0": r.id, "1": methodId(r)}), undefined, 'error');
      }
      for (const ref of jsonReferences(entry)) {
        if (ref.callback) {
          const expected = callbackId(r.id);
          if (ref.id !== expected && !ref.id.startsWith(expected + '/')) {
            add('N22', msg("rule.callback", {"0": ref.id, "1": expected}), ref.id);
          }
        } else { this.checkReference(r, ref.id, config, add, ref.type); }
      }
      if (r.type !== 'tags/function') { continue; }
      const values = tagValues(entry.json);
      if (['minecraft:tick', 'load:load', 'load:pre_load'].includes(r.id)) {
        const dispatcher = r.id === 'minecraft:tick' ? '__tick__' : '__load__';
        for (const value of values) {
          if (!value.startsWith('#') && isResource(value) && value.slice(value.indexOf(':') + 1) !== dispatcher) {
            add('N27', msg("rule.dispatcher", {"0": r.id, "1": dispatcher}), value);
          }
        }
      } else if (!isEventTag(r.id)) {
        const roots = owners.get(r.namespace);
        if (values.length && roots?.size === 1 && !roots.has(r.packRoot)) {
          add('N18', msg("rule.foreignTag", {"0": r.id}), undefined, 'error');
        }
      }
      if (!isWrapperTag(config, r)) { continue; }
      const members = this.functionTagMembers(entry);
      if (members?.size !== 1) { continue; }
      const target = [...members][0]!;
      const parts = target.slice(target.indexOf(':') + 1).replace(/\/$/, '').split('/');
      if (parts.length === 2 && !parts[1]!.startsWith('_') && target.replace(/\/$/, '') !== r.id) {
        add('N17', msg("rule.wrapper", {"0": r.id, "1": target}), target);
      }
    }
    return result;
  }

  /** Iterative graph traversal bounds stack use; missing tags leave membership unproven. */
  private functionTagMembers(entry: ResourceEntry): Set<string> | undefined {
    const tags = new Map([...this.entries.values()].filter(e => e.identity.type === 'tags/function'
      && e.identity.packRoot === entry.identity.packRoot).map(e => [e.identity.id, e]));
    const pending = [entry];
    const visited = new Set<string>();
    const members = new Set<string>();
    while (pending.length) {
      const current = pending.pop()!;
      if (visited.has(current.identity.id)) { continue; }
      visited.add(current.identity.id);
      if (!current.json || typeof current.json !== 'object') { return undefined; }
      for (const value of tagValues(current.json)) {
        if (value.startsWith('#')) {
          const nested = tags.get(value.slice(1));
          if (!nested) { return undefined; }
          pending.push(nested);
        } else if (isResource(value)) { members.add(value); }
        else { return undefined; }
      }
      if (members.size > 1) { return members; }
    }
    return members;
  }

  checkReference(caller: ResourceIdentity, id: string, config: PackageConfig,
    add: (code: string, message: MessageValue, token?: string, severity?: Finding['severity']) => void, type = 'function'): void {
    const targetId = id.replace(/^#/, '');
    if (!isResource(targetId) || !this.has(caller.packRoot, targetId)) { return; }
    const parts = targetId.slice(targetId.indexOf(':') + 1).replace(/\/$/, '').split('/');
    const target = { ...caller, id: targetId, namespace: targetId.slice(0, targetId.indexOf(':')), parts,
      className: parts[0]!, method: parts[1] ?? '', type };
    if (isDeclared(config, target)) { return; }
    if (parts.length > 2 && methodId(caller) !== methodId(target)) {
      add('N13', msg("rule.privateProcess", {"0": targetId}), id, 'error');
    }
    if (isPrivate(target.method) && (target.namespace !== caller.namespace || (caller.className !== target.className
      && !caller.className.startsWith(target.className + '.')))) {
      add('N16', msg("rule.privateResource", {"0": targetId}), id, 'error');
    }
  }
}

function isDeclared(config: PackageConfig, r: ResourceIdentity): boolean {
  return config.interfaces.some(item => {
    const pattern = resourcePattern(item.value);
    return item.type === r.type && (pattern?.value === r.id || pattern?.regex?.test(r.id));
  });
}
function isWrapperTag(config: PackageConfig, r: ResourceIdentity): boolean {
  if (isEventTag(r.id) || ['minecraft', 'load'].includes(r.namespace)) { return false; }
  return isDeclared(config, r) || config.apiUses.some(use => {
    if (use.value === 'tag') { return true; }
    const source = enclosedRegex(use.value);
    if (source === undefined) { return false; }
    try { return new RegExp('^(?:' + source + ')$').test(r.folder); } catch { return false; }
  });
}

/** Schema-shaped references only: never treat prose or command strings as calls. */
function jsonReferences(entry: ResourceEntry): Reference[] {
  const result: Reference[] = [];
  const r = entry.identity;
  if (r.type.startsWith('tags/')) {
    for (const id of tagValues(entry.json)) {
      if (id.startsWith('#') || r.type === 'tags/function') { result.push({ id, type: id.startsWith('#') ? r.type : r.type.slice(5) }); }
    }
    return result;
  }
  const pending: unknown[] = [entry.json];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') { continue; }
    if (Array.isArray(value)) { pending.push(...value); continue; }
    const object = value as Record<string, unknown>;
    if (r.type === 'advancement' && object.rewards && typeof object.rewards === 'object') {
      const fn = (object.rewards as Record<string, unknown>).function;
      if (typeof fn === 'string' && isResource(fn)) { result.push({ type: 'function', id: fn, callback: true }); }
    }
    if (object.type === 'minecraft:run_function' && typeof object.function === 'string' && isResource(object.function)) {
      result.push({ type: 'function', id: object.function, callback: true });
    }
    if (object.condition === 'minecraft:reference' && typeof object.name === 'string') { result.push({ type: 'predicate', id: object.name }); }
    if (object.function === 'minecraft:reference' && typeof object.name === 'string') { result.push({ type: 'item_modifier', id: object.name }); }
    if (object.type === 'minecraft:loot_table' && typeof object.value === 'string') { result.push({ type: 'loot_table', id: object.value }); }
    for (const child of Object.values(object)) { if (child && typeof child === 'object') { pending.push(child); } }
  }
  return result;
}
