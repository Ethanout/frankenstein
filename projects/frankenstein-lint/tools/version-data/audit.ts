import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { VersionStore } from '../../src/hosts/node/versionStore.js';
import { commandDefinitions } from '../../src/model/commands.js';
import { sha256 } from '../../src/version/validate.js';
import { normalizeExtractions } from './normalize.js';
import { diffBundles } from './diff.js';
import type { Extraction } from './extract.js';

interface AuditOptions {
  directory: string;
  imported: string;
  builtin: string;
  archive: string;
  rebuild: string;
  output: string;
}

/** Local acceptance audit: rebuild fingerprinted runs, validate the imported artifact, and record identities. */
export async function auditCandidate(options: AuditOptions) {
  const json = async (filename: string) => JSON.parse(await readFile(filename, 'utf8'));
  const summary = await json(path.join(options.directory, 'build-summary.json'));
  const source = new VersionStore(options.directory); const index = await source.index();
  assert(summary.provenance?.length === Object.keys(index.versions).length, '每个目标必须有提取来源');
  const extractionFiles = summary.provenance.map((p: { directory: string }) => path.join(p.directory, 'extraction.json'));
  process.stderr.write('从已校验的原始报告独立重建全部目标\n');
  const rebuilt = await normalizeExtractions(extractionFiles, options.rebuild);
  const imported = new VersionStore(options.imported); const builtin = new VersionStore(options.builtin);
  assert.deepEqual((await imported.index()).versions, index.versions, '实际导入必须保留全部精确身份');
  const versions = []; const objects = new Map<string, number>(); const builtinObjects = new Map<string, number>();
  for (const entry of summary.provenance) {
    const extraction: Extraction = await json(path.join(entry.directory, 'extraction.json'));
    const invocation = await json(path.join(entry.directory, 'invocation.json'));
    const loaded = await imported.load(entry.id); const bundled = await builtin.load(entry.id);
    assert.equal(loaded.identity, index.versions[entry.id]!.manifest);
    assert.equal(rebuilt.find(b => b.manifest.game.id === entry.id)?.identity, loaded.identity, '独立归一化必须可复现');
    assert.equal(loaded.manifest.sources.serverSha256, extraction.serverSha256);
    assert.equal(invocation.javaMajor, extraction.input.javaMajor);
    assert.equal(bundled.manifest.content.commands!.sha256, loaded.manifest.content.commands!.sha256);
    const content = loaded.manifest.content;
    const itemReports = Object.keys(content).filter(name => name === 'reports/items.json' || /^reports\/[^/]+\/components\/item\//.test(name));
    assert(content.commands && content['reports/registries.json'] && itemReports.length, '命令、注册表和旧/新物品报告必须存在');
    for (const ref of Object.values(content)) { objects.set(ref.sha256, ref.size); }
    for (const ref of Object.values(bundled.manifest.content)) { builtinObjects.set(ref.sha256, ref.size); }
    const object = async (name: string) => json(path.join(options.imported, 'objects', `${content[name]!.sha256}.json`));
    const definitions = commandDefinitions(loaded.commands);
    const branches: { status: string }[] = await object('coverage/effects');
    versions.push({ id: entry.id, javaMajor: invocation.javaMajor, extractionRecipe: invocation.recipe.version,
      normalizedRecipe: loaded.manifest.recipe.version, identity: loaded.identity, commandIdentity: content.commands.sha256,
      reportCount: extraction.reports.length, itemReportCount: itemReports.length, parameterFamilies: Object.keys(await object('coverage/parameters')).length,
      definitions: definitions.length, redirects: definitions.filter(d => d.redirect !== undefined).length,
      components: (await object('catalogs/components')).ids.length,
      effects: Object.fromEntries([...new Set(branches.map(b => b.status))].map(status => [status, branches.filter(b => b.status === status).length])),
      dataStatus: loaded.manifest.dataStatus, review: loaded.manifest.review,
      gapCounts: Object.fromEntries([...new Set(loaded.manifest.gaps.map(g => g.code))].map(code => [code, loaded.manifest.gaps.filter(g => g.code === code).length])),
      reproduced: true, imported: true, builtinCommandsMatch: true,
      evidence: path.relative(process.cwd(), entry.directory).replaceAll('\\', '/') });
    process.stderr.write(`${entry.id}: 复现、导入和内置命令身份通过\n`);
  }
  const differences = [];
  for (const [before, after] of [['1.20.5', '1.21.11'], ['1.21.11', '26.3']]) {
    const diff = await diffBundles(options.directory, before!, after!);
    await writeFile(path.join('data/version-data/diffs', `${before}--${after}.json`), JSON.stringify(diff, null, 2) + '\n');
    differences.push({ before, after, commands: { added: diff.commands.added.length, removed: diff.commands.removed.length, changed: diff.commands.changed.length },
      registries: { added: diff.registries.added.length, removed: diff.registries.removed.length },
      components: { added: diff.components.added.length, removed: diff.components.removed.length },
      parameters: { added: diff.parameters.added, removed: diff.parameters.removed, changed: diff.parameters.changed },
      resourceDirectories: diff.resources.directories, structures: diff.structures, effects: diff.effects,
      changedObjects: diff.objects.changed.length });
  }
  const bytes = await readFile(options.archive);
  const result = { formatVersion: 1, recipe: 2, channel: index.channel, versionCount: versions.length,
    indexSha256: sha256(await readFile(path.join(options.directory, 'index.json'))),
    archive: { path: options.archive.replaceAll('\\', '/'), sha256: sha256(bytes), size: bytes.length },
    uniqueObjects: objects.size, uniqueObjectBytes: [...objects.values()].reduce((a, b) => a + b, 0),
    builtin: { uniqueObjects: builtinObjects.size, uniqueObjectBytes: [...builtinObjects.values()].reduce((a, b) => a + b, 0) },
    versions, differences, publicReleaseCreated: false,
    limitation: '19 目标独立归一化复现；三个边界另有独立 Java 提取复现。提取来源最初使用配方 1 的同一入口，配方 2 仅修正 1.20.5 组件映射的非确定顺序。candidate/partial 不是完整产品支持。' };
  await writeFile(options.output, JSON.stringify(result, null, 2) + '\n');
  return result;
}

export async function writeMaintenanceReport(evidence: string, output: string): Promise<void> {
  const value = JSON.parse(await readFile(evidence, 'utf8'));
  for (const version of value.versions) {
    if (version.gaps) {
      version.gapCounts = Object.fromEntries([...new Set<string>(version.gaps)].map(code => [code, version.gaps.filter((item: string) => item === code).length]));
      delete version.gaps;
    }
  }
  await writeFile(evidence, JSON.stringify(value, null, 2) + '\n');
  const rows = value.versions.map((v: any) => `| ${v.id} | ${v.javaMajor} | ${v.reportCount} | ${v.definitions} | ${v.parameterFamilies} | ${v.components} | 通过 |`).join('\n');
  const differences = value.differences.map((d: any) => `| ${d.before} → ${d.after} | +${d.commands.added} / −${d.commands.removed} / 改 ${d.commands.changed} | +${d.registries.added} / −${d.registries.removed} | +${d.components.added} / −${d.components.removed} | ${d.changedObjects} |`).join('\n');
  const text = `# M1 构建与维护成本记录

本文件由 tools/version-data/audit.ts 根据 data/version-data/m1-build-evidence.json 生成。数据均为 candidate / partial，不等同于完整产品支持。

## 全版本实测

共 ${value.versionCount} 个正式版本，配方 ${value.recipe}。所有版本均实际运行官方数据生成入口，并在另一目录从带指纹的原始报告独立归一化。最终 tar.gz 已实际导入另一缓存，每个版本的 manifest 身份与原候选一致；内置命令图也逐项一致。三个边界额外执行了独立 Java 提取，记录见 data/version-data/reproducibility.json。

| 版本 | Java major | 原始 JSON 数 | 命令定义节点 | 参数族 | 组件名称 | 归一化/导入/内置身份 |
| --- | --- | --- | --- | --- | --- | --- |
${rows}

完整候选：${value.uniqueObjects} 个唯一对象、${value.uniqueObjectBytes} 字节；压缩包 ${value.archive.size} 字节。内置基础集合：${value.builtin.uniqueObjects} 个唯一对象、${value.builtin.uniqueObjectBytes} 字节，不含大注册表和完整默认数据。manifest、index 和文件系统开销另计。

- 索引 SHA-256：\`${value.indexSha256}\`
- 压缩包 SHA-256：\`${value.archive.sha256}\`
- 本地产物：\`${value.archive.path}\`

初次 Java 执行记录的配方为 1；配方 2 沿用相同入口，只新增物品组件映射的确定性归一化。1.20.5 独立提取中唯一差异来自 reports/items.json 的 HashMap 顺序。现在仅按唯一 type 排序该映射，保留 value 内部及其他有序数组。26.1 起物品报告拆成 reports/<namespace>/components/item/*.json；验收同时识别新旧格式。

## 实际版本差异

| 比较 | 命令定义 | 静态注册条目 | 组件名称 | 同名对象内容变化 |
| --- | --- | --- | --- | --- |
${differences}

命令数量按完整定义路径统计，包含参数节点；参数改名会体现为删除和新增，不等同于根命令数量。参数属性、可执行性、children 和 redirect 的变化分别记录于 JSON；静态/动态注册表、目录/资源、结构、效果和来源也分别比较。完整差异位于 data/version-data/diffs/。对象键纯排序变化已被规范化消除；精确数字文本的不同仍保守计入对象变化。

1.20.5 → 1.21.11 新增 dialog、float_range、hex_color、resource_selector 参数族，移除 angle。1.21.11 → 26.3 新增 context_float_provider、context_int_provider、feature、slot_source、swing_animation、team_color，移除 color 和 item_slots。现有效果描述采用共享规则，两个比较中的规则对象没有变化；这只说明描述相同，不证明游戏行为没变。26.3 的三个局部结构是本轮新增研究，不把旧版缺证据视为结构不存在。

## 维护演练与成本边界

| 变化 | 本轮实际修改 | 引擎源码修改 | 实测结果 | 后续人工职责 |
| --- | --- | --- | --- | --- |
| 已有参数组成的新命令 | 命令图和效果描述 | 0 | probe 写入进入 ProgramIR，并参与 V7 检查 | 核对语法、捕获和效果是否穷尽 |
| 新注册项 | 注册表对象和准确 base 的环境描述 | 0 | 通过环境加载，新增条目保留，身份改变 | 核对注册表语义；补全和完整引用在 M3 |
| 新参数类型 | 命令图 | 0（发现缺口） | 明确报告 UNSUPPORTED_PARSER，列出定义路径 | M2 增加该参数解析器及正反例 |

演练实现见 tools/version-data/exercises.ts，结果见 data/version-data/maintenance-exercises.json。零源码修改只适用于已有参数及已有事件模型；它不承诺新参数、新控制流或新游戏行为无需代码。未知命令字段保留在原对象，并逐定义登记，阻止直接审核为 reviewed。

增加一般版本时，维护者更新官方锁、运行生成和差异、审核参数/结构/效果缺口，再更新内置数据和契约。此轮跨 19 版本没有按版本复制提取器；Java 21/25 分流、26.1 报告形状变化和 1.20.5 组件顺序归一化是已实测的局部差异。结构仍缺通用 Codec 导出、旧版符号策略、完整约束和运行时上下文，交给 M2/M3；完整分支效果属于 M5。命令树不变时也必须审核行为变化。

CI 与发布工作流已建设；本轮只在本地验证 YAML、shell、构建、测试和产物，没有远程执行或公开发布。发布默认 false，审核必须绑定准确索引与压缩包，stable 另要求数据和引擎验收。详细操作见 [数据维护](version-data-maintenance.md)。
`;
  await writeFile(output, text);
}
