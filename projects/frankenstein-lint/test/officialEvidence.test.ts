import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { compareProbe, type OfficialProbeReport } from '../tools/version-data/compareProbe.js';
import { fileURLToPath } from 'node:url';
import targets from '../data/version-data/targets.json' with { type: 'json' };
import { commandFragments } from '../src/parser/fragments.js';
import { trimFunctionEnd } from '../src/parser/lexical.js';
import { parseOwnedCommand } from '../src/parser/commands.js';

test('全部19版本离线官方证据：命令选择、消费范围及各参数变体；M3差异必须发布结构缺口', async context => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))));
  for (const version of targets) {
    await context.test(version, async () => {
      const { grammar, reason } = await loader.load(version); assert(grammar, reason);
      const report = JSON.parse(await readFile(new URL('../../data/parser/official/' + version + '.json', import.meta.url), 'utf8')) as OfficialProbeReport;
      const comparison = compareProbe(grammar, report);
      assert.equal(comparison.differences.length, 0, JSON.stringify(comparison.differences.slice(0, 5), null, 2));
      const variants = new Map<string, boolean[]>();
      for (const argument of report.arguments) {
        let node = grammar.tree;
        for (const part of argument.path) { node = node.children![part] as typeof node; }
        const key = node.parser + JSON.stringify(node.properties ?? {});
        variants.set(key, [...(variants.get(key) ?? []), ...argument.samples.map(sample => sample.accepted)]);
      }
      for (const [variant, outcomes] of variants) { assert(outcomes.includes(true) && outcomes.includes(false), '缺少官方正反例：' + variant); }
    });
  }
});

test('19版本官方函数加载语义：续行、宏声明、独立命令和Java行首尾裁剪', async () => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))));
  for (const version of targets) {
    const { grammar } = await loader.load(version); assert(grammar);
    const report = JSON.parse(await readFile(new URL('../../data/parser/official/' + version + '.json', import.meta.url), 'utf8')) as {
      functions: { lines: string[]; accepted: boolean; parsedCommands: string[] }[];
    };
    for (const sample of report.functions) {
      const fragments = commandFragments({ uri: 'file:///probe.mcfunction', version: 1, text: sample.lines.join('\n') });
      const commands = fragments.filter(fragment => fragment.kind === 'command');
      const parsed: string[] = []; let accepted = true;
      for (const fragment of commands) {
        if (fragment.unfinishedContinuation) { accepted = false; break; }
        const text = trimFunctionEnd(fragment.text);
        const result = parseOwnedCommand(text, grammar);
        if (!text.startsWith('$')) { parsed.push(text); }
        if (!result.complete && result.command?.syntax?.status !== 'dynamic') { accepted = false; break; }
      }
      assert.deepEqual(parsed, sample.parsedCommands, `${version}: ${JSON.stringify(sample.lines)}`);
      assert.equal(accepted, sample.accepted, `${version}: ${JSON.stringify(sample.lines)}`);
    }
  }
});
