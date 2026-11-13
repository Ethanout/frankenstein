import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore, boundedRead } from '../../src/hosts/node/versionStore.js';
import { canonical } from './canonical.js';
import { sha256 } from '../../src/version/validate.js';
import { validateCommandGraph } from '../../src/version/commandTree.js';
import type { ObjectReference, BundleIndex } from '../../src/version/bundle.js';
import { normalizedChildOrder } from './dispatcherOrder.js';
import { commandDefinitions } from '../../src/model/commands.js';
import { parameterSpec, validateProperties } from '../../src/parser/arguments.js';

const recipeVersion = 5;

/** Add dispatcher evidence and compact completion data without rewriting M1 artifacts. */
export async function buildM2Data(root: string, options: { source?: string; destination?: string; probes?: string; evidence?: string } = {}): Promise<void> {
  const source = options.source ?? path.join(root, '.local/version-data/release-candidate');
  const destination = options.destination ?? path.join(root, 'data/version-data/m2-builtin');
  const evidenceDir = options.evidence ?? path.join(root, 'data/parser/official');
  await mkdir(path.join(destination, 'objects'), { recursive: true });
  await mkdir(path.join(destination, 'manifests'), { recursive: true });
  await mkdir(evidenceDir, { recursive: true });
  const store = new VersionStore(source); const index = await store.index();
  const next: BundleIndex = { formatVersion: 1, channel: 'candidate', versions: {} };
  const evidence: unknown[] = [];
  for (const version of Object.keys(index.versions).sort()) {
    const base = await store.load(version);
    const raw = await readFile(path.join(options.probes ?? path.join(root, '.local/m2/official'), version, 'result.json'));
    const report = JSON.parse(raw.toString('utf8')) as { redirects: { from: string[]; to: string[] }[]; childOrders: { path: string[]; children: string[] }[]; results: unknown[]; arguments: unknown[] };
    const commands = structuredClone(base.commands);
    const missing = [];
    for (const edge of report.redirects) {
      let node = commands;
      for (const part of edge.from) {
        const child = node.children?.[part];
        if (!child) { throw Error(`官方报告与dispatcher不一致：${version} ${JSON.stringify(edge.from)}`); }
        node = child as typeof commands;
      }
      if (node.redirect === undefined) { node.redirect = edge.to; missing.push(edge); }
      else if (JSON.stringify(node.redirect) !== JSON.stringify(edge.to)) { throw Error('官方重定向身份冲突。'); }
    }
    if (!report.childOrders?.length) { throw Error('缺少官方子节点注册顺序证据：' + version); }
    for (const order of report.childOrders) {
      let node = commands;
      for (const part of order.path) { node = node.children![part] as typeof commands; }
      node.childOrder = normalizedChildOrder(node, order.children);
    }
    validateCommandGraph(commands);
    const read = async (key: string) => {
      const ref = base.manifest.content[key]; if (!ref) { throw Error(`缺少目录 ${key}`); }
      const bytes = await boundedRead(path.join(source, 'objects', `${ref.sha256}.json`), ref.size);
      if (sha256(bytes) !== ref.sha256) { throw Error('M1目录身份变化。'); }
      return JSON.parse(bytes.toString('utf8'));
    };
    const registries = await read('catalogs/registries'); const components = await read('catalogs/components');
    const blocks = await read('reports/blocks.json');
    const compact = { registries: Object.fromEntries(Object.entries(registries.builtin as Record<string, { entries: string[] }>).map(([id, value]) => [id, value.entries])), components: components.ids,
      blocks: Object.fromEntries(Object.entries(blocks as Record<string, { properties?: Record<string, string[]> }>).map(([id, value]) => [id, value.properties ?? {}])) };
    const content: Record<string, ObjectReference> = {};
    const put = async (key: string, value: unknown, origin: ObjectReference['source'], coverage: ObjectReference['coverage']) => {
      const bytes = Buffer.from(canonical(value)); const hash = sha256(bytes);
      await writeFile(path.join(destination, 'objects', hash + '.json'), bytes);
      content[key] = { sha256: hash, size: bytes.length, source: origin, coverage };
    };
    await put('commands', commands, 'probe', 'validated');
    await put('effects', await read('effects'), 'frank-description', 'partial');
    await put('catalogs/completion', compact, 'official-report', 'validated');
    missing.sort((a, b) => JSON.stringify(a.from).localeCompare(JSON.stringify(b.from), 'en'));
    await put('evidence/redirects', { base: base.identity, dispatcherSha256: content.commands!.sha256, missing }, 'probe', 'validated');
    const unsupported = commandDefinitions(commands).filter(definition => {
      if (!definition.parser) { return false; }
      const spec = parameterSpec(definition.parser); if (!spec) { return true; }
      try { validateProperties(spec, definition.properties ?? {}, 0); return false; } catch { return true; }
    });
    const manifest = { ...base.manifest, recipe: { id: 'official-reports-with-dispatcher', version: recipeVersion }, content,
      engine: { ...base.manifest.engine, parameters: unsupported.length ? 'partial' : 'implemented' },
      gaps: [...base.manifest.gaps.filter(gap => gap.code !== 'OWNED_PARSERS'),
        ...(unsupported.length ? [{ code: 'OWNED_PARSERS', subject: unsupported.map(definition => definition.id).join(','), reason: '参数或属性组合尚未实现。' }] : []),
        { code: 'M2_SCHEMA_SCOPE', subject: 'owned-parser', reason: '参数语法与静态目录不等于完整字段、项目资源或命令效果验证；这些能力分别审核。' }] };
    const bytes = Buffer.from(canonical(manifest)); const identity = sha256(bytes);
    await writeFile(path.join(destination, 'manifests', identity + '.json'), bytes);
    next.versions[version] = { manifest: identity, recipe: recipeVersion };
    // Keep parse evidence inspectable without redistributing mappings, classes or implementation.
    const fixture = canonical(report);
    await writeFile(path.join(evidenceDir, version + '.json'), fixture);
    evidence.push({ version, base: base.identity, identity, reportSha256: sha256(raw), fixtureSha256: sha256(fixture), addedRedirects: missing, cases: report.results.length });
  }
  await writeFile(path.join(destination, 'index.json'), canonical(next));
  await writeFile(path.join(evidenceDir, '../official-evidence.json'), canonical({ recipe: recipeVersion, evidence }));
  const validated = new VersionStore(destination);
  for (const version of Object.keys(next.versions)) { await validated.load(version); }
}
