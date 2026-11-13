import { readFile, writeFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

/** Package only reachable candidate content; retain historical recipes and evidence in the source store. */
export async function prepareRuntimeData(root) {
  const source = path.join(root, 'data/version-data/m3-builtin');
  const local = path.join(root, '.local'); await mkdir(local, { recursive: true });
  const stage = await mkdtemp(path.join(local, 'runtime-stage-'));
  try {
    await mkdir(path.join(stage, 'manifests')); await mkdir(path.join(stage, 'objects'));
    const bytes = await readFile(path.join(source, 'index.json')); const index = JSON.parse(bytes);
    await writeFile(path.join(stage, 'index.json'), bytes);
    const copied = new Set();
    const copy = async (directory, hash, size) => {
      if (!/^[a-f0-9]{64}$/.test(hash)) { throw Error('内置内容身份无效。'); }
      const key = directory + '/' + hash + '.json'; if (copied.has(key)) { return; }
      const value = await readFile(path.join(source, key));
      if (createHash('sha256').update(value).digest('hex') !== hash || (size !== undefined && value.length !== size)) { throw Error('内置内容校验失败：' + key); }
      await writeFile(path.join(stage, key), value); copied.add(key); return value;
    };
    for (const reference of Object.values(index.versions)) {
      const manifest = JSON.parse(await copy('manifests', reference.manifest));
      for (const content of Object.values(manifest.content)) { await copy('objects', content.sha256, content.size); }
    }
    const destination = path.join(root, 'dist/version-data');
    if (path.dirname(destination) !== path.join(root, 'dist')) { throw Error('运行时目录不在dist内。'); }
    await rm(destination, { recursive: true, force: true }); await rename(stage, destination);
  } finally { await rm(stage, { recursive: true, force: true }); }
}
