import { build } from 'esbuild';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const common = { absWorkingDir: root, bundle: true, platform: 'node', target: 'node20', format: 'cjs', sourcemap: true, logLevel: 'info' };
const [extension, worker] = await Promise.all([
  build({ ...common, entryPoints: ['src/extension.ts'], external: ['vscode'], outfile: 'dist/extension.cjs', metafile: true }),
  build({ ...common, entryPoints: ['src/worker.ts'], outfile: 'dist/worker.cjs', metafile: true }),
]);
await copyFile(path.join(root, 'scripts/beet-config.py'), path.join(root, 'dist/beet-config.py'));

// 按实际打入入口和 Worker 的包收集许可证，不把 node_modules 整体带入 VSIX。
const packages = new Set();
for (const input of [...Object.keys(extension.metafile.inputs), ...Object.keys(worker.metafile.inputs)]) {
  const normalized = input.replaceAll('\\', '/');
  const start = normalized.lastIndexOf('node_modules/');
  if (start < 0) { continue; }
  const tail = normalized.slice(start + 'node_modules/'.length);
  const name = tail.split('/').slice(0, tail.startsWith('@') ? 2 : 1).join('/');
  packages.add(path.resolve(root, normalized.slice(0, start), 'node_modules', name));
}
const notices = [];
for (const directory of [...packages].sort()) {
  const manifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  let license;
  if (manifest.name.startsWith('@spyglassmc/')) {
    license = await readFile(path.join(root, 'licenses', 'spyglass-MIT.txt'), 'utf8');
  } else {
    for (const filename of ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'license', 'license.txt', 'License', 'LICENCE', 'LICENCE.md', 'UNLICENSE', 'LICENSE-MIT', 'LICENSE-MIT.txt']) {
      try { license = await readFile(path.join(directory, filename), 'utf8'); break; }
      catch (error) { if (error.code !== 'ENOENT') { throw error; } }
    }
  }
  if (!license) {
    for (const filename of ['README.md', 'readme.md', 'README.markdown', 'readme.markdown']) {
      try {
        const readme = await readFile(path.join(directory, filename), 'utf8');
        const heading = /^(?:#{1,6}[ \t]+license\b|license[ \t]*\r?\n[-=]+)/im.exec(readme);
        if (heading) { license = readme.slice(heading.index); break; }
      } catch (error) { if (error.code !== 'ENOENT') { throw error; } }
    }
  }
  if (!license) { throw new Error(`缺少打包依赖的许可证：${manifest.name}。请先核对上游许可文本。`); }
  const source = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url ?? manifest.homepage ?? '';
  notices.push(`${manifest.name} ${manifest.version}\nLicense: ${manifest.license ?? 'see below'}\nSource: ${source}\n\n${license}`);
}
await writeFile(path.join(root, 'dist', 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n====================\n\n'));
