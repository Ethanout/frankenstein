import { matchesConfigName, parseFrankConfig } from '../project/config.js';
import { resolveFrankConfig } from '../project/configFiles.js';
import { parseFunction, commandSpan, type ParsedFunction } from '../core/mcfunction.js';
import { grammarKey } from '../model/commands.js';
import type { ParserBackend } from '../model/backend.js';
import { supportsEffects } from '../core/commandEffects.js';
import { type AnalyzeRequest, type EditorSettings, type FileInput, type FileReport, type Finding, type PackageConfig,
  basename, directory, span } from '../core/model.js';
import { isResource, owns, type Word } from '../core/text.js';
import { markdownFrank } from '../frank/documents.js';
import { parseFrank } from '../frank/parser.js';
import { filterFinding, rules } from './catalog.js';
import { ResourceIndex } from './resources.js';
import { TemporaryStorage } from './temporaryStorage.js';
import { msg } from '../model/messages.js';
import { messageFields, messageText, type MessageValue } from '../model/text.js';

interface Scope { root: string; config: PackageConfig; settings: EditorSettings; frankUri?: string }
interface Entry { parsed: ParsedFunction; scope: Scope }
const defaultSettings: EditorSettings = { forceStyle: false, enabled: true };
const builtinRoles = new Set(['io', 'temp', 'data', 'ins', 'stat']);
const temporary = (name: string): boolean => /^##?/.test(name) && !/^#?-?\d+$/.test(name);
const scoreKey = (name: string, objective: string): string => `${objective}\0${name}`;
const methodKey = (entry: Entry): string => {
  const r = entry.parsed.resource!;
  return `${r.packRoot}/${r.namespace}:${r.className}/${r.method}`;
};

/** 持久 Worker 内的索引。增量更新只解析变更文件的新命令行；跨文件规则读取已缓存事实。 */
export class Analyzer {
  constructor(private readonly parser: ParserBackend) {}
  private readonly resources = new ResourceIndex();
  private readonly files = new Map<string, FileInput>();
  private readonly functions = new Map<string, ParsedFunction>();
  private readonly documents = new Map<string, { text: string; findings: Finding[]; hovers: FileReport['hovers']; coverage?: FileReport['coverage'] }>();

  analyze(request: AnalyzeRequest): { reports: FileReport[]; parsedLines: number } {
    // reset 替换索引成员，但保留仍存在文件的解析缓存。
    if (request.reset) {
      const retained = new Set(request.files.map(file => file.uri));
      for (const uri of this.files.keys()) { if (!retained.has(uri)) { this.files.delete(uri); this.functions.delete(uri); this.documents.delete(uri); } }
    }
    for (const uri of request.deleted) { this.files.delete(uri); this.functions.delete(uri); this.documents.delete(uri); }
    let parsedLines = 0;
    for (const file of request.files) {
      this.files.set(file.uri, file);
    }
    this.resources.update(this.files.values());
    const scopes = new Map<string, Scope>();
    const reports = new Map<string, FileReport>();
    const entries: Entry[] = [];
    const markerRoots = [...new Set([...this.files.keys()].filter(uri => ['frank.txt', 'pack.mcmeta'].includes(basename(uri))).map(directory))];
    const configRoots = [...this.files.keys()].filter(uri => basename(uri) === 'frank.txt').map(directory);
    const reportFor = (file: FileInput): FileReport => {
      let result = reports.get(file.uri);
      if (!result) { result = { uri: file.uri, version: file.version, findings: [], hovers: [], coverage: [] }; reports.set(file.uri, result); }
      return result;
    };
    const scopeFor = (file: FileInput): Scope => {
      const workspace = longestParent(file.uri, Object.keys(request.settings)) ?? directory(file.uri);
      const pack = this.resources.entries.get(file.uri)?.identity.packRoot;
      const root = pack ?? longestParent(file.uri, markerRoots) ?? workspace;
      const cached = scopes.get(root);
      if (cached) { return cached; }
      const settings = request.settings[longestParent(file.uri, Object.keys(request.settings)) ?? ''] ?? defaultSettings;
      const configRoot = longestParent(`${root}/_`, configRoots);
      const frankUri = configRoot ? `${configRoot}/frank.txt` : undefined;
      const rawConfig = frankUri ? this.files.get(frankUri) : undefined;
      const resolvedConfig = rawConfig ? resolveFrankConfig(this.files, rawConfig.uri, settings.forceStyle)
        : { value: parseFrankConfig('', settings.forceStyle).value, findings: new Map<string, Finding[]>() };
      const config = resolvedConfig.value;
      config.level = settings.level ?? config.level;
      const scope: Scope = { root, config, settings, frankUri };
      scopes.set(root, scope);
      for (const [uri, issues] of resolvedConfig.findings) {
        const source = this.files.get(uri);
        if (source) { reportFor(source).findings.push(...issues); }
      }
      if (rawConfig) {
        if (!config.version) { reportFor(rawConfig).findings.push({ ...span(), code: 'C12', severity: 'error', ...messageFields(msg("rule.version")) }); }
        if (!config.apiUses.length && !config.interfaceRulesLoaded) { reportFor(rawConfig).findings.push({ ...span(), code: 'C18', severity: 'error', ...messageFields(msg("rule.interfaces")) }); }
        checkUuids(rawConfig, scope, reportFor(rawConfig).findings);
      }
      return scope;
    };
    for (const file of this.files.values()) {
      const report = reportFor(file);
      const scope = scopeFor(file);
      let parsed = this.functions.get(file.uri);
      if (/\.(?:mcfunction|bolt)$/.test(basename(file.uri))) {
        const grammar = scope.settings.grammar;
        if (!parsed || parsed.file.text !== file.text || parsed.file.syntax !== file.syntax || parsed.grammarIdentity !== grammarKey(grammar)) {
          const result = parseFunction(file, parsed, grammar, this.parser);
          parsed = result.value; parsedLines += result.parsedLines;
          this.functions.set(file.uri, parsed);
        } else { parsed.file = file; }
      }
      if (parsed) {
        report.hovers = parsed.doc.hovers;
        report.coverage!.push(...parsed.doc.coverage);
        report.findings.push(...parsed.syntaxFindings);
        const syntaxReason = file.syntax === 'bolt' || file.uri.endsWith('.bolt')
          ? msg('rule.boltUnchecked')
          : !scope.settings.grammar ? scope.settings.syntaxReasonData ?? scope.settings.syntaxReason ?? msg('rule.noGrammar')
          : !supportsEffects(scope.settings.grammar.version) ? msg('rule.noEffects', { '0': scope.settings.grammar.version }) : undefined;
        if (syntaxReason) { report.findings.push({ ...span(), code: 'MC_UNCHECKED', severity: 'information', ...messageFields(syntaxReason),
          coverage: { code: file.syntax === 'bolt' || file.uri.endsWith('.bolt') ? 'UNSUPPORTED_PARSER' : !scope.settings.grammar ? 'NO_VERSION' : 'UNKNOWN_EFFECT',
            stage: 'syntax', affects: ['score', 'storage', 'calls', 'resources'], reason: messageText(syntaxReason), reasonData: typeof syntaxReason === 'string' ? undefined : syntaxReason } }); }
        report.findings.push(...parsed.doc.findings.filter(x => scope.config.style || !/^[NSVD]\d/.test(x.code)));
        if (parsed.resource) { entries.push({ parsed, scope }); }
      } else if (file.uri.endsWith('.py')) {
        const reasonData = msg('rule.pythonUnchecked'); const reason = messageText(reasonData);
        report.findings.push({ ...span(), code: 'UNCHECKED', severity: 'information', ...messageFields(reasonData),
          coverage: { code: 'UNSUPPORTED_PARSER', stage: 'syntax', affects: ['score', 'storage', 'calls', 'resources'], reason, reasonData } });
      } else if (file.uri.endsWith('.md') || file.uri.endsWith('.frank')) {
        let cached = this.documents.get(file.uri);
        if (!cached || cached.text !== file.text) {
          const content = file.text.split(/\r?\n/);
          const parsedDocument = file.uri.endsWith('.md') ? markdownFrank(content, this.parser)
            : parseFrank(content.map((text, line) => ({ text, line, column: 0 })), true, this.parser);
          cached = { text: file.text, findings: parsedDocument.findings, hovers: parsedDocument.hovers, coverage: parsedDocument.coverage };
          this.documents.set(file.uri, cached);
        }
        report.findings.push(...cached.findings); report.hovers = cached.hovers;
        report.coverage!.push(...cached.coverage ?? []);
      }
    }
    const byId = new Map<string, Entry[]>();
    const classes = new Map<string, Entry[]>();
    const entryStyles = new Map<string, Set<boolean>>();
    for (const entry of entries) {
      const r = entry.parsed.resource!;
      append(byId, r.id, entry);
      if (r.isEntry) {
        append(classes, `${r.packRoot}/${r.namespace}:${r.className}`, entry);
        const key = r.packRoot;
        const styles = entryStyles.get(key) ?? new Set<boolean>(); styles.add(r.id.endsWith('/')); entryStyles.set(key, styles);
      }
    }
    for (const { file, finding } of this.resources.check(file => scopeFor(file).config)) {
      reportFor(file).findings.push(finding);
    }
    const invalidates = computeInvalidations(entries, byId);
    const initialReads = new Map(entries.map(entry => [entry.parsed.file.uri, readsBeforeWrite(entry.parsed)]));
    for (const entry of entries) {
      const { parsed, scope } = entry;
      const r = parsed.resource!;
      const findings = reportFor(parsed.file).findings;
      const add = (code: string, value: MessageValue, line = 0, token?: Word, related?: Finding['related']): void => {
        const required = rules[code]?.required ?? true;
        findings.push({ ...commandSpan(parsed, line, token?.start ?? 0, token?.end ?? Math.max(1, parsed.fragments.get(line)?.text.length ?? parsed.lines[line]?.length ?? 1)), code, severity: required ? 'error' : 'warning', ...messageFields(value), related });
      };
      if ((byId.get(r.id)?.length ?? 0) > 1) { add('C1', msg("rule.duplicateFunction", {"0": r.id})); }
      if (scope.config.style) {
        if (!/^[a-z0-9_.-]+$/.test(r.namespace) || !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(r.className)
          || (r.method && !/^[a-z0-9_]+$/.test(r.method)) || r.parts.slice(2).some(x => !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(x))) {
          add('N2', msg("rule.functionCase", {"0": r.id}));
        }
        if (r.parts.length < 2 && !/^__.+__$/.test(r.className)) {
          // N6 是建议且无检测标记，使用独立工具代码，不伪称 N2 的硬性要求。
          findings.push({ ...span(), code: 'LAYOUT', severity: 'information', ...messageFields(msg("rule.functionLayout", {"0": r.id})) });
        }
        if (entryStyles.get(r.packRoot)?.size === 2 && r.isEntry) { add('N7', msg("rule.entryStyle")); }
        if (r.parts.length > 3) { add('N9', msg("rule.depth", {"0": r.parts.length})); }
        const methods = classes.get(`${r.packRoot}/${r.namespace}:${r.className}`) ?? [];
        if (r.isEntry && methods.length > 12) { add('N26', msg("rule.methodCount", {"0": r.className, "1": methods.length})); }
        if (r.isEntry && methods.some(other => other !== entry && undecorate(other.parsed.resource!.method) === undecorate(r.method)
          && !isAlias(entry, other) && !isAlias(other, entry))) {
          findings.push({ ...span(), code: 'N11', severity: 'information', ...messageFields(msg("rule.alias", {"0": r.className})) });
        }
        checkDoc(entry, add);
      }
      const live = new Set<string>();
      const expired = new Set<string>();
      const tempStorage = new TemporaryStorage(`${r.namespace}:temp`, this.parser);
      for (const [line, fact] of parsed.facts) {
        const checkScore = (score: typeof fact.scores[number]): void => {
          if (!scope.config.style) { return; }
          const token = score.token;
          const player = score.name;
          const objective = score.objective;
          const fake = !player.startsWith('@') && !/^[a-f\d]{8}(?:-[a-f\d]+){4}$/i.test(player) && player !== '*';
          if (fake && !objective.includes('$(') && objective !== r.namespace && !matchesConfigName(scope.config.constants, objective)
            && !matchesConfigName(scope.config.externs, objective) && !matchesConfigName(scope.config.triggers, objective)) { add('V5', msg("rule.fakePlayer", {"0": player, "1": r.namespace}), line, token); }
          if (fake && objective === r.namespace && /^#?-?\d+$/.test(player) && score.write) {
            const expected = player.replace(/^#/, '');
            if (score.value !== expected) { add('V6', msg("rule.constant", {"0": player, "1": expected}), line, token); }
          }
          if (fake && objective === r.namespace) { checkPrivateVariable(player, r.className, (message) => add('V2', message, line, token)); }
          if (temporary(player)) {
            const key = scoreKey(player, objective);
            if (score.read && expired.has(key)) { add('V7', msg("rule.tempScore", {"0": player}), line, token); }
            if (score.write) { live.add(key); if (score.definite) { expired.delete(key); } }
          }
        };
        if (scope.config.style) {
          const caller = this.resources.entries.get(parsed.file.uri)!.identity;
          for (const reference of fact.references) {
            this.resources.checkReference(caller, reference.token.value, scope.config, (code, message, _token, severity) => {
              findings.push({ ...commandSpan(parsed, line, reference.token.start, reference.token.end), code, severity: severity ?? 'warning', ...messageFields(message) });
            }, reference.type);
          }
        }
        for (const event of fact.events) {
          if (event.kind === 'unknown') { live.clear(); expired.clear(); tempStorage.forget(); continue; }
          if (event.kind === 'score') { checkScore(event.use); continue; }
          if (event.kind === 'storage') {
            const storage = event.use;
            if (scope.config.style) {
              if (storage.read && tempStorage.expired(storage)) {
                add('V7', msg("rule.tempStorage", {"0": storage.id, "1": storage.path ?? ''}), line, storage.token);
              }
              tempStorage.write(storage);
            }
            continue;
          }
          const call = event.token;
          const id = call.value.replace(/^#/, '');
          if (!isResource(id)) { continue; } // 宏生成的动态调用留给上游，不猜测目标。
          const candidates = byId.get(id) ?? [];
          const target = candidates.find(x => x.parsed.resource!.packRoot === r.packRoot) ?? (candidates.length === 1 ? candidates[0] : undefined);
          const tag = call.value.startsWith('#');
          if (target?.parsed.doc.deprecated) {
            const section = target.parsed.doc.sections.find(s => s.tag === 'deprecated')!;
            add('C13', msg("rule.deprecated", {"0": id}), line, call,
              [{ uri: target.parsed.file.uri, span: span(section.line, 0, target.parsed.lines[section.line]!.length), ...messageFields(msg('rule.deprecatedAt')) }]);
          }
          if (scope.config.style) {
            if (target && !tag && !event.deferred) {
              if (!safeInternalCall(entry, target)) {
                const readFirst = initialReads.get(target.parsed.file.uri)!;
                if ([...live].some(key => readFirst.has(key) && temporary(key.split('\0')[1]!))) { add('V4', msg("rule.tempInput", {"0": id}), line, call); }
              }
            }
            if (event.deferred) { continue; }
            const summary = target ? invalidates.get(target.parsed.file.uri) : undefined;
            if (target && safeInternalCall(entry, target) && summary === 'unknown') {
              const reasonData = msg('rule.unknownCall', { '0': id }); const reason = messageText(reasonData);
              findings.push({ ...commandSpan(parsed, line, call.start, call.end), code: 'MC_UNCHECKED', severity: 'information', ...messageFields(reasonData),
                coverage: { code: 'UNKNOWN_EFFECT', stage: 'effects', affects: ['score', 'storage', 'calls'], reason, reasonData } });
              live.clear(); expired.clear(); tempStorage.forget();
              continue;
            }
            const invalidatesAll = tag || !target || !safeInternalCall(entry, target) || summary === 'invalidates';
            if (invalidatesAll) { tempStorage.invalidate(); }
            for (const key of live) {
              if (invalidatesAll || key.split('\0')[1]!.startsWith('##')) { expired.add(key); }
            }
          }
        }
        for (const objective of fact.objectives) {
          if (!owns(r.namespace, objective.value) && !matchesConfigName(scope.config.triggers, objective.value) && !matchesConfigName(scope.config.constants, objective.value)) {
            add('C1', msg("rule.objectivePrefix", {"0": objective.value, "1": r.namespace}), line, objective);
          } else if (owns(r.namespace, objective.value) && !lowerName(objective.value)) { add('C2', msg("rule.dottedCase", {"0": objective.value}), line, objective); }
        }
        for (const name of [...fact.tags, ...fact.namedResources]) {
          if (name.value.startsWith('smithed.') || name.value.includes('$(')) { continue; }
          const isStyleTag = scope.config.style && fact.tags.includes(name);
          const belongs = isStyleTag ? name.value === r.namespace || name.value.startsWith(`${r.namespace}.`) : owns(r.namespace, name.value);
          if (!belongs) { add(isStyleTag ? 'N3' : 'C1', msg("rule.namespace", {"0": name.value, "1": r.namespace}), line, name); }
          else if (!lowerName(name.value.replace(':', '.'))) { add('C2', msg("rule.lowerCase", {"0": name.value}), line, name); }
        }
        for (const storage of fact.storages) {
          if (!scope.config.style || !storage.id.startsWith(`${r.namespace}:`) || storage.id.includes('$(')) { continue; }
          const role = storage.id.slice(r.namespace.length + 1);
          if (!/^[a-z0-9_]+$/.test(role)) { add('S1', msg("rule.storageId", {"0": storage.id}), line, storage.token); }
          if (!builtinRoles.has(role) && !matchesConfigName(scope.config.specials, role)) { add('S7', msg("rule.storageRole", {"0": role}), line, storage.token); }
          if (storage.path && !storage.path.includes('$(')) {
            if (!/^[a-z0-9_]+(?:[.\[{]|$)/.test(storage.path)) { add('S1', msg("rule.storagePath", {"0": storage.path}), line, storage.token); }
            checkPrivateVariable(storage.path, r.className, message => add('V2', message, line, storage.token));
          }
        }
      }
    }
    for (const report of reports.values()) {
      const scope = scopeFor(this.files.get(report.uri)!);
      const level = !request.targetUri || request.targetUri === report.uri ? request.level ?? scope.config.level : scope.config.level;
      report.findings = scope.settings.enabled ? report.findings.filter(x => filterFinding(x, level)) : [];
      if (!scope.settings.enabled) {
        report.hovers = [];
        report.coverage = [{ ...span(), code: 'DISABLED', stage: 'project', affects: ['score', 'storage', 'calls', 'resources'], reason: messageText(msg('rule.disabled')), reasonData: msg('rule.disabled') }];
      }
      if (level === 0) {
        // F10: configuration/parser errors remain actionable; standards violations are advisory.
        report.findings = report.findings.map(finding => rules[finding.code]
          ? { ...finding, severity: 'information' as const } : finding);
      }
      // 同一命令的读写可重合；避免一行重复显示相同规则和消息。
      report.findings = [...new Map(report.findings.map(x => [`${x.code}:${x.line}:${x.start}:${x.message}`, x])).values()];
    }
    return { reports: [...reports.values()], parsedLines };
  }
  parsedFunction(uri: string): ParsedFunction | undefined { return this.functions.get(uri); }
}

function append<T>(map: Map<string, T[]>, key: string, value: T): void { const values = map.get(key) ?? []; values.push(value); map.set(key, values); }
function longestParent(uri: string, roots: string[]): string | undefined { return roots.filter(root => uri === root || uri.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0]; }
function undecorate(name: string): string { return name.replace(/^__/, '').replace(/__$/, ''); }
function isPrivate(method: string): boolean { return method.startsWith('__') && !method.endsWith('__'); }
function lowerName(name: string): boolean { return /^[a-z0-9_.-]+$/.test(name); }
function checkPrivateVariable(name: string, currentClass: string, issue: (message: MessageValue) => void): void {
  const match = /^(.+)\.(__[a-z0-9_]+)(?:[.\[]|$)/.exec(name);
  if (match && !match[2]!.endsWith('__') && match[1] !== currentClass) { issue(msg("rule.privateVariable", {"0": name, "1": match[1]!, "2": currentClass})); }
}
function safeInternalCall(caller: Entry, callee: Entry): boolean {
  const a = caller.parsed.resource!; const b = callee.parsed.resource!;
  return a.packRoot === b.packRoot && a.namespace === b.namespace && (methodKey(caller) === methodKey(callee)
    || (a.className === b.className && isPrivate(b.method)));
}
function isAlias(a: Entry, b: Entry): boolean {
  const facts = [...a.parsed.facts.values()];
  return facts.length === 1 && facts[0]!.calls.length === 1 && facts[0]!.calls[0]!.value === b.parsed.resource!.id
    && /^(?:return\s+run\s+)?function\s+\S+\s*$/.test(a.parsed.fragments.get([...a.parsed.facts.keys()][0]!)!.text);
}
function readsBeforeWrite(parsed: ParsedFunction): Set<string> {
  const defined = new Set<string>(); const reads = new Set<string>();
  for (const fact of parsed.facts.values()) {
    for (const event of fact.events) {
      // Reads before the gap are certain; nothing after it is a proven input dependency.
      if (event.kind === 'unknown') { return reads; }
      if (event.kind !== 'score') { continue; }
      const score = event.use;
      const key = scoreKey(score.name, score.objective);
      if (score.read && !defined.has(key)) { reads.add(key); }
      if (score.write && score.definite) { defined.add(key); }
    }
  }
  return reads;
}
function computeInvalidations(entries: Entry[], byId: Map<string, Entry[]>): Map<string, 'preserves' | 'invalidates' | 'unknown'> {
  const result = new Map<string, 'preserves' | 'invalidates' | 'unknown'>();
  const callers = new Map<string, Set<string>>();
  for (const entry of entries) {
    let state: 'preserves' | 'invalidates' | 'unknown' = 'preserves';
    for (const fact of entry.parsed.facts.values()) {
      for (const event of fact.events) {
          if (event.kind === 'unknown') { state = 'unknown'; continue; }
          if (event.kind !== 'call' || event.deferred) { continue; }
          const call = event.token;
          const target = byId.get(call.value)?.find(x => x.parsed.resource!.packRoot === entry.parsed.resource!.packRoot);
          if (!target || !safeInternalCall(entry, target)) { if (state !== 'unknown') { state = 'invalidates'; } }
          else {
            const dependents = callers.get(target.parsed.file.uri) ?? new Set<string>();
            dependents.add(entry.parsed.file.uri); callers.set(target.parsed.file.uri, dependents);
          }
      }
    }
    result.set(entry.parsed.file.uri, state);
  }
  // 反向传播一次，处理递归环而不反复遍历整个工作区。
  const queue = [...result.keys()];
  for (let i = 0; i < queue.length; i++) {
    for (const caller of callers.get(queue[i]!) ?? []) {
      const current = result.get(caller)!;
      const incoming = result.get(queue[i]!)!;
      const next = current === 'unknown' || incoming === 'unknown' ? 'unknown'
        : current === 'invalidates' || incoming === 'invalidates' ? 'invalidates' : 'preserves';
      if (next !== current) { result.set(caller, next); queue.push(caller); }
    }
  }
  return result;
}
function checkDoc(entry: Entry, add: (code: string, message: MessageValue, line?: number, token?: Word) => void): void {
  const { parsed } = entry;
  if (!parsed.doc.present) { return; }
  const output = parsed.doc.sections.filter(s => s.tag === 'output').flatMap(s => s.content);
  const inputs = parsed.doc.sections.filter(s => s.tag === 'input').flatMap(s => s.content).map(x => x.text).join('\n');
  const effects = parsed.doc.sections.filter(s => ['output', 'side_effect'].includes(s.tag)).flatMap(s => s.content).map(x => x.text).join('\n');
  const macroDeclared = new Set([...inputs.matchAll(/\bmacro\(([^)]*)\)/g)].flatMap(m => m[1]!.split(',').map(x => x.trim())));
  const hasReturnDoc = output.some(x => /\breturn\s*\(/.test(x.text));
  const boolReturn = output.some(x => /\breturn\(\s*bool\s*\)/.test(x.text));
  for (const [line, fact] of parsed.facts) {
    if (fact.returnValue) {
      if (!hasReturnDoc) { add('D11', msg("rule.returnDoc"), line, fact.returnValue); }
      if (boolReturn && /^-?\d+$/.test(fact.returnValue.value) && fact.returnValue.value !== '1') { add('D12', msg("rule.boolReturn"), line, fact.returnValue); }
    }
    for (const name of fact.macros) {
      if (!macroDeclared.has(name) || !/^[a-z][a-z0-9_]*$/.test(name)) { add('D13', msg("rule.macroDoc", {"0": name}), line); }
    }
    if (fact.macros.length && !/(?:storage|score|entity|block|tag|context)\s*\(/.test(effects)) { add('D14', msg("rule.macroEffects"), line); }
    if (/^\s*\$execute\b.*\b(?:as|at|positioned|rotated|facing|in|anchored)\b.*\brun\s+\$\(/.test(parsed.fragments.get(line)!.text)
      && !parsed.doc.sections.filter(s => s.tag === 'side_effect').some(s => s.content.some(x => /context\s*\(/.test(x.text)))) {
      add('D15', msg("rule.macroContext"), line);
    }
  }
}
function checkUuids(file: FileInput, scope: Scope, findings: Finding[]): void {
  file.text.split(/\r?\n/).forEach((text, line) => {
    const match = /^\s*world_entity\s+(\S+)/.exec(text);
    if (!match) { return; }
    const uuid = match[1]!;
    if (uuid.split('-')[2]?.padStart(4, '0').startsWith('4')) { findings.push({ ...span(line), code: 'C4', severity: 'warning', ...messageFields(msg("rule.uuidVersion")) }); }
    if (!scope.config.uuidPrefix || !uuid.replace(/^0+/, '').toLowerCase().startsWith(scope.config.uuidPrefix.replace(/^0+/, ''))) {
      findings.push({ ...span(line), code: 'C19', severity: 'warning', ...messageFields(msg("rule.uuidPrefix")) });
    }
  });
}
