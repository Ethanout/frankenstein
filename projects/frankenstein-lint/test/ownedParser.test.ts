import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOwnedCommand } from '../src/parser/commands.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { commandEffects } from '../src/core/commandEffects.js';
import type { CommandGrammar } from '../src/model/commands.js';

const loaded = await new VersionGrammarLoader(new VersionStore(path.resolve(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))))).load('1.21.4');
if (!loaded.grammar) { throw Error(loaded.reason); }
const grammar = loaded.grammar;

test('owned graph follows aliases and nested redirects without losing definition bindings', () => {
  const command = 'execute store result score #a demo run function demo:foo/bar';
  assert(parseOwnedCommand(command, grammar).complete);
  const nested = parseOwnedCommand('execute run say hello', grammar);
  assert(nested.complete, JSON.stringify(nested));
  assert(nested.command!.trace.some(step => step.transition === 'redirect'));
  assert(nested.command!.captures.some(capture => capture.path.join('/') === 'say/message'));
  const call = parseOwnedCommand('function demo:foo/bar', grammar);
  assert(call.complete);
  assert.equal(commandEffects('function demo:foo/bar', call.command!).calls[0]?.value, 'demo:foo/bar');
});
test('owned parser distinguishes executable, incomplete, unknown parser and bad properties', () => {
  for (const text of ['say', 'execute run']) {
    assert.equal(parseOwnedCommand(text, grammar).command?.syntax?.status, 'incomplete');
  }
  assert(parseOwnedCommand('say hello', grammar).complete);
  assert.equal(parseOwnedCommand('no_such_command', grammar).command?.syntax?.status, 'invalid');
  const custom: CommandGrammar = { version: '26.3', revision: 'test', tree: { type: 'root', children: {
    check: { type: 'literal', children: { value: { type: 'argument', parser: 'brigadier:integer', properties: { unknown: true }, executable: true } } },
  } } };
  assert.equal(parseOwnedCommand('check 1', custom).coverageCode, 'UNSUPPORTED_PARSER');
});
test('integer boundaries, coordinate mixing, quoted strings and trailing input are rejected', () => {
  const tree: CommandGrammar = { version: '26.3', revision: 'test', tree: { type: 'root', children: {
    int: { type: 'literal', children: { value: { type: 'argument', parser: 'brigadier:integer', executable: true } } },
    pos: { type: 'literal', children: { value: { type: 'argument', parser: 'minecraft:vec3', executable: true } } },
    text: { type: 'literal', children: { value: { type: 'argument', parser: 'brigadier:string', properties: { type: 'phrase' }, executable: true } } },
  } } };
  for (const text of ['int 2147483647', 'int -2147483648', 'pos ^ ^1 ^', 'text "hello world"']) {
    assert(parseOwnedCommand(text, tree).complete, text);
  }
  for (const text of ['int 2147483648', 'int 1e2', 'int 1.5', 'pos ~ ^ ~', 'text "unfinished', 'text hello extra']) {
    assert(!parseOwnedCommand(text, tree).complete, text);
  }
});
