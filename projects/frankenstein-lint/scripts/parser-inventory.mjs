import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const builtin = path.join(root, 'data/version-data/builtin');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function object(directory, hash) {
  const bytes = await readFile(path.join(builtin, directory, hash + '.json'));
  if (digest(bytes) !== hash) { throw Error('参数清单输入身份不符：' + hash); }
  return JSON.parse(bytes.toString('utf8'));
}
const index = JSON.parse(await readFile(path.join(builtin, 'index.json'), 'utf8'));
const parsers = {};
for (const [version, reference] of Object.entries(index.versions)) {
  const manifest = await object('manifests', reference.manifest);
  const tree = await object('objects', manifest.content.commands.sha256);
  const pending = [{ node: tree, path: [] }];
  while (pending.length) {
    const { node, path: definition } = pending.pop();
    if (node.parser) {
      const family = parsers[node.parser] ??= { variants: {} };
      const properties = Object.fromEntries(Object.entries(node.properties ?? {}).sort(([a], [b]) => a.localeCompare(b)));
      const key = JSON.stringify(properties);
      const variant = family.variants[key] ??= { properties, versions: {} };
      (variant.versions[version] ??= []).push(JSON.stringify(definition));
    }
    for (const [name, child] of Object.entries(node.children ?? {})) { pending.push({ node: child, path: [...definition, name] }); }
  }
}
const families = Object.fromEntries(Object.entries(parsers).sort(([a], [b]) => a.localeCompare(b)).map(([id, family]) => [id,
  { variants: Object.values(family.variants).sort((a, b) => JSON.stringify(a.properties).localeCompare(JSON.stringify(b.properties)))
    .map(variant => ({ ...variant, versions: Object.fromEntries(Object.entries(variant.versions).sort(([a], [b]) => a.localeCompare(b))
      .map(([version, definitions]) => [version, definitions.sort()])) })) }]));
const result = { formatVersion: 1, source: 'locked-official-command-graphs', versions: Object.keys(index.versions).sort(), families };
const directory = path.join(root, '.local/m2'); await mkdir(directory, { recursive: true });
await writeFile(path.join(directory, 'parameter-inventory.json'), JSON.stringify(result, null, 2) + '\n');
process.stdout.write(JSON.stringify({ versions: result.versions.length, families: Object.keys(families).length,
  parsers: Object.fromEntries(Object.entries(families).map(([id, family]) => [id, family.variants.map(v => v.properties)])) }, null, 2) + '\n');
