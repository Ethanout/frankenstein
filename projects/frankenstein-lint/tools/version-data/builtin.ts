import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore, boundedRead } from '../../src/hosts/node/versionStore.js';
import { sha256, validateManifest, validateObjects } from '../../src/version/validate.js';
import type { VersionBundle } from '../../src/version/bundle.js';
import { canonical } from './canonical.js';
import { writeIndex } from './build.js';

/** The VSIX includes commands only; manifests retain source identities and explicit omissions. */
export async function buildBuiltin(source: string, destination: string): Promise<void> {
  const store = new VersionStore(source); const index = await store.index(); const built = [];
  await mkdir(path.join(destination, 'objects'), { recursive: true }); await mkdir(path.join(destination, 'manifests'), { recursive: true });
  for (const id of Object.keys(index.versions).sort()) {
    const identity = index.versions[id]!.manifest;
    const source = await boundedRead(path.join(store.directory, 'manifests', `${identity}.json`), 16 * 1024 * 1024);
    if (sha256(source) !== identity) { throw Error('内置数据来源 manifest 身份不符。'); }
    const loaded = { manifest: validateManifest(JSON.parse(source.toString('utf8'))), identity };
    if (loaded.manifest.game.id !== id) { throw Error('内置数据来源版本不符。'); }
    const commands = loaded.manifest.content.commands!;
    const manifest: VersionBundle = { ...loaded.manifest, content: { commands, ...(loaded.manifest.content.effects ? { effects: loaded.manifest.content.effects } : {}) }, gaps: [...loaded.manifest.gaps, {
      code: 'BUILTIN_COMMANDS_ONLY', subject: loaded.identity, reason: '内置集合仅包含命令基础图；注册表、组件和结构保留在完整候选数据包，按需导入。' }], dataStatus: 'partial', review: 'candidate' };
    await validateObjects(manifest, (hash, limit) => boundedRead(path.join(store.directory, 'objects', `${hash}.json`), limit));
    const bytes = canonical(manifest); const builtinIdentity = sha256(bytes);
    await writeFile(path.join(destination, 'objects', `${commands.sha256}.json`), await readFile(path.join(store.directory, 'objects', `${commands.sha256}.json`)));
    if (manifest.content.effects) { const ref = manifest.content.effects; await writeFile(path.join(destination, 'objects', `${ref.sha256}.json`), await readFile(path.join(store.directory, 'objects', `${ref.sha256}.json`))); }
    await writeFile(path.join(destination, 'manifests', `${builtinIdentity}.json`), bytes); built.push({ identity: builtinIdentity, manifest });
  }
  await writeIndex(destination, built);
  // Only content-addressed files in this generated area are eligible for pruning.
  const retainedObjects = new Set(built.flatMap(b => Object.values(b.manifest.content).map(r => `${r.sha256}.json`)));
  const retainedManifests = new Set(built.map(b => `${b.identity}.json`));
  for (const [folder, retained] of [['objects', retainedObjects], ['manifests', retainedManifests]] as const) {
    for (const name of await readdir(path.join(destination, folder))) {
      if (/^[a-f0-9]{64}\.json$/.test(name) && !retained.has(name)) { await rm(path.join(destination, folder, name)); }
    }
  }
}
