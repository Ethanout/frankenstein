import * as vscode from 'vscode';
import assert from 'node:assert/strict';

/** 在真实 Extension Host 中运行；所有写入均位于专用 .local/host-fixture 工作区。 */
export async function run(): Promise<void> {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  assert(root, '缺少测试工作区');
  const initialSettings = vscode.workspace.getConfiguration('frankenstein', root);
  await initialSettings.update('beetPythonPath', process.env.BEET_TEST_PYTHON ?? undefined, vscode.ConfigurationTarget.WorkspaceFolder);
  const uri = (path: string) => vscode.Uri.joinPath(root, path);
  const write = async (path: string, text: string): Promise<void> => {
    const target = uri(path);
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(target, '..'));
    await vscode.workspace.fs.writeFile(target, Buffer.from(text));
  };
  await write('frank.txt', 'style frankenstein\napi_form tag\n');
  await write('api.txt', 'version 1.0.0\ndemo:character/hurt\n');
  await write('pack.mcmeta', '{"pack":{"pack_format":48,"description":"Host test"}}');
  await write('data/demo/function/character/hurt.mcfunction', 'tag @s add WrongTag\ndata get storage demo:unknown character.damage\n');
  const extension = vscode.extensions.getExtension('frankenstein-tools.frankenstein-lint');
  assert(extension, '扩展未加载');
  const spyglass = vscode.extensions.getExtension('SPGoding.datapack-language-server');
  if (spyglass) { await spyglass.activate(); }
  if (process.env.FRANK_TEST_NO_SERVICES) {
    for (const id of ['SPGoding.datapack-language-server', 'ms-python.python', 'thenuclearnexus.mecha-language-server']) {
      assert(!vscode.extensions.getExtension(id), `独立运行测试意外发现外部插件 ${id}`);
    }
  }
  await extension.activate();
  const doc = await vscode.workspace.openTextDocument(uri('data/demo/function/character/hurt.mcfunction'));
  await vscode.window.showTextDocument(doc);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  await vscode.commands.executeCommand('frankenstein.checkFile');
  const own = () => vscode.languages.getDiagnostics(doc.uri).filter(x => x.source === 'Frankenstein');
  assert(own().some(x => x.code === 'D1'), '未发布接口文档诊断');
  assert(own().some(x => x.code === 'N3'), '未发布命名诊断');
  assert(own().some(x => x.code === 'S7'), '未发布角色诊断');
  const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', doc.uri, new vscode.Range(0, 0, 0, 1));
  const fix = actions?.find(action => action.title === '添加函数头文档模板');
  assert(fix?.edit, '缺少文档快速修复');
  assert(await vscode.workspace.applyEdit(fix.edit));
  await vscode.commands.executeCommand('frankenstein.checkFile');
  assert(!own().some(x => x.code === 'D1'), '快速修复后文档诊断未清除');

  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), '#> demo:character/hurt\n# @output\n#   return(bool)\n\nreturn 1\n');
  assert(await vscode.workspace.applyEdit(edit));
  await vscode.commands.executeCommand('frankenstein.checkFile');
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', doc.uri, new vscode.Position(2, 8));
  assert(hovers?.some(hover => hover.contents.length > 0 && hover.range?.start.character === 4 && hover.range?.end.character === 16), '缺少 frank 表达式范围对应的悬浮提示');
  assert.equal(own().length, 0, '有效文档出现额外诊断');
  const commands = await vscode.commands.getCommands(true);
  for (const command of ['checkFile', 'checkWorkspace', 'setCheckLevel', 'generateFunctionDoc']) { assert(commands.includes(`frankenstein.${command}`)); }
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  await settings.update('enabled', false, vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  assert.equal(own().length, 0, '停用后仍有诊断');
  await settings.update('enabled', true, vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  await testMissingBeet(root, write);
  if (process.env.BEET_TEST_PYTHON) { await testBeet(root, write); }
  console.log('HOST TEST PASS: 独立诊断、Code Action、内存文档增量、Hover、配置刷新、四个命令及可选 Beet 适配。');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
}

async function testMissingBeet(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  const config = vscode.Uri.joinPath(root, 'optional-case/beet.json');
  const source = vscode.Uri.joinPath(root, 'optional-case/data/demo/function/check/test.mcfunction');
  await settings.update('beetPythonPath', vscode.Uri.joinPath(root, 'missing-python.exe').fsPath, vscode.ConfigurationTarget.WorkspaceFolder);
  try {
    await write('optional-case/beet.json', '{"output":"build"}');
    await write('optional-case/data/demo/function/check/test.mcfunction', 'tag @s add WrongTag');
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    const own = () => vscode.languages.getDiagnostics(source).filter(item => item.source === 'Frankenstein');
    assert(own().some(item => item.code === 'N3'), '缺少可选 Beet 环境时 frank 核心诊断停止工作');
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    assert(own().some(item => item.code === 'N3'));
    await vscode.workspace.fs.delete(config);
    await vscode.workspace.fs.delete(source);
  } finally {
    await settings.update('beetPythonPath', process.env.BEET_TEST_PYTHON ?? undefined, vscode.ConfigurationTarget.WorkspaceFolder);
  }
}

async function testBeet(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const uri = (path: string) => vscode.Uri.joinPath(root, 'beet-case', path);
  const diagnostics = (target: vscode.Uri) => vscode.languages.getDiagnostics(target).filter(item => item.source === 'Frankenstein');
  const naming = (target: vscode.Uri) => diagnostics(target).some(item => item.code === 'N3');
  const waitFor = async (predicate: () => boolean, message: string): Promise<void> => {
    const deadline = Date.now() + 15000;
    while (!predicate() && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 50)); }
    assert(predicate(), message);
  };
  const fixture = uri('');
  try { await vscode.workspace.fs.delete(fixture, { recursive: true }); }
  catch (error) { if (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound') { throw error; } }
  const sourcePath = 'data/demo/function/check/test.mcfunction';
  await write(`beet-case/build/${sourcePath}`, 'tag @s add WrongTag');
  await write(`beet-case/dist/${sourcePath}`, 'tag @s add WrongTag');
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const build = uri(`build/${sourcePath}`);
  const dist = uri(`dist/${sourcePath}`);
  assert(naming(build) && naming(dist), '未配置 Beet 时不应按 build/dist 名称排除源码');

  // 超过扫描上限的输出文件，以及含 glob 元字符的目录，必须在文件搜索阶段排除。
  const generated = '[生成],{a}';
  for (let index = 0; index < 105; index++) {
    await write(`beet-case/${generated}/data/demo/function/out/f${index}.mcfunction`, 'tag @s add WrongTag');
  }
  const generatedFile = uri(`${generated}/data/demo/function/out/f0.mcfunction`);
  const witnessPath = 'build/data/demo/function/check/witness.mcfunction';
  await write(`beet-case/${witnessPath}`, 'tag @s add WrongTag');
  await write('beet-case/beet.yaml', `output: ${JSON.stringify(generated)}\n`);
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  await settings.update('maxFiles', 100, vscode.ConfigurationTarget.Workspace);
  try {
    const openGenerated = await vscode.workspace.openTextDocument(generatedFile);
    await vscode.window.showTextDocument(openGenerated);
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    await vscode.commands.executeCommand('frankenstein.checkFile');
    assert.equal(diagnostics(generatedFile).length, 0, '输出文件被打开或手动检查后重新加入索引');
    assert(naming(build) && naming(dist), '配置输出目录时误排除普通 build/dist 源码');
    assert(naming(uri(witnessPath)), '输出占用 maxFiles 或 glob 转义失败，导致扫描保留了旧索引');
    const generatedEdit = new vscode.WorkspaceEdit();
    generatedEdit.insert(generatedFile, new vscode.Position(0, 0), 'tag @s add AnotherWrongTag\n');
    assert(await vscode.workspace.applyEdit(generatedEdit));
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    assert.equal(diagnostics(generatedFile).length, 0, '未保存的输出文件被全量扫描重新加入索引');
  } finally { await settings.update('maxFiles', undefined, vscode.ConfigurationTarget.Workspace); }

  const config = await vscode.workspace.openTextDocument(uri('beet.yaml'));
  await vscode.window.showTextDocument(config);
  const edit = new vscode.WorkspaceEdit();
  edit.replace(config.uri, new vscode.Range(0, 0, config.lineCount, 0), 'output: dist\n');
  assert(await vscode.workspace.applyEdit(edit));
  await waitFor(() => naming(build) && !naming(dist) && naming(generatedFile), '未保存的 Beet 配置变更未自动刷新索引');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  await waitFor(() => naming(dist) && !naming(generatedFile), '撤销 Beet 配置后未恢复原输出过滤');
  await vscode.workspace.fs.delete(uri('beet.yaml'));
  await waitFor(() => naming(dist) && naming(generatedFile), '删除 Beet 配置后旧输出目录仍被排除');
  await vscode.workspace.fs.delete(fixture, { recursive: true });
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
}
