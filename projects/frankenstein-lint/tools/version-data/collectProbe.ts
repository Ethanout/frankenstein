import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { runCommandProbe } from './commandProbe.js';
import { commonCommands, providerCommands } from '../../test/fixtures/commandCases.js';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import type { CommandTreeNode } from '../../src/model/commands.js';
import { boundedRead } from '../../src/hosts/node/versionStore.js';
import type { OfficialInput } from './official.js';
import { sha256 } from '../../src/version/validate.js';

export async function collectCommandProbe(options: { root: string; input: OfficialInput; source: string; extraction: string; java: string; output: string; cache: string }) {
const { root, input: target, output, java } = options;
const version = target.id;
await mkdir(output, { recursive: true });
const cases = [...commonCommands, ...(version === '26.3' ? providerCommands : []), 'say', 'execute run',
  'scoreboard players set #a demo nope', 'scoreboard players set #a demo 2147483648', 'tp @s ~ ~ ~', 'tp @s ~ ^ ~'];
const corpus: Record<string, string[]> = JSON.parse(await readFile(path.join(root, 'data/parser/cases.json'), 'utf8'));
const bundle = await new VersionStore(options.source).load(version);
const registryRef = bundle.manifest.content['catalogs/registries']!;
const registryBytes = await boundedRead(path.join(options.source, 'objects', registryRef.sha256 + '.json'), registryRef.size);
if (sha256(registryBytes) !== registryRef.sha256) { throw Error('参数夹具目录身份不符。'); }
const registries = JSON.parse(registryBytes.toString('utf8'));
const argumentCases: Record<string, string[]> = {};
const collect = (node: CommandTreeNode, parts: string[]) => {
  if (node.parser) {
    const registry = typeof node.properties?.registry === 'string' ? node.properties.registry : undefined;
    const entries: string[] = registry ? [...new Set<string>([...(registries.builtin[registry]?.entries ?? []), ...(registries.dynamic[registry]?.entries ?? [])])] : [];
    const numeric = node.parser.startsWith('brigadier:') && ['integer', 'float', 'double'].includes(node.parser.slice(10));
    const minimum = typeof node.properties?.min === 'number' ? node.properties.min : 0;
    const maximum = typeof node.properties?.max === 'number' ? node.properties.max : minimum;
    argumentCases[JSON.stringify(parts)] = [...(corpus[node.parser] ?? []), ...(corpus['syntax-extra:' + node.parser] ?? []), ...(corpus['array-extra:' + node.parser] ?? []), ...(registry ? corpus['registry:' + registry] ?? [] : []), ...entries.slice(0, 3),
      ...(numeric ? [String(minimum), String(maximum)] : [])];
  }
  for (const [name, child] of Object.entries(node.children ?? {})) { collect(child, [...parts, name]); }
};
collect(bundle.commands, []);
const report = await runCommandProbe({ directory: options.extraction, output, java, cases, argumentCases,
  mappings: target.mappings, cache: options.cache, sourceRoot: path.join(root, 'tools/version-data') });
await writeFile(path.join(output, 'evidence.json'), JSON.stringify({ version, javaMajor: target.javaMajor,
  sources: { serverSha1: target.server.sha1, mappingsSha1: target.mappings?.sha1 }, mode: 'parse-only-no-world', report }, null, 2) + '\n');
const summary = report as { results: { accepted?: boolean; contextFailure?: string }[]; redirects: unknown[]; arguments: unknown[] };
if (summary.results.some(result => result.contextFailure)) { throw Error('官方命令对照发生上下文失败：' + version); }
return { version, cases: summary.results.length, contextFailures: 0, redirects: summary.redirects.length, arguments: summary.arguments.length, output };
}
