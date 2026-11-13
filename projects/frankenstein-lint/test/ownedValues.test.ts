import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNbtPath, describeNbtType, fitsNbtInteger, macroParameters } from '../src/parser/values.js';
test('自研 NBT 路径解析器检查结构、选择条件和缺失节点', () => {
  assert.deepEqual(checkNbtPath('Items[{Slot:0b}].components."minecraft:custom_data".demo.x'), []);
  assert(checkNbtPath('items[').length > 0);
  assert(checkNbtPath('item..value').length > 0);
});
test('自研 MCFunction 宏解析器提取真实宏参数', () => {
  const result = macroParameters('$data modify storage demo:io item.$(key) set value $(value)');
  assert.deepEqual(result.names, ['key', 'value']);
  assert.equal(result.issues.length, 0);
  assert.deepEqual(macroParameters('say $(literal)').names, []);
});
test('frank 的自有 NBT 类型使用精确整数边界', () => {
  assert.equal(describeNbtType('minecraft_int'), 'int');
  assert.equal(fitsNbtInteger('minecraft_int', '2147483647'), true);
  assert.equal(fitsNbtInteger('minecraft_int', '2147483648'), false);
  assert.equal(fitsNbtInteger('minecraft_long', '-9223372036854775808'), true);
  assert.equal(fitsNbtInteger('minecraft_long', '-9223372036854775809'), false);
});
