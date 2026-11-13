import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveFrankConfig } from '../src/project/configFiles.js';
import type { FileInput } from '../src/core/model.js';

const root = pathToFileURL(path.resolve('config-test-workspace')).toString();
const file = (name: string, text: string): FileInput => ({ uri: `${root}/${name}`, text, version: 1 });

test('合并嵌套 import、glob 和分段正则规则文件，并让本地设置优先', () => {
  const files = new Map([
    file('frank.txt', [
      'import config/base.txt',
      'import rules/*.txt',
      'api use path/re(^team_.*$)/re(^.*\\.txt$)',
      'level 3',
    ].join('\n')),
    file('config/base.txt', 'level 1\nversion 1.2.3\nimport frankenstein\nimport nested/extra.txt\nconst demo.base'),
    file('config/nested/extra.txt', 'level 2\nuuid_prefix c0ffee\nspecial re(^cache.*$)'),
    file('rules/a.txt', 'function demo:api/a'),
    file('rules/b.txt', 'function demo:api/b'),
    file('path/team_admin/roles.txt', 'function re(^demo:role\..*$)'),
    file('path/team_internal/roles.txt', 'tags/function demo:internal/role'),
  ].map(item => [item.uri, item]));
  const resolved = resolveFrankConfig(files, `${root}/frank.txt`);
  assert.equal(resolved.value.level, 3);
  assert.equal(resolved.value.version, '1.2.3');
  assert.equal(resolved.value.uuidPrefix, 'c0ffee');
  assert.equal(resolved.value.style, true);
  assert(resolved.value.constants.has('demo.base'));
  assert(resolved.value.specials.has('re(^cache.*$)'));
  assert(resolved.value.apiUses.some(use => use.value === 'tag'));
  assert.deepEqual(resolved.value.interfaces.map(item => item.value).sort(), [
    'demo:api/a', 'demo:api/b', 'demo:internal/role', 're(^demo:role\..*$)',
  ].sort());
  assert.deepEqual([...resolved.findings.values()].flat(), []);
});

test('temp_tag 合并嵌套配置并在未启用项目风格时保留声明', () => {
  const main = file('frank.txt', 'import config/base.txt\ntemp_tag demo.local');
  const base = file('config/base.txt', 'temp_tag demo.init\nimport nested/extra.txt');
  const extra = file('config/nested/extra.txt', 'temp_tag re(demo\\.phase.*)\ntemp_tag demo.init');
  const resolved = resolveFrankConfig(new Map([main, base, extra].map(item => [item.uri, item])), main.uri);
  assert.equal(resolved.value.style, false);
  assert.deepEqual([...resolved.value.tempTags].sort(), ['demo.init', 'demo.local', 're(demo\\.phase.*)'].sort());
  assert.deepEqual([...resolved.findings.values()].flat(), []);
});
test('循环导入和未匹配路径给来源配置报告诊断', () => {
  const main = file('frank.txt', 'import configs/a.txt\nimport missing/*.txt');
  const first = file('configs/a.txt', 'import b.txt');
  const second = file('configs/b.txt', 'import a.txt');
  const resolved = resolveFrankConfig(new Map([main, first, second].map(item => [item.uri, item])), main.uri);
  const diagnostics = resolved.findings.get(main.uri) ?? [];
  assert(diagnostics.some(item => item.message.includes('未匹配到配置文件')));
  assert.equal((resolved.findings.get(second.uri) ?? []).filter(item => item.message.includes('循环 import')).length, 1);
});
