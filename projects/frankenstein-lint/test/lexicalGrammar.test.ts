import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import textmate from 'vscode-textmate';
import oniguruma from 'vscode-oniguruma';

test('TextMate基础高亮独立于版本上下文和语义服务，在真实Oniguruma引擎中可用', async () => {
  const require = createRequire(import.meta.url);
  await oniguruma.loadWASM(await readFile(require.resolve('vscode-oniguruma/release/onig.wasm')));
  const registry = new textmate.Registry({ onigLib: Promise.resolve({ createOnigScanner: sources => new oniguruma.OnigScanner(sources),
    createOnigString: value => new oniguruma.OnigString(value) }), loadGrammar: async () => textmate.parseRawGrammar(
      await readFile(new URL('../../syntaxes/mcfunction.tmLanguage.json', import.meta.url), 'utf8'), 'mcfunction.json') });
  try {
    const grammar = await registry.loadGrammar('source.frank-mcfunction'); assert(grammar);
    const inputs = [
      ['execute as @e run give @s minecraft:stone 1', 'execute', 'keyword.control'],
      ['execute as @e run give @s minecraft:stone 1', '@e', 'variable.other.selector'],
      ['give @s minecraft:stone 1', 'minecraft:stone', 'entity.name.type.resource'],
      ['$tellraw @s {"text":"$(value)"}', '$(value)', 'variable.other.macro'],
      ['# 中文😀', '# 中文😀', 'comment.line'],
      ['say hello\\', '\\', 'punctuation.separator.continuation'],
    ];
    for (const [input, expected, scope] of inputs) {
      const tokens = grammar.tokenizeLine(input!, textmate.INITIAL).tokens;
      assert(tokens.some(token => input!.slice(token.startIndex, token.endIndex) === expected && token.scopes.some(value => value.startsWith(scope!))),
        JSON.stringify({ input, expected, scope, tokens }));
    }
  } finally { registry.dispose(); }
});

test('Bolt TextMate grammar highlights keywords, literals and nested vanilla commands without semantic tokens', async () => {
  const registry = new textmate.Registry({ onigLib: Promise.resolve({ createOnigScanner: sources => new oniguruma.OnigScanner(sources),
    createOnigString: value => new oniguruma.OnigString(value) }), loadGrammar: async scope => {
      const name = scope === 'source.frank-bolt' ? 'bolt' : 'mcfunction';
      return textmate.parseRawGrammar(await readFile(new URL(`../../syntaxes/${name}.tmLanguage.json`, import.meta.url), 'utf8'), name + '.json');
    } });
  try {
    const grammar = await registry.loadGrammar('source.frank-bolt'); assert(grammar);
    for (const [line, text, scope] of [['for i in range(3):', 'for', 'keyword.control.bolt'], ['value = 3.5', '3.5', 'constant.numeric.bolt'],
      ['message = "hello"', 'hello', 'string.quoted.double.bolt'], ['    give @s minecraft:stone', 'give', 'keyword.control']]) {
      assert(grammar.tokenizeLine(line!, textmate.INITIAL).tokens.some(token => line!.slice(token.startIndex, token.endIndex).includes(text!) && token.scopes.some(value => value.startsWith(scope!))), line);
    }
  } finally { registry.dispose(); }
});
test('header base scopes preserve prose as comments and selectively mark tags and IDs in both languages', async () => {
  const registry = new textmate.Registry({ onigLib: Promise.resolve({ createOnigScanner: sources => new oniguruma.OnigScanner(sources), createOnigString: value => new oniguruma.OnigString(value) }), loadGrammar: async scope => {
    const name = scope === 'source.frank-bolt' ? 'bolt' : 'mcfunction';
    return textmate.parseRawGrammar(await readFile(new URL(`../../syntaxes/${name}.tmLanguage.json`, import.meta.url), 'utf8'), name + '.json');
  } });
  try {
    for (const scope of ['source.frank-mcfunction', 'source.frank-bolt']) {
      const grammar = (await registry.loadGrammar(scope))!; let stack = textmate.INITIAL;
      const first = grammar.tokenizeLine('#> demo:math/inc', stack); stack = first.ruleStack;
      assert(first.tokens.some(token => token.scopes.includes('entity.name.function.frank')));
      const prose = grammar.tokenizeLine('# 中文😀 is green', stack); stack = prose.ruleStack;
      assert(prose.tokens.every(token => token.scopes.includes('comment.block.documentation.frank')));
      const tag = grammar.tokenizeLine('# @custom', stack); stack = tag.ruleStack;
      assert(tag.tokens.some(token => token.scopes.includes('storage.type.annotation.frank')));
      stack = grammar.tokenizeLine('', stack).ruleStack;
      assert(!grammar.tokenizeLine('# @input ordinary', stack).tokens.some(token => token.scopes.includes('storage.type.annotation.frank')));
    }
  } finally { registry.dispose(); }
});
