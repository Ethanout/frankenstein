import { parseApi, parseFrankConfig } from '../core/config.js';
import { parseFunction, type ParsedFunction } from '../core/mcfunction.js';
import { type AnalyzeRequest, type ApiConfig, type EditorSettings, type FileInput, type FileReport, type Finding, type PackageConfig,
  basename, directory, identity, span } from '../core/model.js';
import { isResource, owns, type Word } from '../core/text.js';
import { markdownFrank } from '../frank/documents.js';
import { parseFrank } from '../frank/parser.js';
import { filterFinding, rules } from './catalog.js';

interface Scope { root: string; config: PackageConfig; api: ApiConfig; settings: EditorSettings; frankUri?: string; apiUri?: string }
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
  private readonly files = new Map<string, FileInput>();
  private readonly functions = new Map<string, ParsedFunction>();
  private readonly documents = new Map<string, { text: string; findings: Finding[]; hovers: FileReport['hovers'] }>();

  analyze(request: AnalyzeRequest): { reports: FileReport[]; parsedLines: number } {
    // reset 替换索引成员，但保留仍存在文件的解析缓存。
    if (request.reset) {
      const retained = new Set(request.files.map(file => file.uri));
      for (const uri of this.files.keys()) { if (!retained.has(uri)) { this.files.delete(uri); this.functions.delete(uri); this.documents.delete(uri); } }
    }
    for (const uri of request.deleted) { this.files.delete(uri); this.functions.delete(uri); this.documents.delete(uri); }
    let parsedLines = 0;
    for (const file of request.files) {
      const previous = this.files.get(file.uri);
      this.files.set(file.uri, file);
      if (/\.(?:mcfunction|bolt)$/.test(basename(file.uri)) && (!previous || previous.text !== file.text || previous.syntax !== file.syntax)) {
        const parsed = parseFunction(file, this.functions.get(file.uri));
        this.functions.set(file.uri, parsed.value); parsedLines += parsed.parsedLines;
      } else if (this.functions.has(file.uri)) { this.functions.get(file.uri)!.file = file; }
    }
    const scopes = new Map<string, Scope>();
    const reports = new Map<string, FileReport>();
    const entries: Entry[] = [];
    const markerRoots = [...new Set([...this.files.keys()].filter(uri => ['frank.txt', 'api.txt', 'pack.mcmeta'].includes(basename(uri))).map(directory))];
    const configRoots = [...this.files.keys()].filter(uri => basename(uri) === 'frank.txt').map(directory);
    const reportFor = (file: FileInput): FileReport => {
      let result = reports.get(file.uri);
      if (!result) { result = { uri: file.uri, version: file.version, findings: [], hovers: [] }; reports.set(file.uri, result); }
      return result;
    };
    const scopeFor = (file: FileInput): Scope => {
      const workspace = longestParent(file.uri, Object.keys(request.settings)) ?? directory(file.uri);
      const pack = identity(file.uri)?.packRoot ?? tagIdentity(file.uri)?.packRoot;
      const root = pack ?? longestParent(file.uri, markerRoots) ?? workspace;
      const cached = scopes.get(root);
      if (cached) { return cached; }
      const settings = request.settings[longestParent(file.uri, Object.keys(request.settings)) ?? ''] ?? defaultSettings;
      const configRoot = longestParent(`${root}/_`, configRoots);
      const frankUri = configRoot ? `${configRoot}/frank.txt` : undefined;
      const rawConfig = frankUri ? this.files.get(frankUri) : undefined;
      const parsedConfig = parseFrankConfig(rawConfig?.text ?? '', settings.forceStyle);
      const apiUri = this.files.has(`${root}/api.txt`) ? `${root}/api.txt` : undefined;
      const apiFile = apiUri ? this.files.get(apiUri) : undefined;
      const parsedApi = parseApi(apiFile?.text);
      const config = parsedConfig.value;
      config.level = settings.level ?? config.level;
      const scope: Scope = { root, config, api: parsedApi.value, settings, frankUri, apiUri };
      scopes.set(root, scope);
      if (rawConfig) {
        reportFor(rawConfig).findings = parsedConfig.findings;
        if (config.style && config.apiForm !== 'tag') {
          reportFor(rawConfig).findings.push({ ...span(), code: 'N17', severity: 'error', message: '项目规范要求在 frank.txt 中声明 api_form tag。' });
        }
        checkUuids(rawConfig, scope, reportFor(rawConfig).findings);
      }
      if (apiFile) { reportFor(apiFile).findings = parsedApi.findings; }
      return scope;
    };
    for (const file of this.files.values()) {
      const report = reportFor(file);
      const scope = scopeFor(file);
      const parsed = this.functions.get(file.uri);
      if (parsed) {
        report.hovers = parsed.doc.hovers;
        report.findings.push(...parsed.doc.findings.filter(x => scope.config.style || !/^[NSVD]\d/.test(x.code)));
        if (parsed.resource) { entries.push({ parsed, scope }); }
      } else if (file.uri.endsWith('.md') || file.uri.endsWith('.frank')) {
        let cached = this.documents.get(file.uri);
        if (!cached || cached.text !== file.text) {
          const content = file.text.split(/\r?\n/);
          const parsedDocument = file.uri.endsWith('.md') ? markdownFrank(content)
            : parseFrank(content.map((text, line) => ({ text, line, column: 0 })), true);
          cached = { text: file.text, findings: parsedDocument.findings, hovers: parsedDocument.hovers };
          this.documents.set(file.uri, cached);
        }
        report.findings.push(...cached.findings); report.hovers = cached.hovers;
      }
    }
    const byId = new Map<string, Entry[]>();
    const classes = new Map<string, Entry[]>();
    const normalized = new Map<string, Set<string>>();
    const entryStyles = new Map<string, Set<boolean>>();
    for (const entry of entries) {
      const r = entry.parsed.resource!;
      append(byId, r.id, entry);
      const dotName = r.id.replace(/[:/]/g, '.');
      const names = normalized.get(dotName) ?? new Set<string>(); names.add(r.id); normalized.set(dotName, names);
      if (r.isEntry) {
        append(classes, `${r.packRoot}/${r.namespace}:${r.className}`, entry);
        const key = `${r.packRoot}/${r.namespace}`;
        const styles = entryStyles.get(key) ?? new Set<boolean>(); styles.add(r.id.endsWith('/')); entryStyles.set(key, styles);
      }
    }
    const invalidates = computeInvalidations(entries, byId);
    const initialReads = new Map(entries.map(entry => [entry.parsed.file.uri, readsBeforeWrite(entry.parsed)]));
    const tagTargets = new Map<string, { file: FileInput; root: string }[]>();
    for (const file of this.files.values()) {
      const tag = tagIdentity(file.uri);
      if (tag) { append(tagTargets, tag.id, { file, root: tag.packRoot }); }
    }
    for (const entry of entries) {
      const { parsed, scope } = entry;
      const r = parsed.resource!;
      const findings = reportFor(parsed.file).findings;
      const add = (code: string, message: string, line = 0, token?: Word): void => {
        const required = rules[code]?.required ?? true;
        findings.push({ ...span(line, token?.start ?? 0, token?.end ?? Math.max(1, parsed.lines[line]?.length ?? 1)), code, severity: required ? 'error' : 'warning', message });
      };
      if ((byId.get(r.id)?.length ?? 0) > 1) { add('C1', `函数 ${r.id} 在多个包中重复定义，可能发生命名空间覆盖。`); }
      if (scope.config.style) {
        if (!scope.frankUri && scope.config.apiForm !== 'tag') { add('N17', '已启用 Frankenstein 项目规范，请创建 frank.txt 并声明 api_form tag。'); }
        if (!/^[a-z0-9_.-]+$/.test(r.namespace) || !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(r.className)
          || (r.method && !/^[a-z0-9_]+$/.test(r.method)) || r.parts.slice(2).some(x => !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(x))) {
          add('N2', `函数路径 '${r.id}' 的类名、方法名或过程名不符合小写命名要求。`);
        }
        if (r.parts.length < 2 && !['__load__', '__unload__'].includes(r.className)) {
          // N6 是建议且无检测标记，使用独立工具代码，不伪称 N2 的硬性要求。
          findings.push({ ...span(), code: 'LAYOUT', severity: 'information', message: `函数 ${r.id} 未采用 <module>:<class>/<method> 布局。` });
        }
        if ((normalized.get(r.id.replace(/[:/]/g, '.'))?.size ?? 0) > 1) { add('N4', `资源位置 '${r.id}' 转为点号名称后与其他函数冲突。`); }
        if (entryStyles.get(`${r.packRoot}/${r.namespace}`)?.size === 2 && r.isEntry) { add('N7', '同一包同时使用了文件入口和空名入口，请统一写法。'); }
        if (r.parts.length > 3) { add('N9', `函数路径有 ${r.parts.length} 层，一般不应超过三层；大型模块例外请在文档中说明。`); }
        if (r.parts.length > 2) {
          const parent = `${r.namespace}:${r.parts.slice(0, -1).join('/')}`;
          if (![parent, `${parent}/`].some(id => byId.get(id)?.some(e => e.parsed.resource!.packRoot === r.packRoot))) {
            add('N24', `子过程缺少入口 '${parent}' 或 '${parent}/'。`);
          }
        }
        const methods = classes.get(`${r.packRoot}/${r.namespace}:${r.className}`) ?? [];
        if (r.isEntry && methods.length > 12) { add('N26', `类 '${r.className}' 的方法数量为 ${methods.length} 个，超过限制（12 个）。建议拆分子类或提取中间过程。`); }
        if (r.isEntry && methods.some(other => other !== entry && undecorate(other.parsed.resource!.method) === undecorate(r.method)
          && !isAlias(entry, other) && !isAlias(other, entry))) {
          findings.push({ ...span(), code: 'N11', severity: 'information', message: `类 '${r.className}' 中存在去掉 __ 后同名的方法，且未识别为单一转发别名。功能是否等价仍需人工确认。` });
        }
        if (scope.api.entries.has(r.id) && !parsed.doc.present) { add('D1', `接口 ${r.id} 缺少 #> 函数头文档。`); }
        checkDoc(entry, add);
      }
      const live = new Set<string>();
      const expired = new Set<string>();
      for (const [line, fact] of parsed.facts) {
        const checkScore = (score: typeof fact.scores[number]): void => {
          if (!scope.config.style) { return; }
          const token = score.token;
          const player = score.name;
          const objective = score.objective;
          const fake = !player.startsWith('@') && !/^[a-f\d]{8}(?:-[a-f\d]+){4}$/i.test(player) && player !== '*';
          if (fake && !objective.includes('$(') && objective !== r.namespace && !scope.config.constants.has(objective)
            && !scope.config.externs.has(objective) && !scope.config.triggers.has(objective)) { add('V5', `假玩家 '${player}' 应使用记分项 '${r.namespace}'；其他记分项需在 frank.txt 中声明。`, line, token); }
          if (fake && objective === r.namespace && /^#?-?\d+$/.test(player) && score.write) {
            const expected = player.replace(/^#/, '');
            if (score.value !== expected) { add('V6', `常量 '${player}' 只能初始化为 ${expected}，不能改写为其他值。`, line, token); }
          }
          if (fake && objective === r.namespace) { checkPrivateVariable(player, r.className, (message) => add('V2', message, line, token)); }
          if (temporary(player)) {
            const key = scoreKey(player, objective);
            if (score.read && expired.has(key)) { add('V7', `临时变量 '${player}' 在函数调用后已失效；读取前必须重新赋值。`, line, token); }
            if (score.write) { live.add(key); if (score.definite) { expired.delete(key); } }
          }
        };
        fact.scores.filter(score => score.beforeCall).forEach(checkScore);
        for (const call of fact.calls) {
          const id = call.value.replace(/^#/, '');
          if (!isResource(id)) { continue; } // 宏生成的动态调用留给上游，不猜测目标。
          const candidates = byId.get(id) ?? [];
          const target = candidates.find(x => x.parsed.resource!.packRoot === r.packRoot) ?? (candidates.length === 1 ? candidates[0] : undefined);
          const tag = call.value.startsWith('#');
          const tags = tagTargets.get(id) ?? [];
          const targetTag = tag ? tags.find(x => x.root === r.packRoot) ?? (tags.length === 1 ? tags[0] : undefined) : undefined;
          const targetScope = targetTag ? scopeFor(targetTag.file) : target?.scope;
          if (targetScope?.api.present && targetScope.root !== r.packRoot && !targetScope.api.entries.has(id)) {
            add('C7', `调用 '${id}'，但它不在对方包的 api.txt 中。`, line, call);
          }
          if (target?.parsed.doc.deprecated) { add('C13', `接口 '${id}' 已标记 @deprecated，请查看替代说明。`, line, call); }
          if (scope.config.style) {
            if (target && !tag) {
              const tr = target.parsed.resource!;
              if (tr.parts.length > 2 && methodKey(entry) !== methodKey(target)) { add('N13', `中间过程 '${id}' 只能由所属方法调用。`, line, call); }
              if (isPrivate(tr.method) && (tr.namespace !== r.namespace || (tr.className !== r.className && !r.className.startsWith(`${tr.className}.`)))) {
                add('N16', `类外调用了私有方法 '${id}'。`, line, call);
              }
              if (!safeInternalCall(entry, target)) {
                const readFirst = initialReads.get(target.parsed.file.uri)!;
                if ([...live].some(key => readFirst.has(key) && temporary(key.split('\0')[1]!))) { add('V4', `被调用方法 '${id}' 将调用者的临时记分项作为输入。请改用接口变量。`, line, call); }
              }
            }
            if (fact.tokens[0]?.value === 'schedule') { continue; }
            const invalidatesAll = tag || !target || !safeInternalCall(entry, target) || invalidates.has(target.parsed.file.uri);
            for (const key of live) {
              if (invalidatesAll || key.split('\0')[1]!.startsWith('##')) { expired.add(key); }
            }
          }
        }
        fact.scores.filter(score => !score.beforeCall).forEach(checkScore);
        for (const objective of fact.objectives) {
          if (!owns(r.namespace, objective.value) && !scope.config.triggers.has(objective.value) && !scope.config.constants.has(objective.value)) {
            add('C1', `自建记分项 '${objective.value}' 缺少 '${r.namespace}' 前缀；trigger 短名需先声明。`, line, objective);
          } else if (owns(r.namespace, objective.value) && !lowerName(objective.value)) { add('C2', `名称 '${objective.value}' 应使用小写蛇形，并用点号分隔。`, line, objective); }
        }
        for (const name of [...fact.tags, ...fact.namedResources]) {
          if (name.value.startsWith('smithed.') || name.value.includes('$(')) { continue; }
          const isStyleTag = scope.config.style && fact.tags.includes(name);
          const belongs = isStyleTag ? name.value === r.namespace || name.value.startsWith(`${r.namespace}.`) : owns(r.namespace, name.value);
          if (!belongs) { add(isStyleTag ? 'N3' : 'C1', `自建名称 '${name.value}' 应属于命名空间 '${r.namespace}'。`, line, name); }
          else if (!lowerName(name.value.replace(':', '.'))) { add('C2', `名称 '${name.value}' 应使用小写蛇形。`, line, name); }
        }
        for (const storage of fact.storages) {
          if (!scope.config.style || !storage.id.startsWith(`${r.namespace}:`) || storage.id.includes('$(')) { continue; }
          const role = storage.id.slice(r.namespace.length + 1);
          if (!/^[a-z0-9_]+$/.test(role)) { add('S1', `storage ID '${storage.id}' 应为 <module>:<角色>。`, line, storage.token); }
          if (!builtinRoles.has(role) && !scope.config.specials.has(role)) { add('S7', `未知 storage 角色 '${role}'；额外角色需用 special 声明。`, line, storage.token); }
          if (storage.path && !storage.path.includes('$(')) {
            if (!/^[a-z0-9_]+(?:[.\[{]|$)/.test(storage.path)) { add('S1', `storage 路径 '${storage.path}' 应从类名开始。`, line, storage.token); }
            checkPrivateVariable(storage.path, r.className, message => add('V2', message, line, storage.token));
          }
        }
      }
    }
    // 接口清单只在完整索引中验证；注释行不属于接口，函数标签可用同一资源位置列出。
    const tagIds = new Set([...this.files.keys()].map(tagIdentity).filter(x => !!x).map(x => `${x!.packRoot}\0${x!.id}`));
    for (const scope of scopes.values()) {
      if (!scope.apiUri) { continue; }
      // 未读取构建产物或源码映射时，不能把 Bolt 动态生成的接口判成不存在。
      if ([...this.functions.values()].some(parsed => (parsed.file.syntax === 'bolt' || parsed.file.uri.endsWith('.bolt')) && parsed.file.uri.startsWith(scope.root + '/'))) { continue; }
      const report = reports.get(scope.apiUri)!;
      for (const [id, line] of scope.api.entries) {
        if (!byId.get(id)?.some(e => e.parsed.resource!.packRoot === scope.root) && !tagIds.has(`${scope.root}\0${id}`)) {
          report.findings.push({ ...span(line, 0, id.length), code: 'API', severity: 'error', message: `接口 '${id}' 没有对应函数或函数标签。` });
        }
      }
    }
    for (const report of reports.values()) {
      const scope = scopeFor(this.files.get(report.uri)!);
      report.findings = scope.settings.enabled ? report.findings.filter(x => filterFinding(x, scope.config.level)) : [];
      // 同一命令的读写可重合；避免一行重复显示相同规则和消息。
      report.findings = [...new Map(report.findings.map(x => [`${x.code}:${x.line}:${x.start}:${x.message}`, x])).values()];
    }
    return { reports: [...reports.values()], parsedLines };
  }
}

function append<T>(map: Map<string, T[]>, key: string, value: T): void { const values = map.get(key) ?? []; values.push(value); map.set(key, values); }
function longestParent(uri: string, roots: string[]): string | undefined { return roots.filter(root => uri === root || uri.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0]; }
function undecorate(name: string): string { return name.replace(/^__/, '').replace(/__$/, ''); }
function isPrivate(method: string): boolean { return method.startsWith('__') && !method.endsWith('__'); }
function lowerName(name: string): boolean { return /^[a-z0-9_.-]+$/.test(name); }
function checkPrivateVariable(name: string, currentClass: string, issue: (message: string) => void): void {
  const match = /^(.+)\.(__[a-z0-9_]+)(?:[.\[]|$)/.exec(name);
  if (match && !match[2]!.endsWith('__') && match[1] !== currentClass) { issue(`类内变量 '${name}' 仅供 '${match[1]}' 类使用，当前类是 '${currentClass}'。`); }
}
function safeInternalCall(caller: Entry, callee: Entry): boolean {
  const a = caller.parsed.resource!; const b = callee.parsed.resource!;
  return a.packRoot === b.packRoot && a.namespace === b.namespace && (methodKey(caller) === methodKey(callee)
    || (a.className === b.className && isPrivate(b.method)));
}
function isAlias(a: Entry, b: Entry): boolean {
  const facts = [...a.parsed.facts.values()];
  return facts.length === 1 && facts[0]!.calls.length === 1 && facts[0]!.calls[0]!.value === b.parsed.resource!.id
    && /^(?:return\s+run\s+)?function\s+\S+\s*$/.test(a.parsed.lines[[...a.parsed.facts.keys()][0]!]!.trim());
}
function readsBeforeWrite(parsed: ParsedFunction): Set<string> {
  const defined = new Set<string>(); const reads = new Set<string>();
  for (const fact of parsed.facts.values()) {
    for (const score of fact.scores) {
      const key = scoreKey(score.name, score.objective);
      if (score.read && !defined.has(key)) { reads.add(key); }
      if (score.write && score.definite) { defined.add(key); }
    }
  }
  return reads;
}
function computeInvalidations(entries: Entry[], byId: Map<string, Entry[]>): Set<string> {
  const result = new Set<string>();
  const callers = new Map<string, Set<string>>();
  for (const entry of entries) {
    for (const fact of entry.parsed.facts.values()) {
      if (fact.tokens[0]?.value === 'schedule') { continue; }
      for (const call of fact.calls) {
          const target = byId.get(call.value)?.find(x => x.parsed.resource!.packRoot === entry.parsed.resource!.packRoot);
          if (!target || !safeInternalCall(entry, target)) { result.add(entry.parsed.file.uri); }
          else {
            const dependents = callers.get(target.parsed.file.uri) ?? new Set<string>();
            dependents.add(entry.parsed.file.uri); callers.set(target.parsed.file.uri, dependents);
          }
      }
    }
  }
  // 反向传播一次，处理递归环而不反复遍历整个工作区。
  const queue = [...result];
  for (let i = 0; i < queue.length; i++) {
    for (const caller of callers.get(queue[i]!) ?? []) {
      if (!result.has(caller)) { result.add(caller); queue.push(caller); }
    }
  }
  return result;
}
function checkDoc(entry: Entry, add: (code: string, message: string, line?: number, token?: Word) => void): void {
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
      if (!hasReturnDoc) { add('D11', '函数使用了 return，建议在 @output 中声明 return(...)。', line, fact.returnValue); }
      if (boolReturn && /^-?\d+$/.test(fact.returnValue.value) && fact.returnValue.value !== '1') { add('D12', 'return(bool) 的已知出口应为 return 1 或 return fail。', line, fact.returnValue); }
    }
    for (const name of fact.macros) {
      if (!macroDeclared.has(name) || !/^[a-z][a-z0-9_]*$/.test(name)) { add('D13', `宏参数 '${name}' 未在 @input 的 macro(...) 中声明，或未使用小写蛇形。`, line); }
    }
    if (fact.macros.length && !/(?:storage|score|entity|block|tag|context)\s*\(/.test(effects)) { add('D14', '宏命令需要在 @output 或 @side_effect 中用 frank 说明影响范围。', line); }
    if (/^\s*\$execute\b.*\b(?:as|at|positioned|rotated|facing|in|anchored)\b.*\brun\s+\$\(/.test(parsed.lines[line]!)
      && !parsed.doc.sections.filter(s => s.tag === 'side_effect').some(s => s.content.some(x => /context\s*\(/.test(x.text)))) {
      add('D15', '宏回调改变执行上下文，需要在 @side_effect 中用 context(...) 说明。', line);
    }
  }
}
function checkUuids(file: FileInput, scope: Scope, findings: Finding[]): void {
  file.text.split(/\r?\n/).forEach((text, line) => {
    const match = /^\s*world_entity\s+(\S+)/.exec(text);
    if (!match) { return; }
    const uuid = match[1]!;
    if (uuid.split('-')[2]?.padStart(4, '0').startsWith('4')) { findings.push({ ...span(line), code: 'C4', severity: 'warning', message: '手写固定 UUID 不应使用版本号 4。' }); }
    if (!scope.config.uuidPrefix || !uuid.replace(/^0+/, '').toLowerCase().startsWith(scope.config.uuidPrefix.replace(/^0+/, ''))) {
      findings.push({ ...span(line), code: 'C19', severity: 'warning', message: '固定 UUID 应使用 frank.txt 中声明的 uuid_prefix。' });
    }
  });
}
function tagIdentity(uri: string): { id: string; packRoot: string } | undefined {
  const match = /^(.*)\/data\/([^/]+)\/tags\/(?:function|functions)\/(.+)\.json$/.exec(uri);
  return match ? { packRoot: match[1]!, id: `${match[2]}:${match[3]}` } : undefined;
}
