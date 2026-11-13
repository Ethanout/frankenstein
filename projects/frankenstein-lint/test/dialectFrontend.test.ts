import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DialectService } from '../src/dialect/service.js';
import type { DialectFrontend } from '../src/dialect/frontends.js';
import { ownedBackend } from '../src/parser/backend.js';
import { commandFragments } from '../src/parser/fragments.js';
import type { CommandGrammar } from '../src/model/commands.js';

test('an independent static frontend reuses command editing without modifying the service dispatcher', () => {
  const grammar: CommandGrammar = { version: '26.3', revision: 'fixture', tree: { type: 'root', children: { ping: { type: 'literal', executable: true } } } };
  let calls = 0;
  const frontend: DialectFrontend = { id: 'test-dialect', revision: '1', matches: file => file.uri.endsWith('.fixture'), parse(file) {
    calls++;
    return { revision: '1', language: 'bolt', symbols: [], tokens: [], findings: [], coverage: [],
      commands: commandFragments(file).map(fragment => ({ ...fragment, conditional: true, holes: [] })) };
  } };
  const service = new DialectService(ownedBackend, [frontend]);
  const file = { uri: 'file:///test/command.fixture', text: 'ping', version: 1 };
  const result = service.analyze(file, grammar);
  assert.equal(result.findings.length, 0); assert(result.tokens.some(token => token.kind === 'keyword'));
  assert([...result.parsed.values()].every(parsed => parsed.complete));
  assert.equal(service.analyze(file, grammar), result); assert.equal(calls, 1);
  service.analyze({ ...file, version: 2, text: 'invalid' }, grammar); assert.equal(calls, 2);
  assert.throws(() => new DialectService(ownedBackend, [frontend, frontend]), /Duplicate/);
});
