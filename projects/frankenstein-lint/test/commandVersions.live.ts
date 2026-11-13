import { test } from 'node:test';
import assert from 'node:assert/strict';
import metadata from '../src/data/command-effects.json' with { type: 'json' };
import targets from '../data/version-data/targets.json' with { type: 'json' };
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { fileURLToPath } from 'node:url';
import { parseOwnedCommand as parseCommand } from '../src/parser/commands.js';
import { commandEffects, matchesEffectPath } from '../src/core/commandEffects.js';
import { commonCommands, providerCommands } from './fixtures/commandCases.js';

/** Official extraction is a separate maintainer job; consuming all builtin versions is offline. */
test('全部目标正式版本的官方内置命令图与效果路径契约', async context => {
  const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))));
  for (const version of targets) {
    await context.test(version, async () => {
      const loaded = await loader.load(version); assert(loaded.grammar, loaded.reason);
      const grammar = loaded.grammar;
      const paths = new Set<string>();
      for (const text of [...commonCommands, ...(version === '26.3' ? providerCommands : [])]) {
        const parsed = parseCommand(text, grammar);
        assert(parsed.complete, `${text}: ${JSON.stringify({ findings: parsed.findings, unchecked: parsed.unchecked })}`);
        for (const child of parsed.command!.captures) { paths.add(child.path.join('/')); }
        const facts = commandEffects(text, parsed.command!);
        if (text.includes('compute ')) { assert.equal(facts.calls.length, 0); }
      }
      for (const rule of metadata.rules) {
        if (rule.path.includes('compute') && version !== '26.3') { continue; }
        assert([...paths].some(path => matchesEffectPath(rule.path, path.split('/'))), `效果映射未覆盖实际路径：${rule.path}`);
      }
    });
  }
});
