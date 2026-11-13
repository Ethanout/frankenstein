import { mkdir, writeFile } from 'node:fs/promises';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { componentSchema } from '../dist/src/structure/components.js';
import { readFile } from 'node:fs/promises';
import { applicableSchema } from '../dist/src/structure/schema.js';

const store = new VersionStore('data/version-data/m3-builtin'); const loader = new VersionGrammarLoader(store);
const versions = {};
for (const version of Object.keys((await store.index()).versions)) {
  const { grammar, reason } = await loader.load(version); if (!grammar) { throw Error(reason); }
  const descriptions = grammar.catalogs.structures;
  const evidence = JSON.parse(await readFile('data/version-data/resource-codecs/' + version + '.json', 'utf8'));
  const components = Object.fromEntries(Object.keys(evidence.componentValues.fields).map(id => {
    const root = componentSchema(id, version, grammar);
    const schema = applicableSchema(root, { kind: 'object', properties: [], range: { start: 0, end: 2 } }, root) ?? root;
    return [id, { kind: schema.kind, fields: Object.keys(schema.fields ?? {}).sort(),
      coverage: 'partial', constraints: schema.gap ? [schema.gap] : [], alternatives: schema.alternatives?.length ?? 0 }];
  }));
  versions[version] = { dataIdentity: grammar.dataIdentity, revision: descriptions.revision, evidence: descriptions.evidence,
    types: Object.fromEntries(Object.entries(descriptions.resources).map(([type, entry]) => [type, {
      format: entry.format, coverage: entry.coverage, references: entry.references, constraints: entry.constraints,
    }])), components };
}
await mkdir('data/m3', { recursive: true });
await writeFile('data/m3/resource-capabilities.json', JSON.stringify({ formatVersion: 1, scope: 'static-data-pack-resources', versions }, null, 2) + '\n');
console.log(JSON.stringify(Object.fromEntries(Object.entries(versions).map(([version, entry]) => [version, Object.keys(entry.types).length]))));
