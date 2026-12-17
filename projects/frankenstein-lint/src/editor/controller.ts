import { ui, editorLocale } from './localize.js';
import * as vscode from 'vscode';
import type { CheckLevel, EditorSettings, FileInput } from '../core/model.js';
import type { AnalysisReport as FileReport } from '../model/reports.js';
import { LineIndex } from '../model/source.js';
import { basename, directory } from '../core/model.js';
import { parseFrankConfig } from '../project/config.js';
import { resolveFrankConfig } from '../project/configFiles.js';
import { toRange } from './providers.js';
import { WorkerClient } from './workerClient.js';
import { PythonExtension } from '@vscode/python-extension';
import { beetConfigGlob, containsPath, emptyBeetOutputs, isBeetConfigPath } from '../hosts/node/beet.js';
import { VersionGrammarLoader } from '../hosts/node/versionGrammar.js';
import { VersionStore } from '../hosts/node/versionStore.js';
import { supportsEffects } from '../core/commandEffects.js';
import { loadProject, supportedUri, excludedUri } from '../project/loader.js';
import type { EditorRequest, EditorResult } from '../model/editor.js';
import { binaryNbtFile } from '../hosts/node/nbtFile.js';
import { renderMessage } from '../model/messages.js';
import { errorText, MessageError } from '../model/errors.js';
import { resolveStaticBeet } from '../hosts/node/beetStatic.js';
import { buildBeet } from '../hosts/node/beetBuild.js';
import type { GeneratedSnapshot } from '../model/project.js';
import { NodeProjectHost } from '../hosts/node/project.js';
import { loadScanPolicy, ScanPolicy } from '../project/scanPolicy.js';
import { parseResourceProject } from '../project/resourceConfig.js';

export function supported(uri: vscode.Uri): boolean {
  return supportedUri(uri.toString());
}

/** 文件读取使用有界并发；解析与全项目关系检查在 Worker 内进行。 */
export class Controller implements vscode.Disposable {
  readonly diagnostics = vscode.languages.createDiagnosticCollection('frankenstein');
  readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  readonly output = vscode.window.createOutputChannel('Frankenstein');
  private readonly worker: WorkerClient;
  private readonly editing: WorkerClient;
  private editingSettings: Record<string, EditorSettings> = {};
  private editingReady?: Promise<void>;
  private editingEpoch = 0;
  private scanPolicy = new ScanPolicy();
  private scanCancellation?: AbortController;
  private readonly grammars: VersionGrammarLoader;
  private readonly reports = new Map<string, FileReport>();
  private files = new Map<string, FileInput>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];
  private tail: Promise<void> = Promise.resolve();
  private scanScheduled = false;
  private contextPending = false;
  private disposed = false;
  private lastError = '';
  private settings: Record<string, EditorSettings> = {};
  private beetOutputs: string[] = [];
  private beetWarnings = '';
  private beetNoticeShown = false;
  private boltRoots: string[] = [];
  private expressionRoots: string[] = [];
  private beetDependencies = new Set<string>();
  private readonly beetBridge: string;
  private readonly abort = new AbortController();
  private readonly notifiedErrors = new Set<string>();
  private readonly changed = new vscode.EventEmitter<void>();
  private sourceRevision = 0;
  private buildSnapshot?: { value: GeneratedSnapshot; settings: string };
  private buildingRoot?: vscode.Uri;
  private readonly generatedChanged = new vscode.EventEmitter<vscode.Uri>();
  private readonly dependencyWatchers = new Map<string, vscode.Disposable>();
  readonly onDidChangeEditorContext = this.changed.event;

  constructor(context: vscode.ExtensionContext) {
    this.worker = new WorkerClient(context.asAbsolutePath('dist/worker.cjs'));
    this.editing = new WorkerClient(context.asAbsolutePath('dist/worker.cjs'));
    this.grammars = new VersionGrammarLoader(new VersionStore(context.asAbsolutePath('dist/version-data')));
    this.beetBridge = context.asAbsolutePath('dist/beet-build.py');
    this.status.command = 'frankenstein.setCheckLevel';
    this.status.name = ui("ui.level");
    this.disposables.push(this.diagnostics, this.status, this.output, this.changed, this.generatedChanged,
      vscode.workspace.registerTextDocumentContentProvider('frank-generated', { onDidChange: this.generatedChanged.event,
        provideTextDocumentContent: uri => {
          const file = this.buildSnapshot?.value.files.find(file => file.uri === uri.toString());
          return file?.nbt ? ui('ui.generatedNbt', { '0': file.nbt.length }) : file?.text ?? ui('ui.buildStale');
        } }));
    const watcher = vscode.workspace.createFileSystemWatcher('**/*');
    this.disposables.push(watcher,
      watcher.onDidCreate(uri => { if (this.buildInputChanged(uri)) { return; } if (this.relevant(uri)) { this.sourceRevision++; this.scheduleScan(); } }),
      watcher.onDidDelete(uri => {
        if (this.buildInputChanged(uri)) { return; }
        // 目录删除也可能移除整包；检查已缓存路径，避免残留诊断。
        if (this.relevant(uri) || [...this.files.keys()].some(key => key.startsWith(uri.toString() + '/'))) { this.sourceRevision++; this.scheduleScan(); }
      }),
      watcher.onDidChange(uri => {
        if (this.buildInputChanged(uri)) { return; }
        if (!this.relevant(uri) || vscode.workspace.textDocuments.some(doc => doc.uri.toString() === uri.toString() && doc.isDirty)) { return; }
        this.sourceRevision++;
        this.scheduleUri(uri);
      }),
      vscode.workspace.onDidOpenTextDocument(doc => { if (this.relevant(doc.uri)) { this.scheduleUri(doc.uri); } }),
      vscode.workspace.onDidChangeTextDocument(event => {
        if (event.contentChanges.length && this.buildInputChanged(event.document.uri)) { return; }
        // Reverting an overlay can change only isDirty. Beet must then read disk again.
        if (this.relevant(event.document.uri) && (event.contentChanges.length || this.beetConfig(event.document.uri))) {
          this.sourceRevision++;
          this.scheduleUri(event.document.uri);
        }
      }),
      vscode.workspace.onDidCloseTextDocument(doc => {
        if (this.relevant(doc.uri)) { this.scheduleUri(doc.uri); }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => { this.invalidateEditing(); this.sourceRevision++; this.contextPending = true; this.scheduleScan(); }),
      vscode.workspace.onDidGrantWorkspaceTrust(() => this.scheduleScan()),
      vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('frankenstein')) { this.invalidateEditing(); this.sourceRevision++; this.contextPending = true; this.scheduleScan(); } }),
      vscode.window.onDidChangeActiveTextEditor(() => this.updateStatus()),
    );
    this.updateStatus();
  }
  report(uri: string): FileReport | undefined { return this.reports.get(uri); }
  async query(document: vscode.TextDocument, kind: EditorRequest['kind'], offset?: number, signal?: AbortSignal, newName?: string): Promise<EditorResult | undefined> {
    if (document.uri.scheme === 'frank-generated' && !this.buildSnapshot) { return undefined; }
    if (this.scanPolicy.excludes(document.uri.toString())) { return undefined; }
    if (kind === 'rename') { await this.checkWorkspace(); if (this.contextPending || this.lastError) { return undefined; } }
    await this.prepareEditing();
    if (signal?.aborted || this.disposed) { return undefined; }
    const version = document.uri.scheme === 'frank-generated' ? this.buildSnapshot?.value.files.find(file => file.uri === document.uri.toString())?.version ?? -1 : document.version;
    const editorVersion = document.version;
    const revision = this.sourceRevision;
    const epoch = this.editingEpoch;
    const worker = kind === 'rename' || kind === 'capabilities' && !this.contextPending && !this.lastError ? this.worker : this.editing;
    if (document.uri.scheme !== 'frank-generated') { await worker.update([this.withSyntax(this.fromDocument(document))], worker === this.worker ? this.settings : this.editingSettings); }
    if (signal?.aborted) { return undefined; }
    const result = await worker.query({ kind, uri: document.uri.toString(), version, offset, newName }, signal);
    return document.version === editorVersion && revision === this.sourceRevision && epoch === this.editingEpoch ? result : undefined;
  }
  resourceRevision(): number { return this.sourceRevision; }
  private invalidateEditing(): void {
    this.editingEpoch++; this.editingReady = undefined; this.editingSettings = {};
    this.scanCancellation?.abort();
  }
  private async prepareEditing(): Promise<void> {
    while (!this.disposed) {
      const epoch = this.editingEpoch;
      if (!this.editingReady && Object.keys(this.editingSettings).length) { return; }
      const pending = this.editingReady ?? (async () => {
        const settings = Object.fromEntries(await Promise.all((vscode.workspace.workspaceFolders ?? []).map(async folder => {
          let target: string | undefined;
          try { target = parseResourceProject(await this.read(vscode.Uri.joinPath(folder.uri, 'frank.project.json'))).target; }
          catch (error) {
            // The project scan reports malformed configuration; current-file editing can use the explicit editor target.
            if (!(error instanceof MessageError) && (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound')) { throw error; }
          }
          return [folder.uri.toString(), await this.readSettingsFor(folder.uri.toString(), target)];
        })));
        if (epoch !== this.editingEpoch || this.disposed) { return; }
        await this.editing.update([], settings);
        if (epoch === this.editingEpoch && !this.disposed) { this.editingSettings = settings; }
      })();
      this.editingReady = pending;
      try { await pending; }
      finally { if (this.editingReady === pending) { this.editingReady = undefined; } }
      if (epoch === this.editingEpoch) { return; }
    }
  }
  async showCapabilities(): Promise<import('../model/editor.js').CapabilityResult | undefined> {
    const document = vscode.window.activeTextEditor?.document; if (!document) { return undefined; }
    const result = await this.query(document, 'capabilities');
    if (!result || !('stages' in result)) { this.output.appendLine(ui('ui.capabilityPending')); return undefined; }
    this.output.appendLine(ui('ui.capabilities'));
    this.output.appendLine(ui('ui.capabilitySummary', { '0': result.state, '1': result.target ?? '?', '2': result.version, '3': result.contextRevision }));
    if (result.dataIdentity) { this.output.appendLine(`data: ${result.dataIdentity}`); }
    if (result.next) { this.output.appendLine('→ ' + result.next); }
    for (const stage of result.stages) {
      this.output.appendLine(ui('ui.capabilityStage', { '0': stage.stage, '1': stage.complete ? ui('ui.capabilityChecked') : result.state === 'pending' ? ui('ui.capabilityPending') : ui('ui.capabilityPartial') }));
      for (const gap of stage.gaps) { this.output.appendLine(`  ${gap.code}: ${gap.reason}\n  → ${gap.next}`); }
    }
    this.output.appendLine(ui('ui.capabilityScope')); this.output.show(true); return result;
  }
  async selectBeetEnvironment(): Promise<void> {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const folder = uri && vscode.workspace.getWorkspaceFolder(uri) || await vscode.window.showWorkspaceFolderPick();
    if (!folder) { return; }
    const selected = await vscode.window.showOpenDialog({ title: ui('ui.selectBeetPython'), canSelectFiles: true, canSelectFolders: false, canSelectMany: false });
    if (selected?.[0]) { await vscode.workspace.getConfiguration('frankenstein', folder.uri).update('beetPythonPath', selected[0].fsPath, vscode.ConfigurationTarget.WorkspaceFolder); }
  }
  async proveFunction(): Promise<import('../model/contracts.js').ContractProof | undefined> {
    const document = vscode.window.activeTextEditor?.document;
    if (!document || !/\.mcfunction$/.test(document.uri.path)) { throw Error(ui('ui.openFunction')); }
    await this.tail;
    if (this.contextPending) { await this.checkWorkspace(); }
    const revision = this.sourceRevision; const version = document.version;
    await this.worker.update([this.withSyntax(this.fromDocument(document))], this.settings);
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: ui('ui.prove'), cancellable: true }, async (_progress, token) => {
      const cancellation = new AbortController(); const subscription = token.onCancellationRequested(() => cancellation.abort());
      const shutdown = () => cancellation.abort(); this.abort.signal.addEventListener('abort', shutdown, { once: true });
      try {
        const timeoutMs = vscode.workspace.getConfiguration('frankenstein', document.uri).get<number>('proofTimeoutMs', 2000);
        const proof = await this.worker.prove(document.uri.toString(), version, { timeoutMs }, cancellation.signal);
        if (!proof || revision !== this.sourceRevision || document.version !== version) { return undefined; }
        this.output.appendLine(ui('ui.proofResult', { '0': proof.status, '1': Math.round(proof.elapsedMs) }));
        for (const assumption of proof.assumptions) { this.output.appendLine('  ' + assumption); }
        for (const goal of proof.obligations) {
          this.output.appendLine(`  [${goal.status}] @${goal.tag}: ${goal.text}${goal.reason ? ' — ' + goal.reason : ''}`);
          if (goal.counterexample) { this.output.appendLine(JSON.stringify(goal.counterexample, null, 2)); }
        }
        if (proof.reasons.length) { this.output.appendLine(proof.reasons.join('\n')); }
        this.output.show(true); return proof;
      } finally { subscription.dispose(); this.abort.signal.removeEventListener('abort', shutdown); }
    });
  }
  async buildProject(): Promise<void> {
    if (this.buildingRoot) { throw Error(ui('ui.buildRunning')); }
    const folders = vscode.workspace.workspaceFolders ?? [];
    const folder = folders.length === 1 ? folders[0] : await vscode.window.showWorkspaceFolderPick();
    if (!folder) { return; }
    const config = vscode.workspace.getConfiguration('frankenstein', folder.uri);
    if (!vscode.workspace.isTrusted || !config.get<boolean>('allowProjectCode', false)) { throw Error(ui('ui.buildPermission')); }
    const dirty = vscode.workspace.textDocuments.filter(document => document.isDirty && containsPath(folder.uri.fsPath, document.uri.fsPath)).map(document => document.uri.fsPath);
    if (dirty.length) { throw Error(ui('ui.buildSave')); }
    await this.checkWorkspace();
    this.buildingRoot = folder.uri;
    try { await this.buildSavedProject(folder, dirty); }
    finally { this.buildingRoot = undefined; }
  }
  private async buildSavedProject(folder: vscode.WorkspaceFolder, dirty: string[]): Promise<void> {
    const config = vscode.workspace.getConfiguration('frankenstein', folder.uri);
    const revision = this.sourceRevision; const settings = this.settings[folder.uri.toString()];
    const python = await this.beetPython(folder);
    const sources = [...this.files.values()].filter(file => containsPath(folder.uri.fsPath, vscode.Uri.parse(file.uri).fsPath));
    const host = this.projectEnumerator();
    const skip = (uri: string, directory?: boolean) => this.generated(vscode.Uri.parse(uri)) || this.scanPolicy.excludes(uri, directory);
    const sourceUris = (await host.enumerate(folder.uri.toString(), '**/*.{py,bolt,mcfunction,json,toml,yml,yaml,txt,frank}', config.get<string>('exclude'), config.get<number>('maxFiles', 20000) + 1, skip)).map(uri => vscode.Uri.parse(uri));
    if (sourceUris.length > config.get<number>('maxFiles', 20000)) { throw Error(ui('ui.beetLimit', { '0': config.get<number>('maxFiles', 20000) })); }
    for (const uri of sourceUris) { if (!this.generated(uri) && !sources.some(source => source.uri === uri.toString())) { sources.push(await this.read(uri)); } }
    const configUris = (await host.enumerate(folder.uri.toString(), beetConfigGlob, config.get<string>('exclude'), config.get<number>('maxFiles', 20000) + 1, skip)).map(uri => vscode.Uri.parse(uri));
    if (configUris.length > config.get<number>('maxFiles', 20000)) { throw Error(ui('ui.beetLimit', { '0': config.get<number>('maxFiles', 20000) })); }
    for (const uri of configUris) { if (!sources.some(source => source.uri === uri.toString())) { sources.push(await this.read(uri)); } }
    for (const uri of this.beetDependencies) { if (!sources.some(source => source.uri === uri)) { sources.push(await this.read(vscode.Uri.parse(uri))); } }
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: ui('ui.build'), cancellable: true }, async (_progress, token) => {
      const cancellation = new AbortController(); const subscription = token.onCancellationRequested(() => cancellation.abort());
      const shutdown = () => cancellation.abort(); this.abort.signal.addEventListener('abort', shutdown, { once: true });
      try {
        const result = await buildBeet({ root: folder.uri.fsPath, projectUri: folder.uri.toString(), python, bridge: this.beetBridge, target: settings?.grammar?.version ?? '', trusted: true, allowProjectCode: true, sources, dirty, signal: cancellation.signal });
        if (revision !== this.sourceRevision || cancellation.signal.aborted) { throw Error(ui('ui.buildStale')); }
        for (const source of sources) { const current = await this.read(vscode.Uri.parse(source.uri)); if (current.version !== source.version || current.text !== source.text || JSON.stringify(current.nbt) !== JSON.stringify(source.nbt)) { throw Error(ui('ui.buildStale')); } }
        const response = await this.worker.analyze({ files: sources, deleted: [], settings: this.settings, generated: result.snapshot });
        if (revision !== this.sourceRevision || response.stale) { throw Error(ui('ui.buildStale')); }
        this.discardBuild(); this.buildSnapshot = { value: result.snapshot, settings: JSON.stringify(this.settings) };
        await this.editing.update(sources, this.editingSettings, result.snapshot);
        this.publish(response.reports);
        this.output.appendLine(result.log); this.output.appendLine(ui('ui.buildDone', { '0': result.snapshot.files.length, '1': result.unmapped.length }));
      } finally { subscription.dispose(); this.abort.signal.removeEventListener('abort', shutdown); }
    });
  }
  async viewGeneratedResource(): Promise<void> {
    const output = await vscode.window.showQuickPick((this.buildSnapshot?.value.files ?? []).map(file => ({ label: decodeURIComponent(vscode.Uri.parse(file.uri).path), uri: file.uri })), { title: ui('ui.generatedResources') });
    if (output) { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.parse(output.uri)), { preview: true }); }
  }

  enqueue(task: () => Promise<void>): Promise<void> {
    this.tail = this.tail.then(async () => { if (!this.disposed) { await task(); } }).catch(error => this.showError(error));
    return this.tail;
  }
  checkWorkspace(level?: CheckLevel): Promise<void> {
    clearTimeout(this.timers.get('__scan')); this.timers.delete('__scan'); this.scanScheduled = false;
    return this.enqueue(async () => {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: ui("ui.workspace") }, async () => {
        for (let attempt = 0; attempt < 3 && !this.disposed; attempt++) {
          clearTimeout(this.timers.get('__scan')); this.timers.delete('__scan'); this.scanScheduled = false;
          if (await this.scan(level)) { return; }
        }
      });
    });
  }
  checkFile(document: vscode.TextDocument, level?: CheckLevel): Promise<void> {
    if (this.scanScheduled || this.contextPending || this.beetConfig(document.uri)) { return this.checkWorkspace(level); }
    if (!supported(document.uri)) { void vscode.window.showInformationMessage(ui('ui.supported')); return Promise.resolve(); }
    return this.enqueue(async () => this.update(document.uri, level));
  }
  private scheduleScan(): void {
    this.contextPending = true;
    this.scanCancellation?.abort();
    if (this.scanScheduled || this.disposed) { return; }
    this.scanScheduled = true;
    const timer = setTimeout(() => { this.timers.delete('__scan'); this.scanScheduled = false; void this.checkWorkspace(); }, 250);
    this.timers.set('__scan', timer);
  }
  private scheduleUri(uri: vscode.Uri): void {
    if (this.disposed) { return; }
    if (basename(uri.toString()) === 'frank.project.json') { this.invalidateEditing(); this.contextPending = true; this.scheduleScan(); return; }
    if (basename(uri.toString()) === 'frank.txt' || this.scanPolicy.configs.has(uri.toString())) { this.scheduleScan(); return; }
    if (this.beetConfig(uri)) { this.scheduleScan(); return; }
    void this.syncEditingFile(uri).catch(error => this.showError(error));
    const key = uri.toString();
    clearTimeout(this.timers.get(key));
    const delay = vscode.workspace.getConfiguration('frankenstein', uri).get<number>('debounceMs', 250);
    this.timers.set(key, setTimeout(() => {
      this.timers.delete(key);
      if (['frank.txt', 'pack.mcmeta'].includes(basename(key)) && !this.files.has(key)) { this.scheduleScan(); }
      else { void this.enqueue(async () => this.update(uri)); }
    }, delay));
  }
  private async syncEditingFile(uri: vscode.Uri): Promise<void> {
    const revision = this.sourceRevision;
    await this.prepareEditing();
    if (this.disposed || revision !== this.sourceRevision || this.scanPolicy.excludes(uri.toString())) { return; }
    let file: FileInput;
    try { file = this.withSyntax(await this.read(uri)); }
    catch (error) { if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') { return; } throw error; }
    if (revision === this.sourceRevision && !this.disposed) { await this.editing.update([file], this.editingSettings); }
  }
  private async scan(level?: CheckLevel): Promise<boolean> {
    const cancellation = new AbortController(); this.scanCancellation = cancellation;
    try { return await this.scanSnapshot(cancellation.signal, level); }
    catch (error) { if (cancellation.signal.aborted) { return false; } throw error; }
    finally { if (this.scanCancellation === cancellation) { this.scanCancellation = undefined; } }
  }
  private async scanSnapshot(signal: AbortSignal, level?: CheckLevel): Promise<boolean> {
    const revision = this.sourceRevision;
    const config = vscode.workspace.getConfiguration('frankenstein');
    const max = config.get<number>('maxFiles', 20000);
    const exclude = config.get<string>('exclude');
    const folders = vscode.workspace.workspaceFolders ?? [];
    await this.prepareEditing(); signal.throwIfAborted();
    this.settings = this.editingSettings;
    const enumerator = this.projectEnumerator();
    const host = {
      enumerate: enumerator.enumerate.bind(enumerator),
      read: uri => this.read(vscode.Uri.parse(uri)),
      overlays: () => vscode.workspace.textDocuments.map(doc => this.fromDocument(doc)),
      settings: (root, target) => this.readSettingsFor(root, target),
    } satisfies import('../project/loader.js').ProjectHost;
    const roots = folders.map(f => f.uri.toString());
    const policy = await loadScanPolicy(host, roots, exclude, max, signal);
    signal.throwIfAborted(); this.scanPolicy = policy;
    const beet = await this.readBeetOutputs(exclude, max, signal);
    const snapshot = await loadProject(host, roots, { generated: uri => this.generated(vscode.Uri.parse(uri), beet.directories),
      syntax: file => this.withSyntax(file, beet.boltRoots, beet.expressionRoots), gaps: [] }, { maxFiles: max, exclude, scanPolicy: policy, signal });
    if (revision !== this.sourceRevision) { this.contextPending = true; this.scheduleScan(); return false; }
    const next = snapshot.files;
    this.settings = snapshot.settings;
    const generated = await this.currentBuild(next);
    signal.throwIfAborted();
    if (revision !== this.sourceRevision) { this.scheduleScan(); return false; }
    this.watchDependencies();
    this.editingSettings = snapshot.settings;
    await this.editing.update([...next.values(), ...(generated?.sources.filter(source => !next.has(source.uri)) ?? [])], this.editingSettings, generated, true);
    signal.throwIfAborted();
    if (revision !== this.sourceRevision) { this.scheduleScan(); return false; }
    const response = await this.worker.analyze({ reset: true, files: [...next.values(), ...(generated?.sources.filter(source => !next.has(source.uri)) ?? [])], deleted: [], settings: this.settings, level, generated });
    if (this.disposed) { return false; }
    if (response.stale || revision !== this.sourceRevision) { this.contextPending = true; this.scheduleScan(); return false; }
    this.contextPending = false;
    this.beetOutputs = beet.directories;
    this.boltRoots = beet.boltRoots;
    this.expressionRoots = beet.expressionRoots ?? [];
    this.beetDependencies = new Set(beet.dependencies.map(filename => vscode.Uri.file(filename).toString()));
    this.files = next;
    this.diagnostics.clear(); this.reports.clear();
    this.publish(response.reports);
    this.output.appendLine(ui('ui.scanned', { '0': next.size, '1': response.parsedLines }));
    const warnings = beet.warnings.join('\n');
    if (warnings && warnings !== this.beetWarnings) {
      this.output.appendLine(warnings);
      if (!this.beetNoticeShown) {
        this.beetNoticeShown = true;
        void vscode.window.showWarningMessage(ui("ui.beetPartial"));
      }
    }
    this.beetWarnings = warnings;
    return true;
  }
  private watchDependencies(): void {
    const roots = new Set(Object.values(this.settings).flatMap(settings => settings.resources?.packs.map(pack => pack.root) ?? []));
    for (const [root, watcher] of this.dependencyWatchers) { if (!roots.has(root)) { watcher.dispose(); this.dependencyWatchers.delete(root); } }
    for (const root of roots) {
      if (this.dependencyWatchers.has(root) || vscode.workspace.getWorkspaceFolder(vscode.Uri.parse(root))) { continue; }
      const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.parse(root), '**/*'));
      const changed = () => { this.sourceRevision++; this.scheduleScan(); };
      this.dependencyWatchers.set(root, vscode.Disposable.from(watcher, watcher.onDidCreate(changed), watcher.onDidDelete(changed), watcher.onDidChange(changed)));
    }
  }
  private async update(uri: vscode.Uri, level?: CheckLevel): Promise<void> {
    if (this.contextPending) { this.scheduleScan(); return; }
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (this.scanPolicy.excludes(uri.toString())) { return; }
    if (folder && excludedUri(folder.uri.toString(), uri.toString(), vscode.workspace.getConfiguration('frankenstein', uri).get<string>('exclude'))) {
      this.output.appendLine(ui("ui.excluded", {"0": uri.fsPath})); return;
    }
    if (this.generated(uri)) {
      this.output.appendLine(ui("ui.generated", {"0": uri.fsPath}));
      return;
    }
    let file: FileInput;
    try { file = this.withSyntax(await this.read(uri)); }
    catch (error) {
      if (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound') { throw error; }
      // A delayed change/open event can outlive a rename or deletion.
      this.contextPending = true; this.scheduleScan(); return;
    }
    if (this.buildSnapshot) {
      const source = this.buildSnapshot.value.sources.find(source => source.uri === file.uri);
      if (source && file.text === source.text && JSON.stringify(file.nbt) === JSON.stringify(source.nbt)) {
        source.version = file.version; this.files.set(file.uri, file);
        await this.editing.update([file], this.editingSettings);
        await this.worker.update([file], this.settings); return;
      }
      this.discardBuild(); await this.scan(level); return;
    }
    const revision = this.sourceRevision;
    await this.editing.update([file], this.editingSettings);
    const response = await this.worker.analyze({ files: [file], deleted: [], settings: this.settings, level, targetUri: file.uri });
    if (this.disposed || response.stale || revision !== this.sourceRevision) { return; }
    this.files.set(file.uri, file);
    this.publish(response.reports);
    this.output.appendLine(ui('ui.incremental', { '0': basename(file.uri), '1': response.parsedLines }));
  }
  private publish(reports: FileReport[]): void {
    for (const report of reports) {
      const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === report.uri);
      if (document && document.uri.scheme !== 'frank-generated' && document.version !== report.version) { this.scheduleUri(document.uri); continue; }
      this.reports.set(report.uri, report);
      const severity = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning, information: vscode.DiagnosticSeverity.Information };
      const diagnostics = report.findings.map(finding => {
        const diagnostic = new vscode.Diagnostic(toRange(finding.range, document ?? new LineIndex(report.sourceText)), `${finding.code}: ${finding.message}`, severity[finding.severity]);
        diagnostic.code = finding.code; diagnostic.source = 'Frankenstein';
        diagnostic.relatedInformation = finding.related?.flatMap(related => {
          const source = reports.find(r => r.uri === related.uri)?.sourceText;
          return source === undefined ? [] : [new vscode.DiagnosticRelatedInformation(
            new vscode.Location(vscode.Uri.parse(related.uri), toRange(related.range, new LineIndex(source))), related.message)];
        });
        return diagnostic;
      });
      this.diagnostics.set(vscode.Uri.parse(report.uri), diagnostics);
    }
    this.lastError = '';
    this.changed.fire();
    this.updateStatus();
  }
  private async read(uri: vscode.Uri): Promise<FileInput> {
    if (uri.path.endsWith('.nbt')) { return binaryNbtFile(uri.toString(), await vscode.workspace.fs.readFile(uri)); }
    const open = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === uri.toString());
    if (open) { return this.fromDocument(open); }
    const bytes = await vscode.workspace.fs.readFile(uri);
    return { uri: uri.toString(), text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), version: -1 };
  }
  private discardBuild(): void {
    const snapshot = this.buildSnapshot; this.buildSnapshot = undefined;
    if (snapshot && !this.disposed) { void this.editing.update([...this.files.values()], this.editingSettings, undefined, true).catch(error => this.showError(error)); }
    for (const file of snapshot?.value.files ?? []) { this.reports.delete(file.uri); this.diagnostics.delete(vscode.Uri.parse(file.uri)); this.generatedChanged.fire(vscode.Uri.parse(file.uri)); }
  }
  private buildInputChanged(uri: vscode.Uri): boolean {
    const root = this.buildingRoot ?? (this.buildSnapshot?.value.projectRoot ? vscode.Uri.parse(this.buildSnapshot.value.projectRoot) : undefined);
    if (!root || uri.scheme !== 'file' || !containsPath(root.fsPath, uri.fsPath) || this.generated(uri)
      || this.scanPolicy.excludes(uri.toString()) || excludedUri(root.toString(), uri.toString(), vscode.workspace.getConfiguration('frankenstein', root).get<string>('exclude'))) { return false; }
    this.output.appendLine(ui('ui.buildInputChanged', { '0': uri.fsPath }));
    this.sourceRevision++; this.discardBuild(); this.contextPending = true; this.scheduleScan(); return true;
  }
  private async currentBuild(files: Map<string, FileInput>): Promise<GeneratedSnapshot | undefined> {
    const build = this.buildSnapshot; if (!build) { return undefined; }
    if (build.settings !== JSON.stringify(this.settings)) { this.discardBuild(); return undefined; }
    for (const source of build.value.sources) {
      let current: FileInput;
      try { current = files.get(source.uri) ?? await this.read(vscode.Uri.parse(source.uri)); }
      catch (error) { if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') { this.discardBuild(); return undefined; } throw error; }
      if (current.text !== source.text || JSON.stringify(current.nbt) !== JSON.stringify(source.nbt)) { this.discardBuild(); return undefined; }
      source.version = current.version;
    }
    return build.value;
  }
  private generated(uri: vscode.Uri, outputs = this.beetOutputs): boolean {
    return uri.scheme === 'file' && outputs.some(output => containsPath(output, uri.fsPath));
  }
  private relevant(uri: vscode.Uri): boolean {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    const exclude = vscode.workspace.getConfiguration('frankenstein', uri).get<string>('exclude');
    if (this.scanPolicy.configs.has(uri.toString())) { return true; }
    return uri.scheme === 'file' && !this.scanPolicy.excludes(uri.toString()) && !this.generated(uri) && !(folder && excludedUri(folder.uri.toString(), uri.toString(), exclude))
      && (supported(uri) || this.beetConfig(uri));
  }
  private beetConfig(uri: vscode.Uri): boolean {
    return uri.scheme === 'file' && (isBeetConfigPath(uri.fsPath) || this.beetDependencies.has(uri.toString()));
  }
  private withSyntax(file: FileInput, roots = this.boltRoots, expressions = this.expressionRoots): FileInput {
    const uri = vscode.Uri.parse(file.uri);
    const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === file.uri);
    const bolt = uri.path.endsWith('.bolt') || document?.languageId === 'bolt' || document?.languageId === 'frank-bolt'
      || (uri.path.endsWith('.mcfunction') && roots.some(root => containsPath(root, uri.fsPath)));
    return { ...file, syntax: bolt ? 'bolt' : undefined, dialectExtensions: expressions.some(root => containsPath(root, uri.fsPath)) ? ['bolt-expressions'] : undefined };
  }
  private async readBeetOutputs(exclude: string | undefined, max: number, signal?: AbortSignal) {
    const result = emptyBeetOutputs();
    if (!vscode.workspace.getConfiguration('frankenstein').get<boolean>('beetEnabled', true)) { return result; }
    const enumerator = this.projectEnumerator();
    const uris = (await Promise.all((vscode.workspace.workspaceFolders ?? []).map(folder => enumerator.enumerate(folder.uri.toString(), beetConfigGlob, exclude, max + 1,
      (uri, directory) => { signal?.throwIfAborted(); return this.scanPolicy.excludes(uri, directory); })))).flat().map(uri => vscode.Uri.parse(uri));
    if (uris.length > max) { throw new Error(ui("ui.beetLimit", {"0": max})); }
    const files = await this.readFiles(uris, signal);
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const configs = [...files.values()].filter(file => containsPath(folder.uri.fsPath, vscode.Uri.parse(file.uri).fsPath))
        .map(file => ({ path: vscode.Uri.parse(file.uri).fsPath, text: file.text }));
      if (!configs.length) { continue; }
      signal?.throwIfAborted();
      const overlays = vscode.workspace.textDocuments.filter(doc => doc.uri.scheme === 'file' && doc.isDirty && containsPath(folder.uri.fsPath, doc.uri.fsPath) && !this.scanPolicy.excludes(doc.uri.toString()))
        .map(doc => ({ path: doc.uri.fsPath, text: doc.getText() }));
      const resolved = await resolveStaticBeet([...configs, ...overlays], async filename => {
        signal?.throwIfAborted();
        try { return (await this.read(vscode.Uri.file(filename))).text; }
        catch (error) { if (error instanceof vscode.FileSystemError && error.code === 'FileNotFound') { return undefined; } throw error; }
      });
      result.directories.push(...resolved.directories); result.boltRoots.push(...resolved.boltRoots);
      (result.expressionRoots ??= []).push(...resolved.expressionRoots ?? []);
      result.dependencies.push(...resolved.dependencies); result.warnings.push(...resolved.warnings);
      result.detected ||= resolved.detected;
      if (resolved.version) { this.output.appendLine(ui("ui.beetVersion", {"0": resolved.version})); }
    }
    return result;
  }
  private async beetPython(folder: vscode.WorkspaceFolder): Promise<string> {
    const explicit = vscode.workspace.getConfiguration('frankenstein', folder.uri).get<string>('beetPythonPath');
    if (explicit) { return explicit.replaceAll('${workspaceFolder}', folder.uri.fsPath); }
    if (vscode.workspace.isTrusted && vscode.extensions.getExtension('ms-python.python')) {
      try {
        const python = await PythonExtension.api();
        const active = python.environments.getActiveEnvironmentPath(folder.uri);
        const environment = await python.environments.resolveEnvironment(active);
        if (environment?.executable.uri) { return environment.executable.uri.fsPath; }
      } catch (error) { this.output.appendLine(ui("ui.pythonEnvironment", {"0": String(error)})); }
    }
    const local = vscode.Uri.joinPath(folder.uri, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    try { if ((await vscode.workspace.fs.stat(local)).type & vscode.FileType.File) { return local.fsPath; } }
    catch (error) { if (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound') { throw error; } }
    return 'python';
  }
  private async readFiles(uris: vscode.Uri[], signal?: AbortSignal): Promise<Map<string, FileInput>> {
    const files = new Map<string, FileInput>();
    let cursor = 0;
    // 读取失败中止本次快照，保留上一份完整索引。不会把不可读文件当作不存在。
    await Promise.all(Array.from({ length: Math.min(8, uris.length) }, async () => {
      while (cursor < uris.length) {
        signal?.throwIfAborted();
        const file = await this.read(uris[cursor++]!);
        files.set(file.uri, file);
      }
    }));
    return files;
  }
  private projectEnumerator(): NodeProjectHost {
    return new NodeProjectHost((root, target) => this.readSettingsFor(root, target), [], filename => vscode.Uri.file(filename).toString());
  }
  private fromDocument(doc: vscode.TextDocument): FileInput { return { uri: doc.uri.toString(), text: doc.getText(), version: doc.version }; }
  private async readSettingsFor(root: string, target?: string): Promise<EditorSettings> {
      const config = vscode.workspace.getConfiguration('frankenstein', vscode.Uri.parse(root));
      const inspected = config.inspect<number>('checkLevel');
      const explicit = inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
      const level = explicit === 0 || explicit === 1 || explicit === 2 || explicit === 3 ? explicit : undefined;
      const loaded = await this.grammars.load(target ?? config.get<string>('minecraftVersion', '').trim());
      if (loaded.reasonData) { this.output.appendLine(`${root}: ${renderMessage(loaded.reasonData, editorLocale(vscode.Uri.parse(root)))}`); }
      return { level, enabled: config.get<boolean>('enabled', true), forceStyle: config.get<string>('style') === 'frankenstein',
        grammar: loaded.grammar, syntaxReason: loaded.reasonData ? renderMessage(loaded.reasonData, editorLocale(vscode.Uri.parse(root))) : loaded.reason, syntaxReasonData: loaded.reasonData, dataIdentity: loaded.dataIdentity, locale: editorLocale(vscode.Uri.parse(root)), localeOverride: config.get<string>('locale', 'auto') !== 'auto' };
  }
  updateStatus(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !supported(editor.document.uri)) { this.status.hide(); return; }
    if (this.generated(editor.document.uri)) {
      this.status.text = ui("ui.beetOutput");
      this.status.tooltip = ui("ui.beetOutputTooltip");
      this.status.show();
      return;
    }
    const uri = editor.document.uri.toString();
    const root = Object.keys(this.settings).filter(x => uri.startsWith(x + '/')).sort((a, b) => b.length - a.length)[0];
    const settings = root ? this.settings[root] : undefined;
    this.status.command = !settings?.grammar ? 'frankenstein.selectMinecraftVersion'
      : editor.document.uri.path.endsWith('.mcfunction') && editor.document.languageId !== 'frank-mcfunction'
        && this.withSyntax(this.fromDocument(editor.document)).syntax !== 'bolt' ? 'frankenstein.useMcfunctionMode' : 'frankenstein.showCapabilities';
    const configFile = [...this.files.values()].filter(x => basename(x.uri) === 'frank.txt' && uri.startsWith(directory(x.uri) + '/')).sort((a, b) => b.uri.length - a.uri.length)[0];
    const config = configFile ? resolveFrankConfig(this.files, configFile.uri, settings?.forceStyle).value
      : parseFrankConfig('', settings?.forceStyle).value;
    const level = settings?.level ?? config.level;
    const bolt = this.withSyntax(this.fromDocument(editor.document)).syntax === 'bolt';
    const incomplete = bolt || !settings?.grammar || !supportsEffects(settings.grammar.version)
      || !!this.reports.get(uri)?.coverage?.length
      || !!this.reports.get(uri)?.findings.some(finding => ['MC_UNCHECKED', 'UNCHECKED'].includes(finding.code));
    this.status.text = this.lastError ? ui("ui.failed") : `$(checklist) Frank ${level} · ${settings?.enabled === false ? ui("ui.disabled") : config.style ? 'Frankenstein' : ui("ui.general")}${incomplete ? ui("ui.partial") : ''}`;
    this.status.tooltip = this.lastError || (bolt ? ui("ui.bolt")
      : !settings?.grammar ? ui("ui.selectVersion") : editor.document.languageId !== 'frank-mcfunction' ? ui("ui.switchMode")
      : settings?.syntaxReason ?? (incomplete ? ui("ui.partialTooltip")
        : ui("ui.versionTooltip", {"0": settings?.grammar?.version ?? ''})));
    this.status.show();
  }
  private showError(error: unknown): void {
    if (this.disposed) { return; }
    const message = errorText(error, editorLocale());
    this.output.appendLine(error instanceof Error ? error.stack ?? message : message);
    if (!this.notifiedErrors.has(message)) { this.notifiedErrors.add(message); void vscode.window.showErrorMessage(ui("ui.checkFailed", {"0": message})); }
    this.lastError = message;
    this.updateStatus();
  }
  dispose(): void {
    if (this.disposed) { return; }
    this.disposed = true;
    this.abort.abort();
    this.scanCancellation?.abort();
    for (const timer of this.timers.values()) { clearTimeout(timer); }
    this.timers.clear();
    for (const disposable of this.disposables) { disposable.dispose(); }
    for (const watcher of this.dependencyWatchers.values()) { watcher.dispose(); }
    void this.worker.dispose().catch(() => { /* 退出时不再向已销毁的窗口发送提示。 */ });
    void this.editing.dispose().catch(() => { /* 编辑查询 Worker 与诊断 Worker 一同退出。 */ });
  }
}
