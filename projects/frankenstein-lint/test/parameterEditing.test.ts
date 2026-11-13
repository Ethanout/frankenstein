import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { LanguageService } from '../src/service/languageService.js';
import { ownedBackend } from '../src/parser/backend.js';
import { VersionStore } from '../src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../src/hosts/node/versionGrammar.js';
import { parseOwnedCommand } from '../src/parser/commands.js';
import type { CommandGrammar, JsonValue } from '../src/model/commands.js';

const loader = new VersionGrammarLoader(new VersionStore(fileURLToPath(new URL('../../data/version-data/m2-builtin', import.meta.url))));
const uri = 'file:///parameters/example.mcfunction';
function query(grammar: CommandGrammar, parser: string, input: string, properties: Record<string, JsonValue> = {}) {
  const service = new LanguageService(ownedBackend);
  const synthetic: CommandGrammar = { ...grammar, tree: { type: 'root', children: { probe: { type: 'literal', children: {
    value: { type: 'argument', parser, properties, executable: true },
  } } } } };
  const text = 'probe ' + input;
  service.updateDocuments([{ uri, version: 1, text }]);
  service.setProjectContext({ 'file:///parameters': { grammar: synthetic, enabled: true, forceStyle: false } });
  const completion = service.getCompletions(uri, text.length)!;
  const hover = service.getHover(uri, Math.max(6, text.length - 1))!;
  service.dispose();
  return { completion, hover, synthetic, text };
}

test('parameter families recover valid candidates and exact replacement ranges in each grammar era', async () => {
  for (const version of ['1.20.5', '1.21.4', '1.21.5', '1.21.11', '26.2', '26.3']) {
    const { grammar } = await loader.load(version); assert(grammar);
    const cases = [
      ['brigadier:bool', 'tr', 'true', ''],
      ['minecraft:vec3', '', '~ ~ ~', ''],
      ['minecraft:entity', '@e[so', 'sort=', 'nearest]'],
      ['minecraft:entity', '@e[scores={a=', '0', '}]'],
      ['minecraft:entity', '@e[advancements={demo:a={criterion=', 'true', '}}]'],
      ['minecraft:entity', '@e[type=pi', 'minecraft:pig', ']'],
      ['minecraft:block_state', 'oak_log[axis=', 'x', ']'],
      ['minecraft:item_predicate', '*[custom_da', 'minecraft:custom_data', ']'],
      ['minecraft:nbt_tag', '{a:tr', 'true', '}'],
      ['minecraft:nbt_tag', '[fa', 'false', ']'],
    ];
    for (const [parser, input, wanted, closing] of cases) {
      const result = query(grammar, parser!, input!, parser === 'minecraft:entity' ? { amount: 'multiple', type: 'entities' } : {});
      const candidate = result.completion.items.find(item => item.text === wanted);
      assert(candidate, `${version} ${parser} ${input}: ${JSON.stringify(result.completion)}`);
      const edited = result.text.slice(0, candidate.range.start) + candidate.text + result.text.slice(candidate.range.end) + closing;
      assert(parseOwnedCommand(edited, result.synthetic).complete, `${version}: ${edited}`);
    }
    const numeric = query(grammar, 'brigadier:integer', '', { min: 1, max: 5 });
    assert(numeric.completion.items.some(item => item.text === '1'));
    const invalid = query(grammar, 'brigadier:integer', '99', { min: 1, max: 5 });
    assert(invalid.hover.entries.some(entry => entry.text.includes('min: 1') && entry.text.includes('max: 5')));
  }
});

test('nested candidates expose missing directories and do not invent JSON property schemas', async () => {
  const { grammar } = await loader.load('26.3'); assert(grammar);
  const partial = { ...grammar, catalogs: { registries: {}, components: [] } };
  const missing = query(partial, 'minecraft:entity', '@e[type=');
  assert.equal(missing.completion.complete, false);
  assert(missing.completion.reason?.includes('minecraft:entity_type'));
  assert.equal(query(grammar, 'minecraft:component', '{').completion.items.length, 0);
  const scores = query(grammar, 'minecraft:entity', '@e[scores={a=');
  assert(!scores.completion.items.some(item => item.text === 'true'));
});
