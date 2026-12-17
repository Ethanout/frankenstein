import type { ParserBackend } from '../model/backend.js';
import type { AnalysisReport, AnalysisRequest, WorkerAnalysisRequest } from '../model/reports.js';
import type { EditorSettings, FileInput, Span } from '../core/model.js';
import { LineIndex, type SourceRange } from '../model/source.js';
import { Analyzer } from '../rules/analyzer.js';
import { functionModel, documentModel } from './documentModel.js';
import type { DocumentModel } from '../model/documents.js';
import type { CompletionResult, SemanticResult, HoverResult, EditorRequest, EditorResponse, ServiceUpdate } from '../model/editor.js';
import { commandCompletions, commandHover } from '../parser/edits.js';
import { cachedBackend } from '../parser/cache.js';
import { commandFragments, fragmentOffset, type LogicalCommand } from '../parser/fragments.js';
import { trimFunctionEnd } from '../parser/lexical.js';
import { ResourceService, metadataDiagnostics } from './resourceService.js';
import type { LocationResult, RenameResult } from '../model/editor.js';
import { commandResourceType, commandProperties } from '../project/resourceGraph.js';
import { embeddedStructures, hasEmbeddedValues } from '../structure/embedded.js';
import { localizeMessage, renderMessage, msg } from '../model/messages.js';
import { MessageError } from '../model/errors.js';
import { DialectService, isDialect } from '../dialect/service.js';
import { dynamicCursor, staticCommandText } from '../dialect/queries.js';
import type { DialectCommand } from '../dialect/model.js';
import { generatedSourceMap } from '../project/generatedMappings.js';
import { FrankEditing } from '../frank/editing.js';
import { commandSignatures } from '../parser/signatures.js';
import { capabilityStages } from './capabilities.js';
import type { SignatureResult, CapabilityResult } from '../model/editor.js';
import { grammarKey } from '../model/commands.js';
import { parseFunction } from '../core/mcfunction.js';
import type { ProofBackend } from '../proof/model.js';
import { proofProblem } from '../proof/problem.js';
import type { ContractProof, ProofOptions, ProofQuery, ProofResponse } from '../model/contracts.js';

/** Owns one project session. Hosts supply immutable document/context snapshots. */
export class LanguageService {
  private readonly analyzer: Analyzer;
  private readonly documents = new Map<string, FileInput>();
  private readonly lineIndexes = new WeakMap<FileInput, LineIndex>();
  private readonly reports = new Map<string, AnalysisReport>();
  private readonly reportRevisions = new Map<string, number>();
  private settings: Record<string, EditorSettings> = {};
  private revision = 0;
  private contextIdentity = '';
  private stopped = false;
  private sessionId?: string;
  private requestRevision = -1;
  private contextRequestRevision = -1;
  private mutationRevision = -1;
  private readonly parser: ParserBackend;
  private readonly dialects: DialectService;
  private readonly fragments = new Map<string, { file: FileInput; values: LogicalCommand[] }>();
  private readonly resourceServices = new Map<string, { revision: number; service: ResourceService }>();
  private documentRevision = 0;
  private generated?: import('../model/project.js').GeneratedSnapshot;
  private readonly frankEditors = new Map<string, { key: string; value: FrankEditing }>();
  private readonly proofs = new Set<AbortController>();
  constructor(parser: ParserBackend, private readonly proofBackend?: ProofBackend) { this.parser = cachedBackend(parser); this.analyzer = new Analyzer(this.parser, uri => this.resourceService(uri).graph); this.dialects = new DialectService(this.parser); }
  private cancelProofs(): void { for (const proof of this.proofs) { proof.abort(); } }
  updateDocuments(files: FileInput[]): void {
    this.assertActive();
    if (this.generated?.sources.some(source => files.some(file => file.uri === source.uri && (file.version < 0 || file.version >= source.version)
      && (file.text !== source.text || JSON.stringify(file.nbt) !== JSON.stringify(source.nbt))))) { this.clearGenerated(); }
    for (const file of files) {
      const existing = this.documents.get(file.uri);
      if (existing && file.version >= 0 && existing.version > file.version) { continue; }
      const builtSource = this.generated?.sources.find(source => source.uri === file.uri);
      if (builtSource && builtSource.text === file.text) { builtSource.version = file.version; }
      if (existing && existing.version === file.version && existing.text === file.text && existing.syntax === file.syntax && JSON.stringify(existing.dialectExtensions) === JSON.stringify(file.dialectExtensions) && JSON.stringify(existing.nbt) === JSON.stringify(file.nbt) && JSON.stringify(existing.generated) === JSON.stringify(file.generated) && JSON.stringify(existing.loadIssue) === JSON.stringify(file.loadIssue)) { continue; }
      this.documents.set(file.uri, { ...file });
      this.cancelProofs();
      this.documentRevision++;
      this.reports.delete(file.uri);
    }
  }
  removeDocuments(uris: string[]): void {
    this.assertActive();
    if (this.generated?.sources.some(source => uris.includes(source.uri))) { this.clearGenerated(); }
    if (uris.length) { this.documentRevision++; this.cancelProofs(); }
    for (const uri of uris) { this.documents.delete(uri); this.reports.delete(uri); this.reportRevisions.delete(uri); this.fragments.delete(uri); this.dialects.remove(uri); }
  }
  setProjectContext(settings: Record<string, EditorSettings>): void {
    this.assertActive();
    const identity = JSON.stringify(settings);
    if (identity !== this.contextIdentity) {
      this.clearGenerated();
      this.cancelProofs(); this.frankEditors.clear();
      this.settings = structuredClone(settings); this.contextIdentity = identity; this.revision++; this.reports.clear();
      this.resourceServices.clear();
    }
  }
  updateGenerated(snapshot: import('../model/project.js').GeneratedSnapshot): void {
    this.assertActive();
    snapshot = structuredClone(snapshot);
    const validDocument = (file: { uri: string; version: number; text: string }) => !!file && typeof file.uri === 'string' && !!file.uri && Number.isSafeInteger(file.version) && file.version >= -1 && typeof file.text === 'string';
    if (!snapshot || typeof snapshot.identity !== 'string' || !snapshot.identity.trim() || !Array.isArray(snapshot.sources) || !Array.isArray(snapshot.files) || !snapshot.sources.length
      || !snapshot.sources.every(validDocument) || !snapshot.files.every(validDocument)
      || new Set(snapshot.sources.map(source => source.uri)).size !== snapshot.sources.length
      || new Set(snapshot.files.map(file => file.uri)).size !== snapshot.files.length) { throw new MessageError('project.generatedInvalid'); }
    if ((snapshot.projectRoot === undefined) !== (snapshot.resourceRoot === undefined)
      || snapshot.projectRoot !== undefined && (typeof snapshot.projectRoot !== 'string' || !this.settings[snapshot.projectRoot]
        || typeof snapshot.resourceRoot !== 'string' || !snapshot.resourceRoot.startsWith('frank-generated://')
        || snapshot.files.some(file => !file.uri.startsWith(snapshot.resourceRoot + '/')))) { throw new MessageError('project.generatedInvalid'); }
    for (const source of snapshot.sources) {
      const current = this.documents.get(source.uri);
      if (!current || current.version !== source.version || current.text !== source.text || JSON.stringify(current.nbt) !== JSON.stringify(source.nbt)) { throw new MessageError('project.generatedStale'); }
    }
    for (const file of snapshot.files) {
      if (this.documents.has(file.uri) && !this.generated?.files.some(old => old.uri === file.uri)) { throw new MessageError('project.generatedCollision'); }
      const location = file.generated?.source;
      try { generatedSourceMap(file, snapshot.sources); } catch { throw new MessageError('project.generatedLocation'); }
      if (location) {
        const source = snapshot.sources.find(source => source.uri === location.uri);
        if (!source || !Number.isSafeInteger(location.range.start) || !Number.isSafeInteger(location.range.end)
          || location.range.start < 0 || location.range.end < location.range.start || location.range.end > source.text.length) { throw new MessageError('project.generatedLocation'); }
      }
    }
    const files = snapshot.files.map(file => ({ ...file, generated: { ...file.generated, identity: snapshot.identity } }));
    this.clearGenerated(); this.updateDocuments(files); this.generated = { ...snapshot, files };
  }
  private clearGenerated(): void {
    if (!this.generated) { return; }
    const files = this.generated.files; this.generated = undefined;
    this.removeDocuments(files.map(file => file.uri));
  }
  getReport(uri: string): AnalysisReport | undefined { return this.reports.get(uri); }
  private lineIndex(file: FileInput): LineIndex {
    let index = this.lineIndexes.get(file);
    if (!index) { index = new LineIndex(file.text); this.lineIndexes.set(file, index); }
    return index;
  }
  private contextRoot(uri: string): string {
    if (this.generated?.projectRoot && this.generated.files.some(file => file.uri === uri)) { return this.generated.projectRoot; }
    return Object.keys(this.settings).filter(root => uri === root || uri.startsWith(root + '/')).sort((a, b) => b.length - a.length)[0] ?? '';
  }
  private resourceService(uri: string, checkpoint?: () => void): ResourceService {
    const root = this.contextRoot(uri);
    const context = this.settings[root];
    const key = context?.resources ? JSON.stringify([context.resources, context.grammar?.dataIdentity, context.grammar?.revision, context.grammar?.version]) : root;
    let cached = this.resourceServices.get(key);
    if (!cached || cached.revision !== this.documentRevision) {
      const output = this.generated?.projectRoot === root ? this.generated : undefined;
      const files = [...this.documents.values()].filter(file => !root || file.uri.startsWith(root + '/') || context?.resources?.packs.some(pack => file.uri.startsWith(pack.root + '/')) || output?.files.some(generated => generated.uri === file.uri));
      let resources = context?.resources;
      if (files.some(isDialect) && resources) { resources = { ...resources, complete: false }; }
      if (output?.resourceRoot) {
        const id = 'frank-build:' + output.identity;
        const packs = resources?.packs ?? [];
        resources = { ...resources, complete: resources?.complete ?? false, packs: [...packs,
          { id, root: output.resourceRoot, priority: Math.max(0, ...packs.map(pack => pack.priority)) + 1, dependencies: [], readOnly: true, generated: true, generatedFor: packs.map(pack => pack.id) }] };
      }
      const service = new ResourceService(files, context?.grammar, this.parser, resources, checkpoint, cached?.service);
      cached = { revision: this.documentRevision, service }; this.resourceServices.set(key, cached);
    }
    return cached.service;
  }
  getDefinitions(uri: string, offset: number, checkpoint?: () => void): LocationResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    if (context.file.generated?.mappings && this.generated) {
      const locations = generatedSourceMap(context.file, this.generated.sources)!.locations({ start: offset, end: offset + 1 });
      if (locations.length) { return { ...context.identity, locations: [...new Map(locations.map(location => [JSON.stringify(location), location])).values()], complete: false }; }
    }
    const symbol = context.dialect?.document.symbols.find(symbol => [symbol.range, ...symbol.references].some(range => range.start <= offset && offset < range.end));
    if (symbol) { return { ...context.identity, locations: [{ uri, range: symbol.range }], complete: false }; }
    if (context.dialect) {
      const fragment = context.fragments.find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
      const cursor = fragment && fragmentOffset(fragment, offset);
      const parsed = fragment && context.dialect.parsed.get(fragment as import('../dialect/model.js').DialectCommand)?.command;
      const capture = cursor === undefined ? undefined : parsed?.captures.find(capture => capture.range.start <= cursor && cursor < capture.range.end);
      const node = capture && parsed?.syntax?.nodes.find(node => node.definitionId === capture.definitionId);
      const type = capture && node?.parser && commandResourceType(node.parser, capture.path, commandProperties(context.grammar, capture.path));
      if (capture && type) {
        const graph = this.resourceService(uri, checkpoint).graph;
        return { ...context.identity, locations: graph.definitions(type, capture.text, uri).map(definition => graph.entry(definition.uri)?.file.generated?.source ?? definition), complete: false };
      }
      if (context.dialect.document.language === 'python') { return undefined; }
    }
    return { ...context.identity, ...this.resourceService(uri, checkpoint).definitions(uri, offset) };
  }
  getReferences(uri: string, offset: number, checkpoint?: () => void): LocationResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const symbol = context.dialect?.document.symbols.find(symbol => [symbol.range, ...symbol.references].some(range => range.start <= offset && offset < range.end));
    if (context.dialect?.document.language === 'python') { return undefined; }
    return symbol ? { ...context.identity, locations: symbol.references.map(range => ({ uri, range })), complete: false }
      : { ...context.identity, ...this.resourceService(uri, checkpoint).references(uri, offset, checkpoint) };
  }
  renameResource(uri: string, offset: number, name: string, checkpoint?: () => void): RenameResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (context?.dialect?.document.language === 'python') { return undefined; }
    return context && { ...context.identity, ...this.resourceService(uri, checkpoint).rename(uri, offset, name, context.locale, checkpoint) };
  }
  private queryDocument(uri: string, checkpoint?: () => void) {
    this.assertActive();
    const file = this.documents.get(uri);
    const context = this.settings[this.contextRoot(uri)];
    if (!file) { return undefined; }
    const dialect = isDialect(file) ? this.dialects.analyze(file, context?.grammar, checkpoint) : undefined;
    let cached = this.fragments.get(uri);
    if (cached?.file.text !== file.text) { cached = { file, values: commandFragments(file) }; this.fragments.set(uri, cached); }
    return { file, dialect, grammar: dialect?.grammar ?? context?.grammar, locale: context?.locale ?? 'zh-cn', fragments: dialect?.document.commands ?? cached!.values, identity: { uri, version: file.version,
      contextRevision: this.contextRequestRevision >= 0 ? this.contextRequestRevision : this.revision,
      sessionId: this.sessionId, dataIdentity: context?.dataIdentity ?? context?.grammar?.dataIdentity } };
  }
  getCapabilities(uri: string, checkpoint?: () => void): CapabilityResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const report = this.reports.get(uri);
    const enabled = this.settings[this.contextRoot(uri)]?.enabled !== false;
    const pending = !report || report.version !== context.file.version || this.reportRevisions.get(uri) !== this.documentRevision;
    return { ...context.identity, target: context.grammar?.version, state: !enabled ? 'disabled' : pending ? 'pending' : 'checked',
      next: !enabled ? renderMessage(msg('capability.enable'), context.locale) : pending ? renderMessage(msg(context.grammar ? 'ui.capabilityPending' : 'capability.version'), context.locale) : undefined,
      stages: capabilityStages(pending ? [] : report.coverage, pending || !enabled, context.locale) };
  }
  getSignatureHelp(uri: string, offset: number, checkpoint?: () => void): SignatureResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const frank = this.frankEditing(context, checkpoint);
    if (frank?.contains(offset)) { return { ...context.identity, ...frank.signatures(offset) }; }
    if (!context.grammar) { return { ...context.identity, signatures: [], complete: false, reason: renderMessage(msg('editor.selectTarget'), context.locale) }; }
    const fragment = context.fragments.find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
    const cursor = fragment && fragmentOffset(fragment, offset);
    if (!fragment || fragment.kind !== 'command' || cursor === undefined) { return { ...context.identity, signatures: [], complete: true }; }
    if (context.dialect && dynamicCursor(fragment as DialectCommand, cursor)) { return { ...context.identity, signatures: [], complete: false, reason: renderMessage(msg('editor.signaturePartial'), context.locale) }; }
    const text = (context.dialect ? staticCommandText(fragment as DialectCommand) : fragment.text).slice(0, cursor);
    const command = this.parser.parseCommand(text, context.grammar, checkpoint).command;
    return { ...context.identity, ...(command ? commandSignatures(text, cursor, command, context.grammar, context.locale, checkpoint) : { signatures: [], complete: false }) };
  }
  getCompletions(uri: string, offset: number, checkpoint?: () => void): CompletionResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const frank = this.frankEditing(context, checkpoint);
    if (frank?.contains(offset)) { return { ...context.identity, ...frank.completions(offset) }; }
    if (uri.endsWith('.json') || uri.endsWith('/pack.mcmeta')) {
      const resources = this.resourceService(uri, checkpoint);
      const type = resources.graph.entry(uri)?.definition.type ?? 'pack.mcmeta';
      const complete = !!context.grammar && context.grammar.catalogs?.structures?.resources[type]?.coverage === 'complete' && resources.graph.completeFor(uri);
      return { ...context.identity, items: resources.completions(context.file, offset), complete,
        reason: complete ? undefined : renderMessage(msg('resource.fieldsPartial'), context.locale) };
    }
    if (!context.grammar) { return { ...context.identity, items: [], complete: false, reason: renderMessage(msg('editor.selectTarget'), context.locale) }; }
    const fragment = context.fragments.find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
    if (context.dialect && !fragment) {
      if (context.dialect.document.language === 'python') { return undefined; }
      const prefix = /[\p{ID_Continue}_]*$/u.exec(context.file.text.slice(0, offset))?.[0] ?? '';
      return { ...context.identity, items: context.dialect.document.symbols.filter(symbol => symbol.scope.start <= offset && offset <= symbol.scope.end && symbol.name.startsWith(prefix))
        .map(symbol => ({ label: symbol.name, text: symbol.name, range: { start: offset - prefix.length, end: offset }, detail: symbol.detail ?? symbol.kind, source: 'project' as const })), complete: false };
    }
    if (!fragment || fragment.kind === 'comment') { return { ...context.identity, items: [], complete: true }; }
    if (fragment.kind === 'blank') {
      const result = commandCompletions('', 0, context.grammar, undefined, this.parser.parseCommand, checkpoint, context.locale);
      return { ...result, ...context.identity, items: result.items.map(item => ({ ...item, range: { start: offset, end: offset } })) };
    }
    const cursor = fragmentOffset(fragment, offset);
    if (cursor === undefined) { return { ...context.identity, items: [], complete: false, reason: renderMessage(msg('editor.sourceAmbiguous'), context.locale) }; }
    if (context.dialect && dynamicCursor(fragment as DialectCommand, cursor)) {
      if (context.dialect.document.language === 'python') { return { ...context.identity, items: [], complete: false }; }
      const prefix = /[\p{ID_Continue}_]*$/u.exec(context.file.text.slice(0, offset))?.[0] ?? '';
      return { ...context.identity, items: context.dialect.document.symbols.filter(symbol => symbol.scope.start <= offset && offset <= symbol.scope.end && symbol.name.startsWith(prefix))
        .map(symbol => ({ label: symbol.name, text: symbol.name, range: { start: offset - prefix.length, end: offset }, detail: symbol.detail ?? symbol.kind, source: 'project' as const })), complete: false };
    }
    const commandText = context.dialect ? staticCommandText(fragment as DialectCommand) : fragment.text;
    const parsed = context.dialect?.parsed.get(fragment as DialectCommand) ?? this.parser.parseCommand(commandText, context.grammar, checkpoint);
    const result = commandCompletions(commandText, cursor, context.grammar, parsed.command, this.parser.parseCommand, checkpoint, context.locale);
    const argument = parsed.command?.captures.find(capture => capture.kind !== 'literal' && capture.range.start <= cursor && cursor <= capture.range.end)
      ?? parsed.command?.syntax?.expected.filter(candidate => candidate.parser && candidate.range.start <= cursor).at(-1);
    const node = argument && parsed.command?.syntax?.nodes.find(node => node.definitionId === argument.definitionId && node.range.start === argument.range.start);
    const parser = node?.parser ?? (argument && 'parser' in argument ? argument.parser : undefined);
    const path = argument ? JSON.parse(argument.definitionId) as string[] : [];
    const projectType = parser && commandResourceType(parser, path, commandProperties(context.grammar, path));
    const embedded = parsed.command && hasEmbeddedValues(fragment.text, parsed.command);
    const resources = (projectType || embedded) && this.resourceService(uri, checkpoint);
    const projectItems = resources && projectType ? resources.commandCompletions(uri, fragment.text, cursor, parsed.command) : [];
    if (resources && embedded) { projectItems.push(...resources.embeddedCompletions(uri, fragment.text, cursor, parsed.command!, checkpoint)); }
    result.items = [...new Map([...result.items, ...projectItems].map(item => [item.text, item])).values()].sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    const items = result.items.flatMap(item => {
      const location = fragment.map.editable(item.range);
      return location ? [{ ...item, range: location.range }] : [];
    });
    return { ...result, ...context.identity, items, complete: result.complete && items.length === result.items.length,
      reason: items.length < result.items.length ? renderMessage(msg('editor.discontinuousEdit'), context.locale) : result.reason };
  }
  getSemanticTokens(uri: string, checkpoint?: () => void): SemanticResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const frank = this.frankEditing(context, checkpoint);
    if (context.dialect) { return { ...context.identity, tokens: [...context.dialect.tokens.filter(token => !frank || token.range.start < frank.range.start || token.range.start >= frank.range.end), ...frank?.tokens() ?? []].sort((a, b) => a.range.start - b.range.start) }; }
    const tokens: SemanticResult['tokens'] = [];
    if (!uri.endsWith('.mcfunction')) { return { ...context.identity, tokens: frank?.tokens() ?? [] }; }
    for (const fragment of context.fragments) {
      checkpoint?.();
      if (fragment.kind === 'comment') { tokens.push(...fragment.map.locations({ start: 0, end: fragment.text.length }).map(location => ({ range: location.range, kind: 'comment' as const }))); continue; }
      if (!context.grammar || fragment.kind === 'blank') { continue; }
      for (const token of this.parser.parseCommand(trimFunctionEnd(fragment.text), context.grammar, checkpoint).command?.syntax?.tokens ?? []) {
        tokens.push(...fragment.map.locations(token.range).map(location => ({ kind: token.kind, range: location.range })));
      }
    }
    return { ...context.identity, tokens: [...tokens.filter(token => !frank || token.range.start < frank.range.start || token.range.start >= frank.range.end), ...frank?.tokens() ?? []].sort((a, b) => a.range.start - b.range.start) };
  }
  getHover(uri: string, offset: number, checkpoint?: () => void): HoverResult | undefined {
    const context = this.queryDocument(uri, checkpoint); if (!context) { return undefined; }
    const entries = [...(this.reports.get(uri)?.hovers ?? [])].filter(hover => hover.range.start <= offset && offset < hover.range.end);
    const frank = this.frankEditing(context, checkpoint); if (frank?.contains(offset)) { return { ...context.identity, entries: [...entries, ...frank.hover(offset)] }; }
    const symbol = context.dialect?.document.symbols.find(symbol => [symbol.range, ...symbol.references].some(range => range.start <= offset && offset < range.end));
    if (symbol) { entries.push({ range: symbol.range, text: symbol.detail ?? `${symbol.kind} ${symbol.name}` }); }
    if (uri.endsWith('.json') || uri.endsWith('/pack.mcmeta')) { return { ...context.identity, entries: [...entries, ...this.resourceService(uri, checkpoint).hover(uri, offset, context.locale)] }; }
    if (context.grammar) {
      const fragment = context.fragments.find(fragment => fragment.range.start <= offset && offset <= fragment.range.end);
      const cursor = fragment && fragmentOffset(fragment, offset);
      if (fragment?.kind === 'command' && cursor !== undefined && !(context.dialect && dynamicCursor(fragment as DialectCommand, cursor))) {
        const parsed = context.dialect?.parsed.get(fragment as import('../dialect/model.js').DialectCommand) ?? this.parser.parseCommand(trimFunctionEnd(fragment.text), context.grammar, checkpoint);
        const hover = parsed.command && commandHover(parsed.command, cursor, context.grammar, context.locale);
        if (hover) { entries.push(...fragment.map.locations(hover.range).map(location => ({ text: hover.text, range: location.range }))); }
        const field = parsed.command && this.resourceService(uri, checkpoint).embeddedHover(fragment.text, cursor, parsed.command, checkpoint, context.locale);
        if (field) { entries.push(...fragment.map.locations(field.range).map(location => ({ text: field.text, range: location.range }))); }
      }
    }
    return { ...context.identity, entries };
  }
  query(request: EditorRequest): Extract<EditorResponse, { kind: 'query' }> {
    if (request.sessionId !== this.sessionId || request.contextRevision !== this.contextRequestRevision
      || this.documents.get(request.uri)?.version !== request.version) { return { kind: 'query', id: request.id, stale: true }; }
    const flag = request.cancellation && new Int32Array(request.cancellation);
    const checkpoint = () => { if (flag && Atomics.load(flag, 0)) { throw new QueryCancelled(); } };
    let result;
    try {
      checkpoint();
      result = request.kind === 'definition' ? this.getDefinitions(request.uri, request.offset ?? 0, checkpoint)
        : request.kind === 'references' ? this.getReferences(request.uri, request.offset ?? 0, checkpoint)
        : request.kind === 'rename' ? this.renameResource(request.uri, request.offset ?? 0, request.newName ?? '', checkpoint)
        : request.kind === 'completion' ? this.getCompletions(request.uri, request.offset ?? 0, checkpoint)
        : request.kind === 'hover' ? this.getHover(request.uri, request.offset ?? 0, checkpoint)
        : request.kind === 'signature' ? this.getSignatureHelp(request.uri, request.offset ?? 0, checkpoint)
        : request.kind === 'capabilities' ? this.getCapabilities(request.uri, checkpoint) : this.getSemanticTokens(request.uri, checkpoint);
      checkpoint();
    } catch (error) { if (error instanceof QueryCancelled) { return { kind: 'query', id: request.id, stale: true }; } throw error; }
    return { kind: 'query', id: request.id, result };
  }
  private frankEditing(context: NonNullable<ReturnType<LanguageService['queryDocument']>>, checkpoint?: () => void): FrankEditing | undefined {
    if (!/\.(?:mcfunction|bolt|frank)$/.test(context.file.uri)) { return undefined; }
    const key = JSON.stringify([context.file.version, context.file.text, grammarKey(context.grammar), context.locale, this.documentRevision]);
    let cached = this.frankEditors.get(context.file.uri);
    if (!cached || cached.key !== key) {
      checkpoint?.();
      const value = new FrankEditing(context.file, this.parser, { grammar: context.grammar, locale: context.locale,
        projectCompletions: (text, offset) => context.grammar ? this.resourceService(context.file.uri).commandCompletions(context.file.uri, text, offset, this.parser.parseCommand(text, context.grammar).command) : [] });
      cached = { key, value }; this.frankEditors.set(context.file.uri, cached);
    }
    return cached.value;
  }
  async prove(uri: string, options: ProofOptions = {}, signal?: AbortSignal): Promise<ContractProof | undefined> {
    const context = this.queryDocument(uri); if (!context) { return undefined; }
    const start = performance.now(); const documentRevision = this.documentRevision; const revision = this.revision;
    const controller = new AbortController(); this.proofs.add(controller);
    const abort = () => controller.abort(); signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) { abort(); }
    const timeout = options.timeoutMs ?? 2000;
    const result = (reason: string): ContractProof => ({ ...context.identity, status: 'unknown', obligations: [], assumptions: [], reasons: [reason], engine: 'none', elapsedMs: performance.now() - start, paths: 0 });
    try {
      if (!context.grammar) { return result('missing-target-version'); }
      if (context.dialect) { return result('prove-generated-mcfunction-from-explicit-build'); }
      if (!this.proofBackend) { return result('proof-backend-unavailable'); }
      if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 300000 || options.maxPaths !== undefined && (!Number.isSafeInteger(options.maxPaths) || options.maxPaths < 1 || options.maxPaths > 4096)
        || options.maxSteps !== undefined && (!Number.isSafeInteger(options.maxSteps) || options.maxSteps < 1 || options.maxSteps > 1000000)) { return result('invalid-proof-budget'); }
      const checkpoint = () => { if (controller.signal.aborted) { throw new QueryCancelled(); } if (performance.now() - start >= timeout) { throw new ProofTimeout(); } };
      checkpoint();
      const parsed = new Map<string, import('../core/mcfunction.js').ParsedFunction>();
      const get = (targetUri: string) => {
        const file = this.documents.get(targetUri); if (!file || isDialect(file) || !file.uri.endsWith('.mcfunction')) { return undefined; }
        let value = parsed.get(targetUri);
        if (!value) { const existing = this.analyzer.parsedFunction(targetUri); value = existing?.file.text === file.text && existing.grammarIdentity === grammarKey(context.grammar) ? existing : parseFunction(file, undefined, context.grammar, this.parser).value; parsed.set(targetUri, value); }
        return value;
      };
      const target = get(uri); if (!target) { return result('not-a-vanilla-function'); }
      const graph = this.resourceService(uri, checkpoint).graph;
      const problem = proofProblem({ target, resolve: (caller, targetId) => {
        const tag = targetId.startsWith('#'); const expansion = tag ? graph.expandTag('function', targetId.slice(1), caller.file.uri) : undefined;
        let complete = expansion?.complete ?? true; const functions: import('../core/mcfunction.js').ParsedFunction[] = [];
        for (const id of expansion?.ids ?? [targetId]) { const definitions = graph.definitions('function', id, caller.file.uri); const callee = definitions.length === 1 ? get(definitions[0]!.uri) : undefined; if (callee) { functions.push(callee); } else { complete = false; } }
        return { functions, complete };
      } }, options, checkpoint);
      checkpoint();
      const solved = await this.proofBackend.solve(problem, { ...options, timeoutMs: Math.max(1, Math.floor(timeout - (performance.now() - start))) }, controller.signal);
      if (this.stopped || documentRevision !== this.documentRevision || revision !== this.revision) { return undefined; }
      return { ...context.identity, status: solved.status, engine: solved.engine, elapsedMs: performance.now() - start, paths: problem.paths,
        assumptions: ['Partial correctness: only normal returns are checked; termination and command success are not guaranteed.', 'Contract input locations exist, have the declared types, and selectors refer to one fixed executor.', ...problem.assumptions],
        reasons: [...problem.reasons, ...problem.assumptionReasons, ...(solved.reason ? [solved.reason] : [])],
        obligations: problem.goals.map((goal, index) => { const answer = solved.goals[index] ?? { status: 'unknown' as const, reason: 'missing-solver-result' }; return { range: goal.range, tag: goal.tag, text: goal.text, status: answer.status, reason: answer.reason,
          counterexample: answer.status === 'counterexample' ? { inputs: (answer.inputs ?? []).map(input => { const variable = problem.variables.find(variable => variable.id === input.id)!; return { name: variable.name, type: variable.sort, value: input.value, location: variable.location }; }), path: answer.path ?? [] } : undefined }; }) };
    } catch (error) { if (error instanceof QueryCancelled) { return result('cancelled'); } if (error instanceof ProofTimeout) { return result('timeout'); } throw error; }
    finally { this.proofs.delete(controller); signal?.removeEventListener('abort', abort); }
  }
  async proofQuery(request: ProofQuery): Promise<ProofResponse> {
    const valid = () => request.sessionId === this.sessionId && request.contextRevision === this.contextRequestRevision && this.documents.get(request.uri)?.version === request.version;
    if (!valid()) { return { kind: 'proof', id: request.id, stale: true }; }
    const controller = new AbortController(); const flag = request.cancellation && new Int32Array(request.cancellation);
    const timer = flag && setInterval(() => { if (Atomics.load(flag, 0)) { controller.abort(); } }, 10);
    if (flag && Atomics.load(flag, 0)) { controller.abort(); }
    try { const result = await this.prove(request.uri, request.options, controller.signal); return { kind: 'proof', id: request.id, result: valid() ? result : undefined, stale: !valid() || !result }; }
    finally { if (timer) { clearInterval(timer); } }
  }
  update(request: ServiceUpdate): void {
    this.assertActive();
    if (this.sessionId && request.sessionId !== this.sessionId) { throw new MessageError('project.session'); }
    if (request.id <= this.mutationRevision || request.contextRevision < this.contextRequestRevision) { return; }
    if (request.contextRevision > this.contextRequestRevision && !request.settings) { throw new MessageError('project.contextMissing'); }
    this.sessionId ??= request.sessionId;
    this.mutationRevision = request.id;
    this.contextRequestRevision = request.contextRevision;
    if (request.settings) { this.setProjectContext(request.settings); }
    if (request.reset) { this.resetDocuments(request.files); }
    this.removeDocuments(request.deleted); this.updateDocuments(request.files);
    if (request.generated) { this.updateGenerated(request.generated); }
  }
  getDocument(uri: string): DocumentModel | undefined {
    this.assertActive();
    const parsed = this.analyzer.parsedFunction(uri); const report = this.reports.get(uri);
    const file = this.documents.get(uri);
    if (!file || !report) { return undefined; }
    const model = parsed ? functionModel(parsed, report, this.analyzer.functionFlow(uri), this.analyzer.functionSummary(uri)) : documentModel(file, report);
    if (isDialect(file)) {
      const context = this.queryDocument(uri)!;
      const dialect = context.dialect!;
      model.fragments = dialect.document.commands.map(fragment => ({ range: fragment.range, text: fragment.text, map: fragment.map.segments, command: dialect.parsed.get(fragment)?.command }));
      model.program.events = [{ kind: 'unknown', range: { start: 0, end: file.text.length }, reason: 'Static dialect source is not an executed build.' }];
    }
    const references = this.resourceService(uri).graph.referencesFor(uri).map(ref => ({ type: ref.type, target: ref.id, range: ref.range }));
    model.references = [...new Map([...model.references, ...references].map(ref => [JSON.stringify(ref), ref])).values()];
    return model;
  }
  analyze(options: Pick<AnalysisRequest, 'level' | 'targetUri'> = {}): { reports: AnalysisReport[]; parsedLines: number } {
    this.assertActive();
    const generatedRoot = this.generated?.resourceRoot; const sourceContext = this.generated?.projectRoot && this.settings[this.generated.projectRoot];
    const settings = generatedRoot && sourceContext ? { ...this.settings, [generatedRoot]: sourceContext } : this.settings;
    const result = this.analyzer.analyze({ id: 0, reset: true, files: [...this.documents.values()], deleted: [], settings,
      level: options.level, targetUri: options.targetUri });
    const reports = result.reports.map(report => {
      const document = this.documents.get(report.uri)!;
      const index = this.lineIndex(document);
      const range = (span: Span): SourceRange => ({ start: index.offset({ line: span.line, character: span.start }),
        end: index.offset({ line: span.endLine ?? span.line, character: span.end }) });
      const settings = this.settings[this.contextRoot(report.uri)];
      const coverage = [...report.findings.flatMap(f => f.coverage ? [{ ...f.coverage, range: range(f) }] : []),
        ...(report.coverage ?? []).map(g => ({ code: g.code, stage: g.stage, affects: g.affects, reason: g.reason, reasonData: g.reasonData, range: range(g) }))];
      const value: AnalysisReport = { uri: report.uri, version: report.version, sourceText: document.text,
        findings: report.findings.map(f => ({ code: f.code, message: f.message, messageData: f.messageData, severity: f.severity, certainty: f.certainty, range: range(f),
          related: f.related?.map(location => {
            const relatedIndex = this.lineIndex(this.documents.get(location.uri)!);
            return { uri: location.uri, message: location.message, messageData: location.messageData, range: {
              start: relatedIndex.offset({ line: location.span.line, character: location.span.start }),
              end: relatedIndex.offset({ line: location.span.endLine ?? location.span.line, character: location.span.end }) } };
          }),
          fix: f.fix ? { title: f.fix.title, titleData: f.fix.titleData, text: f.fix.text, range: range(f.fix.span) } : undefined })),
        hovers: report.hovers.map(h => ({ range: range(h), text: h.text, textData: h.textData })), coverage,
        ...(report.expressions ? { expressions: report.expressions.map(({ line, start, end, endLine, ...expression }) => ({ ...expression, range: range({ line, start, end, endLine }) })) } : {}),
        context: { revision: this.revision, target: settings?.grammar?.version, grammarRevision: settings?.grammar?.revision, dataIdentity: settings?.dataIdentity } };
      if (settings?.enabled !== false) {
        if (isDialect(document)) {
          const dialect = this.dialects.analyze(document, settings?.grammar);
          value.findings = value.findings.filter(finding => !['MC_UNCHECKED', 'UNCHECKED'].includes(finding.code));
          value.coverage = value.coverage.filter(gap => gap.code !== 'UNSUPPORTED_PARSER');
          value.findings.push(...dialect.findings); value.coverage.push(...dialect.document.coverage);
        }
        const resources = this.resourceService(report.uri).diagnostics(report.uri);
        value.findings.push(...resources.findings);
        value.coverage.push(...resources.gaps.map(gap => ({ code: 'SCHEMA_UNCHECKED' as const, stage: 'schema' as const, affects: ['resources' as const], ...gap })));
        if (report.uri.endsWith('/pack.mcmeta')) { value.findings.push(...metadataDiagnostics(document)); }
        if (settings?.grammar && document.uri.endsWith('.mcfunction') && document.syntax !== 'bolt') {
          const parsed = this.analyzer.parsedFunction(document.uri);
          for (const fragment of parsed?.fragments.values() ?? []) {
            if (fragment.kind !== 'command') { continue; }
            const command = parsed!.commands.get(fragment.line);
            if (!command?.complete) { continue; }
            const structures = embeddedStructures(fragment.text, command, settings.grammar);
            value.findings.push(...structures.findings.flatMap(issue => fragment.map.locations(issue.range).map(location => ({ ...issue, range: location.range }))));
            value.coverage.push(...structures.gaps.flatMap(gap => fragment.map.locations(gap.range).map(location => ({ ...gap, range: location.range, code: 'SCHEMA_UNCHECKED' as const, stage: 'schema' as const, affects: ['resources' as const] }))));
          }
        }
      }
      const locale = settings?.locale ?? 'zh-cn';
      if (document.generated && this.generated) {
        const sourceMap = generatedSourceMap(document, this.generated.sources);
        value.findings = value.findings.map(finding => ({ ...finding, fix: undefined,
          related: [...finding.related ?? [], ...sourceMap?.locations(finding.range).map(location => ({ ...location,
            message: finding.message, messageData: finding.messageData })) ?? []] }));
      }
      value.findings = value.findings.map(finding => ({ ...localizeMessage(finding, locale),
        related: finding.related?.map(location => localizeMessage(location, locale)),
        fix: finding.fix ? { ...finding.fix, title: finding.fix.titleData ? renderMessage(finding.fix.titleData, locale) : finding.fix.title } : undefined }));
      value.hovers = value.hovers.map(hover => hover.textData ? { ...hover, text: renderMessage(hover.textData, locale) } : hover);
      value.coverage = value.coverage.map(gap => gap.reasonData ? { ...gap, reason: renderMessage(gap.reasonData, settings?.locale ?? 'zh-cn') } : gap);
      this.reports.set(value.uri, value); this.reportRevisions.set(value.uri, this.documentRevision); return value;
    });
    return { reports, parsedLines: result.parsedLines };
  }
  request(request: WorkerAnalysisRequest): { id: number; reports: AnalysisReport[]; parsedLines: number; stale?: boolean } {
    this.assertActive();
    if (request.sessionId && this.sessionId && request.sessionId !== this.sessionId) { throw new MessageError('project.session'); }
    if (request.id <= Math.max(this.requestRevision, this.mutationRevision) || (request.contextRevision !== undefined && request.contextRevision < this.contextRequestRevision)) {
      return { id: request.id, reports: [...this.reports.values()], parsedLines: 0, stale: true };
    }
    if (request.contextRevision !== undefined && request.contextRevision > this.contextRequestRevision && !request.settings) {
      throw new MessageError('project.contextMissing');
    }
    this.sessionId ??= request.sessionId;
    this.requestRevision = request.id;
    this.mutationRevision = request.id;
    if (request.contextRevision !== undefined) { this.contextRequestRevision = request.contextRevision; }
    if (request.reset) { this.resetDocuments(request.files); }
    this.removeDocuments(request.deleted); this.updateDocuments(request.files);
    if (request.settings) { this.setProjectContext(request.settings); }
    if (request.generated) { this.updateGenerated(request.generated); }
    return { id: request.id, ...this.analyze(request) };
  }
  dispose(): void { this.stopped = true; this.cancelProofs(); this.proofBackend?.dispose?.(); this.documents.clear(); this.reports.clear(); this.reportRevisions.clear(); this.fragments.clear(); this.resourceServices.clear(); this.frankEditors.clear(); this.dialects.clear(); }
  private resetDocuments(files: FileInput[]): void {
    this.clearGenerated();
    const retained = new Set(files.map(file => file.uri));
    this.removeDocuments([...this.documents.keys()].filter(uri => !retained.has(uri)));
  }
  private assertActive(): void { if (this.stopped) { throw new MessageError('ui.stopped'); } }
}

class QueryCancelled extends Error {}
class ProofTimeout extends Error {}
