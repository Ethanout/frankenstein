import * as vscode from 'vscode';
import { Controller } from './editor/controller.js';
import { CodeActions, docEdit, HoverProvider } from './editor/providers.js';
import type { CheckLevel } from './core/model.js';

let controller: Controller | undefined;
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const service = new Controller(context);
  controller = service;
  context.subscriptions.push(service);
  const selector: vscode.DocumentSelector = [
    { scheme: 'file', pattern: '**/*.mcfunction' }, { scheme: 'file', language: 'markdown' },
    { scheme: 'file', pattern: '**/*.bolt' },
    { scheme: 'file', language: 'frank' }, { scheme: 'file', pattern: '**/{frank.txt,api.txt}' },
  ];
  // VS Code API 的正确名称是 createDiagnosticCollection，诊断由 Controller 持有。
  context.subscriptions.push(
    vscode.languages.registerHoverProvider(selector, new HoverProvider(service)),
    vscode.languages.registerCodeActionsProvider(selector, new CodeActions(service), CodeActions.metadata),
    vscode.commands.registerCommand('frankenstein.checkFile', async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) { await service.checkFile(editor.document); }
      else { await vscode.window.showInformationMessage('请先打开要检查的文件。'); }
    }),
    vscode.commands.registerCommand('frankenstein.checkWorkspace', () => service.checkWorkspace()),
    vscode.commands.registerCommand('frankenstein.setCheckLevel', async () => {
      try {
        const picked = await vscode.window.showQuickPick<{ label: string; description: string; level: CheckLevel }>([
          { label: '1 · 宽松', description: '从第 1 级报告的必须／不得规则', level: 1 },
          { label: '2 · 正常', description: '增加应该／不应规则的警告', level: 2 },
          { label: '3 · 严格', description: '增加更细致的文档检查', level: 3 },
        ], { title: 'Frankenstein 检查等级' });
        if (!picked) { return; }
        const uri = vscode.window.activeTextEditor?.document.uri;
        const folder = uri ? vscode.workspace.getWorkspaceFolder(uri) : undefined;
        const target = folder ? vscode.ConfigurationTarget.WorkspaceFolder
          : vscode.workspace.workspaceFolders?.length ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
        await vscode.workspace.getConfiguration('frankenstein', uri).update('checkLevel', picked.level, target);
      } catch (error) { await vscode.window.showErrorMessage(`无法更新检查等级：${error instanceof Error ? error.message : String(error)}`); }
    }),
    vscode.commands.registerCommand('frankenstein.generateFunctionDoc', async () => {
      try {
        const doc = vscode.window.activeTextEditor?.document;
        if (!doc || !doc.uri.path.endsWith('.mcfunction')) { await vscode.window.showInformationMessage('请先打开 .mcfunction 文件。'); return; }
        const edit = docEdit(doc);
        if (!edit) { await vscode.window.showInformationMessage('当前函数已有头文档。'); return; }
        if (!await vscode.workspace.applyEdit(edit)) { throw new Error('编辑器未应用文档模板。'); }
      } catch (error) { await vscode.window.showErrorMessage(`无法生成头文档：${error instanceof Error ? error.message : String(error)}`); }
    }),
  );
  await service.checkWorkspace();
}
export function deactivate(): void { controller?.dispose(); controller = undefined; }
