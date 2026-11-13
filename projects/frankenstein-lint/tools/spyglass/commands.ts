import * as core from '@spyglassmc/core';
import { mcf } from '@spyglassmc/java-edition';
import type { CommandNode } from '@spyglassmc/mcfunction';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { grammarKey, definitionId, type CommandGrammar, type CommandModel } from '../../src/model/commands.js';
import type { ParsedCommand } from '../../src/model/backend.js';
import { upstreamGrammar, isReleaseVersion } from './commandGrammar.js';
import { snippetFiles } from './snippetFiles.js';
import { macroParameters } from './values.js';

const registries = new Map<string, core.MetaRegistry>();
const unavailable = async (): Promise<never> => { throw new Error('Parser context does not allow external I/O.'); };
const parserExternals: core.Externals = {
  archive: { decompressBall: unavailable }, error: { createKind: (_kind, message) => new Error(message), isKind: () => false },
  web: { getCache: unavailable },
  fs: { chmod: unavailable, mkdir: unavailable, readdir: unavailable, readFile: unavailable, rm: unavailable,
    showFile: unavailable, stat: unavailable, unlink: unavailable, writeFile: unavailable },
};

/** Use the public Java Edition initializer: upstream owns version patches and argument syntax. */
function registry(grammar: CommandGrammar): core.MetaRegistry {
  const key = grammarKey(grammar);
  const existing = registries.get(key);
  if (existing) { return existing; }
  const meta = new core.MetaRegistry();
  if (!isReleaseVersion(grammar.version)) { throw new Error(`临时解析器不支持版本 ${grammar.version}。`); }
  mcf.initialize({ meta, config: core.VanillaConfig, isDebugging: false, logger: core.Logger.noop(),
    cacheRoot: 'file:///frank-parser-cache/', externals: parserExternals, projectRoots: [] },
    upstreamGrammar(grammar), grammar.version);
  // Worker messages clone grammar objects. Content keys preserve registries across requests.
  if (registries.size >= 8) { registries.delete(registries.keys().next().value!); }
  registries.set(key, meta);
  return meta;
}

/** Unknown upstream argument parsers are coverage gaps, never proof of invalid Minecraft syntax. */
export function parseCommand(text: string, grammar: CommandGrammar): ParsedCommand {
  if (text.trimStart().startsWith('$')) {
    const macro = macroParameters(text);
    const indent = text.length - text.trimStart().length;
    return { findings: macro.issues.map(issue => ({ message: issue.message, range: { start: issue.start + indent, end: issue.end + indent }, code: 'MC_SYNTAX', severity: 'error' })),
      complete: false, coverageCode: 'DYNAMIC_MACRO', unchecked: '宏替换后的命令依赖运行时参数，命令效果未检查。' };
  }
  const meta = registry(grammar);
  const ctx: core.ParserContext = {
    config: core.VanillaConfig, doc: TextDocument.create('file:///frank-command', 'mcfunction', 0, text),
    err: new core.ErrorReporter('Spyglass'), fs: snippetFiles('file:///frank-command', text),
    isDebugging: false, logger: core.Logger.noop(), meta, profilers: core.ProfilerFactory.noop(),
    project: { loadedVersion: grammar.version }, roots: [],
  };
  const ast = meta.getParser<CommandNode>('mcfunction:command')(new core.Source(text).skipWhitespace(), ctx);
  if (typeof ast !== 'object') { return { findings: [], complete: false }; }
  const incomplete = ast.children.some(child => child.children[0].type === 'mcfunction:command_child/unknown');
  const findings: ParsedCommand['findings'] = incomplete ? [] : ctx.err.errors.map(issue => ({
    range: { start: issue.range.start, end: issue.range.end }, code: 'MC_SYNTAX',
    severity: issue.severity === core.ErrorSeverity.Error ? 'error' : 'warning', message: issue.message,
  }));
  const complete = !incomplete && findings.length === 0;
  const command: CommandModel = { complete, trace: [], diagnostics: findings.map(f => ({ range: f.range, message: f.message, severity: f.severity })), captures: ast.children.map((child, occurrence) => {
    const value = child.children[0];
    return { occurrence, definitionId: definitionId(child.path), path: [...child.path], name: child.path.at(-1) ?? '',
      text: text.slice(child.range.start, child.range.end), range: { start: child.range.start, end: child.range.end },
      kind: value.type === 'resource_location' ? 'resource' : value.type === 'mcfunction:nbt_path' ? 'nbt-path'
        : value.type === 'mcfunction:command_child/literal' ? 'literal' : 'opaque' };
  }) };
  command.trace = command.captures.map((capture, i) => ({ occurrence: capture.occurrence, definitionId: capture.definitionId, range: capture.range,
    transition: !i ? 'start' : command.captures[i - 1]!.path.length < capture.path.length
      && command.captures[i - 1]!.path.every((name, depth) => name === capture.path[depth]) ? 'descend' : 'redirect' }));
  return { command, findings, complete,
    coverageCode: incomplete ? 'UNSUPPORTED_PARSER' : undefined,
    unchecked: incomplete ? '上游不支持此命令的参数解析器，命令语法和效果未完整检查。' : undefined };
}
