import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Analyzer } from '../src/rules/analyzer.js';
import type { AnalyzeRequest, CheckLevel, FileInput } from '../src/core/model.js';

const root = 'file:///workspace';
const file = (path: string, text = '', version = 1): FileInput => ({ uri: `${root}/${path}`, text, version });
const fn = (id: string, text = '', pack = 'pack') => file(`${pack}/data/demo/function/${id}.mcfunction`, text);
const config = (text = '', pack = 'pack') => file(`${pack}/frank.txt`, `style frankenstein\napi_form tag\n${text}`);
const request = (files: FileInput[], level?: CheckLevel): AnalyzeRequest => ({ id: 1, files, deleted: [], settings: { [root]: { enabled: true, forceStyle: false, level } } });
const codes = (report: { findings: { code: string }[] } | undefined) => report?.findings.map(x => x.code) ?? [];

test('项目规范是 opt-in，显式等级覆盖 frank.txt，level 1 隐藏建议', () => {
  const long = fn('foo/bar/sub/extra');
  assert(!new Analyzer().analyze(request([long])).reports.some(x => codes(x).includes('N9')));
  assert(new Analyzer().analyze(request([config('level 3'), long], 2)).reports.some(x => codes(x).includes('N9')));
  assert(!new Analyzer().analyze(request([config('level 3'), long], 1)).reports.some(x => codes(x).includes('N9')));
});
test('方法计数不包括中间过程，删除后清除旧 N26 和入口诊断', () => {
  const analyzer = new Analyzer();
  const methods = Array.from({ length: 13 }, (_, i) => fn(`foo/method_${i}`));
  const initial = analyzer.analyze(request([config(), ...methods, fn('foo/method_0/step')]));
  assert.equal(initial.reports.filter(x => codes(x).includes('N26')).length, 13);
  const changed = analyzer.analyze({ ...request([]), deleted: [methods[12]!.uri] });
  assert(changed.reports.every(x => !codes(x).includes('N26')));
});
test('空名入口满足 N24；同包入口风格混用报告 N7', () => {
  const valid = new Analyzer().analyze(request([config(), fn('foo/bar/'), fn('foo/bar/step')]));
  assert(valid.reports.every(x => !codes(x).includes('N24')));
  const mixed = new Analyzer().analyze(request([config(), fn('foo/bar/'), fn('foo/other')]));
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
test('接口清单验证存在性，跨包仅在已知清单下判断 C7', () => {
  const api = file('other/api.txt', 'version 1.0.0\ndemo:foo/public');
  const result = new Analyzer().analyze(request([config('', 'pack'), fn('local/a', 'function demo:foo/private'),
    fn('foo/public', '', 'other'), fn('foo/private', '', 'other'), api]));
  assert(result.reports.some(x => codes(x).includes('C7')));
  assert(new Analyzer().analyze(request([config(), fn('local/a', 'function unknown:foo/private')])).reports.every(x => !codes(x).includes('C7')));
});
test('宏参数通过上游提取，D13/D14 支持按等级启用', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', '#> demo:foo/a\n# 描述\n\n$say $(hello)')]));
  assert(result.reports.some(x => codes(x).includes('D13') && codes(x).includes('D14')));
});
test('接口文档、弃用调用和不存在的 API 各自报告', () => {
  const result = new Analyzer().analyze(request([config(), file('pack/api.txt', 'version 1.0.0\ndemo:foo/a\ndemo:foo/missing'),
    fn('foo/a'), fn('foo/deprecated', '#>\n# @deprecated\n# 用 other 替代，2.0.0 删除。'), fn('foo/caller', 'function demo:foo/deprecated')]));
  assert(result.reports.some(x => codes(x).includes('D1')));
  assert(result.reports.some(x => codes(x).includes('C13')));
  assert(result.reports.some(x => codes(x).includes('API')));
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
test('tag 形式接口也校验对方清单；实体 tag 必须以点号接命名空间', () => {
  const result = new Analyzer().analyze(request([config(), fn('foo/a', 'function #other:foo/wrapper\ntag @s add demo:wrong'),
    file('other/data/other/tags/function/foo/wrapper.json', '{"values":[]}'), file('other/api.txt', 'version 1.0.0')]));
  assert(result.reports.some(x => codes(x).includes('C7')));
  assert(result.reports.some(x => codes(x).includes('N3')));
});

test('Bolt 只检查 frank 文档，Python 字符串不产生伪命令或接口缺失诊断', () => {
  const source = { ...fn('Bad/Name', '#>\n# @output\n#\ncontent = """\ntag @s add WrongTag\n"""'), syntax: 'bolt' as const };
  const api = file('pack/api.txt', 'version 1.0.0\ndemo:generated/function');
  const result = new Analyzer().analyze(request([config(), source, api, file('pack/helper.bolt', 'from bolt_expressions import Data')]));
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
