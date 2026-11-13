import type { ParserBackend } from '../model/backend.js';
import type { CommandGrammar } from '../model/commands.js';
import type { Completion } from '../model/editor.js';
import type { FileInput } from '../model/project.js';
import type { ResourceContext, ResourceLocationResult, ResourceRename } from '../model/resources.js';
import type { Diagnostic } from '../model/reports.js';
import { ProjectResourceGraph, commandResourceType, commandProperties } from '../project/resourceGraph.js';
import type { CommandModel } from '../model/commands.js';
import { resourceSchema } from '../structure/catalog.js';
import { parseDataDocument, type DataNode } from '../structure/document.js';
import { validateStructure, type StructureGap } from '../structure/schema.js';
import { structureCompletions, structureHover } from '../structure/edits.js';
import { embeddedStructures } from '../structure/embedded.js';
import { versionedResourceSchema } from '../structure/bundle.js';
import { message, msg, renderMessage, type Locale, type MessageKey, type MessageDescriptor } from '../model/messages.js';

export class ResourceService {
  readonly graph: ProjectResourceGraph;
  private referencesVerified?: boolean;
  private readonly visibilityIdentity: string;
  private readonly diagnosticCache: Map<string, { entry: unknown; result: { findings: Diagnostic[]; gaps: StructureGap[] } }>;
  constructor(files: Iterable<FileInput>, grammar: CommandGrammar | undefined, parser: ParserBackend, context?: ResourceContext, checkpoint?: () => void, previous?: ResourceService) {
    this.graph = new ProjectResourceGraph(files, grammar, parser, context, checkpoint, previous?.graph);
    this.visibilityIdentity = JSON.stringify([this.graph.context, this.graph.issues, this.graph.entries.map(entry => [entry.definition.uri,
      entry.definition.type, entry.definition.id, entry.definition.pack, entry.definition.priority,
      entry.definition.type.startsWith('tags/') ? entry.file.text : undefined])]);
    this.diagnosticCache = previous && previous.graph.grammar === grammar && previous.visibilityIdentity === this.visibilityIdentity
      ? previous.diagnosticCache : new Map();
  }
  diagnostics(uri: string, checkpoint?: () => void): { findings: Diagnostic[]; gaps: StructureGap[] } {
    checkpoint?.();
    const source = this.graph.entry(uri); const cached = this.diagnosticCache.get(uri);
    if (cached && cached.entry === source) { return cached.result; }
    const findings: Diagnostic[] = []; const gaps: StructureGap[] = [];
    for (const issue of this.graph.issues) {
      if (issue.uri === uri || !this.graph.documents.some(file => file.uri === issue.uri) && this.graph.documents.find(file => file.uri === uri)?.uri.startsWith(issue.uri.slice(0, -'pack.mcmeta'.length))) {
        findings.push({ range: issue.range, code: issue.code, severity: 'information', ...message('resource.dependency', { detail: issue.detailData ?? issue.detail }) });
      }
    }
    const entry = this.graph.entry(uri); if (!entry) { return { findings, gaps }; }
    if (entry.data) {
      findings.push(...(entry.file.loadIssue ? [{ ...entry.file.loadIssue, range: { start: 0, end: 0 } }] : entry.data.issues).map(issue => ({ ...issue, severity: 'error' as const })));
      findings.push(...entry.data.comments.map(range => ({ range, code: 'DATA_COMMENT', severity: 'error' as const, ...message('data.comment') })));
      if (!this.graph.grammar) { gaps.push({ range: entry.data.root.range, ...gapMessage('resource.selectTarget') }); }
      else {
        const validation = validateStructure(entry.data.root, versionedResourceSchema(this.graph.grammar, entry.definition.type), checkpoint);
        findings.push(...validation.issues.map(issue => ({ ...issue, severity: 'error' as const }))); gaps.push(...validation.gaps);
      }
    }
    for (const reference of this.graph.referencesFor(uri)) {
      checkpoint?.(); if (this.graph.definitions(reference.type, reference.id, uri).length || this.graph.hasBuiltin(reference.type, reference.id, uri)) { continue; }
      if (!reference.required) { continue; }
      const known = this.graph.completeFor(uri) && !reference.id.startsWith('minecraft:');
      if (known) { findings.push({ range: reference.range, code: 'RESOURCE_UNDEFINED', severity: 'error', ...message('resource.undefined', { type: reference.type, id: reference.id }) }); }
      else { gaps.push({ range: reference.range, ...gapMessage('resource.lookupIncomplete', { type: reference.type, id: reference.id }) }); }
    }
    if (entry.definition.type.startsWith('tags/')) {
      const expanded = this.graph.expandTag(entry.definition.type.slice(5), entry.definition.id, uri, checkpoint);
      for (const cycle of expanded.cycles) { findings.push({ code: 'RESOURCE_TAG_CYCLE', range: { start: 0, end: Math.min(1, entry.file.text.length) }, severity: 'error', ...message('resource.cycle', { cycle: cycle.join(' → ') }) }); }
      if (!expanded.complete && !expanded.cycles.length) { gaps.push({ range: { start: 0, end: 0 }, ...gapMessage('resource.tagIncomplete', { missing: expanded.missing.join(', ') }) }); }
    }
    if (this.graph.definitions(entry.definition.type, entry.definition.id, uri).length > 1 && !entry.definition.type.startsWith('tags/')) {
      findings.push({ code: 'RESOURCE_AMBIGUOUS', range: { start: 0, end: 0 }, severity: 'information', ...message('resource.ambiguous', { id: entry.definition.id }) });
    }
    const result = { findings, gaps }; this.diagnosticCache.set(uri, { entry: source, result }); return result;
  }
  definitions(uri: string, offset: number): ResourceLocationResult {
    const ref = this.graph.referenceAt(uri, offset);
    const definitions = ref ? this.graph.definitions(ref.type, ref.id, uri) : [];
    return { locations: definitions.map(definition => this.graph.entry(definition.uri)?.file.generated?.source ?? definition), complete: this.graph.completeFor(uri) };
  }
  references(uri: string, offset: number, checkpoint?: () => void): ResourceLocationResult {
    const reference = this.graph.referenceAt(uri, offset); const target = reference ?? (offset === 0 ? this.graph.entry(uri)?.definition : undefined);
    return { locations: target ? this.graph.references.filter(ref => {
      checkpoint?.();
      return ref.type === target.type && ref.id === target.id && this.graph.definitions(ref.type, ref.id, ref.uri).some(def => this.graph.definitions(target.type, target.id, uri).some(selected => selected.uri === def.uri));
    }) : [], complete: this.graph.completeFor(uri) && this.referencesComplete(checkpoint) };
  }
  private referencesComplete(checkpoint?: () => void): boolean {
    return this.referencesVerified ??= !this.graph.unsafeSources.length && !this.graph.entries.some(entry => {
      checkpoint?.();
      if (entry.file.nbt || entry.definition.generated) { return true; }
      if (!entry.data) { return !entry.file.uri.endsWith('.mcfunction'); }
      const result = validateStructure(entry.data.root, versionedResourceSchema(this.graph.grammar, entry.definition.type), checkpoint);
      return !entry.data.complete || !!entry.data.comments.length || !!result.issues.length || !!result.gaps.length;
    });
  }
  rename(uri: string, offset: number, name: string, locale: Locale = 'en', checkpoint?: () => void): ResourceRename {
    checkpoint?.();
    const fail = (key: MessageKey): ResourceRename => ({ documents: [], edits: [], moves: [], complete: false, reason: renderMessage(msg(key), locale) });
    if (!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(name) || name.split(':')[1]!.split('/').some(part => !part || part === '.' || part === '..')) { return fail('resource.renameId'); }
    if (!this.graph.completeFor(uri)) { return fail('resource.renameContext'); }
    if (this.graph.unsafeSources.length) { return fail('resource.renameDynamic'); }
    if (this.graph.entries.some(entry => entry.file.nbt || entry.definition.generated)) { return fail('resource.renameBinary'); }
    if (!this.referencesComplete(checkpoint)) { return fail('resource.renameUnchecked'); }
    const reference = this.graph.referenceAt(uri, offset); const target = reference ?? (offset === 0 ? this.graph.entry(uri)?.definition : undefined);
    if (!target) { return fail('resource.renameMissing'); }
    const definitions = this.graph.definitions(target.type, target.id, uri);
    if (definitions.length !== 1 || definitions[0]!.readOnly || definitions[0]!.generated) { return fail('resource.renameDefinition'); }
    if (this.graph.candidates(target.type).some(def => def.id === name) || this.graph.hasBuiltin(target.type, name)) { return fail('resource.renameCollision'); }
    const refs = this.graph.references.filter(ref => { checkpoint?.(); return ref.type === target.type && ref.id === target.id; });
    if (refs.some(ref => !ref.editable || this.graph.definitions(ref.type, ref.id, ref.uri).length !== 1 || this.graph.definitions(ref.type, ref.id, ref.uri)[0]!.uri !== definitions[0]!.uri)) { return fail('resource.renameReference'); }
    const definition = definitions[0]!; const source = this.graph.entry(definition.uri)!;
    const original = new URL(definition.uri); const decoded = decodeURIComponent(original.pathname);
    const oldNamespace = definition.id.split(':')[0]!; const oldPath = definition.id.slice(oldNamespace.length + 1);
    const suffix = '/' + oldNamespace + '/'; const base = decoded.lastIndexOf('/data/' + oldNamespace + '/');
    if (base < 0) { return fail('resource.renamePath'); }
    const resourceStart = base + '/data'.length + suffix.length;
    const tail = decoded.slice(resourceStart); const marker = tail.lastIndexOf(oldPath + '.');
    if (marker < 0) { return fail('resource.renamePath'); }
    original.pathname = decoded.slice(0, base) + '/data/' + name.split(':')[0] + '/' + tail.slice(0, marker) + name.slice(name.indexOf(':') + 1) + tail.slice(marker + oldPath.length);
    const targetUri = original.toString();
    if (this.graph.entry(targetUri)) { return fail('resource.renameFile'); }
    return { complete: true, documents: this.graph.documents.map(file => ({ uri: file.uri, version: file.version, text: file.text })),
      edits: refs.map(ref => ({ uri: ref.uri, version: ref.version, range: ref.range, text: name })), moves: [{ uri: source.file.uri, target: targetUri }] };
  }
  completions(file: FileInput, offset: number): Completion[] {
    if (file.nbt) { return []; }
    const entry = this.graph.entry(file.uri);
    const data = entry?.data ?? (file.uri.endsWith('/pack.mcmeta') ? parseDataDocument(file.text) : undefined);
    if (!data || !this.graph.grammar) { return []; }
    const rootSchema = versionedResourceSchema(this.graph.grammar, entry?.definition.type ?? 'pack.mcmeta');
    return structureCompletions(file.text, data, rootSchema, offset, (type, prefix) => this.resourceCandidates(type, file.uri, prefix));
  }
  embeddedCompletions(uri: string, text: string, offset: number, command: CommandModel, checkpoint?: () => void): Completion[] {
    if (!this.graph.grammar || ['dynamic', 'limited', 'unsupported'].includes(command.syntax?.status ?? 'unsupported')) { return []; }
    const value = embeddedStructures(text, command, this.graph.grammar, checkpoint).values.find(value => value.start <= offset && offset <= value.end);
    if (!value) { return []; }
    return structureCompletions(value.text, value.data, value.schema, offset - value.start, (type, prefix) => this.resourceCandidates(type, uri, prefix))
      .map(item => ({ ...item, range: { start: item.range.start + value.start, end: item.range.end + value.start } }));
  }
  embeddedHover(text: string, offset: number, command: CommandModel, checkpoint?: () => void, locale: Locale = 'en') {
    if (!this.graph.grammar) { return undefined; }
    const value = embeddedStructures(text, command, this.graph.grammar, checkpoint).values.find(value => value.start <= offset && offset <= value.end);
    const hover = value && structureHover(value.data, value.schema, offset - value.start, locale);
    return hover && { ...hover, range: { start: hover.range.start + value!.start, end: hover.range.end + value!.start } };
  }
  commandCompletions(uri: string, text: string, offset: number, command?: CommandModel): Completion[] {
    const argument = command?.captures.find(capture => capture.kind !== 'literal' && capture.range.start <= offset && offset <= capture.range.end)
      ?? command?.syntax?.expected.filter(candidate => candidate.parser && candidate.range.start <= offset).at(-1);
    if (!argument) { return []; }
    const node = command?.syntax?.nodes.find(node => node.definitionId === argument.definitionId && node.range.start === argument.range.start);
    const parser = node?.parser ?? ('parser' in argument ? argument.parser : undefined);
    const path = JSON.parse(argument.definitionId) as string[];
    const type = parser && commandResourceType(parser, path, commandProperties(this.graph.grammar, path)); if (!type) { return []; }
    const raw = text.slice(argument.range.start, offset); const tag = raw.startsWith('#');
    const prefix = raw.replace(/^#/, '');
    return this.resourceCandidates((tag ? 'tags/' : '') + type, uri, prefix).map(item => ({ ...item,
      label: (tag ? '#' : '') + item.label, text: (tag ? '#' : '') + item.text, range: argument.range }));
  }
  private resourceCandidates(type: string, uri: string, prefix: string): Completion[] {
    const items = new Map<string, Completion>();
    for (const id of [...this.graph.grammar?.catalogs?.resources?.ids[type] ?? [], ...this.graph.grammar?.catalogs?.registries['minecraft:' + type] ?? []]) {
      if (this.graph.hasBuiltin(type, id, uri)) { items.set(id, { label: id, text: id, range: { start: 0, end: 0 }, detail: type, source: 'registry' }); }
    }
    for (const def of this.graph.candidates(type, uri)) { items.set(def.id, { label: def.id, text: def.id, range: { start: 0, end: 0 }, detail: def.type + ' · ' + def.pack, source: 'project' }); }
    return [...items.values()].filter(item => item.text.startsWith(prefix) || item.text.startsWith('minecraft:' + prefix)).sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
  }
  hover(uri: string, offset: number, locale: Locale = 'en'): { range: DataNode['range']; text: string }[] {
    const ref = this.graph.referenceAt(uri, offset);
    if (ref) { return [{ range: ref.range, text: ref.type + ' ' + ref.id + '\n' + this.graph.definitions(ref.type, ref.id, uri).map(def => def.uri).join('\n') }]; }
    const entry = this.graph.entry(uri);
    const metadata = uri.endsWith('/pack.mcmeta') && this.graph.documents.find(file => file.uri === uri);
    const data = entry?.data ?? (metadata ? parseDataDocument(metadata.text) : undefined);
    if (!data || !this.graph.grammar) { return []; }
    const schema = versionedResourceSchema(this.graph.grammar, entry?.definition.type ?? 'pack.mcmeta');
    const hovered = structureHover(data, schema, offset, locale);
    return hovered ? [hovered] : [];
  }
}

export function metadataDiagnostics(file: FileInput): Diagnostic[] {
  const data = parseDataDocument(file.text); const result = validateStructure(data.root, resourceSchema('pack.mcmeta', ''));
  return [...data.issues, ...result.issues, ...data.comments.map(range => ({ range, code: 'DATA_COMMENT', ...message('data.comment') }))].map(issue => ({ ...issue, severity: 'error' }));
}

function gapMessage(key: MessageKey, args: MessageDescriptor['args'] = {}) {
  const reasonData = msg(key, args);
  return { reason: renderMessage(reasonData, 'en'), reasonData };
}
