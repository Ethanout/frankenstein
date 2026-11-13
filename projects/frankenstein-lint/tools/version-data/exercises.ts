import { readFile, writeFile, mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { sha256 } from '../../src/version/validate.js';
import { validateCommandGraph } from '../../src/version/commandTree.js';
import { commandDefinitions, type CommandGrammar } from '../../src/model/commands.js';
import { ownedBackend } from '../../src/parser/backend.js';
import { LanguageService } from '../../src/service/languageService.js';
import effects from '../../src/data/command-effects.json' with { type: 'json' };
import { canonical } from './canonical.js';
import { loadEnvironments } from '../../src/hosts/node/environmentStore.js';

export async function maintenanceExercises(directory: string, output: string): Promise<void> {
  const bundle = await new VersionStore(directory).load('1.21.4');
  const tree = structuredClone(bundle.commands);
  tree.children.probe = { type: 'literal', children: { targets: { type: 'argument', parser: 'minecraft:score_holder', properties: { amount: 'multiple' }, children: {
    objective: { type: 'argument', parser: 'minecraft:objective', children: { score: { type: 'argument', parser: 'brigadier:integer', executable: true } } },
  } } } };
  if (tree.childOrder) { tree.childOrder.push('probe'); }
  validateCommandGraph(tree);
  const description = { ...effects, rules: [...effects.rules, { path: 'probe/targets/objective', kind: 'score', name: '..', value: 'score', write: true }] };
  const grammar: CommandGrammar = { version: '1.21.4', tree, revision: sha256(canonical(tree)), effects: description, effectRevision: sha256(canonical(description)) };
  const service = new LanguageService(ownedBackend); const uri = 'file:///exercise/data/demo/function/foo/probe.mcfunction';
  const result = service.request({ id: 1, files: [{ uri, version: 1, text: 'probe #a demo 1\nfunction demo:other/call\nscoreboard players get #a demo' }], deleted: [],
    settings: { 'file:///exercise': { enabled: true, forceStyle: true, grammar } } });
  const write = service.getDocument(uri)?.program.events.find(e => e.kind === 'score' && e.write);
  const effectWorked = write?.kind === 'score' && write.value === '1' && result.reports[0]!.findings.some(f => f.code === 'V7');
  service.dispose(); if (!effectWorked) { throw Error('新增已有参数与效果描述的演练未进入现有分析。'); }
  const registryRef = bundle.manifest.content['reports/registries.json']!;
  const registries = JSON.parse(await readFile(path.join(directory, 'objects', `${registryRef.sha256}.json`), 'utf8'));
  const registryBefore = sha256(canonical(registries));
  registries['minecraft:item'].entries['demo:probe_item'] = { protocol_id: 999999 };
  const registryAfter = sha256(canonical(registries));
  const environment = await mkdtemp(path.join(tmpdir(), 'frank-registry-exercise-'));
  let registryPassed = false;
  try {
    const text = canonical(registries);
    await mkdir(path.join(environment, 'objects'));
    await writeFile(path.join(environment, 'objects', `${registryAfter}.json`), text);
    await writeFile(path.join(environment, 'environment.json'), JSON.stringify({ formatVersion: 1, id: 'exercise:registry', base: bundle.identity,
      operations: [{ action: 'replace', name: 'reports/registries.json', previous: registryRef.sha256,
        reference: { ...registryRef, sha256: registryAfter, size: Buffer.byteLength(text), source: 'environment-data' } }] }));
    const imported = await loadEnvironments(bundle, [environment], directory);
    const retained = JSON.parse(await readFile(path.join(environment, 'objects', `${imported.manifest.content['reports/registries.json']!.sha256}.json`), 'utf8'));
    registryPassed = imported.identity !== bundle.identity && retained['minecraft:item'].entries['demo:probe_item'].protocol_id === 999999;
    if (!registryPassed) { throw Error('新注册项未能经过环境校验和加载。'); }
  } finally { await rm(environment, { recursive: true, force: true }); }
  const unknown = structuredClone(tree);
  unknown.children.new_parser = { type: 'literal', children: { input: { type: 'argument', parser: 'demo:new_parameter', executable: true } } };
  if (unknown.childOrder) { unknown.childOrder.push('new_parser'); }
  validateCommandGraph(unknown);
  const parsed = ownedBackend.parseCommand('new_parser value', { version: '1.21.4', revision: sha256(canonical(unknown)), tree: unknown });
  if (parsed.coverageCode !== 'UNSUPPORTED_PARSER') { throw Error('新参数未生成明确覆盖缺口。'); }
  const report = { formatVersion: 1, scenarios: [
    { name: 'new-command-existing-arguments', engineSourceEdits: 0, passed: true, data: ['commands graph','effect description'], evidence: 'probe score write reaches ProgramIR and V7 analysis' },
    { name: 'new-registry-entry', engineSourceEdits: 0, passed: registryPassed, before: registryBefore, after: registryAfter,
      evidence: 'new item passes exact-base environment validation and is retained by the loaded object reference',
      limitation: '验证数据身份、环境加载与无损传递；M1 不声称已实现注册表补全或完整引用校验。' },
    { name: 'new-argument-parser', engineSourceEdits: 0, passed: true, capability: parsed.coverageCode,
      affectedDefinitions: commandDefinitions(unknown).filter(d => d.parser === 'demo:new_parameter').map(d => d.id), next: 'M2 dedicated argument parser required' },
  ] };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
}
