# 版本数据维护

以下命令在 `projects/frankenstein-lint` 执行。先运行 `npm ci` 和 `npm run compile`。M1 的发布载体是当前仓库 GitHub Releases；本轮只生成本地产物和工作流，没有公开发布。

## 锁定、提取和检查

```powershell
node dist/frank.cjs data lock --lock data/version-data/inputs.lock.json
node dist/frank.cjs data build --lock data/version-data/inputs.lock.json --java "21=<Java21路径>" --java "25=<Java25路径>" --data-dir .local/version-data/bundles
node dist/frank.cjs data inspect 26.3 --data-dir .local/version-data/bundles
node dist/frank.cjs data diff 1.21.11 26.3 --data-dir .local/version-data/bundles --output .local/version-diff.json
```

`lock` 默认读取独立目标清单，也可重复传 `--version`。先核验官方新增版本，再修改目标清单；不要由版本范围推测不存在的 ID。`build --version 26.3` 可只构建一项。Java 依次来自显式 major 映射、JAVA_HOME、PATH，均核对实际 major。工具不会自动安装 JDK 或修改系统环境。本机授权的便携 JDK 25 仅存在 `.local/jdk25` 中，不是其他机器的前提。

输入锁包含官方元数据和 server 的 URL、SHA-1、大小及 Java major；内部另计算 SHA-256。缺失、坏缓存、下载中断、超时、非零退出均失败。原始 JAR、依赖和报告只进入忽略的 `.local/version-data`；每次提取使用独立 `runs/<version>-<id>`。每项有 `invocation.json`、`extract.log`、`extraction.json` 和 `generated/`。不启动普通服务器、不接受 EULA、不访问用户存档。

归一化输出为 `index.json`、`manifests/<hash>.json`、`objects/<hash>.json`。对象键排序、UTF-8、LF、精确数字文本构成内容身份；有序数组保持原序。配方 2 仅额外规范化 1.20.5 物品报告的唯一 type 组件映射。时间、绝对工作目录和日志不参与内容哈希。

## 导入和环境包

```powershell
node dist/frank.cjs data pack --data-dir .local/version-data/bundles --output .local/frank-version-data.tar.gz
node dist/frank.cjs data import .local/frank-version-data.tar.gz --data-dir .local/version-data/imported
node dist/frank.cjs check <项目目录> --minecraft-version 26.3 --data-dir .local/version-data/imported --format json
```

压缩包条目顺序和时间戳固定。导入会限制条目类型、路径、数量、解压大小，验证内容和引用后再替换缓存；失败保留原缓存。未知格式或缺少精确版本不会回退。

本地扩展使用 `environment.json` 和内容寻址对象：

```json
{
  "formatVersion": 1,
  "id": "example:local",
  "base": "<准确的基础manifest SHA-256>",
  "operations": [{
    "action": "replace",
    "name": "commands",
    "previous": "<原commands对象SHA-256>",
    "reference": { "sha256": "<新对象SHA-256>", "size": 123, "source": "environment-data", "coverage": "partial" }
  }]
}
```

新增名称用 `add`；替换名称用 `replace` 并声明 `previous`。错基础、重复环境身份或同一对象名的冲突会失败，不按输入顺序覆盖。

```powershell
node dist/frank.cjs data import-environment <环境包目录> --version 26.3 --data-dir .local/version-data/imported --output .local/environments
node dist/frank.cjs check <项目目录> --minecraft-version 26.3 --data-dir .local/version-data/imported --environment <导入返回的目录>
```

环境仅导入数据，不加载包内 JS/Python。未知 parser 会报告 `UNSUPPORTED_PARSER`，需要 M2 实现；当前没有游戏模组提取器。

## 复现和发布门槛

维护者可从明确的提取记录调用 `normalizeExtractions` 在另一目录重新构建。`tools/version-data/audit.ts` 的 `auditCandidate` 会重建所有来源、校验实际导入与内置命令身份、生成差异和汇总证据。三个边界另有独立 Java 提取复现，证据在 `data/version-data/reproducibility.json`。

`frank-language.yml` 独立执行规则一致性、离线核心、19 版本契约、打包及三边界真实提取。`frank-data-candidate.yml` 仅手动触发完整 19 版本并保存 artifact。`frank-data-release.yml` 接收候选 run ID、revision、索引 SHA-256 和审核文件，先导入再生成发布计划。普通 PR 不会发布，`publish` 默认 false；显式要求发布但没有匹配审核时会失败。

```powershell
node dist/frank.cjs data release-plan --data-dir .local/version-data/imported --output .local/frank-version-data.tar.gz --revision m1-local --expected-index <索引文件SHA-256>
```

未传 `--approval` 时，结果必须为 `publishAllowed: false`。审核 JSON 要绑定 revision、indexSha256、archiveSha256、channel、reviewer 和非空 evidence；stable 另要求 productSupport 和 engineEvidence。数据 tag 使用 `data-<revision>`，与扩展版本独立。数据审核不自动升级引擎或产品支持。工作流本轮只做本地审阅和语法校验，没有远程执行或创建 Release。

## 新版本的人工职责

比较命令、参数属性、redirect、静态/动态注册表、组件、资源目录、结构、效果及来源。新增已有参数组成的命令和注册项可以只改数据；新增参数族需要局部解析器；新效果在已有事件表达范围内可以只改效果描述。三项演练见 `data/version-data/maintenance-exercises.json`。命令树没变化也要审查行为变化，不能将自动提取当作语义审核。
