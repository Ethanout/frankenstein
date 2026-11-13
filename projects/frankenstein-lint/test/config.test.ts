import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesConfigName, normalizeUuid, parseFrankConfig, splitConfigWords } from '../src/project/config.js';
import { resolveFrankConfig } from '../src/project/configFiles.js';
import { identity } from '../src/core/model.js';

test('解析新版 frank.txt 配置、接口声明和缩写 UUID', () => {
  const text = [
    'level 3 # 检查等级', 'version 1.4.2', 'import frankenstein', 'api use tag', 'uuid_prefix c0ffee',
    'const demo.const', 'special class', 'extern load.status', 'trigger menu',
    'world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld',
    'forceload minecraft:overworld 1874998 790527', 'function demo:character/hurt',
    'tags/function re(^demo:character/#private$)',
  ].join('\n');
  const { value, findings } = parseFrankConfig(text);
  assert.deepEqual(findings, []);
  assert.equal(value.level, 3);
  assert.equal(value.version, '1.4.2');
  assert.equal(value.style, false);
  assert.deepEqual(value.apiUses.map(use => use.value), ['tag']);
  assert(value.constants.has('demo.const'));
  assert(value.specials.has('class'));
  assert(value.externs.has('load.status'));
  assert.equal(value.interfaces.length, 2);
  assert(value.worldEntities.has('00c0ffee-0000-0000-0000-000000000001'));
  assert.equal(normalizeUuid('c0ffee-0-0-0-1'), '00c0ffee-0000-0000-0000-000000000001');
});
test('没有 import frankenstein 时项目规则关闭，显式编辑器开关仍可启用', () => {
  assert.equal(parseFrankConfig('const other').value.constants.size, 1);
  assert(parseFrankConfig('const other', true).value.constants.has('other'));
  const uri = 'file:///workspace/frank.txt';
  const input = { uri, text: 'const other', version: 1 };
  assert.equal(resolveFrankConfig(new Map([[uri, input]]), uri).value.constants.size, 0);
  assert.equal(parseFrankConfig('level 2\napi use tag').value.style, false);
});
test('验证 re(...) 参数、正则内井号和规则旧语法拒绝', () => {
  const result = parseFrankConfig('level 9\nlevel 2\nstyle frankenstein\napi_form tag\nforceload overworld x z\ntrigger a b');
  assert.deepEqual(result.findings.map(x => x.line), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(splitConfigWords('re(^demo:foo bar#part$) extra'), ['re(^demo:foo bar#part$)', 'extra']);
  const regex = parseFrankConfig('function re(^demo:foo#internal$)');
  assert.equal(regex.findings.length, 0);
  assert.equal(regex.value.interfaces[0]?.value, 're(^demo:foo#internal$)');
});
test('temp_tag 保存字面名称和正则，并只匹配完整 tag 名', () => {
  const parsed = parseFrankConfig('temp_tag demo.init\ntemp_tag re(demo\\.phase[0-9]+)\ntemp_tag re(demo #stage)');
  assert.deepEqual(parsed.findings, []);
  assert.equal(parsed.value.interfaces.length, 0);
  assert.equal(parsed.value.tempTags.size, 3);
  for (const name of ['demo.init', 'demo.phase12', 'demo #stage']) { assert(matchesConfigName(parsed.value.tempTags, name)); }
  for (const name of ['other.demo.init', 'demo.init.extra', 'demoXphase12', 'demo.phase12.extra']) {
    assert(!matchesConfigName(parsed.value.tempTags, name));
  }
});
test('temp_tag 拒绝缺参、多参、无效正则和接口规则文件中的声明', () => {
  const parsed = parseFrankConfig('temp_tag\ntemp_tag demo.init extra\ntemp_tag re([)\ntemp_tag demo:init');
  assert.deepEqual(parsed.findings.map(item => item.line), [0, 1, 2, 3]);
  assert.equal(parsed.value.tempTags.size, 0);
  const rules = parseFrankConfig('temp_tag demo.init\ntemp_tag re(demo.*)', false, true);
  assert.equal(rules.findings.length, 2);
  assert.deepEqual(rules.value.interfaces, []);
});
test('识别中文路径、旧版目录、空名入口和单层卸载入口', () => {
  const base = 'file:///D:/%E9%A1%B9%E7%9B%AE/pack';
  const entry = identity(`${base}/data/demo/function/character/hurt/.mcfunction`)!;
  assert.equal(entry.id, 'demo:character/hurt/');
  assert.equal(entry.packRoot, base);
  assert(entry.isEntry);
  assert.equal(identity(`${base}/data/demo/functions/__unload__.mcfunction`)?.id, 'demo:__unload__');
  assert.equal(identity(`${base}/loose.mcfunction`), undefined);
  const encoded = 'file:///d%3A/%E9%A1%B9%E7%9B%AE/pack';
  assert.equal(identity(`${encoded}/data/demo/function/foo/bar.mcfunction`)?.packRoot, encoded);
});
