import { parseArgs } from 'node:util';
import { readFile, mkdir, writeFile, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { lockInputs, validateInputLock } from './official.js';
import { extract } from './extract.js';
import { buildBundle, writeIndex } from './build.js';
import { diffBundles } from './diff.js';
import { packStore, importArchive } from './archive.js';
import { VersionStore, importVersionStore } from '../../src/hosts/node/versionStore.js';
import targets from '../../data/version-data/targets.json' with { type: 'json' };
import { releasePlan } from './release.js';
import { importEnvironment } from '../../src/hosts/node/environmentStore.js';
import { selectJava } from './process.js';
import { collectCommandProbe } from './collectProbe.js';
import { buildM2Data } from './m2Data.js';
import { buildM3Data } from './m3Data.js';
import { collectResourceCodecs } from './resourceProbe.js';
import { compareProbe, type OfficialProbeReport } from './compareProbe.js';
import { VersionGrammarLoader } from '../../src/hosts/node/versionGrammar.js';

/** Maintainer entry point. Check never invokes this command implicitly. */
export async function dataCommand(args: string[]): Promise<unknown> {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    'data-dir': { type: 'string' }, cache: { type: 'string', default: '.local/version-data' },
    lock: { type: 'string', default: 'data/version-data/inputs.lock.json' }, version: { type: 'string', multiple: true },
    java: { type: 'string', multiple: true }, output: { type: 'string' }, source: { type: 'string' }, editor: { type: 'string' }, codecs: { type: 'string' },
    revision: { type: 'string' }, 'expected-index': { type: 'string' }, approval: { type: 'string' },
  } });
  const [command, ...rest] = positionals; const directory = path.resolve(values['data-dir'] ?? (command === 'build-editor' ? '.local/version-data/editor-bundles' : '.local/version-data/bundles'));
  switch (command) {
    case 'build-resources': {
      if (!values.source || !values.editor || !values.output) { throw Error('build-resources requires --source, --editor and --output stores.'); }
      await buildM3Data(process.cwd(), { source: values.source, editor: values.editor, destination: values.output, versions: values.version, codecs: values.codecs });
      return { index: await new VersionStore(path.resolve(values.output)).index(), mode: 'offline-resource-derivation', output: path.resolve(values.output) };
    }
    case 'probe-resources': {
      if (!values.source || !values.output || values.version?.length !== 1) { throw Error('probe-resources requires --source extraction-directory, --output and one --version.'); }
      const lock = validateInputLock(JSON.parse(await readFile(values.lock!, 'utf8')));
      const input = lock.targets.find(target => target.id === values.version![0]);
      if (!input) { throw Error('The locked input does not contain this exact target.'); }
      const java: Record<number, string> = {};
      for (const value of values.java ?? []) { const match = /^(\d+)=(.+)$/.exec(value); if (!match) { throw Error('Expected --java major=path.'); } java[Number(match[1])] = match[2]!; }
      return collectResourceCodecs({ root: process.cwd(), input, extraction: path.resolve(values.source), java: await selectJava(input.javaMajor, java), output: path.resolve(values.output), cache: path.resolve(values.cache!, 'downloads') });
    }
    case 'lock': return lockInputs(values.version ?? targets, values.cache!, values.lock!);
    case 'build':
    case 'build-editor': {
      const lock = validateInputLock(JSON.parse(await readFile(values.lock!, 'utf8')));
      const java: Record<number, string> = {};
      for (const value of values.java ?? []) {
        const match = /^(\d+)=(.+)$/.exec(value); if (!match) { throw Error('--java 格式必须为 major=java路径。'); }
        java[Number(match[1])] = match[2]!;
      }
      const selected = values.version ?? lock.targets.map(t => t.id);
      const built = [];
      await mkdir(values.cache!, { recursive: true });
      const staging = command === 'build-editor' ? await mkdtemp(path.join(path.resolve(values.cache!), 'editor-build-')) : undefined;
      const source = staging ? path.join(staging, 'source') : directory;
      const probes = staging && path.join(staging, 'probes');
      const extractions = [];
      await mkdir(source, { recursive: true });
      for (const id of selected) {
        const input = lock.targets.find(t => t.id === id); if (!input) { throw Error(`输入锁缺少目标：${id}`); }
        process.stderr.write(`提取 ${id} (Java ${input.javaMajor})\n`);
        const extraction = await extract(input, values.cache!, java);
        built.push(await buildBundle(extraction, source)); extractions.push(extraction);
      }
      const index = await writeIndex(source, built);
      if (staging && probes) {
        for (const extraction of extractions) {
          await collectCommandProbe({ root: process.cwd(), input: extraction.input, source, extraction: extraction.directory,
            java: await selectJava(extraction.input.javaMajor, java), output: path.join(probes, extraction.input.id), cache: path.resolve(values.cache!, 'downloads') });
        }
        const evidence = path.join(staging, 'official');
        await buildM2Data(process.cwd(), { source, destination: directory, probes, evidence });
        const loader = new VersionGrammarLoader(new VersionStore(directory)); const comparisons = [];
        for (const version of selected) {
          const { grammar, reason } = await loader.load(version); if (!grammar) { throw Error(reason); }
          const report = JSON.parse(await readFile(path.join(evidence, version + '.json'), 'utf8')) as OfficialProbeReport;
          comparisons.push(compareProbe(grammar, report));
        }
        await writeFile(path.join(staging, 'comparison.json'), JSON.stringify(comparisons, null, 2) + '\n');
        if (comparisons.some(comparison => comparison.differences.length)) { throw Error('官方解析对照存在未解释差异，证据保留于：' + staging); }
        return { index: await new VersionStore(directory).index(), evidence: staging, mode: 'parse-only-no-world',
          comparisons: comparisons.map(value => ({ version: value.version, variants: value.variants, samples: value.samples, differences: value.differences.length, schemaDeferred: value.reviewed.length })) };
      }
      await writeFile(path.join(directory, 'build-summary.json'), JSON.stringify({ index, versions: built.map(b => ({ id: b.manifest.game.id, identity: b.identity, objects: Object.keys(b.manifest.content).length, gaps: b.manifest.gaps })) }, null, 2));
      return index;
    }
    case 'validate': {
      if (rest.length > 1 || rest.length && values.version?.length) { throw Error('Usage: data validate [version] [--data-dir directory]'); }
      const store = new VersionStore(directory); const index = await store.index();
      const versions = rest.length ? rest : values.version ?? Object.keys(index.versions).sort();
      const validated = [];
      for (const version of versions) {
        const bundle = await store.load(version);
        validated.push({ version, identity: bundle.identity, formatReadable: bundle.formatReadable, semanticsComplete: bundle.semanticsComplete, gaps: bundle.manifest.gaps });
      }
      return { status: 'validated', channel: index.channel, versions: validated };
    }
    case 'inspect': {
      if (rest.length !== 1) { throw Error('用法：data inspect <version>'); }
      const loaded = await new VersionStore(directory).load(rest[0]!);
      return { identity: loaded.identity, formatReadable: loaded.formatReadable, semanticsComplete: loaded.semanticsComplete, manifest: loaded.manifest };
    }
    case 'diff': {
      if (rest.length !== 2) { throw Error('用法：data diff <before> <after>'); }
      const diff = await diffBundles(directory, rest[0]!, rest[1]!);
      if (values.output) { await writeFile(values.output, JSON.stringify(diff, null, 2) + '\n'); }
      return diff;
    }
    case 'pack': {
      if (!values.output) { throw Error('data pack 需要 --output。'); }
      await packStore(directory, values.output); return { archive: values.output };
    }
    case 'import': {
      if (rest.length !== 1) { throw Error('用法：data import <directory|tar.gz> --data-dir <destination>'); }
      if (rest[0]!.endsWith('.tar.gz')) { await importArchive(path.resolve(rest[0]!), directory); }
      else { await importVersionStore(path.resolve(rest[0]!), directory); }
      return { imported: directory };
    }
    case 'release-plan': {
      if (!values.output || !values.revision || !values['expected-index']) { throw Error('release-plan 需要 --output、--revision、--expected-index；公开发布还需显式审核记录。'); }
      return releasePlan(directory, values.output, values.revision, values['expected-index'], values.approval);
    }
    case 'import-environment': {
      if (rest.length !== 1 || values.version?.length !== 1 || !values.output) { throw Error('import-environment 需要 <source>、--version、--output。'); }
      const base = await new VersionStore(directory).load(values.version[0]!);
      return { imported: await importEnvironment(path.resolve(rest[0]!), path.resolve(values.output), base) };
    }
    default: throw Error('用法：frank data lock|build|build-editor|build-resources|probe-resources|validate|inspect|diff|pack|import|import-environment|release-plan。');
  }
}
