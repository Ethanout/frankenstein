# M2 本地验收记录

验收日期：2026-11-13。M2实施及本地验收完成；项目保持Alpha和candidate，不公开发布，不安装到日常编辑环境。远程GitHub Actions尚未运行，其状态不计作通过。

## 交付与证据

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 参数矩阵 | 19版本、62种parser、101种实际属性变体；全部有实现入口及官方正反例，缺项0 | `data/parser/parameter-matrix.json`；`scripts/build-parameter-matrix.mjs` |
| 完整官方对照 | 726个真实命令样例、20,586个去重参数样例；未解释差异0；另含5类歧义/重定向小图及函数加载用例 | `data/parser/official/`、`official-evidence.json`；`test/officialEvidence.test.ts` |
| 错误位置 | 拒绝样例核对官方异常位置；无异常的未消费输入核对消费边界 | `tools/version-data/compareProbe.ts`；`.local/m2/owned-comparison.json` |
| 三边界流水线 | 1.20.5、1.21.11、26.3真实提取、采集、生成、对照通过；与内置数据同身份 | `.local/m2/pipeline-recipe5.log`；`.local/version-data/editor-build-ddaRF0/` |
| 默认回归 | 131项通过、失败0、跳过0；含真实Beet配置API测试 | `.local/m2/offline-final.log` |
| 19版本契约 | 全部通过；CLI、直接服务和Worker结论一致 | `test/commandVersions.live.ts`、`test/project.test.ts`；干净目录版本测试日志 |
| 编辑与宿主 | 补全、两层高亮、Hover、诊断、续行、半输入、CRLF、中文/emoji、撤销重做、关联共存及无版本状态通过 | `test/parameterEditing.test.ts`、`test/lexicalGrammar.test.ts`、`test/integration/host.ts`；`.local/m2/host-final.log` |
| 会话与取消 | 真实Worker丢弃过期会话、文档和上下文结果；取消后停止后续计算 | `test/worker.test.ts`、`test/editorService.test.ts` |
| 干净安装 | 新临时目录不复制node_modules/dist；`npm ci --offline`、编译、全部默认测试和版本契约通过 | `scripts/test-clean.mjs`；`.local/clean-acceptance.json`、`.local/m2/clean-final.log` |
| 维护演练 | 增加已有参数命令和静态目录只改数据；未知parser保留明确能力缺口；效果、字段状态分别保留 | `test/parserMaintenance.test.ts` |
| 生产依赖与VSIX | 三入口无Spyglass及旧在线API；77文件、19版本内容身份均校验通过 | `scripts/verify-package.mjs`；`.local/m2/package-evidence.json` |

官方采集只调用parse，不执行命令、不启动普通服务器、不创建世界、不接受EULA。命令上下文失败0；参数失败均为官方CommandSyntaxException，未将缺世界或玩家的运行时异常记为语法拒绝。

内部读取器保留失败扫描进度，以生成错误和缺失节点。比较器单独核对可定位的官方异常及尾随输入边界。官方返回`-1`的无上下文异常单独登记，宿主使用有效参数范围定位，不发布负坐标。当前348个跨版本样例的差异已逐输入登记为M3字段/Codec或动态资源约束；它们必须同时发布结构缺口，不能以语法通过宣称完成验证。

## 性能

固定工程为`10000-functions-three-commands-v1`：10,000函数、30,000条初始命令；40次编辑，每次仍生成完整项目报告。硬件为AMD Ryzen 9 8940HX、32逻辑处理器、约15.22GiB内存；Windows 10.0.26200，Node 22.18.0。解析器修订`owned-m2-3`。

| 指标 | 实测 | 门槛 |
| --- | --- | --- |
| 预热补全P95 | 0.435ms | ≤150ms |
| 单文件编辑后的诊断P95 | 263.49ms | ≤500ms |
| 初次全工程分析 | 2932.98ms | 单列记录 |
| 包含进程启动与模块加载的冷启动 | 3271.56ms | 单列记录 |

完整测量值和数据身份保存在`.local/m2/performance.json`，由`scripts/benchmark-editor.mjs`重现。这是指定工程与硬件上的测量，不代表所有项目的延迟上限。

## 产物身份与复现

保持VersionBundle v1，M2构建配方为5，通道仍为candidate。参数能力标为implemented；结构仍planned、效果仍partial，整体语义不标为完整。M1历史以及M2早期对象与证据均保留。

规范化只排序字面子节点；竞争参数保持官方注册顺序。原始报告哈希移至独立证据，运行时数据绑定规范化dispatcher。三边界独立重建得到相同manifest：

| 版本 | Manifest SHA-256 |
| --- | --- |
| 1.20.5 | `3b6b64afaba8ac286116cb9948d3c6692db0d1a53afd0bb3ec03d46dce71a665` |
| 1.21.11 | `b2985aca6466a8769bd60dceebd25e78c3284e6f35a38a8a89c9e639a84ad0e5` |
| 26.3 | `b698af2561b93f0609afd8d30bc13c1e51e7450fe9bfce815b0b4887d08ac071` |

最终VSIX为`dist/frankenstein-lint.vsix`，约1.47MB；SHA-256：`6121581744aecedc9ef3a5bb9e87fe2861cd1a1cb1996c78457d9c6426df1b6b`。包内仅含可达的运行时对象和必要资源；不含测试、开发工具、Spyglass库、游戏JAR、映射、本地缓存或源码映射。未提交、发布或安装此候选。

复现命令及模块入口见 [维护说明](m2-maintenance.md)。普通CI配置19版本离线用例和真实宿主；三边界与全版本候选工作流调用`build-editor`并上传证据。远程运行状态待后续记录。

## 后续范围

当前能力表见 [M2能力边界](m2-capabilities.md)。下一阶段为M3的完整结构、项目资源和动态注册表；Bolt/Beet Python在M4，完整生命周期在M5，符号推理在M6。N36/N37/V20保留人工，`temp_tag`声明不等于已实现生命周期检查。现有上游依赖审计警报未在本阶段修复。
