import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import type { CapabilityResult } from '../../src/model/editor.js';

const waitFor = async (condition: () => boolean): Promise<void> => {
  const deadline = Date.now() + 10000;
  while (!condition() && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 50)); }
  assert(condition(), 'VS Code did not finish applying the requested context');
};
const capabilitiesFor = async (target: string): Promise<CapabilityResult> => {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const state = await vscode.commands.executeCommand<CapabilityResult>('frankenstein.showCapabilities');
    if (state?.target === target) { return state; }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw Error('Capability context did not recover for ' + target);
};

export async function testProduct(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const commands = await vscode.commands.getCommands(true);
  for (const name of ['showCapabilities', 'selectBeetEnvironment', 'openUsageGuide', 'previewFix']) { assert(commands.includes('frankenstein.' + name)); }
  const path = 'data/demo/function/product/hints.mcfunction';
  await write(path, 'give @s ');
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, path));
  await vscode.window.showTextDocument(document); await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const signatures = () => vscode.commands.executeCommand<vscode.SignatureHelp>('vscode.executeSignatureHelpProvider', document.uri, document.positionAt(document.getText().length));
  const help = await signatures();
  assert(help?.signatures.some(signature => signature.label === 'give <targets> <item>'), JSON.stringify(help));
  const current = await vscode.commands.executeCommand<CapabilityResult>('frankenstein.showCapabilities');
  assert.equal(current?.target, '1.21.4'); assert.equal(current?.state, 'checked');
  assert(current.stages.some(stage => stage.stage === 'syntax' && stage.gaps.some(gap => gap.code === 'PARSE_ERROR' && gap.next)));
  const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', document.uri, new vscode.Range(0, 0, 0, 1));
  const preview = actions?.find(action => action.command?.command === 'frankenstein.previewFix'); assert(preview?.command);
  const before = document.getText(); const version = document.version;
  assert.equal(await vscode.commands.executeCommand(preview.command.command, ...preview.command.arguments ?? []), true);
  assert.equal(document.getText(), before); assert.equal(document.version, version); assert.equal(document.isDirty, false);
  const snapshots = vscode.workspace.textDocuments.filter(document => document.uri.scheme === 'frank-fix-preview');
  assert(snapshots.some(document => document.getText() === before)); assert(snapshots.some(document => document.getText().startsWith('#> demo:product/hints')));
  await vscode.window.showTextDocument(document);
  const originalAction = actions?.find(action => action.edit); assert(originalAction?.edit);
  assert(await vscode.workspace.applyEdit(originalAction.edit)); assert(document.getText().startsWith('#> demo:product/hints'));
  await vscode.commands.executeCommand('undo'); assert.equal(document.getText(), before);
  await vscode.commands.executeCommand('redo'); assert(document.getText().startsWith('#> demo:product/hints'));
  await vscode.commands.executeCommand('frankenstein.checkFile');
  assert.equal(await vscode.commands.executeCommand(preview.command.command, ...preview.command.arguments ?? []), false, 'Stale preview was accepted');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  await testThemes(root, write);
  await testMultipleRoots(root, write);
  console.log('M7 HOST PASS: signatures, capability reasons, read-only fix previews, stale fix rejection, four themes, user overrides, semantic toggle, multiple roots and version isolation.');
}

async function testThemes(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const path = 'data/demo/function/product/header.mcfunction';
  const text = '#> demo:product/header\r\n# 中文😀 prose stays a comment\r\n# @custom User extension\r\n# @usage\r\n# give @s \r\n\r\nsay test';
  await write(path, text); const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, path));
  await vscode.window.showTextDocument(document); await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const workbench = vscode.workspace.getConfiguration('workbench', root); const editor = vscode.workspace.getConfiguration('editor', root);
  const previousTheme = workbench.inspect('colorTheme')?.workspaceValue;
  const previousSemantic = editor.inspect('semanticHighlighting.enabled')?.workspaceFolderValue;
  const previousTokens = editor.inspect('tokenColorCustomizations')?.workspaceValue;
  const previousSemanticTokens = editor.inspect('semanticTokenColorCustomizations')?.workspaceValue;
  try {
    for (const [name, kind] of [['Default Dark Modern', vscode.ColorThemeKind.Dark], ['Default Light Modern', vscode.ColorThemeKind.Light],
      ['Default High Contrast', vscode.ColorThemeKind.HighContrast], ['Default High Contrast Light', vscode.ColorThemeKind.HighContrastLight]] as const) {
      await workbench.update('colorTheme', name, vscode.ConfigurationTarget.Workspace);
      await waitFor(() => vscode.window.activeColorTheme.kind === kind);
      const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', document.uri);
      assert(tokens?.data.length, name);
      assert.equal(document.getText(), text);
      const help = await vscode.commands.executeCommand<vscode.SignatureHelp>('vscode.executeSignatureHelpProvider', document.uri, new vscode.Position(4, 10));
      assert(help?.signatures.some(signature => signature.label.includes('give <targets> <item>')), name);
    }
    const customized = { textMateRules: [{ scope: 'comment', settings: { foreground: '#AABBCC' } }] };
    const semanticCustomized = { rules: { docTag: '#CCAAFF' } };
    await editor.update('tokenColorCustomizations', customized, vscode.ConfigurationTarget.Workspace);
    await editor.update('semanticTokenColorCustomizations', semanticCustomized, vscode.ConfigurationTarget.Workspace);
    await editor.update('semanticHighlighting.enabled', false, vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.commands.executeCommand('frankenstein.checkFile');
    const updated = vscode.workspace.getConfiguration('editor', root);
    assert.deepEqual(updated.get('tokenColorCustomizations'), customized); assert.deepEqual(updated.get('semanticTokenColorCustomizations'), semanticCustomized);
    const completion = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', document.uri, new vscode.Position(4, 10));
    assert(completion?.items.some(item => item.label === 'minecraft:stone'));
    const settings = vscode.workspace.getConfiguration('frankenstein', root);
    await settings.update('minecraftVersion', '', vscode.ConfigurationTarget.WorkspaceFolder); await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    const state = await vscode.commands.executeCommand<CapabilityResult>('frankenstein.showCapabilities'); assert.equal(state?.target, undefined);
    assert(state?.stages.flatMap(stage => stage.gaps).some(gap => gap.code === 'NO_VERSION' && gap.next));
    assert.equal(document.getText(), text);
  } finally {
    await workbench.update('colorTheme', previousTheme, vscode.ConfigurationTarget.Workspace);
    await editor.update('tokenColorCustomizations', previousTokens, vscode.ConfigurationTarget.Workspace);
    await editor.update('semanticTokenColorCustomizations', previousSemanticTokens, vscode.ConfigurationTarget.Workspace);
    await editor.update('semanticHighlighting.enabled', previousSemantic, vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.workspace.getConfiguration('frankenstein', root).update('minecraftVersion', '1.21.4', vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  }
}

async function testMultipleRoots(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const second = vscode.Uri.joinPath(root, '..', root.path.split('/').at(-1) + '-second');
  await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(second, '.vscode'));
  await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(second, '.vscode/settings.json'), Buffer.from('{"frankenstein.minecraftVersion":"26.3","frankenstein.locale":"zh-cn"}'));
  await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(second, 'test.mcfunction'), Buffer.from('give @s '));
  await write('data/demo/function/product/root.mcfunction', 'give @s ');
  assert(vscode.workspace.updateWorkspaceFolders(vscode.workspace.workspaceFolders!.length, 0, { uri: second, name: 'M7 second root' }));
  await waitFor(() => !!vscode.workspace.workspaceFolders?.some(folder => folder.uri.toString() === second.toString()));
  try {
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    for (const [uri, target] of [[vscode.Uri.joinPath(root, 'data/demo/function/product/root.mcfunction'), '1.21.4'], [vscode.Uri.joinPath(second, 'test.mcfunction'), '26.3']] as const) {
      const document = await vscode.workspace.openTextDocument(uri); await vscode.window.showTextDocument(document);
      const state = await capabilitiesFor(target); assert.equal(state.target, target);
      const help = await vscode.commands.executeCommand<vscode.SignatureHelp>('vscode.executeSignatureHelpProvider', document.uri, new vscode.Position(0, 8));
      assert(help?.signatures.every(signature => typeof signature.documentation === 'string' && signature.documentation.includes(target)));
    }
  } finally {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const index = vscode.workspace.workspaceFolders?.findIndex(folder => folder.uri.toString() === second.toString()) ?? -1;
    if (index >= 0) {
      assert(vscode.workspace.updateWorkspaceFolders(index, 1));
      await waitFor(() => !vscode.workspace.workspaceFolders?.some(folder => folder.uri.toString() === second.toString()));
    }
    await vscode.workspace.fs.delete(second, { recursive: true });
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  }
}
