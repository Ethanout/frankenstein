import type { FileInput } from '../model/project.js';
import type { ResourceContext, ResourceDefinition, ResourceReference, PackLayer } from '../model/resources.js';
import type { CommandGrammar } from '../model/commands.js';
import type { ParserBackend } from '../model/backend.js';
import { resourceIdentity } from './resources.js';
import { parseDataDocument, property, walkData, type DataDocument, type DataNode } from '../structure/document.js';
import { schemaAtPath } from '../structure/catalog.js';
import { versionedResourceSchema } from '../structure/bundle.js';
import { commandFragments } from '../parser/fragments.js';
import { trimFunctionEnd } from '../parser/lexical.js';
import { applicableSchema } from '../structure/schema.js';
import { validateStructure } from '../structure/schema.js';
import { resourceSchema } from '../structure/catalog.js';
import { packMetadata, type PackMetadata } from './packMetadata.js';
import { parseBinaryNbt } from '../structure/binaryNbt.js';
import { embeddedStructures } from '../structure/embedded.js';

export const qualifiedId = (id: string): string => id.startsWith(':') ? 'minecraft' + id : id.includes(':') ? id : 'minecraft:' + id;
const aliases: Record<string, string> = { functions: 'function', advancements: 'advancement', recipes: 'recipe', loot_tables: 'loot_table', predicates: 'predicate', item_modifiers: 'item_modifier', structures: 'structure', blocks: 'block', items: 'item', entity_types: 'entity_type', fluids: 'fluid', game_events: 'game_event' };
export const canonicalType = (type: string): string => type.split('/').map(part => aliases[part] ?? part).join('/').replace(/^minecraft:/, '');
const resourceKey = (type: string, id: string): string => canonicalType(type) + '\0' + qualifiedId(id);
const isParent = (root: string, uri: string) => uri.startsWith(root.replace(/\/$/, '') + '/');
export interface GraphEntry { definition: ResourceDefinition; file: FileInput; data?: DataDocument }
export interface TagExpansion { ids: string[]; complete: boolean; cycles: string[][]; missing: string[] }
export interface GraphIssue { uri: string; range: { start: number; end: number }; code: string; detail: string; detailData?: import('../model/messages.js').MessageDescriptor }

/** Immutable resource snapshot. Loading order is supplied by hosts rather than inferred from filenames. */
export class ProjectResourceGraph {
  readonly documents: readonly FileInput[];
  readonly entries: GraphEntry[] = [];
  readonly references: ResourceReference[] = [];
  readonly issues: GraphIssue[] = [];
  readonly context: ResourceContext;
  readonly unsafeSources: string[];
  private readonly referencesByUri = new Map<string, ResourceReference[]>();
  private readonly byKey = new Map<string, GraphEntry[]>();
  private readonly byUri = new Map<string, GraphEntry>();
  private readonly packs = new Map<string, PackLayer>();
  private readonly metadata = new Map<string, PackMetadata>();
  private readonly identities = new Map<string, ReturnType<typeof resourceIdentity>>();
  constructor(files: Iterable<FileInput>, readonly grammar: CommandGrammar | undefined, parser: ParserBackend, context?: ResourceContext, checkpoint?: () => void, previous?: ProjectResourceGraph) {
    const all = [...files];
    this.documents = all;
    this.unsafeSources = all.filter(file => file.syntax === 'bolt' || /\.(?:bolt|py)$/.test(file.uri) || file.text.includes('$(')).map(file => file.uri);
    for (const file of all) { this.identities.set(file.uri, previous?.identities.has(file.uri) ? previous.identities.get(file.uri) : resourceIdentity(file.uri)); }
    this.context = context ?? { packs: [...new Set([...this.identities.values()].flatMap(identity => identity?.packRoot ?? []))]
      .map(root => ({ id: root, root, priority: 0, dependencies: [] })), complete: false };
    for (const pack of this.context.packs) {
      if (this.packs.has(pack.id)) { throw Error('Duplicate resource pack id: ' + pack.id); }
      if (!Number.isFinite(pack.priority)) { throw Error('Pack priority must be finite.'); }
      this.packs.set(pack.id, pack);
      const metadataFile = all.find(file => file.uri === pack.root.replace(/\/$/, '') + '/pack.mcmeta');
      if (metadataFile) {
        const metadata = packMetadata(metadataFile, grammar?.catalogs?.structures?.packFormat); this.metadata.set(pack.id, metadata);
        metadata.gaps.forEach((detail, index) => this.issues.push({ uri: metadataFile.uri, range: { start: 0, end: 0 }, code: 'RESOURCE_METADATA', detail, detailData: metadata.gapData[index] }));
      }
    }
    const reused = new Set<string>();
    const reusable = previous?.grammar === grammar && JSON.stringify(previous?.context) === JSON.stringify(this.context);
    for (const file of all) {
      checkpoint?.(); const identity = this.identities.get(file.uri); if (!identity || file.syntax === 'bolt') { continue; }
      const pack = this.context.packs.filter(pack => pack.enabled !== false && isParent(pack.root, file.uri)).sort((a, b) => b.root.length - a.root.length)[0];
      if (!pack) { continue; }
      if (!this.activePack(pack.id)) { continue; }
      const metadata = this.metadata.get(pack.id);
      if (metadata?.features.some(feature => feature !== 'minecraft:vanilla' && !this.context.features?.includes(feature))) { continue; }
      const relative = file.uri.slice(pack.root.replace(/\/$/, '').length + 1);
      const overlayIndex = metadata?.overlays.findIndex(overlay => relative.startsWith(overlay.directory + '/')) ?? -1;
      if (overlayIndex >= 0 && metadata!.overlays[overlayIndex]!.enabled !== true) { continue; }
      if (identity.packRoot !== pack.root && overlayIndex < 0) { continue; }
      const definition: ResourceDefinition = { uri: file.uri, range: { start: 0, end: 0 }, id: identity.id, type: canonicalType(identity.type), pack: pack.id, priority: pack.priority, version: file.version, readOnly: !!pack.readOnly || !!file.nbt, generated: !!pack.generated || !!file.generated };
      const old = reusable ? previous?.entry(file.uri) : undefined;
      const same = old && (old.file === file || old.file.text === file.text && old.file.version === file.version && old.file.syntax === file.syntax && JSON.stringify(old.file.nbt) === JSON.stringify(file.nbt) && JSON.stringify(old.file.generated) === JSON.stringify(file.generated) && JSON.stringify(old.definition) === JSON.stringify(definition) && JSON.stringify(old.file.loadIssue) === JSON.stringify(file.loadIssue));
      const entry: GraphEntry = same ? old : { definition, file, data: file.nbt ? parseBinaryNbt(Uint8Array.from(file.nbt), checkpoint) : file.uri.endsWith('.json') ? parseDataDocument(file.text, checkpoint) : undefined };
      if (same) { reused.add(file.uri); }
      this.entries.push(entry); this.byUri.set(file.uri, entry);
      const key = resourceKey(definition.type, definition.id); const group = this.byKey.get(key) ?? []; group.push(entry); this.byKey.set(key, group);
    }
    for (const group of this.byKey.values()) { group.sort((a, b) => a.definition.priority - b.definition.priority || a.file.uri.localeCompare(b.file.uri, 'en')); }
    const previouslyUnsafe = new Set(previous?.unsafeSources);
    for (const entry of this.entries) {
      checkpoint?.();
      if (reused.has(entry.file.uri)) {
        this.references.push(...previous!.referencesFor(entry.file.uri));
        if (previouslyUnsafe.has(entry.file.uri)) { this.unsafeSources.push(entry.file.uri); }
      } else { this.collectReferences(entry, parser, checkpoint); }
    }
    for (const ref of this.references) { const list = this.referencesByUri.get(ref.uri) ?? []; list.push(ref); this.referencesByUri.set(ref.uri, list); }
    for (const pack of this.packs.values()) {
      if (!this.activePack(pack.id)) { continue; }
      for (const dependency of pack.dependencies) { if (!this.activePack(dependency)) { this.issues.push({ uri: pack.root + '/pack.mcmeta', range: { start: 0, end: 0 }, code: 'RESOURCE_DEPENDENCY', detail: dependency }); } }
    }
    const done = new Set<string>(); const active: string[] = [];
    const visit = (id: string): void => {
      if (active.includes(id)) {
        const pack = this.packs.get(id)!;
        this.issues.push({ uri: pack.root + '/pack.mcmeta', range: { start: 0, end: 0 }, code: 'RESOURCE_DEPENDENCY_CYCLE', detail: [...active.slice(active.indexOf(id)), id].join(' → ') }); return;
      }
      if (done.has(id) || !this.activePack(id)) { return; }
      if (active.length >= 128) {
        const pack = this.packs.get(id)!;
        this.issues.push({ uri: pack.root + '/pack.mcmeta', range: { start: 0, end: 0 }, code: 'RESOURCE_LIMIT',
          detail: 'Dependency traversal exceeds its depth budget.', detailData: { key: 'project.dependencyDepth', args: {} } });
        done.add(id); return;
      }
      active.push(id); for (const dependency of this.packs.get(id)!.dependencies) { visit(dependency); } active.pop(); done.add(id);
    };
    for (const id of this.packs.keys()) { visit(id); }
  }
  entry(uri: string): GraphEntry | undefined { return this.byUri.get(uri); }
  definitions(type: string, id: string, caller?: string): ResourceDefinition[] {
    const group = this.overlayWinners(this.visible(this.byKey.get(resourceKey(type, id)) ?? [], caller));
    if (canonicalType(type).startsWith('tags/')) { return group.map(entry => entry.definition); }
    const priority = group.at(-1)?.definition.priority;
    const highest = group.filter(entry => entry.definition.priority === priority);
    return highest.map(entry => entry.definition);
  }
  candidates(type: string, caller?: string): ResourceDefinition[] {
    const result: ResourceDefinition[] = [];
    for (const group of this.byKey.values()) { const entry = group[0]!; if (entry.definition.type === canonicalType(type)) { result.push(...this.definitions(type, entry.definition.id, caller)); } }
    return result.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : a.uri.localeCompare(b.uri, 'en'));
  }
  hasBuiltin(type: string, id: string, caller?: string): boolean {
    type = canonicalType(type); id = qualifiedId(id);
    // Static registries are not files and cannot be removed by pack filters.
    const fileResource = !!this.grammar?.catalogs?.resources?.ids[type]?.includes(id)
      || type.startsWith('tags/') && !!this.grammar?.catalogs?.resources?.tags[type.slice(5)]?.[id];
    if (fileResource) { return !this.builtinFiltered(type, id, caller); }
    return !!this.grammar?.catalogs?.registries['minecraft:' + type]?.includes(id);
  }
  referencesFor(uri: string): readonly ResourceReference[] { return this.referencesByUri.get(uri) ?? []; }
  referenceAt(uri: string, offset: number): ResourceReference | undefined { return this.referencesFor(uri).find(ref => ref.range.start <= offset && offset < ref.range.end); }
  completeFor(uri?: string): boolean {
    if (!this.grammar || !this.context.complete || this.context.missingDependencies?.length || this.issues.length) { return false; }
    return !uri || !!this.entry(uri);
  }
  expandTag(type: string, id: string, caller?: string, checkpoint?: () => void): TagExpansion {
    const ids = new Set<string>(); const missing = new Set<string>(); const cycles: string[][] = []; let complete = true; let visits = 0;
    const active: string[] = [];
    const visit = (id: string): void => {
      checkpoint?.(); id = qualifiedId(id);
      if (++visits > 10000 || active.length >= 128) { complete = false; missing.add('RESOURCE_LIMIT'); return; }
      if (active.includes(id)) { cycles.push([...active.slice(active.indexOf(id)), id]); complete = false; return; }
      const layers = this.overlayWinners(this.visible(this.byKey.get(resourceKey('tags/' + type, id)) ?? [], caller));
      const builtin = !this.builtinFiltered('tags/' + canonicalType(type), id, caller)
        ? this.grammar?.catalogs?.resources?.tags[canonicalType(type)]?.[id] : undefined;
      if (!layers.length && !builtin) { missing.add('#' + id); complete = false; return; }
      if (layers.some((layer, i) => layers.some((other, j) => i !== j && other.definition.priority === layer.definition.priority && other.definition.pack !== layer.definition.pack))) { complete = false; missing.add('AMBIGUOUS_ORDER:' + id); return; }
      layers.sort((a, b) => a.definition.priority - b.definition.priority || this.overlayOrder(a) - this.overlayOrder(b));
      let members: { id: string; required: boolean }[] = [];
      const roots: DataNode[] = [];
      if (builtin) { roots.push(parseDataDocument(JSON.stringify(builtin)).root); }
      for (const layer of layers) { if (layer.data?.complete) { roots.push(layer.data.root); } else { complete = false; } }
      for (const root of roots) {
        if (validateStructure(root, resourceSchema('tags/' + type, this.grammar?.version ?? ''), checkpoint).issues.length) { complete = false; continue; }
        if (property(root, 'replace')?.value === true) { members = []; }
        for (const member of property(root, 'values')?.items ?? []) {
          const value = member.kind === 'string' ? member : property(member, 'id');
          if (value?.kind === 'string') { members.push({ id: String(value.value), required: property(member, 'required')?.value !== false }); }
          else { complete = false; }
        }
      }
      active.push(id);
      for (const member of members) {
        if (member.id.startsWith('#')) {
          const exists = this.definitions('tags/' + type, member.id.slice(1), caller).length || this.hasBuiltin('tags/' + type, member.id.slice(1), caller);
          if (exists || member.required) { visit(member.id.slice(1)); }
        } else if (this.definitions(type, member.id, caller).length || this.hasBuiltin(type, member.id, caller)) { ids.add(qualifiedId(member.id)); }
        else if (member.required) { missing.add(qualifiedId(member.id)); complete = false; }
      }
      active.pop();
    };
    // Function tags execute in merged insertion order; sorting would change program semantics.
    visit(id); return { ids: [...ids], complete, cycles, missing: [...missing].sort() };
  }
  private activePack(id: string): boolean {
    const pack = this.packs.get(id);
    return !!pack && pack.enabled !== false
      && !(pack.features ?? []).some(feature => !this.context.features?.includes(feature))
      && !(this.metadata.get(id)?.features ?? []).some(feature => feature !== 'minecraft:vanilla' && !this.context.features?.includes(feature));
  }
  private reachable(caller?: string): Set<string> {
    const source = caller && this.entry(caller)?.definition.pack;
    const reachable = new Set<string>(); const queue = [source, ...(source ? this.packs.get(source)?.generatedFor ?? [] : [])];
    if (!source) { this.context.packs.filter(pack => this.activePack(pack.id)).forEach(pack => reachable.add(pack.id)); }
    while (queue.length) {
      const id = queue.pop(); if (!id || reachable.has(id) || !this.activePack(id)) { continue; }
      reachable.add(id); queue.push(...this.packs.get(id)!.dependencies);
    }
    for (const overlay of this.packs.values()) { if (this.activePack(overlay.id) && overlay.generatedFor?.some(id => reachable.has(id))) { reachable.add(overlay.id); } }
    return reachable;
  }
  private builtinFiltered(type: string, id: string, caller?: string): boolean {
    const reachable = this.reachable(caller);
    const [namespace, path] = id.split(':');
    const directory = type.split('/').map(part => {
      if (!this.grammar?.version.startsWith('1.20.')) { return part; }
      return ({ function: 'functions', advancement: 'advancements', recipe: 'recipes', loot_table: 'loot_tables', predicate: 'predicates', item_modifier: 'item_modifiers', structure: 'structures', block: 'blocks', item: 'items', entity_type: 'entity_types', fluid: 'fluids', game_event: 'game_events' } as Record<string, string>)[part] ?? part;
    }).join('/');
    return this.context.packs.some(pack => reachable.has(pack.id) && this.metadata.get(pack.id)?.filters.some(filter =>
      (!filter.namespace || filter.namespace.test(namespace!)) && (!filter.path || filter.path.test(directory + '/' + path + (type === 'function' ? '.mcfunction' : type === 'structure' ? '.nbt' : '.json')))));
  }
  private visible(group: GraphEntry[], caller?: string): GraphEntry[] {
    const reachable = this.reachable(caller);
    return group.filter(entry => reachable.has(entry.definition.pack) && !this.context.packs.some(pack => reachable.has(pack.id)
      && pack.priority > entry.definition.priority && this.metadata.get(pack.id)?.filters.some(filter => {
        const [namespace, path] = entry.definition.id.split(':');
        const directory = resourceIdentity(entry.file.uri)?.type;
        return (!filter.namespace || filter.namespace.test(namespace!)) && (!filter.path || filter.path.test(directory + '/' + path + (entry.file.uri.endsWith('.mcfunction') ? '.mcfunction' : entry.file.uri.endsWith('.nbt') ? '.nbt' : '.json')));
      })));
  }
  private overlayOrder(entry: GraphEntry): number {
    const root = this.packs.get(entry.definition.pack)!.root.replace(/\/$/, '') + '/';
    const relative = entry.file.uri.slice(root.length);
    return (this.metadata.get(entry.definition.pack)?.overlays.findIndex(overlay => relative.startsWith(overlay.directory + '/')) ?? -1) + 1;
  }
  private overlayWinners(entries: GraphEntry[]): GraphEntry[] {
    // Overlays replace a file within one pack before tags are merged across packs.
    return entries.filter(entry => !entries.some(other => other.definition.pack === entry.definition.pack
      && this.overlayOrder(other) > this.overlayOrder(entry)));
  }
  private collectReferences(entry: GraphEntry, parser: ParserBackend, checkpoint?: () => void): void {
    const add = (node: DataNode, type: string, required = true) => {
      if (node.kind !== 'string' || typeof node.value !== 'string') { return; }
      const tag = node.value.startsWith('#'); const raw = node.value.replace(/^#/, '');
      const range = entry.file.nbt ? { start: 0, end: 0 } : { start: node.range.start + 1 + (tag ? 1 : 0), end: node.range.end - 1 };
      this.references.push({ uri: entry.file.uri, range, id: qualifiedId(raw), type: tag ? 'tags/' + type : type, required, version: entry.file.version,
        editable: !entry.file.nbt && entry.file.text.slice(range.start, range.end) === raw && !entry.definition.readOnly && !entry.definition.generated });
    };
    if (entry.data) {
      const schema = versionedResourceSchema(this.grammar, entry.definition.type);
      walkData(entry.data.root, (node, path) => {
        checkpoint?.();
        const description = applicableSchema(schemaAtPath(schema, entry.data!.root, path), node, schema);
        if (description?.reference) {
          let required = !description.discardInvalid;
          if (entry.definition.type.startsWith('tags/') && path.at(-1) === 'id') {
            const parent = property(entry.data!.root, 'values')?.items?.[Number(path[1])]; required = !parent || property(parent, 'required')?.value !== false;
          }
          add(node, description.reference, required);
        }
        if (description?.keys && node.kind === 'object') {
          for (const member of node.properties ?? []) {
            const keyNode: DataNode = { kind: 'string', value: member.key, range: member.keyRange };
            const keySchema = applicableSchema(description.keys, keyNode, schema);
            if (keySchema?.reference) { add(keyNode, keySchema.reference, !description.discardInvalid && !keySchema.discardInvalid); }
          }
        }
      });
    }
    if (!entry.file.uri.endsWith('.mcfunction') || !this.grammar) { return; }
    for (const fragment of commandFragments(entry.file)) {
      checkpoint?.(); if (fragment.kind !== 'command') { continue; }
      const parsed = parser.parseCommand(trimFunctionEnd(fragment.text), this.grammar, checkpoint);
      const command = parsed.command;
      if (command?.complete) {
        const embedded = embeddedStructures(fragment.text, command, this.grammar, checkpoint);
        if (embedded.findings.length || embedded.gaps.length) { this.unsafeSources.push(entry.file.uri); }
        for (const ref of embedded.references) {
          const location = fragment.map.editable(ref.range);
          const raw = fragment.text.slice(ref.range.start, ref.range.end);
          const editable = !!location && raw === ref.id && !entry.definition.readOnly && !entry.definition.generated;
          for (const source of location ? [location] : fragment.map.locations(ref.range)) {
            this.references.push({ uri: source.uri, range: source.range, type: ref.type, id: qualifiedId(ref.id), required: ref.required, version: entry.file.version, editable });
          }
        }
      }
      const visit = (nodes: import('../model/syntax.js').SyntaxNode[]): void => {
        for (const node of nodes) {
          checkpoint?.();
          if (node.resource) {
            const type = (node.resource.tag ? 'tags/' : '') + node.resource.type;
            const location = fragment.map.editable(node.range);
            const editable = !!location && !entry.definition.readOnly && !entry.definition.generated;
            if (!location) { this.unsafeSources.push(entry.file.uri); }
            for (const source of location ? [location] : fragment.map.locations(node.range)) {
              this.references.push({ uri: source.uri, range: source.range, id: qualifiedId(node.resource.id), type, required: true, version: entry.file.version, editable });
            }
          }
          if (node.children) { visit(node.children); }
        }
      };
      visit(command?.syntax?.nodes ?? []);
      if (parsed.schemaGaps?.length) { this.unsafeSources.push(entry.file.uri); }
      if (!command?.complete || command.syntax?.status !== 'valid' || fragment.unfinishedContinuation) { this.unsafeSources.push(entry.file.uri); }
      for (const capture of command?.captures ?? []) {
        const node = command?.syntax?.nodes.find(n => n.range.start === capture.range.start && n.definitionId === capture.definitionId);
        let type = node?.parser && commandResourceType(node.parser, capture.path, commandProperties(this.grammar, capture.path));
        if (!type) { continue; }
        const tag = capture.text.startsWith('#'); const raw = capture.text.replace(/^#/, '');
        if (tag) { type = 'tags/' + type; }
        const range = { start: capture.range.start + (tag ? 1 : 0), end: capture.range.end };
        const location = fragment.map.editable(range);
        if (!/^(?:[a-z0-9_.-]*:)?[a-z0-9_./-]+$/.test(raw)) { this.unsafeSources.push(entry.file.uri); continue; }
        if (!location) {
          this.unsafeSources.push(entry.file.uri);
          for (const source of fragment.map.locations(range)) {
            this.references.push({ uri: source.uri, range: source.range, id: qualifiedId(raw), type, required: true, version: entry.file.version, editable: false });
          }
          continue;
        }
        this.references.push({ uri: entry.file.uri, range: location.range, id: qualifiedId(raw), type, required: true, version: entry.file.version, editable: !entry.definition.readOnly && !entry.definition.generated });
      }
    }
  }
}

/** Parameter identity and definition path select resource semantics, independent of word offsets. */
export function commandResourceType(parser: string, path: string[], properties?: Record<string, unknown>): string | undefined {
  const direct: Record<string, string> = { 'minecraft:function': 'function', 'minecraft:loot_table': 'loot_table', 'minecraft:loot_predicate': 'predicate', 'minecraft:loot_modifier': 'item_modifier', 'minecraft:context_int_provider': 'context_int_provider', 'minecraft:context_float_provider': 'context_float_provider' };
  if (direct[parser]) { return direct[parser]; }
  if (['minecraft:resource', 'minecraft:resource_key', 'minecraft:resource_or_tag', 'minecraft:resource_or_tag_key'].includes(parser) && typeof properties?.registry === 'string') { return canonicalType(properties.registry); }
  if (parser !== 'minecraft:resource_location') { return undefined; }
  if (path[0] === 'advancement') { return 'advancement'; }
  if (path[0] === 'recipe') { return 'recipe'; }
  if (path.includes('predicate')) { return 'predicate'; }
  if (path[0] === 'item' && path.includes('modify')) { return 'item_modifier'; }
  if (path[0] === 'place' && path.includes('template')) { return 'structure'; }
  return undefined;
}

export function commandProperties(grammar: CommandGrammar | undefined, path: string[]): Record<string, unknown> | undefined {
  let node = grammar?.tree;
  for (const part of path) { node = node?.children?.[part] as typeof node; }
  return node?.properties;
}
