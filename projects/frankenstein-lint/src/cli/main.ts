#!/usr/bin/env node
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkProject, textResult } from './check.js';
import { VersionGrammarLoader } from '../hosts/node/versionGrammar.js';
import { VersionStore } from '../hosts/node/versionStore.js';
import type { CheckLevel } from '../core/model.js';
import { dataCommand } from '../../tools/version-data/maintain.js';
import { msg, renderMessage, type Locale } from '../model/messages.js';
import { errorText } from '../model/errors.js';
import { checkPythonExpressions, type PythonCheckOptions } from '../hosts/node/pythonChecks.js';
import { parseFrank } from '../frank/parser.js';
import { ownedBackend } from '../parser/backend.js';
import { sarifResult } from './sarif.js';

let errorLocale: Locale = 'zh-cn';

async function main(): Promise<void> {
  if (process.argv[2] === 'data') { process.stdout.write(JSON.stringify(await dataCommand(process.argv.slice(3)), null, 2) + '\n'); return; }
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'minecraft-version': { type: 'string' }, level: { type: 'string' }, format: { type: 'string', default: 'text' },
    'beet-python': { type: 'string' }, 'allow-project-code': { type: 'boolean' }, 'data-dir': { type: 'string' },
    environment: { type: 'string', multiple: true },
    locale: { type: 'string' },
    'generated-snapshot': { type: 'string' },
    prove: { type: 'boolean' }, 'proof-timeout-ms': { type: 'string' },
    'python-checks': { type: 'string' }, 'expression-input': { type: 'string' },
  } });
  const locale: Locale = values.locale === 'en' ? 'en' : 'zh-cn';
  errorLocale = locale;
  if (positionals.length !== 2 || !['check', 'build', 'expressions'].includes(positionals[0]!)) { throw Error(renderMessage(msg('cli.usage'), locale)); }
  if (!['text', 'json', 'sarif'].includes(values.format!)) { throw Error(renderMessage(msg('cli.format'), locale)); }
  if (values.level !== undefined && !/^[0-3]$/.test(values.level)) { throw Error(renderMessage(msg('cli.level'), locale)); }
  if (values.locale !== undefined && !['zh-cn', 'en'].includes(values.locale)) { throw Error(renderMessage(msg('cli.locale'), locale)); }
  if (values['proof-timeout-ms'] !== undefined && (!/^\d+$/.test(values['proof-timeout-ms']) || Number(values['proof-timeout-ms']) < 1 || Number(values['proof-timeout-ms']) > 300000)) { throw Error('proof-timeout-ms must be an integer from 1 to 300000.'); }
  const data = values['data-dir'] ?? path.resolve(path.dirname(process.argv[1]!), 'version-data');
  const loader = new VersionGrammarLoader(new VersionStore(data), values.environment);
  const loaded = await loader.load(values['minecraft-version'] ?? '');
  if (positionals[0] === 'expressions') {
    if (values.format === 'sarif') { throw Error('SARIF is available for check and build. Use JSON for expressions.'); }
    const text = await readFile(path.resolve(positionals[1]!), 'utf8'); const lines = text.split(/\r\n|\r|\n/).map((text, line) => ({ text, line, column: 0 }));
    const result = values['python-checks'] ? await checkPythonExpressions(lines, true, ownedBackend, {
      python: values['python-checks'], bridge: path.join(path.dirname(process.argv[1]!), 'frank-check.py'), allowCode: !!values['allow-project-code'],
      reads: values['expression-input'] ? JSON.parse(await readFile(values['expression-input'], 'utf8')) as PythonCheckOptions['reads'] : undefined,
    }, { grammar: loaded.grammar }) : { status: 'complete', report: parseFrank(lines, true, ownedBackend, { grammar: loaded.grammar }) };
    const { entries: _entries, ...report } = result.report;
    process.stdout.write(JSON.stringify({ ...result, report }, null, 2) + '\n');
    process.exitCode = report.findings.some(finding => finding.severity === 'error') ? 1 : result.status === 'unchecked' ? 2 : 0; return;
  }
  const result = await checkProject({ root: pathToFileURL(path.resolve(positionals[1]!)).toString(), grammar: loaded.grammar, syntaxReason: loaded.reason, syntaxReasonData: loaded.reasonData, dataIdentity: loaded.dataIdentity,
    level: values.level === undefined ? undefined : Number(values.level) as CheckLevel, allowProjectCode: values['allow-project-code'], python: values['beet-python'], prove: values.prove, proofTimeoutMs: values['proof-timeout-ms'] === undefined ? undefined : Number(values['proof-timeout-ms']),
    generated: values['generated-snapshot'] ? JSON.parse(await readFile(values['generated-snapshot'], 'utf8')) : undefined,
    build: positionals[0] === 'build', bridge: path.join(path.dirname(process.argv[1]!), positionals[0] === 'build' ? 'beet-build.py' : 'beet-config.py'), locale: values.locale as 'zh-cn' | 'en' | undefined, loadTarget: version => loader.load(version) });
  process.stdout.write(values.format === 'sarif' ? JSON.stringify(sarifResult(result, pathToFileURL(path.resolve(positionals[1]!)).toString()), null, 2) + '\n'
    : values.format === 'json' ? JSON.stringify(result, null, 2) + '\n' : textResult(result, values.locale as 'zh-cn' | 'en' | undefined));
  process.exitCode = result.exitCode;
}
main().catch(error => { process.stderr.write(`frank: ${errorText(error, errorLocale)}\n`); process.exitCode = 2; });
