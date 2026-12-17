import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer } from './fixtures/services.js';
import type { AnalyzeRequest, CheckLevel, FileInput } from '../src/core/model.js';
import { grammar, loadTarget } from './fixtures/grammar.js';
import { commandGrammar } from '../src/hosts/node/commandGrammar.js';

const root = 'file:///workspace';
const file = (path: string, text = '', version = 1): FileInput => ({ uri: `${root}/${path}`, text, version });
const fn = (id: string, text = '', pack = 'pack') => file(`${pack}/data/demo/function/${id}.mcfunction`, text);
const config = (text = '', pack = 'pack') => file(`${pack}/frank.txt`, `version 1.0.0\nimport frankenstein\n${text}`);
const request = (files: FileInput[], level?: CheckLevel): AnalyzeRequest => ({ id: 1, files, deleted: [], settings: { [root]: { enabled: true, forceStyle: false, level, grammar } } });
const codes = (report: { findings: { code: string }[] } | undefined) => report?.findings.map(x => x.code) ?? [];

test('项目规范是 opt-in，显式等级覆盖 frank.txt，目录深度从 level 3 起报', () => {
  const long = fn('foo/bar/sub/extra');
  assert(!new Analyzer().analyze(request([long])).reports.some(x => codes(x).includes('N9')));
  assert(new Analyzer().analyze(request([config('level 3'), long], 3)).reports.some(x => codes(x).includes('N9')));
  assert(!new Analyzer().analyze(request([config('level 3'), long], 2)).reports.some(x => codes(x).includes('N9')));
  assert(!new Analyzer().analyze(request([config('level 3'), long], 1)).reports.some(x => codes(x).includes('N9')));
});
test('方法计数不包括中间过程，删除后清除旧 N26 和入口诊断', () => {
  const analyzer = new Analyzer();
  const methods = Array.from({ length: 13 }, (_, i) => fn(`foo/method_${i}`));
  const initial = analyzer.analyze(request([config('level 3'), ...methods, fn('foo/method_0/step')]));
  assert.equal(initial.reports.filter(x => codes(x).includes('N26')).length, 13);
  const changed = analyzer.analyze({ ...request([]), deleted: [methods[12]!.uri] });
  assert(changed.reports.every(x => !codes(x).includes('N26')));
});
test('空名入口满足 N24；同包入口风格混用报告 N7', () => {
  const valid = new Analyzer().analyze(request([config(), fn('foo/bar/'), fn('foo/bar/step')]));
  assert(valid.reports.every(x => !codes(x).includes('N24')));
  const mixed = new Analyzer().analyze(request([config('level 3'), fn('foo/bar/'), fn('foo/other')]));
  assert.equal(mixed.reports.filter(x => codes(x).includes('N7')).length, 2);
});
test('中间过程隔离与私有方法的继承调用例外', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a'), fn('foo/a/step'), fn('foo/__check'),
    fn('bar/b', 'function demo:foo/a/step\nfunction demo:foo/__check'), fn('foo.child/a', 'function demo:foo/__check')]));
  const outside = result.reports.find(x => x.uri.endsWith('/bar/b.mcfunction'));
  assert(codes(outside).includes('N13')); assert(codes(outside).includes('N16'));
  assert(!codes(result.reports.find(x => x.uri.endsWith('/foo.child/a.mcfunction'))).includes('N16'));
});
test('storage 角色与私有变量规则使用配置例外', () => {
  const result = new Analyzer().analyze(request([config('special custom\nextern load.status'), fn('foo/a', `data get storage demo:custom foo.x
data get storage demo:unknown foo.x
scoreboard players get bar.__private demo
scoreboard players get bar.__public__ demo
scoreboard players set demo load.status 1000000`)]));
  const findings = result.reports.find(x => x.uri.endsWith('a.mcfunction'))!.findings;
  assert.equal(findings.filter(x => x.code === 'S7').length, 1);
  assert.equal(findings.filter(x => x.code === 'V2').length, 1);
  assert.equal(findings.filter(x => x.code === 'V5').length, 0);
});
test('跨方法调用使临时值失效，重新赋值后可读；独立使用同名临时值不违规', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', `scoreboard players set #a demo 1
function demo:foo/b
scoreboard players get #a demo
scoreboard players set #a demo 2
scoreboard players get #a demo`), fn('foo/b', 'scoreboard players set #a demo 5\nscoreboard players get #a demo')]));
  const findings = result.reports.find(x => x.uri.endsWith('/foo/a.mcfunction'))!.findings;
  assert.equal(findings.filter(x => x.code === 'V7').length, 1);
  assert.equal(findings.filter(x => x.code === 'V4').length, 0);
});
test('V4 只报告具有写入-调用-未初始化读取证据的共享', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/b'), fn('foo/b', 'scoreboard players get #a demo')]));
  assert(result.reports.some(x => codes(x).includes('V4')));
});
test('中间过程的跨方法调用会传递失效；## 在安全私有调用后也失效', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', 'scoreboard players set #a demo 1\nfunction demo:foo/a/step\nscoreboard players get #a demo'),
    fn('foo/a/step', 'function demo:foo/b'), fn('foo/b'), fn('foo/__check'),
    fn('foo/test', 'scoreboard players set ##x demo 1\nfunction demo:foo/__check\nscoreboard players get ##x demo')]));
  assert.equal(result.reports.reduce((count, report) => count + report.findings.filter(x => x.code === 'V7').length, 0), 2);
});
test('execute 条件在调用前读取临时值，schedule 不立刻使值失效', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', `scoreboard players set #a demo 1
execute if score #a demo matches 1 run function demo:foo/b
scoreboard players set #a demo 1
schedule function demo:foo/b 1t
scoreboard players get #a demo`), fn('foo/b')]));
  assert(result.reports.every(x => !codes(x).includes('V7')));
});
test('frank.txt 补充接口识别规则不作为公开清单，C7 留给人工接口审阅', () => {
  const other = config('function demo:foo/public', 'other');
  const result = new Analyzer().analyze(request([config('', 'pack'), fn('local/a', 'function demo:foo/private'),
    fn('foo/public', '', 'other'), fn('foo/private', '', 'other'), other]));
  assert(result.reports.every(x => !codes(x).includes('C7')));
});
test('宏参数通过上游提取，D13/D14 支持按等级启用', () => {
  const source = fn('foo/a', '#> demo:foo/a\n# 描述\n\n$say $(hello)');
  assert(new Analyzer().analyze(request([config(), source])).reports.every(x => !codes(x).includes('D13') && !codes(x).includes('D14')));
  const result = new Analyzer().analyze(request([config('level 3'), source]));
  assert(result.reports.some(x => codes(x).includes('D13') && codes(x).includes('D14')));
});
test('补充接口声明不自动触发人工 D1，弃用调用继续提示', () => {
  const result = new Analyzer().analyze(request([config('level 3\nfunction demo:foo/a\nfunction demo:foo/missing'),
    fn('foo/a'), fn('foo/deprecated', '#>\n# @deprecated\n# 用 other 替代，2.0.0 删除。'), fn('foo/caller', 'function demo:foo/deprecated')]));
  assert(result.reports.every(x => !codes(x).includes('D1')));
  assert(result.reports.some(x => codes(x).includes('C13')));
  assert(result.reports.every(x => !codes(x).includes('API')));
});
test('封装接口方案不把人工 D1 转为自动诊断', () => {
  const result = new Analyzer().analyze(request([
    config('api use api\napi use underscore\napi use re(^function/public/.*$)'),
    fn('foo/exposed'), fn('foo/private'), fn('api/outer'), fn('foo/_wrapper'), fn('public/reward'),
    file('pack/data/demo/tags/function/foo/public.json', '{"values":["demo:foo/exposed"]}'),
    file('pack/data/demo/tags/function/__load__.json', '{"values":["demo:foo/private"]}'),
  ]));
  const finding = (id: string) => result.reports.find(report => report.uri.endsWith(`/${id}.mcfunction`))?.findings.some(item => item.code === 'D1');
  assert.equal(finding('foo/exposed'), false);
  assert.equal(finding('api/outer'), false);
  assert.equal(finding('foo/_wrapper'), false);
  assert.equal(finding('public/reward'), false);
  assert.equal(finding('foo/private'), false);
});
test('旧 api.txt 不再作为版本或公开接口清单读取', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a'), file('pack/api.txt', 'version 1.0.0\ndemo:foo/a')]));
  assert(result.reports.every(report => !codes(report).includes('D1') && !codes(report).includes('C12') && !codes(report).includes('API')));
});
test('JSON 文本、注释、宏动态目标不产生伪调用', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', '# function demo:foo/private\ntellraw @a {"text":"function demo:foo/private"}\n$function $(target)'), fn('foo/private')]));
  assert(result.reports.every(x => !codes(x).includes('N13') && !codes(x).includes('C7')));
});
test('增量复用未改动行，编辑器版本和配置变更传播到依赖文件', () => {
  const analyzer = new Analyzer();
  const path = fn('foo/a', 'say a\nsay b');
  assert.equal(analyzer.analyze(request([config(), path])).parsedLines, 2);
  const update = analyzer.analyze(request([{ ...path, text: 'say a\nsay c', version: 2 }]));
  assert.equal(update.parsedLines, 1);
  assert.equal(update.reports.find(x => x.uri === path.uri)?.version, 2);
  assert.equal(analyzer.analyze({ ...request([config(), { ...path, text: 'say a\nsay c', version: 2 }]), reset: true }).parsedLines, 0);
});
test('禁用工作区清除诊断，完整快照移除被删除文件', () => {
  const analyzer = new Analyzer();
  const initial = request([config(), fn('Bad/Name')]);
  analyzer.analyze(initial);
  const disabled = analyzer.analyze({ ...initial, settings: { [root]: { enabled: false, forceStyle: false } } });
  assert(disabled.reports.every(x => x.findings.length === 0));
  assert.equal(analyzer.analyze({ ...request([]), reset: true }).reports.length, 0);
});
test('跨包公开范围由接口文档约定；实体 tag 必须以点号接命名空间', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', 'function #other:foo/wrapper\ntag @s add demo_wrong'),
    file('other/data/other/tags/function/foo/wrapper.json', '{"values":[]}')]));
  assert(result.reports.every(x => !codes(x).includes('C7')));
  assert(result.reports.some(x => codes(x).includes('N3')));
});

test('Bolt 只检查 frank 文档，Python 字符串不产生伪命令或接口缺失诊断', () => {
  const source = { ...fn('Bad/Name', '#>\n# @output\n#\ncontent = """\ntag @s add WrongTag\n"""'), syntax: 'bolt' as const };
  const result = new Analyzer().analyze(request([config('function demo:generated/function'), source, file('pack/helper.bolt', 'from bolt_expressions import Data')]));
  assert(result.reports.some(report => codes(report).includes('D4')));
  assert(result.reports.every(report => !codes(report).some(code => ['N2', 'N3', 'API', 'DOC_PATH'].includes(code))));
  assert.equal(result.parsedLines, 0);
});

test('同一文本从原版切换为 Bolt 时清除命令事实缓存', () => {
  const analyzer = new Analyzer();
  const source = fn('foo/a', 'tag @s add WrongTag');
  assert(analyzer.analyze(request([config(), source])).reports.some(report => codes(report).includes('N3')));
  const bolt = analyzer.analyze(request([{ ...source, syntax: 'bolt' }]));
  assert(bolt.reports.every(report => !codes(report).includes('N3')));
  const vanilla = analyzer.analyze(request([source]));
  assert(vanilla.reports.some(report => codes(report).includes('N3')));
});

test('同一文本切换命令树版本、内容和可用状态时重新解析', async () => {
  const analyzer = new Analyzer();
  const source = fn('foo/a', 'tag @s add WrongTag');
  assert(analyzer.analyze(request([config(), source])).reports.some(report => codes(report).includes('N3')));
  const settings = request([]).settings;
  settings[root]!.grammar = undefined;
  const unavailable = analyzer.analyze({ ...request([]), settings });
  assert(unavailable.reports.every(report => !codes(report).includes('N3')));
  assert(unavailable.reports.some(report => codes(report).includes('MC_UNCHECKED')));
  settings[root]!.grammar = await loadTarget('26.3');
  const changed = analyzer.analyze({ ...request([]), settings });
  assert.equal(changed.parsedLines, 1);
  assert(changed.reports.some(report => codes(report).includes('N3')));
  settings[root]!.grammar = commandGrammar('26.3', { type: 'root', children: { say: grammar.tree.children.say } });
  const revised = analyzer.analyze({ ...request([]), settings });
  assert.equal(revised.parsedLines, 1);
  assert(revised.reports.some(report => codes(report).includes('MC_SYNTAX')));
  assert(revised.reports.every(report => !codes(report).includes('N3')));
});

test('缓存命中不重复解析；错误移动到新行后仍有正确诊断坐标', () => {
  const analyzer = new Analyzer();
  const source = fn('foo/a', 'scoreboard players set #a demo nope');
  assert.equal(analyzer.analyze(request([source])).parsedLines, 1);
  const moved = analyzer.analyze(request([{ ...source, version: 2, text: '\n\n' + source.text }]));
  assert.equal(moved.parsedLines, 0);
  assert(moved.reports[0]!.findings.some(finding => finding.code === 'MC_SYNTAX' && finding.line === 2));
});

test('单次命令等级覆盖不改写设置，文件检查只覆盖目标文件', () => {
  const analyzer = new Analyzer();
  const source = fn('foo/a', 'tag @s add WrongTag');
  const other = fn('foo/b', source.text);
  const initial = request([config(), source, other], 3);
  analyzer.analyze(initial);
  const result = analyzer.analyze({ ...request([], 3), level: 0, targetUri: source.uri });
  assert.equal(result.reports.find(report => report.uri === source.uri)?.findings.find(finding => finding.code === 'N3')?.severity, 'information');
  assert.equal(result.reports.find(report => report.uri === other.uri)?.findings.find(finding => finding.code === 'N3')?.severity, 'error');
  const restored = analyzer.analyze(request([], 3));
  assert.equal(restored.reports.find(report => report.uri === source.uri)?.findings.find(finding => finding.code === 'N3')?.severity, 'error');
});

test('execute 链先调用再读临时值时报告 V7；嵌套 schedule 不立即失效', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/b'), fn('foo/a', `scoreboard players set #a demo 1
execute if function demo:foo/b if score #a demo matches 1 run say yes
scoreboard players set #a demo 1
execute as @s run schedule function demo:foo/b 1t
scoreboard players get #a demo`)]));
  const issues = result.reports.find(report => report.uri.endsWith('/foo/a.mcfunction'))!.findings.filter(finding => finding.code === 'V7');
  assert.deepEqual(issues.map(issue => issue.line), [1]);
});

test('operation 赋值不读取旧目标，交换会写入源变量，条件写入不会无条件恢复', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/b'), fn('foo/a', `scoreboard players set #a demo 1
function demo:foo/b
scoreboard players operation #a demo = foo.value demo
scoreboard players get #a demo
function demo:foo/b
execute if entity @s run scoreboard players set #a demo 1
scoreboard players get #a demo`)]));
  const issues = result.reports.find(report => report.uri.endsWith('/foo/a.mcfunction'))!.findings.filter(finding => finding.code === 'V7');
  assert.deepEqual(issues.map(issue => issue.line), [6]);
});

test('26.3 提供器参与引用范围检查，读取提供器保持临时值有效', async () => {
  const source = fn('foo/a', `scoreboard players set ##a demo 1
data modify storage demo:temp foo.value set value 1
compute default integer demo:foo/count/limit
execute store result score #value demo run compute default float demo:foo/ratio
data modify storage demo:temp foo.value set compute default integer demo:foo/count
scoreboard players get ##a demo
data get storage demo:temp foo.value`);
  const input = request([config(), source,
    file('pack/data/demo/context_int_provider/foo/count.json', '{"type":"minecraft:constant","value":1}'),
    file('pack/data/demo/context_int_provider/foo/count/limit.json', '{"type":"minecraft:constant","value":1}'),
    file('pack/data/demo/context_float_provider/foo/ratio.json', '{"type":"minecraft:constant","value":1}')]);
  input.settings[root]!.grammar = await loadTarget('26.3');
  const result = new Analyzer().analyze(input);
  const report = result.reports.find(report => report.uri === source.uri)!;
  assert(report.findings.some(finding => finding.code === 'N13' && finding.line === 2));
  assert(report.findings.every(finding => !['V7', 'MC_SYNTAX', 'MC_UNCHECKED'].includes(finding.code)), JSON.stringify(report.findings));
});
