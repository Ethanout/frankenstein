import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNbtPath, describeNbtType, fitsNbtInteger, macroParameters } from '../src/upstream/spyglass.js';
test('Spyglass NBT 路径解析器实际检查路径，而非本地正则替代', () => {
  assert.deepEqual(checkNbtPath('Items[{Slot:0b}].components."minecraft:custom_data".demo.x'), []);
  assert(checkNbtPath('items[').length > 0);
  assert(checkNbtPath('item..value').length > 0);
});
test('Spyglass MCFunction 宏解析器实际提取宏参数', () => {
  const result = macroParameters('$data modify storage demo:io item.$(key) set value $(value)');
  assert.deepEqual(result.names, ['key', 'value']);
  assert.equal(result.issues.length, 0);
  assert.deepEqual(macroParameters('say $(literal)').names, []);
});
test('frank 的 NBT 类型复用 mcdoc 类型模型和边界', () => {
  assert.equal(describeNbtType('minecraft_int'), 'int');
  assert.equal(fitsNbtInteger('minecraft_int', '2147483647'), true);
  assert.equal(fitsNbtInteger('minecraft_int', '2147483648'), false);
  assert.equal(fitsNbtInteger('minecraft_long', '-9223372036854775808'), true);
  assert.equal(fitsNbtInteger('minecraft_long', '-9223372036854775809'), false);
});
