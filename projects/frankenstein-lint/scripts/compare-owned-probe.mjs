import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { compareProbe } from '../dist/tools/version-data/compareProbe.js';

const root = process.cwd(); const store = new VersionStore(path.join(root, 'data/version-data/m2-builtin'));
const loader = new VersionGrammarLoader(store); const index = await store.index(); const results = [];
for (const version of Object.keys(index.versions)) {
  const loaded = await loader.load(version); if (!loaded.grammar) { throw Error(loaded.reason); }
  const grammar = loaded.grammar;
  const official = JSON.parse(await readFile(path.join(root, 'data/parser/official', version + '.json'), 'utf8'));
  const comparison = compareProbe(grammar, official);
  results.push({ ...comparison, commands: official.results.length, argumentCases: comparison.samples, unsupported: [], mismatches: comparison.differences });
}
await writeFile(path.join(root, '.local/m2/owned-comparison.json'), JSON.stringify(results, null, 2) + '\n');
process.stdout.write(JSON.stringify(results.map(result => ({ version: result.version, commands: result.commands, argumentCases: result.argumentCases,
  mismatches: result.mismatches.length, schemaDeferred: result.reviewed.length, recoveryPositions: result.recovery.length })), null, 2) + '\n');
if (results.some(result => result.mismatches.length)) { process.exitCode = 1; }
