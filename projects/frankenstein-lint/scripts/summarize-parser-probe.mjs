import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd(); const version = process.argv[2] ?? '1.21.4';
const builtin = path.join(root, 'data/version-data/builtin');
const index = JSON.parse(await readFile(path.join(builtin, 'index.json'), 'utf8'));
const manifest = JSON.parse(await readFile(path.join(builtin, 'manifests', index.versions[version].manifest + '.json'), 'utf8'));
const tree = JSON.parse(await readFile(path.join(builtin, 'objects', manifest.content.commands.sha256 + '.json'), 'utf8'));
const report = JSON.parse(await readFile(path.join(root, '.local/m2/official', version, 'result.json'), 'utf8'));
const result = {};
for (const argument of report.arguments) {
  let node = tree;
  for (const segment of argument.path) { node = node.children[segment]; }
  const key = node.parser + ' ' + JSON.stringify(node.properties ?? {});
  result[key] ??= { class: argument.class, examples: argument.examples, samples: argument.samples, path: argument.path };
}
await writeFile(path.join(root, '.local/m2', 'argument-examples-' + version + '.json'), JSON.stringify(result, null, 2) + '\n');
process.stdout.write('参数样例汇总完成：' + Object.keys(result).length + '\n');
