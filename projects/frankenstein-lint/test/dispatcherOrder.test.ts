import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizedChildOrder } from '../tools/version-data/dispatcherOrder.js';
import { parseOwnedCommand } from '../src/parser/commands.js';
import type { CommandTree } from '../src/model/commands.js';

test('dispatcher normalization stabilizes random literal registration while retaining competing argument order', () => {
  const node: CommandTree = { type: 'root', children: {
    z: { type: 'literal', executable: true }, a: { type: 'literal', executable: true },
    first: { type: 'argument', parser: 'brigadier:string', properties: { type: 'word' }, executable: true },
    second: { type: 'argument', parser: 'brigadier:string', properties: { type: 'word' }, executable: true },
  } };
  const left = normalizedChildOrder(node, ['z', 'first', 'a', 'second']);
  assert.deepEqual(left, normalizedChildOrder(node, ['a', 'first', 'z', 'second']));
  const right = normalizedChildOrder(node, ['a', 'second', 'z', 'first']);
  assert.notDeepEqual(left, right);
  for (const [order, expected] of [[left, 'first'], [right, 'second']] as const) {
    const grammar = { version: '26.3', revision: 'order', tree: { ...node, childOrder: order } };
    assert.equal(parseOwnedCommand('unknown', grammar).command?.captures[0]?.name, expected);
    assert.equal(parseOwnedCommand('a', grammar).command?.captures[0]?.name, 'a');
  }
});
