import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUuid, parseApi, parseFrankConfig } from '../src/core/config.js';
import { identity } from '../src/core/model.js';

test('解析全部配置声明、行尾注释和缩写 UUID', () => {
  const { value, findings } = parseFrankConfig(`level 3 # 检查等级
style frankenstein
api_form tag
uuid_prefix c0ffee
const demo.const
special class
extern load.status
trigger menu
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527`);
  assert.deepEqual(findings, []);
  assert.equal(value.level, 3);
  assert(value.constants.has('demo.const'));
  assert(value.specials.has('class'));
  assert(value.externs.has('load.status'));
  assert(value.worldEntities.has('00c0ffee-0000-0000-0000-000000000001'));
  assert.equal(normalizeUuid('c0ffee-0-0-0-1'), '00c0ffee-0000-0000-0000-000000000001');
});
test('未声明项目风格时 const/special/extern 不生效，编辑器可以显式启用', () => {
  assert.equal(parseFrankConfig('const other').value.constants.size, 0);
  assert(parseFrankConfig('const other', true).value.constants.has('other'));
});
test('无效配置按原始行号诊断，拒绝重复与多余参数', () => {
  const result = parseFrankConfig('level 9\nlevel 2\napi_form invalid\nforceload overworld x z\ntrigger a b');
  assert.deepEqual(result.findings.map(x => x.line), [0, 1, 2, 3, 4]);
});
test('api.txt 区分接口与 # 注释，验证版本和重复项', () => {
  const valid = parseApi('version 1.4.2\ndemo:character/hurt\n#demo:character/update');
  assert.equal(valid.findings.length, 0);
  assert.deepEqual([...valid.value.entries.keys()], ['demo:character/hurt']);
  assert.equal(parseApi('version 1.02.0').findings[0]?.code, 'C12');
  assert(parseApi('demo:x/y\nversion 1.0.0\ndemo:x/y').findings.length >= 2);
  assert.equal(parseApi(undefined).findings.length, 0);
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
