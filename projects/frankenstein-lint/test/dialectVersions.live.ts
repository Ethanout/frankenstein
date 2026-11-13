import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import targets from '../data/version-data/targets.json' with { type: 'json' };
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';

test('Bolt and Beet Python share exact offline command data across all 19 targets', async context => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m3-builtin', import.meta.url))));
  for (const version of targets) {
    await context.test(version, async () => {
      const loaded = await loader.load(version); assert(loaded.grammar, loaded.reason);
      const service = new LanguageService(ownedBackend); const root = 'file:///dialect-version';
      const bolt = { uri: root + '/data/demo/function/case.bolt', version: 1, text: '# 中文😀\r\nfor i in range(2):\r\n    give @s minecraft:sto\r\n    say hello\r\n' };
      const python = { uri: root + '/generator.py', version: 1, text: 'from beet import Function\r\nf = Function("give @s minecraft:sto")' };
      try {
        service.updateDocuments([bolt, python]); service.setProjectContext({ [root]: { enabled: true, forceStyle: false, grammar: loaded.grammar } });
        for (const file of [bolt, python]) {
          const at = file.text.indexOf('minecraft:sto') + 'minecraft:sto'.length;
          const completion = service.getCompletions(file.uri, at);
          assert(completion?.items.some(item => item.text === 'minecraft:stone' && file.text.slice(item.range.start, item.range.end) === 'minecraft:sto'));
          const tokens = service.getSemanticTokens(file.uri)?.tokens ?? [];
          assert(tokens.some(token => file.text.slice(token.range.start, token.range.end) === 'give'));
          assert(service.getHover(file.uri, file.text.indexOf('give') + 1)?.entries.length);
        }
        service.analyze();
        assert.equal(service.getReport(bolt.uri)?.context.target, version);
        assert(service.getDocument(bolt.uri)?.program.events.every(event => event.kind === 'unknown'));
      } finally { service.dispose(); }
    });
  }
});
