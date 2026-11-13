import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { canonical } from './canonical.js';
import { sha256 } from '../../src/version/validate.js';
import { canonicalType } from '../../src/project/resourceGraph.js';
import type { ObjectReference, BundleIndex } from '../../src/version/bundle.js';
import { resourceSchema } from '../../src/structure/catalog.js';
import type { FieldSchema } from '../../src/structure/schema.js';
import { validateStructureDescription, type StructureDescription } from '../../src/structure/bundle.js';
import { resourceIdentity } from '../../src/project/resources.js';
import formats from '../../data/version-data/pack-formats.json' with { type: 'json' };
import { mergeSchema } from './mergeSchema.js';
import { reviewedComponentSchema } from '../../src/structure/components.js';

export interface M3BuildOptions { source?: string; editor?: string; destination?: string; versions?: string[]; codecs?: string }

/** Derive resource inventories from exact M1 artifacts; preserve M1/M2 stores unchanged. */
export async function buildM3Data(root: string, options: M3BuildOptions = {}): Promise<void> {
  if (!options.codecs) { throw Error('M3 derivation requires exact-version official Codec evidence.'); }
  const m1 = path.resolve(options.source ?? path.join(root, '.local/version-data/release-candidate'));
  const m2 = path.resolve(options.editor ?? path.join(root, 'data/version-data/m2-builtin'));
  const destination = path.resolve(options.destination ?? path.join(root, 'data/version-data/m3-builtin'));
  if ([m1, m2].includes(destination)) { throw Error('M3 output must not replace a source store.'); }
  const source = new VersionStore(m1); const base = new VersionStore(m2); const index = await base.index();
  await mkdir(path.join(destination, 'objects'), { recursive: true }); await mkdir(path.join(destination, 'manifests'), { recursive: true });
  const next: BundleIndex = { formatVersion: 1, channel: 'candidate', versions: {} };
  const selected = options.versions ?? Object.keys(index.versions);
  if (!selected.length || new Set(selected).size !== selected.length) { throw Error('M3 target list must be nonempty and unique.'); }
  for (const version of [...selected].sort()) {
    if (!index.versions[version]) { throw Error('Missing exact editor bundle: ' + version); }
    const historical = await source.load(version); const editor = await base.load(version);
    const read = async (key: string) => {
      const reference = historical.manifest.content[key]; if (!reference) { throw Error('Missing official resource source: ' + key); }
      const bytes = await readFile(path.join(m1, 'objects', reference.sha256 + '.json'));
      if (sha256(bytes) !== reference.sha256 || bytes.length !== reference.size) { throw Error('Official resource object identity changed.'); }
      return JSON.parse(bytes.toString('utf8'));
    };
    const resources = await read('catalogs/resources') as { emittedPaths: string[] };
    const ids: Record<string, string[]> = {}; const tags: Record<string, Record<string, unknown>> = {};
    const observed = new Map<string, Set<string>>();
    for (const filename of resources.emittedPaths) {
      const match = /^data\/([^/]+)\/(.+)\.(json|nbt|mcfunction)$/.exec(filename); if (!match) { continue; }
      if (filename.includes('/datapacks/')) { continue; }
      const identity = resourceIdentity('file:///official/' + filename); if (!identity) { continue; }
      const type = canonicalType(identity.type); const id = identity.id;
      (ids[type] ??= []).push(id);
      if (type.startsWith('tags/') && historical.manifest.content[filename]) { (tags[type.slice(5)] ??= {})[id] = await read(filename); }
      if (!type.startsWith('tags/') && historical.manifest.content[filename] && filename.endsWith('.json')) {
        const value = await read(filename);
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          const keys = observed.get(type) ?? new Set<string>(); Object.keys(value).forEach(key => keys.add(key)); observed.set(type, keys);
        }
      }
    }
    const types = new Map<string, string>([['function', 'mcfunction'], ['tags/function', 'json'], ['structure', 'nbt'], ['dimension', 'json'], ['predicate', 'json'], ['item_modifier', 'json'], ['pack.mcmeta', 'json']]);
    if (historical.manifest.content['reports/datapack.json']) {
      const report = await read('reports/datapack.json');
      for (const [name, value] of Object.entries({ ...report.registries, ...report.others }) as [string, { elements?: boolean; tags?: boolean; format?: string }][]) {
        const type = canonicalType(name);
        if (value.elements) { types.set(type, value.format ?? 'json'); }
        if (value.tags) { types.set('tags/' + type, 'json'); }
      }
    }
    for (const type of Object.keys(ids)) { types.set(type, types.get(type) ?? 'json'); }
    let codecs: Record<string, FieldSchema> = {};
    let codecSource: StructureDescription['evidence'];
    let componentValues: FieldSchema | undefined;
    if (options.codecs) {
      const evidenceBytes = await readFile(path.join(options.codecs, version + '.json'));
      const evidence = JSON.parse(evidenceBytes.toString('utf8'));
      if (evidence.formatVersion !== 1 || evidence.target !== version || evidence.mode !== 'codec-metadata-no-world'
        || evidence.source?.serverSha1 !== historical.manifest.sources.serverSha1 || !/^[a-f0-9]{64}$/.test(evidence.source?.probeSha256 ?? '')) { throw Error('Codec metadata source does not match the locked exact-version artifact: ' + version); }
      codecs = evidence.resources;
      if (!evidence.componentValues?.fields) { throw Error('Missing exact-version component Codec evidence: ' + version); }
      componentValues = mergeSchema(evidence.componentValues, { kind: 'object', fields: Object.fromEntries(
        Object.keys(evidence.componentValues.fields).flatMap(id => {
          const reviewed = reviewedComponentSchema(id, version); return reviewed ? [[id, reviewed]] : [];
        })) });
      codecSource = { sha256: sha256(evidenceBytes), probeSha256: evidence.source.probeSha256, serverSha1: evidence.source.serverSha1 };
      validateStructureDescription({ formatVersion: 1, target: version, source: historical.identity, revision: 'codec-input', resources:
        Object.fromEntries(Object.entries(codecs).map(([type, schema]) => [type, { format: 'json', schema, coverage: 'partial', references: [], constraints: [] }])) }, version);
    }
    const descriptions: StructureDescription = { formatVersion: 1, target: version, source: historical.identity, revision: 'm3-fields-5', evidence: codecSource, componentValues, resources: {} };
    const packVersion = formats.targets[version as keyof typeof formats.targets]?.data;
    if (packVersion) {
      const value = packVersion as { data?: number; data_major?: number; data_minor?: number };
      descriptions.packFormat = [value.data_major ?? value.data!, value.data_minor ?? 0];
    }
    for (const [type, format] of [...types].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
      let schema = resourceSchema(type, version);
      if (codecs[type]) {
        schema = schema.gap?.startsWith('No verified field description for resource type ')
          ? codecs[type]! : mergeSchema(codecs[type]!, schema);
      }
      // Observed names aid editing only; they never establish a type, required field or accepted value.
      if (observed.has(type) && !codecs[type]) {
        if (schema.use) { schema = { ...schema, ...schema.definitions?.[schema.use], use: undefined }; }
        schema.fields = { ...schema.fields };
        for (const key of [...observed.get(type)!].sort()) { schema.fields[key] ??= { gap: 'Observed official field name; its Codec constraints have not been verified.' }; }
      }
      const references = new Set<string>(); const constraints = new Set<string>();
      const visit = (schema: FieldSchema): void => {
        if (schema.reference) { references.add(schema.reference); } if (schema.gap) { constraints.add(schema.gap); }
        for (const child of [...Object.values(schema.fields ?? {}), ...Object.values(schema.definitions ?? {}), ...schema.alternatives ?? [], ...schema.allOf ?? [], ...Object.values(schema.dispatch?.cases ?? {}), ...schema.fieldChoice ? [schema.fieldChoice.present, schema.fieldChoice.absent] : [], ...schema.items ? [schema.items] : [], ...schema.additional ? [schema.additional] : [], ...schema.keys ? [schema.keys] : []]) { visit(child); }
      };
      visit(schema);
      descriptions.resources[type] = { format, schema, coverage: type.startsWith('tags/') ? 'complete' : 'partial', references: [...references].sort(), constraints: [...constraints].sort() };
    }
    validateStructureDescription(descriptions, version);
    const content = { ...editor.manifest.content };
    for (const reference of Object.values(content)) {
      const bytes = await readFile(path.join(m2, 'objects', reference.sha256 + '.json'));
      if (sha256(bytes) !== reference.sha256) { throw Error('M2 source object identity changed.'); }
      await writeFile(path.join(destination, 'objects', reference.sha256 + '.json'), bytes);
    }
    const inventory = { formatVersion: 1, target: version, source: historical.identity, ids: Object.fromEntries(Object.entries(ids).sort().map(([key, ids]) => [key, [...new Set(ids)].sort()])), tags,
      complete: false, limitations: ['Official generated defaults do not enumerate all Codec constraints or external registry content.'] };
    const bytes = Buffer.from(canonical(inventory)); const hash = sha256(bytes);
    await writeFile(path.join(destination, 'objects', hash + '.json'), bytes);
    content['catalogs/resources'] = { sha256: hash, size: bytes.length, source: 'official-data', coverage: 'partial' } satisfies ObjectReference;
    const structureBytes = Buffer.from(canonical(descriptions)); const structureHash = sha256(structureBytes);
    await writeFile(path.join(destination, 'objects', structureHash + '.json'), structureBytes);
    content['structures/fields'] = { sha256: structureHash, size: structureBytes.length, source: 'frank-description', coverage: 'partial' };
    const manifest = { ...editor.manifest, recipe: { id: 'official-resources-and-editor', version: 7 }, content, engine: { ...editor.manifest.engine, structures: 'partial' },
      gaps: [...editor.manifest.gaps, { code: 'M3_STRUCTURES_PARTIAL', subject: 'resource-structures', reason: 'Resource inventory is generated; full Codec field and dynamic constraints are not yet verified.' }] };
    const manifestBytes = Buffer.from(canonical(manifest)); const identity = sha256(manifestBytes);
    await writeFile(path.join(destination, 'manifests', identity + '.json'), manifestBytes); next.versions[version] = { manifest: identity, recipe: 7 };
  }
  await writeFile(path.join(destination, 'index.json'), canonical(next));
  const store = new VersionStore(destination); for (const version of Object.keys(next.versions)) { await store.load(version); }
}
