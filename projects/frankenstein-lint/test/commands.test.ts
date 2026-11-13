import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grammar, loadTarget } from './fixtures/grammar.js';
import { assertCommandTree, commandGrammar } from '../src/hosts/node/commandGrammar.js';
import { parseOwnedCommand as parseCommand } from '../src/parser/commands.js';
import { commandEffects, matchesEffectPath } from '../src/core/commandEffects.js';
import { minecraftCapabilities } from '../src/version/minecraftVersion.js';
import { commandCheckLevel } from '../src/core/checkOptions.js';
import { commonCommands, providerCommands } from './fixtures/commandCases.js';
import metadata from '../src/data/command-effects.json' with { type: 'json' };

export const versionGrammars = await Promise.all(['1.20.5', '1.21.4', '1.21.11', '26.1', '26.2', '26.3'].map(loadTarget));

test('实际版本命令树经过结构验证，版本能力按三个分界切换', () => {
  for (const target of versionGrammars) {
    assert(minecraftCapabilities(target.version)?.itemComponents);
    assert.equal(minecraftCapabilities(target.version)?.yearBasedVersion, target.version.startsWith('26.'));
    assert.equal(minecraftCapabilities(target.version)?.commandNumberProviders, target.version === '26.3');
    const parsed = parseCommand('function demo:foo/bar', target);
    assert.equal(parsed.complete, true, `${target.version}: ${JSON.stringify(parsed.findings)}`);
    assert.equal(commandEffects('function demo:foo/bar', parsed.command!).calls[0]?.value, 'demo:foo/bar');
  }
  assert.equal(minecraftCapabilities('1.20.4'), undefined);
  assert.equal(minecraftCapabilities('26.4'), undefined);
  assert.equal(minecraftCapabilities('26.3-snapshot-1'), undefined);
});

test('对外部命令树验证根节点和参数，不通过断言接收坏数据', () => {
  for (const invalid of [{ type: 'root' }, { type: 'root', children: {} },
    { type: 'root', children: { bad: { type: 'argument', parser: 'test' } } },
    { type: 'root', children: { bad: { type: 'literal', children: { arg: { type: 'argument' } } } } }]) {
    assert.throws(() => assertCommandTree(invalid));
  }
});

test('未知上游参数报告覆盖缺口，已知语法错误保留准确行列', () => {
  const custom = commandGrammar('1.21.4', { type: 'root', children: {
    custom: { type: 'literal', children: { arg: { type: 'argument', parser: 'unknown:parser', executable: true } } },
  } });
  assert(parseCommand('custom value', custom).unchecked);
  const broken = parseCommand('scoreboard players set #a demo nope', grammar);
  assert.equal(broken.complete, false); assert(broken.findings.some(finding => finding.range.start > 2));
});

test('检查命令接受显式 0 级，拒绝无效参数而非静默忽略', () => {
  assert.equal(commandCheckLevel({ level: 0 }), 0);
  assert.equal(commandCheckLevel(undefined), undefined);
  for (const options of [{ level: 4 }, { level: '0' }, {}, null, 0]) { assert.throws(() => commandCheckLevel(options)); }
});

test('operation 交换的两侧都读写，普通赋值只读取源', () => {
  for (const operator of ['=', '><']) {
    const text = `scoreboard players operation #a demo ${operator} #b demo`;
    const parsed = parseCommand(text, grammar);
    assert(parsed.complete);
    const facts = commandEffects(text, parsed.command!);
    assert.equal(facts.scores[0]?.read, operator !== '=');
    assert.equal(facts.scores[1]?.write, operator === '><');
  }
});

test('所有边界版本的实际 AST 保留命令调用、分数和 storage 事实', () => {
  const examples = [
    ['scoreboard players set #a demo 1', 'scores'],
    ['data get storage demo:temp foo.x', 'storages'],
    ['execute if score #a demo matches 1 run function demo:foo/bar', 'calls'],
    ['execute store result score #a demo run function demo:foo/bar', 'scores'],
  ] as const;
  for (const target of versionGrammars) {
    for (const [text, kind] of examples) {
      const command = parseCommand(text, target);
      assert(command.complete, `${target.version} ${text}: ${JSON.stringify(command)}`);
      assert(commandEffects(text, command.command!)[kind].length > 0, `${target.version} ${text}: ${JSON.stringify(command.command)}`);
    }
  }
});

test('效果元数据的每条路径都有真实 AST 用例；物品组件从目标首版起可解析', () => {
  for (const target of versionGrammars) {
    const paths = new Set<string>();
    for (const text of [...commonCommands, ...(target.version === '26.3' ? providerCommands : [])]) {
      const parsed = parseCommand(text, target);
      assert(parsed.complete, `${target.version}: ${text}: ${JSON.stringify({ findings: parsed.findings, unchecked: parsed.unchecked })}`);
      parsed.command!.captures.forEach(child => paths.add(child.path.join('/')));
    }
    for (const rule of metadata.rules) {
      if (rule.path.includes('compute') && target.version !== '26.3') { continue; }
      assert([...paths].some(path => matchesEffectPath(rule.path, path.split('/'))), `${target.version}: ${rule.path}`);
    }
  }
});

test('数值提供器的内联定义保留引用／数据读取未检查状态', () => {
  const target = versionGrammars.find(grammar => grammar.version === '26.3')!;
  const text = 'compute default integer {type:"minecraft:constant",value:1}';
  const parsed = parseCommand(text, target);
  assert(parsed.complete, JSON.stringify(parsed));
  const facts = commandEffects(text, parsed.command!);
  assert.equal(facts.calls.length, 0);
  assert.equal(facts.references.length, 0);
  assert.equal(facts.unchecked.length, 1);
});

