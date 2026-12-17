import { mkdir, writeFile } from 'node:fs/promises';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { commandDefinitions } from '../dist/src/model/commands.js';
import { effectClassification } from '../dist/src/analysis/coverage.js';
import { analysisRevision } from '../dist/src/analysis/model.js';

const store = new VersionStore('data/version-data/m3-builtin');
const loader = new VersionGrammarLoader(store); const versions = [];
for (const version of Object.keys((await store.index()).versions)) {
  const loaded = await loader.load(version); if (!loaded.grammar) { throw Error(loaded.reason); }
  const branches = commandDefinitions(loaded.grammar.tree).filter(definition => definition.executable || definition.redirect !== undefined)
    .map(definition => ({ definitionId: definition.id, parser: definition.parser, properties: definition.properties, redirect: definition.redirect, ...effectClassification(definition.path) }));
  const counts = Object.fromEntries([...new Set(branches.map(branch => branch.classification))].map(kind => [kind, branches.filter(branch => branch.classification === kind).length]));
  versions.push({ version, dataIdentity: loaded.dataIdentity, commandRevision: loaded.grammar.revision, branches, counts });
}
if (versions.length !== 19) { throw Error('Expected all 19 exact targets.'); }
await mkdir('data/m5', { recursive: true });
await writeFile('data/m5/effect-matrix.json', JSON.stringify({ revision: analysisRevision, scope: 'Direct command effects; classified unknown is a gap, never full state support.', versions }, null, 2) + '\n');
process.stdout.write(JSON.stringify(versions.map(({ version, branches, counts }) => ({ version, branches: branches.length, counts }))) + '\n');
