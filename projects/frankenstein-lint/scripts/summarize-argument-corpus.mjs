import { readFile, writeFile } from 'node:fs/promises';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
const loader = new VersionGrammarLoader(new VersionStore('data/version-data/m2-builtin'));
const versions = process.argv.slice(2); const report = [];
for (const version of versions) {
  const official = JSON.parse(await readFile('.local/m2/official/' + version + '/result.json', 'utf8'));
  const { grammar } = await loader.load(version);
  const seen = new Set();
  for (const argument of official.arguments) {
    let node = grammar.tree; for (const part of argument.path) { node = node.children[part]; }
    const key = node.parser + JSON.stringify(node.properties ?? {});
    if (seen.has(key)) { continue; } seen.add(key);
    report.push({ version, parser: node.parser, properties: node.properties, path: argument.path, samples: argument.samples.map(sample => ({ input: sample.input, accepted: sample.accepted, consumed: sample.consumed, error: sample.error })) });
  }
}
await writeFile('.local/m2/argument-corpus-summary.json', JSON.stringify(report, null, 2) + '\n');
await writeFile('.local/m2/argument-corpus-compact.jsonl', report.map(entry => JSON.stringify({ version: entry.version, parser: entry.parser, properties: entry.properties,
  samples: entry.samples.map(sample => [sample.input, sample.accepted, sample.consumed]) })).join('\n') + '\n');
