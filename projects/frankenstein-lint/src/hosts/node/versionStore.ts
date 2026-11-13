import { readFile, writeFile, mkdir, rename, rm, mkdtemp, stat } from 'node:fs/promises';
import path from 'node:path';
import { validateManifest, validateObjects, sha256 } from '../../version/validate.js';
import type { LoadedBundle, BundleIndex } from '../../version/bundle.js';
import { validateCommandGraph } from '../../version/commandTree.js';
import { MessageError } from '../../model/errors.js';

export async function boundedRead(filename: string, limit: number): Promise<Buffer> {
  const metadata = await stat(filename);
  if (!metadata.isFile() || metadata.size > limit) { throw new MessageError('project.fileLimit', { path: filename }); }
  const bytes = await readFile(filename); if (bytes.length > limit) { throw new MessageError('project.fileChanged', { path: filename }); } return bytes;
}
export class VersionStore {
  constructor(readonly directory: string) {}
  async load(version: string): Promise<LoadedBundle> {
    const index = await this.index(); const entry = index.versions[version];
    if (!entry) { throw new MessageError('project.versionMissing', { version }); }
    const bytes = await boundedRead(path.join(this.directory, 'manifests', `${entry.manifest}.json`), 16 * 1024 * 1024);
    if (sha256(bytes) !== entry.manifest) { throw new MessageError('project.identity', { name: 'manifest' }); }
    const manifest = validateManifest(JSON.parse(bytes.toString('utf8')));
    if (manifest.game.id !== version || manifest.recipe.version !== entry.recipe) { throw new MessageError('project.identity', { name: 'index/manifest' }); }
    const read = (hash: string, limit: number) => boundedRead(path.join(this.directory, 'objects', `${hash}.json`), limit);
    await validateObjects(manifest, read);
    const commandBytes = await read(manifest.content.commands!.sha256, manifest.content.commands!.size);
    if (sha256(commandBytes) !== manifest.content.commands!.sha256) { throw new MessageError('project.identity', { name: 'commands' }); }
    const commands = validateCommandGraph(JSON.parse(commandBytes.toString('utf8')));
    return { manifest, identity: entry.manifest, commands, formatReadable: true, semanticsComplete: false };
  }
  async index(): Promise<BundleIndex> {
    const value = JSON.parse((await boundedRead(path.join(this.directory, 'index.json'), 4 * 1024 * 1024)).toString('utf8'));
    if (value.formatVersion !== 1 || !['candidate','stable','experimental'].includes(value.channel) || !value.versions || typeof value.versions !== 'object' || Array.isArray(value.versions)) { throw new MessageError('project.indexInvalid'); }
    for (const [id, item] of Object.entries(value.versions) as [string, any][]) {
      if (!/^[0-9][0-9A-Za-z._-]{0,63}$/.test(id) || !/^[a-f0-9]{64}$/.test(item?.manifest) || !Number.isInteger(item.recipe) || item.recipe < 1) { throw new MessageError('project.indexEntry', { id }); }
    }
    return value;
  }
}

/** Directory import is staged; a failed validation leaves the existing store untouched. */
export async function importVersionStore(source: string, destination: string): Promise<void> {
  const original = new VersionStore(source); const index = await original.index();
  if (path.resolve(source) === path.resolve(destination)) { throw new MessageError('project.importSame'); }
  await mkdir(path.dirname(destination), { recursive: true });
  const staging = await mkdtemp(path.join(path.dirname(destination), '.frank-import-'));
  const backup = `${destination}.backup-${process.pid}`;
  let moved = false;
  const copied = new Set<string>();
  try {
    await mkdir(path.join(staging, 'objects')); await mkdir(path.join(staging, 'manifests'));
    for (const version of Object.keys(index.versions).sort()) {
      const loaded = await original.load(version);
      const entry = index.versions[version]!;
      for (const ref of Object.values(loaded.manifest.content)) {
        if (copied.has(ref.sha256)) { continue; }
        await writeFile(path.join(staging, 'objects', `${ref.sha256}.json`), await boundedRead(path.join(source, 'objects', `${ref.sha256}.json`), ref.size));
        copied.add(ref.sha256);
      }
      await writeFile(path.join(staging, 'manifests', `${entry.manifest}.json`), await boundedRead(path.join(source, 'manifests', `${entry.manifest}.json`), 16 * 1024 * 1024));
    }
    await writeFile(path.join(staging, 'index.json'), JSON.stringify(index));
    const staged = new VersionStore(staging);
    for (const version of Object.keys(index.versions)) { await staged.load(version); }
    try { await rename(destination, backup); moved = true; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { throw error; } }
    try { await rename(staging, destination); } catch (error) { if (moved) { await rename(backup, destination); moved = false; } throw error; }
    if (moved) { await rm(backup, { recursive: true, force: true }); }
  } finally { await rm(staging, { recursive: true, force: true }); }
}
