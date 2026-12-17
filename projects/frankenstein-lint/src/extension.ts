import { ui } from './editor/localize.js';
import * as vscode from 'vscode';
import { Controller } from './editor/controller.js';
import { CodeActions, docEdit, HoverProvider } from './editor/providers.js';
import type { CheckLevel } from './core/model.js';
import { commandCheckLevel } from './core/checkOptions.js';
import { CommandCompletionProvider, CommandSemanticProvider, CommandHoverProvider, CommandSignatureProvider, semanticLegend } from './editor/commandProviders.js';
import targets from '../data/version-data/targets.json' with { type: 'json' };
import { ResourceDefinitionProvider, ResourceReferenceProvider, ResourceRenameProvider } from './editor/resourceProviders.js';
import { PythonCommandDecorations } from './editor/pythonCommands.js';
import { FixPreview } from './editor/fixPreview.js';

let controller: Controller | undefined;
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const service = new Controller(context);
  controller = service;
  context.subscriptions.push(service);
  const selector: vscode.DocumentSelector = [
    { scheme: 'file', pattern: '**/*.mcfunction' }, { scheme: 'file', language: 'markdown' },
    { scheme: 'file', pattern: '**/*.bolt' },
    { scheme: 'file', language: 'python' },
    { scheme: 'frank-generated', pattern: '**/*' },
    { scheme: 'file', pattern: '**/data/**/*.json' },
    { scheme: 'file', pattern: '**/pack.mcmeta' },
    { scheme: 'file', language: 'frank' }, { scheme: 'file', pattern: '**/frank.txt' },
  ];
  // VS Code API 的正确名称是 createDiagnosticCollection，诊断由 Controller 持有。
  const commands: vscode.DocumentSelector = [{ scheme: 'file', language: 'frank-mcfunction' }, { scheme: 'file', language: 'mcfunction' }, { scheme: 'file', language: 'frank' }, { scheme: 'file', language: 'frank-bolt' }, { scheme: 'file', language: 'bolt' }, { scheme: 'frank-generated', pattern: '**/*.mcfunction' }];
  const python: vscode.DocumentSelector = [{ scheme: 'file', language: 'python' }];
  const data: vscode.DocumentSelector = [{ scheme: 'file', pattern: '**/data/**/*.json' }, { scheme: 'file', pattern: '**/pack.mcmeta' }];
  const semantics = new CommandSemanticProvider(service);
  const previews = new FixPreview(service);
  context.subscriptions.push(
    previews,
    vscode.commands.registerCommand('frankenstein.openUsageGuide', () => vscode.commands.executeCommand('markdown.showPreview', vscode.Uri.file(context.asAbsolutePath('docs/m7-usage.md')))),
    vscode.commands.registerCommand('frankenstein.showCapabilities', () => service.showCapabilities()),
    vscode.commands.registerCommand('frankenstein.selectBeetEnvironment', () => service.selectBeetEnvironment()),
    vscode.commands.registerCommand('frankenstein.previewFix', (uri: string, version: number, index: number) => previews.show(uri, version, index)),
    new PythonCommandDecorations(service),
    service.onDidChangeEditorContext(() => semantics.refresh()),
    vscode.commands.registerCommand('frankenstein.proveFunction', () => service.proveFunction()),
    vscode.commands.registerCommand('frankenstein.viewGeneratedResource', () => service.viewGeneratedResource()),
    vscode.commands.registerCommand('frankenstein.useBoltMode', async () => {
      const document = vscode.window.activeTextEditor?.document;
      if (document && /\.(?:bolt|mcfunction)$/.test(document.uri.path)) { await vscode.languages.setTextDocumentLanguage(document, 'frank-bolt'); }
    }),
    vscode.commands.registerCommand('frankenstein.buildProject', async () => {
      try { await service.buildProject(); return { ok: true }; } catch (error) {
        const detail = String(error); service.output.appendLine(detail); void vscode.window.showErrorMessage(detail);
        return { ok: false, error: detail };
      }
    }),
    vscode.commands.registerCommand('frankenstein.useMcfunctionMode', async () => {
      const document = vscode.window.activeTextEditor?.document;
      if (document?.uri.path.endsWith('.mcfunction')) { await vscode.languages.setTextDocumentLanguage(document, 'frank-mcfunction'); }
    }),
    vscode.commands.registerCommand('frankenstein.selectMinecraftVersion', async () => {
      const version = await vscode.window.showQuickPick(targets, { title: ui("ui.versionTitle") });
      if (!version) { return; }
      const uri = vscode.window.activeTextEditor?.document.uri;
      const folder = uri ? vscode.workspace.getWorkspaceFolder(uri) : undefined;
      const target = folder ? vscode.ConfigurationTarget.WorkspaceFolder
        : vscode.workspace.workspaceFolders?.length ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
      await vscode.workspace.getConfiguration('frankenstein', uri).update('minecraftVersion', version, target);
    }),
    semantics,
    vscode.languages.registerDefinitionProvider(selector, new ResourceDefinitionProvider(service)),
    vscode.languages.registerReferenceProvider(selector, new ResourceReferenceProvider(service)),
    vscode.languages.registerRenameProvider(selector, new ResourceRenameProvider(service)),
    vscode.languages.registerCompletionItemProvider(data, new CommandCompletionProvider(service), '"', ':', ','),
    vscode.languages.registerHoverProvider(data, new CommandHoverProvider(service)),
    vscode.languages.registerCompletionItemProvider(commands, new CommandCompletionProvider(service), ' ', ':', '[', '=', ',', '.'),
    vscode.languages.registerCompletionItemProvider(python, new CommandCompletionProvider(service), ' ', ':', '[', '=', ',', '.'),
    vscode.languages.registerSignatureHelpProvider(commands, new CommandSignatureProvider(service), ' ', ',', '('),
    vscode.languages.registerSignatureHelpProvider(python, new CommandSignatureProvider(service), ' ', ','),
    vscode.languages.registerHoverProvider(python, new CommandHoverProvider(service)),
    vscode.languages.registerDocumentSemanticTokensProvider(commands, semantics, semanticLegend),
    vscode.languages.registerHoverProvider(commands, new CommandHoverProvider(service)),
    vscode.languages.registerHoverProvider(selector, new HoverProvider(service)),
    vscode.languages.registerCodeActionsProvider(selector, new CodeActions(service), CodeActions.metadata),
    vscode.commands.registerCommand('frankenstein.checkFile', async (options?: unknown) => {
      try {
        const level = commandCheckLevel(options);
        const editor = vscode.window.activeTextEditor;
        if (editor) { await service.checkFile(editor.document, level); }
        else { await vscode.window.showInformationMessage(ui("ui.openFile")); }
      } catch (error) { await vscode.window.showErrorMessage(String(error)); }
    }),
    vscode.commands.registerCommand('frankenstein.checkWorkspace', async (options?: unknown) => {
      try { await service.checkWorkspace(commandCheckLevel(options)); }
      catch (error) { await vscode.window.showErrorMessage(String(error)); }
    }),
    vscode.commands.registerCommand('frankenstein.setCheckLevel', async () => {
      try {
        const picked = await vscode.window.showQuickPick<{ label: string; description: string; level: CheckLevel }>([
          { label: ui("ui.level0"), description: ui("ui.level0Description"), level: 0 },
          { label: ui("ui.level1"), description: ui("ui.level1Description"), level: 1 },
          { label: ui("ui.level2"), description: ui("ui.level2Description"), level: 2 },
          { label: ui("ui.level3"), description: ui("ui.level3Description"), level: 3 },
        ], { title: ui("ui.level") });
        if (!picked) { return; }
        const uri = vscode.window.activeTextEditor?.document.uri;
        const folder = uri ? vscode.workspace.getWorkspaceFolder(uri) : undefined;
        const target = folder ? vscode.ConfigurationTarget.WorkspaceFolder
          : vscode.workspace.workspaceFolders?.length ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
        await vscode.workspace.getConfiguration('frankenstein', uri).update('checkLevel', picked.level, target);
      } catch (error) { await vscode.window.showErrorMessage(ui("ui.levelFailed", {"0": error instanceof Error ? error.message : String(error)})); }
    }),
    vscode.commands.registerCommand('frankenstein.generateFunctionDoc', async () => {
      try {
        const doc = vscode.window.activeTextEditor?.document;
        if (!doc || !/\.(?:mcfunction|bolt)$/.test(doc.uri.path)) { await vscode.window.showInformationMessage(ui("ui.openFunction")); return; }
        const edit = docEdit(doc);
        if (!edit) { await vscode.window.showInformationMessage(ui("ui.hasHeader")); return; }
        if (!await vscode.workspace.applyEdit(edit)) { throw new Error(ui("ui.editRejected")); }
      } catch (error) { await vscode.window.showErrorMessage(ui("ui.headerFailed", {"0": error instanceof Error ? error.message : String(error)})); }
    }),
  );
  await service.checkWorkspace();
}
export function deactivate(): void { controller?.dispose(); controller = undefined; }
