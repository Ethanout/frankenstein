import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { testProduct } from './product.js';

/** Windows watchers can briefly retain a directory handle after the editors close. */
const removeFixture = (uri: vscode.Uri) => rm(uri.fsPath, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });

/** 在真实 Extension Host 中运行；每次使用独立的 .local/host-fixture-* 工作区。 */
export async function run(): Promise<void> {
  const timeout = setTimeout(() => { console.error('HOST TEST TIMEOUT after 300 seconds'); process.exit(1); }, 300000);
  try { await runChecks(); } finally { clearTimeout(timeout); }
}

async function runChecks(): Promise<void> {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  assert(root, '缺少测试工作区');
  const initialSettings = vscode.workspace.getConfiguration('frankenstein', root);
  await initialSettings.update('locale', 'zh-cn', vscode.ConfigurationTarget.WorkspaceFolder);
  await initialSettings.update('minecraftVersion', '1.21.4', vscode.ConfigurationTarget.WorkspaceFolder);
  await initialSettings.update('beetPythonPath', process.env.BEET_TEST_PYTHON ?? undefined, vscode.ConfigurationTarget.WorkspaceFolder);
  const uri = (path: string) => vscode.Uri.joinPath(root, path);
  const write = async (path: string, text: string): Promise<void> => {
    const target = uri(path);
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(target, '..'));
    await vscode.workspace.fs.writeFile(target, Buffer.from(text));
  };
  await write('frank.txt', 'version 1.0.0\nimport frankenstein\nfunction demo:character/hurt\n');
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
  assert(!own().some(x => x.code === 'D1'), '人工核对条款 D1 不应自动报告');
  assert(own().some(x => x.code === 'N3'), `未发布命名诊断：${JSON.stringify(own().map(x => ({ code: x.code, message: x.message })))}`);
  assert(own().some(x => x.code === 'S7'), '未发布角色诊断');
  const chinese = own().find(item => item.code === 'N3')!;
  await initialSettings.update('locale', 'en', vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkFile');
  const english = own().find(item => item.code === 'N3')!;
  assert(english && english.message !== chinese.message, '切换语言未更新诊断');
  assert(english.range.isEqual(chinese.range)); assert.equal(english.severity, chinese.severity);
  await initialSettings.update('locale', 'zh-cn', vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkFile', { level: 0 });
  assert.equal(own().find(x => x.code === 'N3')?.severity, vscode.DiagnosticSeverity.Information, '单次命令未覆盖为 0 级');
  await vscode.commands.executeCommand('frankenstein.checkFile');
  assert.equal(own().find(x => x.code === 'N3')?.severity, vscode.DiagnosticSeverity.Error, '单次等级覆盖修改了持久设置');
  const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>('vscode.executeCodeActionProvider', doc.uri, new vscode.Range(0, 0, 0, 1));
  const fix = actions?.find(action => action.title === '添加函数头文档模板');
  assert(fix?.edit, '缺少文档快速修复');
  assert(await vscode.workspace.applyEdit(fix.edit));
  await vscode.commands.executeCommand('frankenstein.checkFile');
  assert(doc.getText().startsWith('#> demo:character/hurt'), '文档模板未插入');

  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), '#> demo:character/hurt\n# @output\n#   return(bool)\n\nreturn 1\n');
  assert(await vscode.workspace.applyEdit(edit));
  await vscode.commands.executeCommand('frankenstein.checkFile');
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', doc.uri, new vscode.Position(2, 8));
  assert(hovers?.some(hover => hover.contents.length > 0 && hover.range?.start.character === 4 && hover.range?.end.character === 16), '缺少 frank 表达式范围对应的悬浮提示');
  assert.equal(own().length, 0, '有效文档出现额外诊断');
  const commands = await vscode.commands.getCommands(true);
  for (const command of ['checkFile', 'checkWorkspace', 'setCheckLevel', 'generateFunctionDoc', 'useMcfunctionMode', 'selectMinecraftVersion']) { assert(commands.includes(`frankenstein.${command}`)); }
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  await settings.update('enabled', false, vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  assert.equal(own().length, 0, '停用后仍有诊断');
  await settings.update('enabled', true, vscode.ConfigurationTarget.WorkspaceFolder);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  await testOwnedEditing(root, write);
  await testResourceEditing(root, write);
  await testLifetimes(root, write);
  await testContracts(root, write);
  await testProduct(root, write);
  await testStaticDefault(root, write);
  await testDialectEditing(root, write);
  await testMissingBeet(root, write);
  if (process.env.BEET_TEST_PYTHON) { await testBeet(root, write); }
  if (process.env.BEET_TEST_PYTHON) { await testExplicitBuild(root, write); }
  await testIgnoredScanning(root, write);
  console.log('HOST TEST PASS: 自研补全、语义标记、Hover、续行、CRLF、中文/emoji、撤销重做、语言关联共存、无版本状态、诊断及编辑命令。');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
}

async function testIgnoredScanning(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  const configUri = vscode.Uri.joinPath(root, 'frank.txt');
  const original = await vscode.workspace.fs.readFile(configUri);
  try {
    for (let index = 0; index < 105; index++) { await write(`.scan-cache/data/demo/function/hidden/f${index}.mcfunction`, 'give @s minecraft:sto'); }
    await write('scan-case/data/demo/function/check/a.mcfunction', 'give @s minecraft:sto');
    const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'scan-case/data/demo/function/check/a.mcfunction'));
    await vscode.window.showTextDocument(document);
    await settings.update('maxFiles', 100, vscode.ConfigurationTarget.Workspace);
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    assert(vscode.languages.getDiagnostics(document.uri).some(item => item.source === 'Frankenstein' && item.code === 'MC_SYNTAX'), '忽略目录仍占用了扫描上限');
    const hidden = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, '.scan-cache/data/demo/function/hidden/f0.mcfunction'));
    await vscode.window.showTextDocument(hidden);
    await vscode.commands.executeCommand('frankenstein.checkFile');
    assert(!vscode.languages.getDiagnostics(hidden.uri).some(item => item.source === 'Frankenstein'), '打开隐藏文件后重新加入诊断');
    const config = await vscode.workspace.openTextDocument(configUri);
    const edit = new vscode.WorkspaceEdit(); edit.insert(configUri, config.positionAt(config.getText().length), '\nignore none\n');
    assert(await vscode.workspace.applyEdit(edit));
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    await vscode.window.showTextDocument(document);
    for (const version of ['26.3', '1.21.4']) {
      await settings.update('minecraftVersion', version, vscode.ConfigurationTarget.WorkspaceFolder);
      await vscode.commands.executeCommand('frankenstein.checkWorkspace');
      const completions = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', document.uri, document.positionAt(document.getText().length));
      assert(completions?.items.some(item => item.label === 'minecraft:stone'), '扫描失败后版本目录未加载，当前文件缺少补全');
      const hover = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', document.uri, new vscode.Position(0, 2));
      assert(hover?.some(item => item.contents.length), '扫描失败后当前文件缺少 Hover');
      const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', document.uri);
      assert(tokens?.data.length, '扫描失败后当前文件缺少语义高亮');
    }
    await vscode.window.showTextDocument(config); await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    await settings.update('maxFiles', 1000, vscode.ConfigurationTarget.Workspace);
    await write('frank.txt', new TextDecoder().decode(original) + '\nignore none\n');
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    assert(vscode.languages.getDiagnostics(hidden.uri).some(item => item.source === 'Frankenstein' && item.code === 'MC_SYNTAX'), 'ignore none 未恢复隐藏目录的检查：' + JSON.stringify(vscode.languages.getDiagnostics(hidden.uri)));
    console.log('SCAN HOST PASS: hidden directory pruning, explicit override, version switches and editing after scan failure.');
  } finally {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await vscode.workspace.fs.writeFile(configUri, original);
    await settings.update('maxFiles', undefined, vscode.ConfigurationTarget.Workspace);
    await settings.update('minecraftVersion', '1.21.4', vscode.ConfigurationTarget.WorkspaceFolder);
    await removeFixture(vscode.Uri.joinPath(root, '.scan-cache'));
    await removeFixture(vscode.Uri.joinPath(root, 'scan-case'));
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  }
}

async function testContracts(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const path = 'data/demo/function/contracts/inc.mcfunction';
  await write(path, '#> demo:contracts/inc\n# 说明😀保持注释色\n# @input\n# minecraft_int old = score(value demo)\n# @output\n# score(value demo) == old + 1\n# @usage\n# give @s minecraft:sto\n\nscoreboard players add value demo 1');
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, path)); await vscode.window.showTextDocument(document);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  await settings.update('proofTimeoutMs', 10000, vscode.ConfigurationTarget.WorkspaceFolder);
  const proof = await vscode.commands.executeCommand<{ status: string; obligations: { status: string }[] }>('frankenstein.proveFunction');
  assert.equal(proof?.status, 'proved', JSON.stringify(proof)); assert.equal(proof.obligations[0]?.status, 'proved');
  const completion = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', document.uri, new vscode.Position(7, '# give @s minecraft:sto'.length));
  assert(completion?.items.some(item => item.label === 'minecraft:stone'), 'M6: @usage completion missing');
  const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', document.uri);
  assert(tokens?.data.length, 'M6: header semantic tokens missing');
  const edit = new vscode.WorkspaceEdit(); edit.replace(document.uri, new vscode.Range(9, 0, 9, document.lineAt(9).text.length), 'scoreboard players add value demo 2');
  assert(await vscode.workspace.applyEdit(edit));
  const counterexample = await vscode.commands.executeCommand<{ status: string }>('frankenstein.proveFunction'); assert.equal(counterexample?.status, 'counterexample');
  await vscode.commands.executeCommand('undo');
  const restored = await vscode.commands.executeCommand<{ status: string }>('frankenstein.proveFunction'); assert.equal(restored?.status, 'proved');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  await vscode.workspace.fs.delete(document.uri);
  console.log('M6 HOST PASS: explicit proof, counterexample, undo, comment header semantics and usage completion.');
}

async function testLifetimes(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  await write('data/demo/function/flow/b.mcfunction', '');
  await write('data/demo/function/flow/a.mcfunction', 'scoreboard players set #a demo 1\nfunction demo:flow/b\nscoreboard players get #a demo');
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'data/demo/function/flow/a.mcfunction'));
  await vscode.window.showTextDocument(document); await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const own = () => vscode.languages.getDiagnostics(document.uri).filter(item => item.source === 'Frankenstein');
  const issue = own().find(item => item.code === 'V7');
  assert(issue && issue.severity === vscode.DiagnosticSeverity.Error && issue.range.start.line === 2, 'M5: 缺少调用后失效诊断');
  assert(issue.relatedInformation?.length, 'M5: 缺少调用路径证据');
  await vscode.commands.executeCommand('frankenstein.checkFile', { level: 0 });
  assert.equal(own().find(item => item.code === 'V7')?.severity, vscode.DiagnosticSeverity.Information);
  await vscode.commands.executeCommand('frankenstein.checkFile');
  assert.equal(own().find(item => item.code === 'V7')?.severity, vscode.DiagnosticSeverity.Error);
  const edit = new vscode.WorkspaceEdit(); edit.insert(document.uri, new vscode.Position(2, 0), 'scoreboard players set #a demo 2\n');
  assert(await vscode.workspace.applyEdit(edit)); await vscode.commands.executeCommand('frankenstein.checkFile');
  assert(!own().some(item => item.code === 'V7'), 'M5: 重新赋值后未清除旧诊断');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  console.log('M5 HOST PASS: V7 positions, related paths, level 0 override and incremental recovery.');
}

async function testDialectEditing(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  await write('dialect-case/example.bolt', 'def step(count):\n    for i in range(count):\n        give @s minecraft:sto\nstep(3)\n');
  await write('dialect-case/generator.py', 'from beet import Function\nf = Function("give @s minecraft:sto")\nordinary = "not a command"\n');
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  for (const [name, line, character] of [['example.bolt', 2, 29], ['generator.py', 1, 37]] as const) {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'dialect-case', name));
    await vscode.window.showTextDocument(document);
    const position = document.positionAt(document.getText().indexOf('minecraft:sto') + 'minecraft:sto'.length);
    const completion = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', document.uri, position);
    assert(completion?.items.some(item => item.label === 'minecraft:stone'), `${name}: missing command completion at ${line}:${character}`);
    const hover = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', document.uri, document.positionAt(document.getText().indexOf('give') + 1));
    assert(hover?.some(item => item.contents.length), `${name}: missing embedded Hover`);
    if (name.endsWith('.bolt')) {
      assert.equal(document.languageId, 'frank-bolt');
      const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', document.uri);
      assert(tokens?.data.length, 'Bolt semantic highlighting is empty');
      const definitions = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', document.uri, new vscode.Position(3, 1));
      assert(definitions?.some(location => location.range.start.line === 0), 'Bolt symbol navigation is missing');
    } else { assert.equal(document.languageId, 'python', 'Python language ownership changed'); }
  }
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  await removeFixture(vscode.Uri.joinPath(root, 'dialect-case'));
}

async function testExplicitBuild(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  assert(await vscode.workspace.saveAll(), '主动构建测试准备阶段无法保存测试文件');
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  await settings.update('allowProjectCode', true, vscode.ConfigurationTarget.WorkspaceFolder);
  await write('beet.json', JSON.stringify({ minecraft: '1.21.4', output: 'host-generated-out', require: ['bolt'], pipeline: ['host_generator', 'mecha'] }));
  await write('host_generator.py', 'from beet import Function\ndef beet_default(ctx):\n    ctx.data.functions["demo:from_build"] = Function("for i in range(2):\\n    say hello\\n")\n');
  await write('data/demo/function/host-caller.mcfunction', 'function demo:from_build');
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const build = await vscode.commands.executeCommand<{ ok: boolean; error?: string }>('frankenstein.buildProject');
  assert(build?.ok, build?.error ?? '主动构建没有返回结果');
  const caller = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'data/demo/function/host-caller.mcfunction'));
  const definitions = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', caller.uri, new vscode.Position(0, 15));
  const generated = definitions?.find(location => location.uri.scheme === 'frank-generated');
  assert(generated, '主动构建没有发布生成资源定义');
  const document = await vscode.workspace.openTextDocument(generated.uri);
  assert.equal(document.getText(), 'say hello\nsay hello\n');
  const origins = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', document.uri, new vscode.Position(0, 5));
  assert(origins?.some(location => location.uri.toString() === vscode.Uri.joinPath(root, 'host_generator.py').toString() && location.range.start.line === 2), '生成命令缺少到 Python 包装器的来源导航');
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const retained = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', caller.uri, new vscode.Position(0, 15));
  assert(retained?.some(location => location.uri.toString() === generated.uri.toString()), '未变化工程重扫丢失构建快照');
  const source = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'host_generator.py'));
  const edit = new vscode.WorkspaceEdit(); edit.insert(source.uri, new vscode.Position(0, 0), '# changed\n');
  assert(await vscode.workspace.applyEdit(edit));
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const expired = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', caller.uri, new vscode.Position(0, 15));
  assert(!expired?.some(location => location.uri.scheme === 'frank-generated'), '编辑源码后旧构建仍被使用');
  await vscode.window.showTextDocument(source); await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  await settings.update('allowProjectCode', false, vscode.ConfigurationTarget.WorkspaceFolder);
}

async function testResourceEditing(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const prefix = 'resource-case/'; const config = vscode.Uri.joinPath(root, prefix, 'frank.project.json');
  await write(prefix + 'frank.project.json', JSON.stringify({ formatVersion: 1, complete: true, target: '1.21.4', packs: [{ id: 'main', root: '.', priority: 0, dependencies: [] }] }));
  await write(prefix + 'data/demo/function/start.mcfunction', 'function demo:end');
  await write(prefix + 'data/demo/function/end.mcfunction', '');
  await write(prefix + 'data/demo/tags/function/all.json', '{"values":["demo:end"]}');
  const source = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, prefix, 'data/demo/function/start.mcfunction'));
  const tag = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, prefix, 'data/demo/tags/function/all.json'));
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  const at = new vscode.Position(0, 12);
  const definitions = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeDefinitionProvider', source.uri, at);
  assert(definitions?.some(location => location.uri.path.endsWith('/end.mcfunction')), '资源定义未定位');
  const references = await vscode.commands.executeCommand<vscode.Location[]>('vscode.executeReferenceProvider', source.uri, at);
  assert(references?.some(location => location.uri.toString() === tag.uri.toString()), '跨 JSON 引用未定位');
  const completions = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', tag.uri, new vscode.Position(0, 1));
  assert(completions?.items.some(item => item.label === 'replace'), 'JSON 字段补全未接入');
  const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', tag.uri, new vscode.Position(0, 3));
  assert(hovers?.some(hover => hover.contents.some(content => typeof content === 'object' && content.value?.includes('array'))), 'JSON 字段 Hover 未接入');
  const rename = await vscode.commands.executeCommand<vscode.WorkspaceEdit>('vscode.executeDocumentRenameProvider', source.uri, at, 'demo:renamed');
  assert(rename && rename.size >= 2, '资源重命名未返回编辑');
  assert(await vscode.workspace.applyEdit(rename), '资源重命名未应用');
  assert(source.getText().includes('demo:renamed')); assert(tag.getText().includes('demo:renamed'));
  await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, prefix, 'data/demo/function/renamed.mcfunction'));
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  await vscode.workspace.fs.delete(config);
}

async function testOwnedEditing(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const files = vscode.workspace.getConfiguration('files', root);
  const previousAssociations = files.inspect<Record<string, string>>('associations')?.workspaceValue;
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  try {
    await files.update('associations', { ...previousAssociations, '*.mcfunction': 'plaintext' }, vscode.ConfigurationTarget.Workspace);
    await write('data/demo/function/editor/test.mcfunction', '# 中文😀\r\nexecute run \\\r\n  say 你好😀\r\ngive @s minecraft:sto\r\nexecute as @e[ty\r\nsetblock ~ ~ ~ minecraft:oak_log[axis=');
    let document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, 'data/demo/function/editor/test.mcfunction'));
    await vscode.window.showTextDocument(document);
    assert.equal(document.languageId, 'plaintext', '覆盖了用户显式语言关联');
    await vscode.commands.executeCommand('frankenstein.useMcfunctionMode');
    const editor = vscode.window.activeTextEditor!;
    document = editor.document;
    assert.equal(editor.document.languageId, 'frank-mcfunction');
    assert.equal(vscode.workspace.getConfiguration('files', root).get<Record<string, string>>('associations')?.['*.mcfunction'], 'plaintext', '切换语言改写了工作区文件关联');
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    const text = editor.document.getText();
    const complete = async (offset: number) => (await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', document.uri, document.positionAt(offset)))?.items ?? [];
    const label = (item: vscode.CompletionItem) => typeof item.label === 'string' ? item.label : item.label.label;
    const keyword = await complete(text.indexOf('say ') + 2);
    assert(keyword.some(item => label(item) === 'say'), '续行中的命令关键字没有补全');
    const item = (await complete(text.indexOf('minecraft:sto') + 'minecraft:sto'.length)).find(item => label(item) === 'minecraft:stone');
    assert(item?.range instanceof vscode.Range && document.getText(item.range) === 'minecraft:sto', '注册表补全的替换范围无效');
    assert((await complete(text.indexOf('@e[ty') + 5)).some(item => label(item) === 'type='), '未闭合选择器没有选项补全');
    assert((await complete(text.length)).some(item => label(item) === 'x'), '方块状态值没有补全');
    const hover = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', document.uri, document.positionAt(text.indexOf('你好')));
    assert(hover?.some(value => value.contents.some(content => typeof content === 'object' && content.value?.includes('minecraft:message'))), '命令参数缺少类型Hover');
    const semantic = await vscode.commands.executeCommand<vscode.SemanticTokens>('vscode.provideDocumentSemanticTokens', document.uri);
    assert(semantic?.data.length && semantic.data.length % 5 === 0, '没有有效的语义标记');
    let line = 0; let column = 0;
    const ranges: vscode.Range[] = [];
    for (let i = 0; i < semantic.data.length; i += 5) {
      const delta = semantic.data[i]!; line += delta; column = delta ? semantic.data[i + 1]! : column + semantic.data[i + 1]!;
      ranges.push(new vscode.Range(line, column, line, column + semantic.data[i + 2]!));
    }
    assert(ranges.some(range => document.getText(range) === '你好😀'), '语义标记未按原文UTF-16范围定位');
    assert(ranges.every(range => range.isSingleLine), '续行标记没有分段映射');
    assert(vscode.languages.getDiagnostics(document.uri).some(item => item.source === 'Frankenstein' && item.code === 'MC_SYNTAX'), '半输入缺少语法诊断');
    await editor.edit(edit => edit.replace(new vscode.Range(0, 0, document.lineCount, 0), 'say valid'));
    await vscode.commands.executeCommand('frankenstein.checkFile');
    assert(!vscode.languages.getDiagnostics(document.uri).some(item => item.source === 'Frankenstein' && item.code === 'MC_SYNTAX'));
    await vscode.commands.executeCommand('undo');
    assert.equal(document.getText(), text, '撤销没有恢复CRLF和原文本');
    await vscode.commands.executeCommand('redo');
    assert.equal(document.getText(), 'say valid');
    await settings.update('minecraftVersion', '', vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    assert(!(await complete(2)).some(item => item.detail === '命令关键字'), '缺目标版本时借用了旧版本命令目录');
  } finally {
    await files.update('associations', previousAssociations, vscode.ConfigurationTarget.Workspace);
    await settings.update('minecraftVersion', '1.21.4', vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.commands.executeCommand('frankenstein.checkWorkspace');
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  }
}

async function testMissingBeet(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  const config = vscode.Uri.joinPath(root, 'optional-case/beet.json');
  const source = vscode.Uri.joinPath(root, 'optional-case/data/demo/function/check/test.mcfunction');
  await settings.update('allowProjectCode', true, vscode.ConfigurationTarget.WorkspaceFolder);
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
    await settings.update('allowProjectCode', false, vscode.ConfigurationTarget.WorkspaceFolder);
    await settings.update('beetPythonPath', process.env.BEET_TEST_PYTHON ?? undefined, vscode.ConfigurationTarget.WorkspaceFolder);
  }
}

async function testStaticDefault(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  const settings = vscode.workspace.getConfiguration('frankenstein', root);
  assert.equal(settings.get('allowProjectCode'), false, '项目执行默认值必须关闭');
  const marker = vscode.Uri.joinPath(root, 'static-case/executed.txt');
  const script = 'from pathlib import Path\nPath(__file__).with_name("executed.txt").write_text("executed")\nCONFIG = {"output": "generated"}\n';
  await write('static-case/beet.json', '{"extend":"./project.py"}');
  await write('static-case/project.py', script);
  await write('static-case/data/demo/function/check/test.mcfunction', 'tag @s add WrongTag');
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
  let exists = true;
  try { await vscode.workspace.fs.stat(marker); } catch (error) { if (!(error instanceof vscode.FileSystemError) || error.code !== 'FileNotFound') { throw error; } exists = false; }
  assert(!exists, '默认静态检查执行了项目 Python 配置');
  const source = vscode.Uri.joinPath(root, 'static-case/data/demo/function/check/test.mcfunction');
  assert(vscode.languages.getDiagnostics(source).some(item => item.source === 'Frankenstein' && item.code === 'N3'));
  await removeFixture(vscode.Uri.joinPath(root, 'static-case'));
}

async function testBeet(root: vscode.Uri, write: (path: string, text: string) => Promise<void>): Promise<void> {
  await vscode.workspace.getConfiguration('frankenstein', root).update('allowProjectCode', true, vscode.ConfigurationTarget.WorkspaceFolder);
  const uri = (path: string) => vscode.Uri.joinPath(root, 'beet-case', path);
  const diagnostics = (target: vscode.Uri) => vscode.languages.getDiagnostics(target).filter(item => item.source === 'Frankenstein');
  const naming = (target: vscode.Uri) => diagnostics(target).some(item => item.code === 'N3');
  const waitFor = async (predicate: () => boolean, message: string): Promise<void> => {
    const deadline = Date.now() + 15000;
    while (!predicate() && Date.now() < deadline) { await new Promise(resolve => setTimeout(resolve, 50)); }
    assert(predicate(), message);
  };
  const fixture = uri('');
  try { await removeFixture(fixture); }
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
  assert.equal(vscode.window.activeTextEditor?.document.uri.toString(), config.uri.toString(), '撤销操作未指向 Beet 配置');
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  assert(!config.isDirty, '撤销命令未清除 Beet 配置的内存覆盖');
  await waitFor(() => naming(dist) && !naming(generatedFile), '撤销 Beet 配置后未恢复原输出过滤');
  await vscode.workspace.fs.delete(uri('beet.yaml'));
  await waitFor(() => naming(dist) && naming(generatedFile), '删除 Beet 配置后旧输出目录仍被排除');
  await removeFixture(fixture);
  await vscode.commands.executeCommand('frankenstein.checkWorkspace');
}
