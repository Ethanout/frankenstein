import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, realpath, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { beetExcludeGlob, clearlyUsesBeet, containsPath, resolveBeetOutputs, type BeetConfigFile } from '../src/hosts/node/beet.js';

const bridge = fileURLToPath(new URL('../beet-config.py', import.meta.url));
const python = process.env.BEET_TEST_PYTHON;
const environment = (cwd: string, interpreter = python ?? 'python') => ({ python: interpreter, bridge, cwd, trusted: true });

async function fixture(entries: Record<string, string>, run: (root: string, files: BeetConfigFile[]) => Promise<void>): Promise<void> {
  // Beet resolves symlinks, including macOS's /var -> /private/var.
  const tempRoot = await realpath(os.tmpdir());
  const root = await mkdtemp(path.join(tempRoot, 'frank-beet-'));
  const files: BeetConfigFile[] = [];
  try {
    for (const [name, text] of Object.entries(entries)) {
      const filename = path.join(root, name);
      await mkdir(path.dirname(filename), { recursive: true });
      await writeFile(filename, text);
      files.push({ path: filename, text });
    }
    await run(root, files);
  } finally {
    assert.equal(path.dirname(root), tempRoot);
    assert(path.basename(root).startsWith('frank-beet-'));
    await rm(root, { recursive: true, force: true });
  }
}

test('路径比较保留目录边界，输出路径按字面量转为 VS Code glob', () => {
  const root = path.resolve('测试工程');
  const output = path.join(root, '[生成],{a}');
  assert(containsPath(output, path.join(output, 'test.mcfunction')));
  assert(!containsPath(output, output + '-source/test.mcfunction'));
  assert(!containsPath(output, root));
  assert.equal(beetExcludeGlob(root, [output], '**/.git/**'), '{**/.git/**,[[]生成[]][,][{]a[}]/**}');
  assert.equal(beetExcludeGlob(root, [path.resolve(root, '../other')]), undefined);
});

test('无 Beet 配置或普通 Python 项目时，缺少可选 Python 环境保持静默', async () => {
  const cwd = process.cwd();
  const env = environment(cwd, path.join(cwd, 'missing-python.exe'));
  assert.deepEqual((await resolveBeetOutputs([], env)).warnings, []);
  const ordinary = [{ path: path.join(cwd, 'pyproject.toml'), text: '[project]\nname="ordinary"' }];
  assert(!clearlyUsesBeet(ordinary));
  assert.deepEqual((await resolveBeetOutputs(ordinary, env)).warnings, []);
  const explicit = [{ path: path.join(cwd, 'beet.json'), text: '{}' }];
  const result = await resolveBeetOutputs(explicit, env);
  assert(result.failed && result.detected);
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(result.directories, []);
});

test('未信任工作区不执行 Python，可选适配失败不阻止 frank', async () => {
  const env = { ...environment(process.cwd(), 'must-not-run'), trusted: false };
  const result = await resolveBeetOutputs([{ path: path.resolve('beet.yml'), text: 'output: build' }], env);
  assert(result.failed);
  assert.deepEqual(result.directories, []);
});

test('实际 Beet API 处理五种配置格式、优先级和普通 pyproject', { skip: !python }, async () => {
  await fixture({
    'json/beet.json': '{"output":"out"}', 'json/beet.yml': ': invalid:',
    'toml/beet.toml': 'output="out"', 'yml/beet.yml': 'output: out',
    'yaml/beet.yaml': 'meta:\n  a: 1\nmeta:\n  b: 2\noutput: out',
    'project/pyproject.toml': '[tool.beet]\noutput="out"',
    'ordinary/pyproject.toml': '[project]\nname="ordinary"',
  }, async (root, files) => {
    const result = await resolveBeetOutputs(files, environment(root));
    assert(!result.failed, result.warnings.join('\n'));
    assert(result.version);
    assert.deepEqual(result.directories.sort(), ['json', 'toml', 'yml', 'yaml', 'project'].map(dir => path.join(root, dir, 'out')).sort());
  });
});

test('实际 Beet 处理 directory、内联子项目、继承和配置依赖，且不运行插件', { skip: !python }, async () => {
  await fixture({
    'beet.yaml': 'directory: project\nextend: base.yml\noutput: ../packs\nrequire: [bolt, definitely_missing_plugin]\npipeline:\n  - directory: child\n    output: out\n',
    'project/base.yml': 'pipeline:\n  - output: ../inherited\n',
  }, async (root, files) => {
    const result = await resolveBeetOutputs(files.filter(file => path.basename(file.path) === 'beet.yaml'), environment(root));
    assert(!result.failed, result.warnings.join('\n'));
    assert.deepEqual(result.directories.sort(), [path.join(root, 'packs'), path.join(root, 'inherited'), path.join(root, 'project/child/out')].sort());
    assert(result.dependencies.includes(path.join(root, 'project/base.yml')));
    assert(result.boltRoots.includes(path.join(root, 'project')));
  });
});

test('未保存配置和继承文件通过只读内存快照交给 Beet，不改写磁盘', { skip: !python }, async () => {
  await fixture({ 'beet.yml': 'extend: base.yml\noutput: old', 'base.yml': '{}' }, async (root, files) => {
    const primary = [{ path: files[0]!.path, text: 'extend: base.yml\noutput: new' }];
    const overlays = [{ path: files[1]!.path, text: 'pipeline:\n  - output: generated\n' }];
    const result = await resolveBeetOutputs(primary, environment(root), overlays);
    assert(!result.failed, result.warnings.join('\n'));
    assert.deepEqual(result.directories.sort(), [path.join(root, 'new'), path.join(root, 'generated')].sort());
    const saved = await resolveBeetOutputs([files[0]!], environment(root));
    assert.deepEqual(saved.directories, [path.join(root, 'old')]);
  });
});

test('Beet 配置加载失败不猜测 build；输出根目录不会排除源码', { skip: !python }, async () => {
  await fixture({ 'beet.yml': 'output: [unclosed' }, async (root, files) => {
    const invalid = await resolveBeetOutputs(files, environment(root));
    assert(invalid.failed);
    assert(invalid.warnings.some(warning => warning.includes('beet.yml')));
    assert.deepEqual(invalid.directories, []);
    const sameRoot = await resolveBeetOutputs([{ path: files[0]!.path, text: 'output: .' }], environment(root));
    assert.deepEqual(sameRoot.directories, []);
    assert.equal(sameRoot.warnings.length, 1);
  });
});
