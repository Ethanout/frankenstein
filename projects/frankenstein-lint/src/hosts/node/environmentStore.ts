import { readFile, mkdir, writeFile, mkdtemp, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { boundedRead } from './versionStore.js';
import { applyEnvironments } from '../../version/environment.js';
import type { EnvironmentPackage } from '../../version/environment.js';
import type { LoadedBundle } from '../../version/bundle.js';
import { validateObjects, sha256 } from '../../version/validate.js';
import { validateCommandGraph } from '../../version/commandTree.js';
import { validateEffects } from '../../version/effects.js';
import { MessageError } from '../../model/errors.js';

export async function loadEnvironments(base: LoadedBundle, directories: string[], baseDirectory: string): Promise<LoadedBundle> {
  const packages = await Promise.all(directories.map(async directory => JSON.parse((await boundedRead(path.join(directory, 'environment.json'), 8 * 1024 * 1024)).toString('utf8'))));
  const applied = applyEnvironments(base.manifest, base.identity, packages);
  const locations = new Map<string, string>();
  for (const [i, pkg] of packages.entries() as ArrayIterator<[number, EnvironmentPackage]>) {
    for (const operation of pkg.operations) { locations.set(operation.reference.sha256, directories[i]!); }
  }
  const manifest = { ...base.manifest, content: applied.content };
  const read = (hash: string, limit: number) => boundedRead(path.join(locations.get(hash) ?? baseDirectory, 'objects', `${hash}.json`), limit);
  await validateObjects(manifest, read);
  const ref = manifest.content.commands!;
  const commandBytes = await read(ref.sha256, ref.size); if (sha256(commandBytes) !== ref.sha256) { throw new MessageError('project.identity', { name: 'environment/commands' }); }
  const commands = validateCommandGraph(JSON.parse(commandBytes.toString('utf8')));
  const identity = sha256(JSON.stringify([base.identity, applied.environments, ...Object.entries(applied.content).sort(([a], [b]) => a.localeCompare(b, 'en')).map(([name, r]) => [name,r.sha256,r.size,r.source,r.coverage])]));
  return { ...base, manifest, identity, commands, environments: applied.environments, baseIdentity: base.identity };
}

/** Import data only; retain package bytes and require an exact base for every operation. */
export async function importEnvironment(source: string, destinationRoot: string, base: LoadedBundle): Promise<string> {
  const bytes = await boundedRead(path.join(source, 'environment.json'), 8 * 1024 * 1024);
  const pkg = JSON.parse(bytes.toString('utf8'));
  applyEnvironments(base.manifest, base.identity, [pkg]);
  const identity = sha256(bytes); const destination = path.join(destinationRoot, identity);
  await mkdir(destinationRoot, { recursive: true });
  const staging = await mkdtemp(path.join(destinationRoot, '.import-'));
  try {
    await mkdir(path.join(staging, 'objects')); await writeFile(path.join(staging, 'environment.json'), bytes);
    for (const operation of (pkg as EnvironmentPackage).operations) {
      const ref = operation.reference; const object = await boundedRead(path.join(source, 'objects', `${ref.sha256}.json`), ref.size);
      if (object.length !== ref.size || sha256(object) !== ref.sha256) { throw new MessageError('project.identity', { name: operation.name }); }
      JSON.parse(object.toString('utf8'));
      if (operation.name === 'commands') { validateCommandGraph(JSON.parse(object.toString('utf8'))); }
      if (operation.name === 'effects') { validateEffects(JSON.parse(object.toString('utf8'))); }
      await writeFile(path.join(staging, 'objects', `${ref.sha256}.json`), object);
    }
    try { await rename(staging, destination); }
    catch (error) {
      if (!['EEXIST','ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) { throw error; }
      const existing = await readFile(path.join(destination, 'environment.json')); if (sha256(existing) !== identity) { throw error; }
    }
    return destination;
  } finally { await rm(staging, { recursive: true, force: true }); }
}
