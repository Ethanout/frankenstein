import type { CheckLevel, FileInput } from '../core/model.js';
import type { CommandGrammar, CoverageGap } from '../model/commands.js';
import type { AnalysisReport } from '../model/reports.js';
import { LineIndex } from '../model/source.js';
import { loadProject, defaultExclude } from '../project/loader.js';
import { NodeProjectHost, nodeEnvironment } from '../hosts/node/project.js';
import { LanguageService } from '../service/languageService.js';
import { ownedBackend } from '../parser/backend.js';
import { renderMessage, type Locale } from '../model/messages.js';
import type { GeneratedSnapshot } from '../model/project.js';
import { buildBeet, type BuildEnvironment } from '../hosts/node/beetBuild.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isBeetConfigPath } from '../hosts/node/beet.js';
import { captureBuildInputs } from '../hosts/node/buildInputs.js';
import { Z3ProofBackend } from '../hosts/node/proofBackend.js';
import type { ContractProof } from '../model/contracts.js';
import { loadScanPolicy } from '../project/scanPolicy.js';

export interface CheckOptions { generated?: GeneratedSnapshot; build?: boolean; syntaxReasonData?: import('../model/messages.js').MessageDescriptor; prove?: boolean; proofTimeoutMs?: number }

export interface CheckOptions { root: string; grammar?: CommandGrammar; syntaxReason?: string; dataIdentity?: string; level?: CheckLevel; allowProjectCode?: boolean; python?: string; bridge: string; maxFiles?: number; exclude?: string; overlays?: FileInput[]; locale?: 'zh-cn' | 'en'; loadTarget?: (version: string) => Promise<{ grammar?: CommandGrammar; reason?: string; reasonData?: import('../model/messages.js').MessageDescriptor; dataIdentity?: string }> }
export interface CheckResult { reports: AnalysisReport[]; coverage: CoverageGap[]; proofs?: ContractProof[]; exitCode: 0 | 1 | 2; locale?: Locale; build?: { identity: string; environment: BuildEnvironment; log: string; unmapped: string[]; snapshot: GeneratedSnapshot } }
export async function checkProject(options: CheckOptions): Promise<CheckResult> {
  const host = new NodeProjectHost(async (_root, target) => {
    const loaded = target && options.loadTarget ? await options.loadTarget(target) : undefined;
    return { enabled: true, forceStyle: false, grammar: loaded ? loaded.grammar : options.grammar, syntaxReason: loaded ? loaded.reason : options.syntaxReason,
      syntaxReasonData: loaded ? loaded.reasonData : options.syntaxReasonData, dataIdentity: loaded ? loaded.dataIdentity : options.dataIdentity, locale: options.locale, localeOverride: options.locale !== undefined };
  }, options.overlays);
  const scan = { maxFiles: options.maxFiles ?? 20000, exclude: options.exclude ?? defaultExclude };
  const scanPolicy = await loadScanPolicy(host, [options.root], scan.exclude, scan.maxFiles);
  const environment = await nodeEnvironment(host, options.root, { ...scan, scanPolicy, allowProjectCode: !!options.allowProjectCode, python: options.python, bridge: options.bridge });
  const snapshot = await loadProject(host, [options.root], environment, { ...scan, scanPolicy });
  let build: CheckResult['build'];
  if (options.build) {
    if (options.generated) { throw Error('Choose either an explicit build or a saved generated snapshot.'); }
    if (!options.allowProjectCode) { throw Error('Explicit builds require --allow-project-code.'); }
    if (options.overlays?.length) { throw Error('Save project sources before a CLI build.'); }
    const settings = snapshot.settings[options.root];
    const inputScope = { ...scan, generated: environment.generated, ignored: (uri: string, directory?: boolean) => scanPolicy.excludes(uri, directory) };
    const inputStamp = await captureBuildInputs(fileURLToPath(options.root), inputScope);
    const sources = [...snapshot.files.values()];
    const uris = await host.enumerate(options.root, '**/*.{py,bolt,mcfunction,json,toml,yml,yaml,txt,frank}', scan.exclude, scan.maxFiles + 1, (uri, directory) => environment.generated(uri) || scanPolicy.excludes(uri, directory));
    if (uris.length > scan.maxFiles) { throw Error('Build source count exceeds the analysis budget.'); }
    for (const uri of uris) { if (!sources.some(source => source.uri === uri)) { sources.push(await host.read(uri)); } }
    const configs = sources.filter(source => isBeetConfigPath(fileURLToPath(source.uri)));
    const { resolveStaticBeet } = await import('../hosts/node/beetStatic.js');
    const resolved = await resolveStaticBeet(configs.map(source => ({ path: fileURLToPath(source.uri), text: source.text })), async filename => {
      try { return (await host.read(pathToFileURL(filename).toString())).text; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined; } throw error; }
    });
    for (const filename of resolved.dependencies) { const uri = pathToFileURL(filename).toString(); if (!sources.some(source => source.uri === uri)) { sources.push(await host.read(uri)); } }
    const result = await buildBeet({ root: fileURLToPath(options.root), python: options.python ?? 'python', bridge: options.bridge, target: settings?.grammar?.version ?? '',
      trusted: true, allowProjectCode: true, sources });
    if (await captureBuildInputs(fileURLToPath(options.root), inputScope) !== inputStamp) { throw Error('Project inputs changed during the build; generated analysis was discarded.'); }
    for (const source of sources) {
      const current = await host.read(source.uri);
      if (current.text !== source.text || JSON.stringify(current.nbt) !== JSON.stringify(source.nbt)) { throw Error('Project changed during the build; generated analysis was discarded.'); }
    }
    sources.forEach(source => snapshot.files.set(source.uri, source));
    build = { identity: result.snapshot.identity, environment: result.environment, log: result.log, unmapped: result.unmapped, snapshot: result.snapshot };
  }
  const service = new LanguageService(ownedBackend, options.prove ? new Z3ProofBackend() : undefined);
  try {
    service.updateDocuments([...snapshot.files.values()]); service.setProjectContext(snapshot.settings);
    if (options.generated ?? build?.snapshot) { service.updateGenerated((options.generated ?? build?.snapshot)!); }
    const { reports } = service.analyze({ level: options.level });
    const proofs: ContractProof[] | undefined = options.prove ? [] : undefined;
    if (proofs) { for (const report of reports.filter(report => report.expressions?.some(expression => ['output', 'side_effect'].includes(expression.tag ?? '')))) { const proof = await service.prove(report.uri, { timeoutMs: options.proofTimeoutMs ?? 10000 }); if (proof) { proofs.push(proof); } } }
    const incomplete = snapshot.coverage.length > 0 || reports.some(r => r.coverage.length) || !!proofs?.some(proof => ['unknown', 'unreachable', 'inconsistent'].includes(proof.status));
    const errors = reports.some(r => r.findings.some(f => f.severity === 'error')) || !!proofs?.some(proof => ['invalid', 'counterexample'].includes(proof.status));
    const locales = [...new Set(Object.values(snapshot.settings).map(settings => settings.locale).filter((value): value is Locale => !!value))];
    const locale = options.locale ?? (locales.length === 1 ? locales[0] : undefined);
    const coverage = snapshot.coverage.map(gap => ({ ...gap, reason: gap.reasonData ? renderMessage(gap.reasonData, locale ?? 'zh-cn') : gap.reason }));
    return { reports, coverage, proofs, exitCode: errors ? 1 : incomplete ? 2 : 0, locale, build };
  } finally { service.dispose(); }
}
export function textResult(result: CheckResult, locale: Locale = result.locale ?? 'zh-cn'): string {
  const lines: string[] = [];
  for (const report of result.reports) {
    const index = new LineIndex(report.sourceText);
    for (const finding of report.findings) {
      const at = index.position(finding.range.start);
      lines.push(`${report.uri}:${at.line + 1}:${at.character + 1} ${finding.severity} ${finding.code} ${finding.message}`);
    }
    for (const gap of report.coverage) { lines.push(renderMessage({ key: 'cli.unchecked', args: { uri: report.uri, code: gap.code, reason: gap.reason } }, locale)); }
  }
  for (const gap of result.coverage) { lines.push(renderMessage({ key: 'cli.projectUnchecked', args: { code: gap.code, reason: gap.reason } }, locale)); }
  for (const proof of result.proofs ?? []) { lines.push(`${proof.uri} proof ${proof.status} (${proof.engine}): ${proof.reasons.join(', ')}`); for (const goal of proof.obligations) { lines.push(`  @${goal.tag}: ${goal.status} ${goal.reason ?? ''}`); for (const input of goal.counterexample?.inputs ?? []) { lines.push(`    ${input.name} = ${input.value}`); } } }
  lines.push(renderMessage({ key: 'cli.summary', args: { files: result.reports.length, code: result.exitCode } }, locale));
  return lines.join('\n') + '\n';
}
