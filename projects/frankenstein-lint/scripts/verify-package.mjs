import yauzl from 'yauzl';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { VersionStore } from '../dist/src/hosts/node/versionStore.js';
import { Z3ProofBackend } from '../dist/src/hosts/node/proofBackend.js';

const root = process.cwd(); const filename = path.resolve(process.argv[2] ?? 'dist/frankenstein-lint.vsix');
const milestone = process.env.FRANK_ACCEPTANCE_MILESTONE ?? 'm3';
if (!/^m[234567]$/.test(milestone)) { throw Error('Invalid acceptance milestone.'); }
const directory = await mkdtemp(path.join(root, '.local/vsix-check-'));
const entries = new Map();
try {
  const zip = await new Promise((resolve, reject) => yauzl.open(filename, { lazyEntries: true }, (error, value) => error ? reject(error) : resolve(value)));
  await new Promise((resolve, reject) => {
    zip.on('error', reject); zip.on('end', resolve);
    zip.on('entry', entry => {
      if (entry.fileName.endsWith('/')) { zip.readEntry(); return; }
      const limit = entry.fileName === 'extension/dist/z3-built.wasm' ? 64 * 1024 * 1024 : 32 * 1024 * 1024;
      if (entry.uncompressedSize > limit || /(?:^|\/)(?:\.\.|node_modules|\.local|\.vscode-test|tools|test|src)(?:\/|$)|\.(?:jar|class|map)$|mappings|data\/(?:parser|version-data)\//i.test(entry.fileName)) {
        zip.close(); reject(Error('VSIX包含非运行时内容：' + entry.fileName)); return;
      }
      zip.openReadStream(entry, (error, stream) => {
        if (error) { reject(error); return; }
        const chunks = []; stream.on('data', value => chunks.push(value)); stream.on('error', reject);
        stream.on('end', () => { entries.set(entry.fileName, Buffer.concat(chunks)); zip.readEntry(); });
      });
    }); zip.readEntry();
  });
  const manifest = JSON.parse(entries.get('extension/package.json'));
  const en = JSON.parse(entries.get('extension/package.nls.json'));
  const zh = JSON.parse(entries.get('extension/package.nls.zh-cn.json'));
  for (const match of JSON.stringify(manifest).matchAll(/%([^%]+)%/g)) { if (!en[match[1]] || !zh[match[1]]) { throw Error('Missing package localization: ' + match[1]); } }
  if (Object.keys(manifest.dependencies).some(name => name.startsWith('@spyglassmc/'))) { throw Error('VSIX仍声明生产Spyglass依赖。'); }
  if (['m4', 'm5', 'm6', 'm7'].includes(milestone)) {
    for (const name of ['extension/syntaxes/bolt.tmLanguage.json', 'extension/dist/beet-build.py', 'extension/dist/beet-sourcemap.py']) { if (!entries.has(name)) { throw Error('Missing dialect runtime: ' + name); } }
    if (!manifest.contributes.languages.some(language => language.id === 'frank-bolt') || !manifest.contributes.commands.some(command => command.command === 'frankenstein.buildProject')) { throw Error('Missing M4 editor contribution.'); }
  }
  if (['m6', 'm7'].includes(milestone)) {
    for (const name of ['proof-worker.cjs', 'z3-built.cjs', 'z3-built.wasm', 'frank-check.py']) {
      if (!entries.has('extension/dist/' + name)) { throw Error('Missing M6 runtime: ' + name); }
    }
    const shipped = entries.get('extension/dist/z3-built.wasm');
    const original = await readFile(path.join(root, 'node_modules/z3-solver/build/z3-built.wasm'));
    if (!shipped.equals(original)) { throw Error('Packaged solver WASM differs from the pinned dependency.'); }
    if (!manifest.contributes.commands.some(command => command.command === 'frankenstein.proveFunction')) { throw Error('Missing proof command.'); }
    for (const name of ['proof-worker.cjs', 'z3-built.cjs', 'z3-built.wasm']) { await writeFile(path.join(directory, name), entries.get('extension/dist/' + name)); }
    const backend = new Z3ProofBackend(path.join(directory, 'proof-worker.cjs'));
    try {
      const result = await backend.solve({ variables: [], assumptions: [], assumptionReasons: [], paths: 1, reasons: [], goals: [{ tag: 'output', text: 'true', range: { start: 0, end: 4 }, cases: [{ condition: 'true', assertion: 'true', path: [], reasons: [] }] }] }, { timeoutMs: 10000 });
      if (result.status !== 'proved') { throw Error('Extracted packaged solver failed: ' + JSON.stringify(result)); }
    } finally { backend.dispose(); }
  }
  for (const name of ['extension.cjs', 'worker.cjs', 'frank.cjs']) {
    const bytes = entries.get('extension/dist/' + name);
    if (!bytes || /@spyglassmc\/|api\.spyglassmc\.com/.test(bytes.toString('utf8'))) { throw Error('生产入口缺失或包含历史后端：' + name); }
  }
  if (milestone === 'm7') {
    for (const command of ['frankenstein.showCapabilities', 'frankenstein.selectBeetEnvironment', 'frankenstein.openUsageGuide']) {
      if (!manifest.contributes.commands.some(entry => entry.command === command)) { throw Error('Missing M7 command: ' + command); }
    }
    for (const name of ['m7-usage.md', 'm7-capabilities.md', 'm7-acceptance.md']) { if (!entries.has('extension/docs/' + name)) { throw Error('Missing offline product guide: ' + name); } }
    const notices = entries.get('extension/dist/THIRD_PARTY_NOTICES.txt')?.toString('utf8');
    const licenseEntry = entries.has('extension/LICENSE') || entries.has('extension/LICENSE.txt');
    if (!licenseEntry || !notices) { throw Error('Missing shipped licenses.'); }
    for (const name of ['z3-solver', '@lezer/python', 'ajv', 'lossless-json', 'yaml', 'smol-toml']) {
      if (!notices.includes(name + ' ')) { throw Error('Missing runtime license: ' + name); }
    }
  }
  for (const [name, bytes] of entries) {
    if (!name.startsWith('extension/dist/version-data/')) { continue; }
    const target = path.resolve(directory, name.slice('extension/dist/'.length));
    if (!target.startsWith(directory + path.sep)) { throw Error('包路径越界。'); }
    await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, bytes);
  }
  const store = new VersionStore(path.join(directory, 'version-data')); const index = await store.index();
  if (Object.keys(index.versions).length !== 19) { throw Error('VSIX目标版本不完整。'); }
  for (const version of Object.keys(index.versions)) {
    const bundle = await store.load(version);
    if (bundle.manifest.recipe.version !== 7 || !bundle.manifest.content['catalogs/resources'] || !bundle.manifest.content['structures/fields']) { throw Error('Missing exact M3 resource data: ' + version); }
  }
  const evidence = { version: manifest.version, sha256: createHash('sha256').update(await readFile(filename)).digest('hex'),
    fileCount: entries.size, versions: Object.keys(index.versions), runtimeOnly: true,
    files: [...entries].map(([name, bytes]) => ({ name, size: bytes.length })) };
  await mkdir(path.join(root, '.local', milestone), { recursive: true });
  await writeFile(path.join(root, '.local', milestone, 'package-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
  process.stdout.write(JSON.stringify({ files: entries.size, versions: evidence.versions.length, runtimeOnly: true, sha256: evidence.sha256 }) + '\n');
} finally { await rm(directory, { recursive: true, force: true }); }
