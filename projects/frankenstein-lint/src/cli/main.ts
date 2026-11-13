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

let errorLocale: Locale = 'zh-cn';

async function main(): Promise<void> {
  if (process.argv[2] === 'data') { process.stdout.write(JSON.stringify(await dataCommand(process.argv.slice(3)), null, 2) + '\n'); return; }
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'minecraft-version': { type: 'string' }, level: { type: 'string' }, format: { type: 'string', default: 'text' },
    'beet-python': { type: 'string' }, 'allow-project-code': { type: 'boolean' }, 'data-dir': { type: 'string' },
    environment: { type: 'string', multiple: true },
    locale: { type: 'string' },
    'generated-snapshot': { type: 'string' },
  } });
  const locale: Locale = values.locale === 'en' ? 'en' : 'zh-cn';
  errorLocale = locale;
  if (positionals.length !== 2 || !['check', 'build'].includes(positionals[0]!)) { throw Error(renderMessage(msg('cli.usage'), locale)); }
  if (!['text', 'json'].includes(values.format!)) { throw Error(renderMessage(msg('cli.format'), locale)); }
  if (values.level !== undefined && !/^[0-3]$/.test(values.level)) { throw Error(renderMessage(msg('cli.level'), locale)); }
  if (values.locale !== undefined && !['zh-cn', 'en'].includes(values.locale)) { throw Error(renderMessage(msg('cli.locale'), locale)); }
  const data = values['data-dir'] ?? path.resolve(path.dirname(process.argv[1]!), 'version-data');
  const loader = new VersionGrammarLoader(new VersionStore(data), values.environment);
  const loaded = await loader.load(values['minecraft-version'] ?? '');
  const result = await checkProject({ root: pathToFileURL(path.resolve(positionals[1]!)).toString(), grammar: loaded.grammar, syntaxReason: loaded.reason, syntaxReasonData: loaded.reasonData, dataIdentity: loaded.dataIdentity,
    level: values.level === undefined ? undefined : Number(values.level) as CheckLevel, allowProjectCode: values['allow-project-code'], python: values['beet-python'],
    generated: values['generated-snapshot'] ? JSON.parse(await readFile(values['generated-snapshot'], 'utf8')) : undefined,
    build: positionals[0] === 'build', bridge: path.join(path.dirname(process.argv[1]!), positionals[0] === 'build' ? 'beet-build.py' : 'beet-config.py'), locale: values.locale as 'zh-cn' | 'en' | undefined, loadTarget: version => loader.load(version) });
  process.stdout.write(values.format === 'json' ? JSON.stringify(result, null, 2) + '\n' : textResult(result, values.locale as 'zh-cn' | 'en' | undefined));
  process.exitCode = result.exitCode;
}
main().catch(error => { process.stderr.write(`frank: ${errorText(error, errorLocale)}\n`); process.exitCode = 2; });
