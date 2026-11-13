import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { VersionGrammarLoader } from '../dist/src/hosts/node/versionGrammar.js';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { parameterSpec, validateProperties } from '../dist/src/parser/arguments.js';
import { primitiveArguments } from '../dist/src/parser/primitives.js';
import { CommandReader } from '../dist/src/parser/reader.js';
import { commandDefinitions } from '../dist/src/model/commands.js';
const store = new VersionStore('data/version-data/m2-builtin'); const loader = new VersionGrammarLoader(store);
const index = await store.index(); const variants = new Map(); const gaps = [];
for (const version of Object.keys(index.versions)) {
  const { grammar } = await loader.load(version); if (!grammar) { throw Error(version); }
  const bytes = await readFile('data/parser/official/' + version + '.json'); const report = JSON.parse(bytes);
  const examples = new Map(report.arguments.map(entry => [JSON.stringify(entry.path), entry.samples]));
  const seen = new Set();
  for (const definition of commandDefinitions(grammar.tree)) {
    if (!definition.parser) { continue; }
    const properties = Object.fromEntries(Object.entries(definition.properties ?? {}).sort(([a], [b]) => a.localeCompare(b)));
    const key = definition.parser + ':' + JSON.stringify(properties);
    const spec = parameterSpec(definition.parser);
    const variant = variants.get(key) ?? { parser: definition.parser, properties,
      implementation: 'src/parser/' + (primitiveArguments[definition.parser] ? 'primitives.ts' : 'arguments.ts'), versions: {}, fixtures: {} };
    (variant.versions[version] ??= []).push(definition.id); variants.set(key, variant);
    if (seen.has(key)) { continue; } seen.add(key);
    const samples = examples.get(definition.id) ?? [];
    variant.fixtures[version] = samples.map(sample => {
      const reader = new CommandReader(sample.input, version); let accepted = false; let error; let errorOffset;
      try { if (!spec) { throw Error('UNIMPLEMENTED'); } validateProperties(spec, properties, 0); spec.parse(reader, properties, { version, catalogs: grammar.catalogs }); accepted = reader.end && reader.cursor > 0; }
      catch (failure) { error = failure.message; errorOffset = failure.offset; }
      return { input: sample.input, officialAccepted: sample.accepted, officialConsumed: sample.consumed, officialError: sample.errorOffset,
        accepted, consumed: reader.cursor, errorOffset, error };
    });
    const positive = samples.some(sample => sample.accepted); const negative = samples.some(sample => !sample.accepted);
    if (!spec || !positive || !negative) { gaps.push({ version, parser: definition.parser, properties, implementation: !!spec, positive, negative }); }
  }
}
const matrix = { formatVersion: 1, status: 'candidate', variants: [...variants.values()], gaps };
await mkdir('data/parser', { recursive: true });
await writeFile('data/parser/parameter-matrix.json', JSON.stringify(matrix, null, 2) + '\n');
const digest = createHash('sha256').update(JSON.stringify(matrix)).digest('hex');
process.stdout.write(JSON.stringify({ variants: variants.size, versions: Object.keys(index.versions).length, gaps, digest }, null, 2) + '\n');
