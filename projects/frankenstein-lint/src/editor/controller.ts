import * as vscode from 'vscode';
import type { EditorSettings, FileInput, FileReport } from '../core/model.js';
import { basename, directory } from '../core/model.js';
import { parseFrankConfig } from '../core/config.js';
import { toRange } from './providers.js';
import { WorkerClient } from './workerClient.js';
import { PythonExtension } from '@vscode/python-extension';
import { beetConfigGlob, beetExcludeGlob, containsPath, emptyBeetOutputs, isBeetConfigPath, resolveBeetOutputs } from '../upstream/beet.js';

const include = '**/{*.mcfunction,*.bolt,*.md,*.frank,frank.txt,api.txt,pack.mcmeta,tags/function/**/*.json,tags/functions/**/*.json}';
export function supported(uri: vscode.Uri): boolean {
  const path = uri.path;
  return uri.scheme === 'file' && (/\.(?:mcfunction|bolt|md|frank)$/.test(path) || /\/(?:frank\.txt|api\.txt|pack\.mcmeta)$/.test(path)
    || /\/data\/[^/]+\/tags\/(?:function|functions)\/.*\.json$/.test(path));
}

/** 文件读取使用有界并发；解析与全项目关系检查在 Worker 内进行。 */
export class Controller implements vscode.Disposable {
  readonly diagnostics = vscode.languages.createDiagnosticCollection('frankenstein');
  readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  readonly output = vscode.window.createOutputChannel('Frankenstein');
  private readonly worker: WorkerClient;
  private readonly reports = new Map<string, FileReport>();
  private files = new Map<string, FileInput>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];
  private tail: Promise<void> = Promise.resolve();
  private scanScheduled = false;
  private disposed = false;
  private lastError = '';
  private settings: Record<string, EditorSettings> = {};
  private beetOutputs: string[] = [];
  private beetWarnings = '';
  private beetNoticeShown = false;
  private boltRoots: string[] = [];
  private beetDependencies = new Set<string>();
  private readonly beetBridge: string;
  private readonly abort = new AbortController();
  private readonly notifiedErrors = new Set<string>();

  constructor(context: vscode.ExtensionContext) {
    this.worker = new WorkerClient(context.asAbsolutePath('dist/worker.cjs'));
    this.beetBridge = context.asAbsolutePath('dist/beet-config.py');
    this.status.command = 'frankenstein.setCheckLevel';
    this.status.name = 'Frankenstein 检查等级';
    this.disposables.push(this.diagnostics, this.status, this.output);
    const watcher = vscode.workspace.createFileSystemWatcher('**/*');
    this.disposables.push(watcher,
      watcher.onDidCreate(uri => { if (this.relevant(uri)) { this.scheduleScan(); } }),
      watcher.onDidDelete(uri => {
        // 目录删除也可能移除整包；检查已缓存路径，避免残留诊断。
        if (this.relevant(uri) || [...this.files.keys()].some(key => key.startsWith(uri.toString() + '/'))) { this.scheduleScan(); }
      }),
      watcher.onDidChange(uri => {
        if (!this.relevant(uri) || vscode.workspace.textDocuments.some(doc => doc.uri.toString() === uri.toString() && doc.isDirty)) { return; }
        this.scheduleUri(uri);
      }),
      vscode.workspace.onDidOpenTextDocument(doc => { if (this.relevant(doc.uri)) { this.scheduleUri(doc.uri); } }),
      vscode.workspace.onDidChangeTextDocument(event => { if (this.relevant(event.document.uri) && event.contentChanges.length) { this.scheduleUri(event.document.uri); } }),
      vscode.workspace.onDidCloseTextDocument(doc => {
        if (this.relevant(doc.uri)) { this.scheduleUri(doc.uri); }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.scheduleScan()),
      vscode.workspace.onDidGrantWorkspaceTrust(() => this.scheduleScan()),
      vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('frankenstein')) { this.scheduleScan(); } }),
      vscode.window.onDidChangeActiveTextEditor(() => this.updateStatus()),
    );
    this.updateStatus();
  }
  report(uri: string): FileReport | undefined { return this.reports.get(uri); }

  enqueue(task: () => Promise<void>): Promise<void> {
    this.tail = this.tail.then(async () => { if (!this.disposed) { await task(); } }).catch(error => this.showError(error));
    return this.tail;
  }
  checkWorkspace(): Promise<void> {
    return this.enqueue(async () => {
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Frankenstein: 检查工作区' }, () => this.scan());
    });
  }
  checkFile(document: vscode.TextDocument): Promise<void> {
    if (this.beetConfig(document.uri)) { return this.checkWorkspace(); }
    if (!supported(document.uri)) { void vscode.window.showInformationMessage('请选择 .mcfunction、.bolt、Markdown、.frank、frank.txt 或 api.txt 文件。'); return Promise.resolve(); }
    return this.enqueue(async () => this.update(document.uri));
  }
  private scheduleScan(): void {
    if (this.scanScheduled || this.disposed) { return; }
    this.scanScheduled = true;
    const timer = setTimeout(() => { this.timers.delete('__scan'); this.scanScheduled = false; void this.checkWorkspace(); }, 250);
    this.timers.set('__scan', timer);
  }
  private scheduleUri(uri: vscode.Uri): void {
    if (this.disposed) { return; }
    if (this.beetConfig(uri)) { this.scheduleScan(); return; }
    const key = uri.toString();
    clearTimeout(this.timers.get(key));
    const delay = vscode.workspace.getConfiguration('frankenstein', uri).get<number>('debounceMs', 250);
    this.timers.set(key, setTimeout(() => {
      this.timers.delete(key);
      if (['frank.txt', 'api.txt', 'pack.mcmeta'].includes(basename(key)) && !this.files.has(key)) { this.scheduleScan(); }
      else { void this.enqueue(async () => this.update(uri)); }
    }, delay));
  }
  private async scan(): Promise<void> {
    const config = vscode.workspace.getConfiguration('frankenstein');
    const max = config.get<number>('maxFiles', 20000);
    const exclude = config.get<string>('exclude');
    const beet = await this.readBeetOutputs(exclude, max);
    const folders = vscode.workspace.workspaceFolders ?? [];
    const scans = await Promise.all(folders.map(folder => {
      if (this.generated(folder.uri, beet.directories)) { return []; }
      return vscode.workspace.findFiles(new vscode.RelativePattern(folder, include), beetExcludeGlob(folder.uri.fsPath, beet.directories, exclude), max + 1);
    }));
    const uris = [...new Map(scans.flat().filter(uri => !this.generated(uri, beet.directories)).map(uri => [uri.toString(), uri])).values()];
    if (uris.length > max || scans.some(files => files.length > max)) { throw new Error(`文件超过扫描上限 ${max}；请调整 frankenstein.exclude 或 maxFiles 后重新检查。未发布部分索引的结果。`); }
    const next = await this.readFiles(uris);
    // 扫描期间用户可能继续编辑：提交前用内存文档覆盖磁盘版本。
    for (const doc of vscode.workspace.textDocuments) {
      if (supported(doc.uri) && vscode.workspace.getWorkspaceFolder(doc.uri) && !this.generated(doc.uri, beet.directories)) { next.set(doc.uri.toString(), this.fromDocument(doc)); }
    }
    for (const [key, file] of next) { next.set(key, this.withSyntax(file, beet.boltRoots)); }
    this.settings = this.readSettings(next);
    const response = await this.worker.analyze({ reset: true, files: [...next.values()], deleted: [], settings: this.settings });
    if (this.disposed) { return; }
    this.beetOutputs = beet.directories;
    this.boltRoots = beet.boltRoots;
    this.beetDependencies = new Set(beet.dependencies.map(filename => vscode.Uri.file(filename).toString()));
    this.files = next;
    this.diagnostics.clear(); this.reports.clear();
    this.publish(response.reports);
    this.output.appendLine(`检查 ${next.size} 个文件；解析 ${response.parsedLines} 个命令行。`);
    const warnings = beet.warnings.join('\n');
    if (warnings && warnings !== this.beetWarnings) {
      this.output.appendLine(warnings);
      if (!this.beetNoticeShown) {
        this.beetNoticeShown = true;
        void vscode.window.showWarningMessage('可选 Beet 适配未完整启用；frank 检查继续运行。详情见“输出 → Frankenstein”。');
      }
    }
    this.beetWarnings = warnings;
  }
  private async update(uri: vscode.Uri): Promise<void> {
    if (this.generated(uri)) {
      this.output.appendLine(`跳过 Beet 输出文件：${uri.fsPath}`);
      return;
    }
    const file = this.withSyntax(await this.read(uri));
    const response = await this.worker.analyze({ files: [file], deleted: [], settings: this.settings });
    if (this.disposed) { return; }
    this.files.set(file.uri, file);
    this.publish(response.reports);
    this.output.appendLine(`增量检查 ${basename(file.uri)}；解析 ${response.parsedLines} 个新命令行。`);
  }
  private publish(reports: FileReport[]): void {
    for (const report of reports) {
      const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === report.uri);
      if (document && document.version !== report.version) { this.scheduleUri(document.uri); continue; }
      this.reports.set(report.uri, report);
      const severity = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning, information: vscode.DiagnosticSeverity.Information };
      const diagnostics = report.findings.map(finding => {
        const diagnostic = new vscode.Diagnostic(toRange(finding, document), `${finding.code}: ${finding.message}`, severity[finding.severity]);
        diagnostic.code = finding.code; diagnostic.source = 'Frankenstein';
        return diagnostic;
      });
      this.diagnostics.set(vscode.Uri.parse(report.uri), diagnostics);
    }
    this.lastError = '';
    this.updateStatus();
  }
  private async read(uri: vscode.Uri): Promise<FileInput> {
    const open = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === uri.toString());
    if (open) { return this.fromDocument(open); }
    const bytes = await vscode.workspace.fs.readFile(uri);
    return { uri: uri.toString(), text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), version: -1 };
  }
  private generated(uri: vscode.Uri, outputs = this.beetOutputs): boolean {
    return uri.scheme === 'file' && outputs.some(output => containsPath(output, uri.fsPath));
  }
  private relevant(uri: vscode.Uri): boolean {
    return uri.scheme === 'file' && !this.generated(uri) && (supported(uri) || this.beetConfig(uri));
  }
  private beetConfig(uri: vscode.Uri): boolean {
    return uri.scheme === 'file' && (isBeetConfigPath(uri.fsPath) || this.beetDependencies.has(uri.toString()));
  }
  private withSyntax(file: FileInput, roots = this.boltRoots): FileInput {
    const uri = vscode.Uri.parse(file.uri);
    const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === file.uri);
    const bolt = uri.path.endsWith('.bolt') || document?.languageId === 'bolt'
      || (uri.path.endsWith('.mcfunction') && roots.some(root => containsPath(root, uri.fsPath)));
    return { ...file, syntax: bolt ? 'bolt' : undefined };
  }
  private async readBeetOutputs(exclude: string | undefined, max: number) {
    const result = emptyBeetOutputs();
    if (!vscode.workspace.getConfiguration('frankenstein').get<boolean>('beetEnabled', true)) { return result; }
    const uris = await vscode.workspace.findFiles(beetConfigGlob, exclude, max + 1);
    if (uris.length > max) { throw new Error(`Beet 配置数量超过扫描上限 ${max}；请调整 frankenstein.exclude 或 maxFiles。`); }
    const files = await this.readFiles(uris);
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const configs = [...files.values()].filter(file => containsPath(folder.uri.fsPath, vscode.Uri.parse(file.uri).fsPath))
        .map(file => ({ path: vscode.Uri.parse(file.uri).fsPath, text: file.text }));
      if (!configs.length) { continue; }
      const overlays = vscode.workspace.textDocuments.filter(doc => doc.uri.scheme === 'file' && doc.isDirty && containsPath(folder.uri.fsPath, doc.uri.fsPath))
        .map(doc => ({ path: doc.uri.fsPath, text: doc.getText() }));
      const resolved = await resolveBeetOutputs(configs, {
        python: await this.beetPython(folder), bridge: this.beetBridge, cwd: folder.uri.fsPath,
        trusted: vscode.workspace.isTrusted, signal: this.abort.signal,
      }, overlays);
      result.directories.push(...resolved.directories); result.boltRoots.push(...resolved.boltRoots);
      result.dependencies.push(...resolved.dependencies); result.warnings.push(...resolved.warnings);
      result.detected ||= resolved.detected;
      if (resolved.version) { this.output.appendLine(`使用项目环境的 Beet ${resolved.version} 读取配置。`); }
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
      } catch (error) { this.output.appendLine(`无法读取 Python 扩展环境，将尝试 .venv 或 PATH：${String(error)}`); }
    }
    const local = vscode.Uri.joinPath(folder.uri, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    try { if ((await vscode.workspace.fs.stat(local)).type & vscode.FileType.File) { return local.fsPath; } }
    catch (error) { if (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound') { throw error; } }
    return 'python';
  }
  private async readFiles(uris: vscode.Uri[]): Promise<Map<string, FileInput>> {
    const files = new Map<string, FileInput>();
    let cursor = 0;
    // 读取失败中止本次快照，保留上一份完整索引。不会把不可读文件当作不存在。
    await Promise.all(Array.from({ length: Math.min(8, uris.length) }, async () => {
      while (cursor < uris.length) {
        const file = await this.read(uris[cursor++]!);
        files.set(file.uri, file);
      }
    }));
    return files;
  }
  private fromDocument(doc: vscode.TextDocument): FileInput { return { uri: doc.uri.toString(), text: doc.getText(), version: doc.version }; }
  private readSettings(files: Map<string, FileInput>): Record<string, EditorSettings> {
    const roots = new Set((vscode.workspace.workspaceFolders ?? []).map(folder => folder.uri.toString()));
    for (const uri of files.keys()) { if (['frank.txt', 'api.txt', 'pack.mcmeta'].includes(basename(uri))) { roots.add(directory(uri)); } }
    return Object.fromEntries([...roots].map(root => {
      const config = vscode.workspace.getConfiguration('frankenstein', vscode.Uri.parse(root));
      const inspected = config.inspect<number>('checkLevel');
      const explicit = inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
      const level = explicit === 1 || explicit === 2 || explicit === 3 ? explicit : undefined;
      return [root, { level, enabled: config.get<boolean>('enabled', true), forceStyle: config.get<string>('style') === 'frankenstein' }];
    }));
  }
  updateStatus(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !supported(editor.document.uri)) { this.status.hide(); return; }
    if (this.generated(editor.document.uri)) {
      this.status.text = '$(exclude) Frank · Beet 输出';
      this.status.tooltip = '此文件位于 Beet 配置的输出目录，不参与 Frankenstein 索引。';
      this.status.show();
      return;
    }
    const uri = editor.document.uri.toString();
    const root = Object.keys(this.settings).filter(x => uri.startsWith(x + '/')).sort((a, b) => b.length - a.length)[0];
    const settings = root ? this.settings[root] : undefined;
    const configFile = [...this.files.values()].filter(x => basename(x.uri) === 'frank.txt' && uri.startsWith(directory(x.uri) + '/')).sort((a, b) => b.uri.length - a.uri.length)[0];
    const config = parseFrankConfig(configFile?.text ?? '', settings?.forceStyle);
    const level = settings?.level ?? config.value.level;
    this.status.text = this.lastError ? '$(warning) Frank: 检查失败' : `$(checklist) Frank ${level} · ${settings?.enabled === false ? '已停用' : config.value.style ? 'Frankenstein' : '通用规范'}`;
    this.status.tooltip = this.lastError || (this.withSyntax(this.fromDocument(editor.document)).syntax === 'bolt'
      ? 'Bolt 源码仅检查 frank 文档；混合语法及表达式补全由 Aegis 提供。'
      : '切换检查等级；frank.txt 和 API 变更会自动更新索引。命令语法由已安装的语言服务检查。');
    this.status.show();
  }
  private showError(error: unknown): void {
    if (this.disposed) { return; }
    const message = error instanceof Error ? error.message : String(error);
    this.output.appendLine(error instanceof Error ? error.stack ?? message : message);
    if (!this.notifiedErrors.has(message)) { this.notifiedErrors.add(message); void vscode.window.showErrorMessage(`Frankenstein 检查失败：${message}`); }
    this.lastError = message;
    this.updateStatus();
  }
  dispose(): void {
    if (this.disposed) { return; }
    this.disposed = true;
    this.abort.abort();
    for (const timer of this.timers.values()) { clearTimeout(timer); }
    this.timers.clear();
    for (const disposable of this.disposables) { disposable.dispose(); }
    void this.worker.dispose().catch(() => { /* 退出时不再向已销毁的窗口发送提示。 */ });
  }
}
