import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { CommandGrammar } from '../src/model/commands.js';
import { parseOwnedCommand } from '../src/parser/commands.js';

interface GraphFixture {
  name: string; tree: CommandGrammar['tree']; samples: { input: string; accepted: boolean; consumed: number;
    nodes: { name: string; start: number; end: number }[]; errors: { offset: number }[] }[];
}
const official = JSON.parse(await readFile(new URL('../../data/parser/official/1.20.5.json', import.meta.url), 'utf8')) as { graphs: GraphFixture[] };

test('bounded traversal agrees with official branch ordering, rollback, redirects and separators', () => {
  assert.equal(official.graphs.length, 5, '缺少官方命令图行为夹具');
  for (const fixture of official.graphs) {
    const grammar: CommandGrammar = { version: '1.20.5', revision: 'official-synthetic-' + fixture.name, tree: fixture.tree };
    for (const sample of fixture.samples) {
      const parsed = parseOwnedCommand(sample.input, grammar); const label = fixture.name + ': ' + JSON.stringify(sample.input);
      assert.equal(parsed.complete, sample.accepted, label);
      assert.equal(parsed.command!.syntax!.consumed, sample.consumed, label + ' cursor');
      assert.deepEqual(parsed.command!.captures.map(capture => ({ name: capture.name, ...capture.range })), sample.nodes, label + ' branch');
      if (sample.errors.length === 1) { assert.equal(parsed.findings[0]?.range.start, sample.errors[0]!.offset, label + ' error'); }
    }
  }
});

test('redirect cycles consume input and excessive nesting reports a budget instead of overflowing the JS stack', () => {
  const tree: CommandGrammar['tree'] = { type: 'root', children: { loop: { type: 'literal', redirect: [] }, done: { type: 'literal', executable: true } } };
  const grammar: CommandGrammar = { version: '26.3', revision: 'cycle', tree };
  assert(parseOwnedCommand('loop '.repeat(100) + 'done', grammar).complete);
  assert.equal(parseOwnedCommand('loop '.repeat(5000) + 'done', grammar).coverageCode, 'RESOURCE_LIMIT');
});
