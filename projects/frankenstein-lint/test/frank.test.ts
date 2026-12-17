import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFrank } from './fixtures/services.js';
import { functionDoc, markdownFrank } from './fixtures/services.js';
const parse = (text: string, explicit = true) => parseFrank(text.split('\n').map((text, line) => ({ text, line, column: 0 })), explicit);

test('解析位置、快照定义、链式比较和布尔别名', () => {
  const result = parse(`minecraft_int damage = storage(demo:io character.damage)
health = score(@s demo.health)
0 <= damage <= health
!(damage < 0) && damage <= 10
score(@s demo.health) == health - damage
return(int|bool)`);
  assert.deepEqual(result.findings, []);
  assert.equal(result.checked, 6);
  assert(result.hovers.every(x => x.text.includes('未检查') || x.text.includes('声明')));
  assert.equal(result.expressions.filter(x => x.condition === 'declaration').length, 3);
});
test('位置参数内 # 和选择器/SNBT/引号保留；行尾 # 是注释', () => {
  const result = parse(`x = score(#damage demo) # 注释 ( )
storage(demo:io players[{Tags:["x#y"]}]."minecraft:custom_data")
tag(@e[tag=demo.x,nbt={CustomName:'"#yes"'}] demo.x)`);
  assert.deepEqual(result.findings, []);
});
test('多行位置参数保持物理行号，后续独立表达式继续检查', () => {
  const result = parse(`score(
  @s
  demo.health
)
score(@s)
return(bool)`);
  assert.equal(result.checked, 3);
  assert.equal(result.findings[0]?.line, 4);
  assert(result.findings[0]?.message.includes('2 个'));
});
test('严格片段语法错误报告为错误，自动识别失败保留说明', () => {
  assert.equal(parse('score(@s demo', true).findings[0]?.severity, 'error');
  assert.equal(parse('score(@s demo', false).findings[0]?.severity, 'information');
  assert.deepEqual(parse('要扣除的伤害', false).findings, []);
  assert(parse('damge >= 0', false).findings.some(x => x.message.includes('尚未定义')));
});
test('先定义后使用、禁止重定义、布尔操作数不进行隐式转换', () => {
  const result = parse('x = 1\nx = 2\nnot 1\ntrue or ("a" + 2 > 1)');
  assert(result.findings.some(x => x.message.includes('重复定义')));
  assert(result.findings.some(x => x.message.includes('布尔值')));
  assert(result.findings.some(x => x.message.includes('数值')));
});
test('自有精确整数模型检查 NBT 范围，无游戏状态时仍求值常量条件', () => {
  assert.equal(parse('minecraft_int n = 2147483648').findings.length, 1);
  assert.equal(parse('minecraft_byte n = -129').findings.length, 1);
  assert.deepEqual(parse('minecraft_long n = 9223372036854775807').findings, []);
  assert.deepEqual(parse('0.1 + 0.2 == 0.3').findings, []);
});
test('Python 保留为未检查，不执行文件或外部代码', () => {
  const result = parse('x = py(__import__("os").system("never-run"))');
  assert.equal(result.unchecked, 1);
  assert.equal(result.findings[0]?.severity, 'information');
});
test('函数头允许自然语言和自定义标签，空标签会报告 D4', () => {
  const result = functionDoc(`#> demo:math/square
#   计算平方。
# @input
#   minecraft_int x = score(math.x demo)
# @output
#   score(math.x demo) == x * x
# @perf
#   低成本
# @context
#

return 1`.split('\n'));
  assert.deepEqual(result.findings.map(x => x.code), ['D4']);
});
test('空行中断头文档，D3 的修复范围不覆盖后续标签', () => {
  const result = functionDoc('#> demo:x/y\n# 说明\n\n# @input\n# score(@s demo.x)'.split('\n'));
  const fix = result.findings.find(x => x.code === 'D3')?.fix;
  assert.equal(fix?.span.line, 2);
  assert.equal(fix?.span.endLine, 3);
  assert.equal(fix?.text, '#\n');
});
test('Markdown 只检查 frank 围栏，支持 tilde/较长围栏与独立作用域', () => {
  const result = markdownFrank(['```text', 'score(@s)', '```', '~~~~frank', 'x = 1', '~~~~', '```frank', 'x > 0', '```']);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0]?.line, 7);
});
test('过深嵌套和未支持内容明确报告未检查', () => {
  const result = parse('('.repeat(150) + 'true' + ')'.repeat(150));
  assert.equal(result.findings[0]?.severity, 'information');
});
test('逻辑分组内的注释不改变括号配对，未检查的 Python 名称不触发伪未定义', () => {
  assert.deepEqual(parse('x = 1\n(\n x > 0 # comment ) (\n and x < 10\n)').findings, []);
  assert(!parse('x = py(1)\nx > 0').findings.some(x => x.message.includes('尚未定义')));
});
test('frank 围栏内的函数头也属于明确检查范围', () => {
  const result = markdownFrank(['```frank', '#> demo:foo/bar', '# @input', '#   score(@s demo', '```']);
  assert.equal(result.findings[0]?.severity, 'error');
  assert.equal(result.findings[0]?.line, 3);
});
