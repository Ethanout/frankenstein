import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { commandDefinitions } from '../../src/model/commands.js';
import { validateCommandGraph } from '../../src/version/commandTree.js';
import { validateManifest, sha256 } from '../../src/version/validate.js';
import type { ObjectReference, VersionBundle, BundleIndex } from '../../src/version/bundle.js';
import { effectRules, matchesEffectPath } from '../../src/core/commandEffects.js';
import effects from '../../src/data/command-effects.json' with { type: 'json' };
import structures from '../../data/version-data/structures.json' with { type: 'json' };
import { canonical, canonicalReport } from './canonical.js';
import { recipe, type Extraction } from './extract.js';

const written = new Map<string, Set<string>>();
export async function buildBundle(extraction: Extraction, output: string): Promise<{ identity: string; manifest: VersionBundle }> {
  const content: Record<string, ObjectReference> = {};
  const stored = written.get(path.resolve(output)) ?? new Set<string>(); written.set(path.resolve(output), stored);
  const put = async (name: string, text: string, source: ObjectReference['source'], coverage: ObjectReference['coverage'] = 'validated') => {
    const bytes = Buffer.from(text); const hash = sha256(bytes);
    if (!stored.has(hash)) {
      const filename = path.join(output, 'objects', `${hash}.json`);
      try { await writeFile(filename, bytes, { flag: 'wx' }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || sha256(await readFile(filename)) !== hash) { throw error; } }
      stored.add(hash);
    }
    content[name] = { sha256: hash, size: bytes.length, source, coverage };
  };
  await mkdir(path.join(output, 'objects'), { recursive: true }); await mkdir(path.join(output, 'manifests'), { recursive: true });
  const generated = path.join(extraction.directory, 'generated');
  const commands = validateCommandGraph(JSON.parse(await readFile(path.join(generated, 'reports/commands.json'), 'utf8')));
  const definitions = commandDefinitions(commands);
  const unknownFields: { definition: string; fields: string[] }[] = [];
  const scanFields = (node: typeof commands | any, nodePath: string[] = []): void => {
    const fields = Object.keys(node).filter(key => !['type','children','parser','properties','executable','redirect'].includes(key));
    if (fields.length) { unknownFields.push({ definition: JSON.stringify(nodePath), fields }); }
    for (const [name, child] of Object.entries(node.children ?? {})) { scanFields(child, [...nodePath, name]); }
  };
  scanFields(commands);
  const parameters: Record<string, { status: 'planned'; properties: unknown[]; definitions: string[] }> = {};
  for (const definition of definitions) {
    if (!definition.parser) { continue; }
    const parameter = parameters[definition.parser] ??= { status: 'planned', properties: [], definitions: [] };
    const properties = definition.properties ?? {};
    if (!parameter.properties.some(p => canonical(p) === canonical(properties))) { parameter.properties.push(properties); }
    parameter.definitions.push(definition.id);
  }
  // This inventory describes the owned engine. Temporary adapter support is measured separately by regression tests.
  const branches = definitions.filter(d => d.executable).map(d => {
    const modeled = definitions.filter(parent => parent.path.length <= d.path.length && parent.path.every((s, i) => s === d.path[i]))
      .flatMap(parent => effectRules.filter(rule => matchesEffectPath(rule.path, parent.path)).map(rule => rule.path));
    return { definition: d.id, status: modeled.length ? 'modeled-subset' : effects.reviewedNoTemporaryEffects.includes(d.path[0] ?? '') ? 'reviewed-no-temporary-effects' : 'unmodeled', rules: [...new Set(modeled)],
      limitation: modeled.length ? '仅描述明确登记的事件；不代表已穷尽此分支的全部行为。' : undefined };
  });
  const paths = extraction.reports.map(r => r.path);
  for (const file of extraction.reports) {
    const bytes = await readFile(path.join(generated, file.path));
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256) { throw Error(`原始报告内容身份不符：${file.path}`); }
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    await put(file.path === 'reports/commands.json' ? 'commands' : file.path, canonicalReport(file.path, raw), file.path.startsWith('reports/') ? 'official-report' : 'official-data');
  }
  const registries = JSON.parse(await readFile(path.join(generated, 'reports/registries.json'), 'utf8'));
  const components = Object.keys(registries['minecraft:data_component_type']?.entries ?? {}).sort();
  const datapackReport = paths.includes('reports/datapack.json') ? JSON.parse(await readFile(path.join(generated, 'reports/datapack.json'), 'utf8')) : undefined;
  const registryCatalog = {
    builtin: Object.fromEntries(Object.entries(registries).map(([id, value]: [string, any]) => [id, { source: 'reports/registries.json', entries: Object.keys(value.entries ?? {}).sort() }])),
    dynamic: Object.fromEntries(Object.entries(datapackReport?.registries ?? {}).filter(([, value]: [string, any]) => value.elements).map(([id]) => {
      const directory = id.slice(id.indexOf(':') + 1);
      const entries = paths.flatMap(p => {
        const match = /^data\/([^/]+)\/(.+)\.json$/.exec(p);
        return match && match[2]!.startsWith(directory + '/') ? [`${match[1]}:${match[2]!.slice(directory.length + 1)}`] : [];
      });
      return [id, { source: 'reports/datapack.json+official-default-data', entries, coverage: 'vanilla-generated-only' }];
    })),
    limitation: '内建注册表报告与数据包动态条目分开。动态目录关系缺失时不猜测。用户数据包、实验特性与模组条目不在原版目录之中。',
  };
  const dynamic = [...new Set(paths.filter(p => p.startsWith('data/') && !p.includes('/tags/')).map(p => p.split('/').slice(2, -1).join('/')))];
  await put('catalogs/components', canonical({ ids: components, kind: 'names-only', fieldsExtracted: false }), 'official-report');
  await put('catalogs/registries', canonical(registryCatalog), 'official-report', datapackReport ? 'validated' : 'partial');
  await put('catalogs/tags', canonical({ paths: paths.filter(p => /^data\/[^/]+\/tags\//.test(p)), source: 'official-default-data', limitation: '原版默认标签文件；未与用户数据包合并。' }), 'official-data');
  await put('catalogs/resources', canonical({ emittedPaths: paths.filter(p => p.startsWith('data/')), observedDirectories: dynamic,
    limitation: '已生成的原版目录和条目；嵌套路径不能独立证明资源类型。正式目录关系以存在的 reports/datapack.json 为证据；旧版缺失项保持未知。' }), 'official-data', 'partial');
  await put('coverage/parameters', canonical(parameters), 'frank-description', 'partial');
  await put('coverage/effects', canonical(branches), 'frank-description', 'partial');
  await put('coverage/unknown-fields', canonical(unknownFields), 'frank-description', unknownFields.length ? 'partial' : 'validated');
  await put('effects', canonical(effects), 'frank-description', 'partial');
  if (extraction.input.id === structures.target) { await put('structures/research', canonical(structures), 'frank-description', 'partial'); }
  const manifest: VersionBundle = {
    formatVersion: 1, game: { id: extraction.input.id, type: extraction.input.type, features: extraction.input.features },
    recipe: { id: recipe.id, version: recipe.version }, reader: { min: 1, max: 1 },
    sources: { metadataSha1: extraction.input.metadata.sha1!, serverSha1: extraction.input.server.sha1!, serverSha256: extraction.serverSha256 },
    content, dataStatus: 'partial', review: 'candidate', engine: { parameters: 'partial', structures: 'planned', effects: 'partial' },
    gaps: [ { code: 'STRUCTURES', subject: 'codec', reason: '官方报告不提供完整 Codec 结构；三个代表类型研究独立登记，完整结构交给 M2/M3。' },
      { code: 'OWNED_PARSERS', subject: Object.keys(parameters).join(','), reason: '自有参数解析属于 M2；当前检查临时使用适配器。格式可读不等于引擎能力齐全。' },
      { code: 'EFFECTS', subject: 'executable-branches', reason: 'effects 覆盖逐分支登记；modeled-subset 不表示完整行为证明。' },
      ...(!components.length ? [{ code: 'COMPONENT_CATALOG', subject: 'minecraft:data_component_type', reason: '本次注册表报告没有组件目录。' }] : []),
      ...unknownFields.map(item => ({ code: 'UNKNOWN_COMMAND_FIELDS', subject: item.definition, reason: item.fields.join(',') })),
    ],
  };
  validateManifest(manifest);
  const bytes = canonical(manifest); const identity = sha256(bytes);
  await writeFile(path.join(output, 'manifests', `${identity}.json`), bytes);
  return { identity, manifest };
}
export async function writeIndex(output: string, built: { identity: string; manifest: VersionBundle }[]): Promise<BundleIndex> {
  const index: BundleIndex = { formatVersion: 1, channel: built.some(b => b.manifest.game.type === 'snapshot') ? 'experimental' : 'candidate', versions: Object.fromEntries(built.map(b => [b.manifest.game.id, { manifest: b.identity, recipe: b.manifest.recipe.version }])) };
  await writeFile(path.join(output, 'index.json'), canonical(index)); return index;
}
