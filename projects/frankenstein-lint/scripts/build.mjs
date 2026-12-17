import { build } from 'esbuild';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prepareRuntimeData } from './runtime-data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
await prepareRuntimeData(root);
await import('./generate-mcfunction-grammar.mjs');
const common = { absWorkingDir: root, bundle: true, platform: 'node', target: 'node20', format: 'cjs', sourcemap: true, logLevel: 'info', define: { 'import.meta.url': '""' } };
const [extension, worker, cli, proof] = await Promise.all([
  build({ ...common, entryPoints: ['src/extension.ts'], external: ['vscode'], outfile: 'dist/extension.cjs', metafile: true }),
  build({ ...common, entryPoints: ['src/worker.ts'], outfile: 'dist/worker.cjs', metafile: true }),
  build({ ...common, entryPoints: ['src/cli/main.ts'], outfile: 'dist/frank.cjs', metafile: true }),
  build({ ...common, entryPoints: ['src/hosts/node/proofWorker.ts'], outfile: 'dist/proof-worker.cjs', metafile: true,
    plugins: [{ name: 'external-wasm-loader', setup(builder) { builder.onResolve({ filter: /^\.\/z3-built$/ }, () => ({ path: './z3-built.cjs', external: true })); } }] }),
]);
await copyFile(path.join(root, 'node_modules/z3-solver/build/z3-built.js'), path.join(root, 'dist/z3-built.cjs'));
await copyFile(path.join(root, 'node_modules/z3-solver/build/z3-built.wasm'), path.join(root, 'dist/z3-built.wasm'));
await copyFile(path.join(root, 'scripts/beet-config.py'), path.join(root, 'dist/beet-config.py'));
await copyFile(path.join(root, 'scripts/beet-build.py'), path.join(root, 'dist/beet-build.py'));
await copyFile(path.join(root, 'scripts/beet-sourcemap.py'), path.join(root, 'dist/beet-sourcemap.py'));
await copyFile(path.join(root, 'scripts/frank-check.py'), path.join(root, 'dist/frank-check.py'));

// 按实际打入入口和 Worker 的包收集许可证，不把 node_modules 整体带入 VSIX。
const packages = new Set();
for (const input of [...Object.keys(extension.metafile.inputs), ...Object.keys(worker.metafile.inputs), ...Object.keys(cli.metafile.inputs), ...Object.keys(proof.metafile.inputs)]) {
  const normalized = input.replaceAll('\\', '/');
  if (normalized.includes('@spyglassmc/') || normalized.includes('tools/spyglass/')) { throw Error('生产构建引用了历史Spyglass适配器：' + normalized); }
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
  for (const filename of ['LICENSE', 'LICENSE.txt', 'LICENSE.md', 'license', 'license.txt', 'License', 'LICENCE', 'LICENCE.md', 'UNLICENSE', 'LICENSE-MIT', 'LICENSE-MIT.txt']) {
    try { license = await readFile(path.join(directory, filename), 'utf8'); break; }
    catch (error) { if (error.code !== 'ENOENT') { throw error; } }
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
await writeFile(path.join(root, 'dist/build-inputs.json'), JSON.stringify({ extension: Object.keys(extension.metafile.inputs), worker: Object.keys(worker.metafile.inputs), cli: Object.keys(cli.metafile.inputs), proof: Object.keys(proof.metafile.inputs) }, null, 2) + '\n');
