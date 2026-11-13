import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { commandDefinitions } from '../../src/model/commands.js';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { canonical } from './canonical.js';

export async function diffBundles(directory: string, before: string, after: string) {
  const store = new VersionStore(directory); const [a, b] = await Promise.all([store.load(before), store.load(after)]);
  const left = new Map(commandDefinitions(a.commands).map(d => [d.id, d]));
  const right = new Map(commandDefinitions(b.commands).map(d => [d.id, d]));
  const commands = {
    added: [...right.keys()].filter(id => !left.has(id)), removed: [...left.keys()].filter(id => !right.has(id)),
    changed: [...right.keys()].filter(id => left.has(id) && canonical(left.get(id)) !== canonical(right.get(id))).map(id => ({ id,
      fields: ['parser','properties','redirect','executable','children'].filter(field => canonical((left.get(id) as any)[field] ?? null) !== canonical((right.get(id) as any)[field] ?? null)) })),
  };
  const objects = { added: [] as string[], removed: [] as string[], changed: [] as string[] };
  for (const name of new Set([...Object.keys(a.manifest.content), ...Object.keys(b.manifest.content)])) {
    if (!a.manifest.content[name]) { objects.added.push(name); }
    else if (!b.manifest.content[name]) { objects.removed.push(name); }
    else if (a.manifest.content[name]!.sha256 !== b.manifest.content[name]!.sha256) { objects.changed.push(name); }
  }
  const catalog = async (bundle: typeof a, name: string) => {
    const ref = bundle.manifest.content[name];
    return ref ? JSON.parse(await readFile(path.join(directory, 'objects', `${ref.sha256}.json`), 'utf8')) : {};
  };
  const [ar, br, ac, bc, resourcesA, resourcesB, structuresA, structuresB, effectsA, effectsB, parametersA, parametersB, registryA, registryB] = await Promise.all([
    catalog(a, 'reports/registries.json'), catalog(b, 'reports/registries.json'), catalog(a, 'catalogs/components'), catalog(b, 'catalogs/components'),
    catalog(a, 'catalogs/resources'), catalog(b, 'catalogs/resources'), catalog(a, 'structures/research'), catalog(b, 'structures/research'),
    catalog(a, 'effects'), catalog(b, 'effects'), catalog(a, 'coverage/parameters'), catalog(b, 'coverage/parameters'),
    catalog(a, 'catalogs/registries'), catalog(b, 'catalogs/registries'),
  ]);
  const difference = (x: string[], y: string[]) => ({ added: y.filter(v => !x.includes(v)), removed: x.filter(v => !y.includes(v)) });
  const fields = (x: Record<string, unknown>, y: Record<string, unknown>) => ({ ...difference(Object.keys(x), Object.keys(y)),
    changed: Object.keys(x).filter(key => key in y && canonical(x[key]) !== canonical(y[key])) });
  const registryKeys = (value: any): string[] => Object.entries(value).flatMap(([id, entry]: [string, any]) => Object.keys(entry.entries ?? {}).map(key => id + '/' + key));
  const dynamicKeys = (value: any): string[] => Object.entries(value.dynamic ?? {}).flatMap(([id, entry]: [string, any]) => (entry.entries ?? []).map((key: string) => id + '/' + key));
  const rules = (value: any): Record<string, unknown> => Object.fromEntries((value.rules ?? []).map((rule: any) => [rule.path, rule]));
  return { before: { version: before, identity: a.identity }, after: { version: after, identity: b.identity }, commands, objects,
    registries: difference(registryKeys(ar), registryKeys(br)), components: difference(ac.ids ?? [], bc.ids ?? []),
    dynamicRegistries: difference(dynamicKeys(registryA), dynamicKeys(registryB)),
    parameters: fields(parametersA, parametersB),
    resources: { directories: difference(resourcesA.observedDirectories ?? [], resourcesB.observedDirectories ?? []),
      entries: difference(resourcesA.emittedPaths ?? [], resourcesB.emittedPaths ?? []) },
    structures: fields(structuresA.schemas ?? {}, structuresB.schemas ?? {}),
    effects: { rules: fields(rules(effectsA), rules(effectsB)), reviewedNoTemporaryEffects: difference(effectsA.reviewedNoTemporaryEffects ?? [], effectsB.reviewedNoTemporaryEffects ?? []) },
    objectMetadataChanged: Object.keys(a.manifest.content).filter(name => b.manifest.content[name]
      && canonical(a.manifest.content[name]) !== canonical(b.manifest.content[name])),
    sourcesChanged: canonical(a.manifest.sources) !== canonical(b.manifest.sources),
    limitation: '规范化对象键顺序变化不构成差异；数字字面表示变化保守计入对象变化。命令图未变化仍须人工审查游戏行为。' };
}
