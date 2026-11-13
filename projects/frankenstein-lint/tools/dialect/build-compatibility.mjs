import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildBeet, pythonBridge } from '../../dist/src/hosts/node/beetBuild.js';

const interpreters = process.argv.slice(2);
if (!interpreters.length) { throw Error('Supply explicit Python interpreters for the controlled Beet project fixture.'); }
const bridge = path.resolve('scripts/beet-build.py');
const fingerprint = async filename => createHash('sha256').update(await readFile(filename)).digest('hex');
const targets = ['1.20.5', '1.21.11', '26.3'];
const source = 'def greet(name):\n    say name\nfor i in range(2):\n    execute as @s:\n        greet("hello")\n';
const generator = 'from beet import Function\ndef beet_default(ctx):\n    ctx.data.functions["demo:python"] = Function(["say from_python"])\n';
const results = [];
for (const interpreter of interpreters) {
  const python = path.resolve(interpreter); const environment = await pythonBridge(python, bridge, process.cwd(), { kind: 'environment' });
  const cases = [];
  for (const target of targets) {
    const directory = await mkdtemp(path.join(tmpdir(), 'frank-compiler-fixture-'));
    try {
      const config = JSON.stringify({ minecraft: target, output: 'out', require: ['bolt'], data_pack: { load: ['src'] }, pipeline: ['generator', 'mecha'] });
      const name = target.startsWith('1.20.') ? 'functions' : 'function';
      const filename = path.join(directory, 'src/data/demo', name, 'entry.mcfunction');
      await mkdir(path.dirname(filename), { recursive: true });
      const inputs = [[filename, source], [path.join(directory, 'beet.json'), config], [path.join(directory, 'generator.py'), generator]];
      for (const [filename, text] of inputs) { await writeFile(filename, text); }
      const sources = inputs.map(([filename, text]) => ({ uri: pathToFileURL(filename).toString(), text, version: -1 }));
      try {
        const result = await buildBeet({ root: directory, python, bridge, target, trusted: true, allowProjectCode: true, sources });
        const entry = result.snapshot.files.find(file => file.uri.endsWith('/entry.mcfunction'));
        const generated = result.snapshot.files.find(file => file.uri.endsWith('/python.mcfunction'));
        const pass = entry?.text === 'execute as @s run say hello\nexecute as @s run say hello\n' && generated?.text === 'say from_python\n';
        cases.push({ target, status: 'built', pass, output: entry?.text, pythonOutput: generated?.text,
          originMapping: entry?.generated?.mappings?.some(segment => segment.sources.length) ? 'ast-provenance-v1' : 'unmapped', files: result.snapshot.files.length });
      } catch (error) {
        const detail = String(error);
        cases.push({ target, status: detail.includes('cannot load exact target') ? 'unsupported-target' : 'failed', pass: detail.includes('cannot load exact target'), detail });
      }
    } finally { await rm(directory, { recursive: true, force: true }); }
  }
  results.push({ python: environment.python, packages: environment.packages, cases });
}
const evidenceDirectory = process.env.FRANK_DIALECT_EVIDENCE_DIR ?? 'data/dialect';
await mkdir(evidenceDirectory, { recursive: true });
await writeFile(path.join(evidenceDirectory, 'build-evidence.json'), JSON.stringify({ formatVersion: 1,
  bridgeSha256: await fingerprint(bridge), sourceMapSha256: await fingerprint('scripts/beet-sourcemap.py'), adapterSha256: await fingerprint('src/hosts/node/beetBuild.ts'), fixture: { source, generator, targets },
  purpose: 'Controlled real Beet projects; unsupported-target is a verified rejection, not build support.', results }, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
if (results.some(environment => environment.cases.some(test => !test.pass))) { process.exitCode = 1; }
