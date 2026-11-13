# M0 / M1 验收记录

日期：2026-11-12。范围依据 [实施计划](m0-m1-plan.md) 与 [长期计划](long-term-plan.md)。实施与本地验收完成，实际证据如下；远程 Actions 尚未执行。M0/M1 建设底座和候选数据，不代表首发语言服务已完整支持。没有提交、安装扩展或公开发布；用户原有变更保留。

## M0 工作包

| 要求 | 当前交付与验证 |
| --- | --- |
| M0.1-1 基线和用户变更 | 改造前 69 项核心、真实 Beet、宿主与打包基线见会话交接；本轮 git 状态已核对，没有清理无关改动 |
| M0.1-2/3 全集人工审计 | 149 条原文来自权威规范；独立 `data/rule-audit.json` 记录模式、状态、依赖、证据及限制，生成 rule-coverage.json / rule-matrix.md；catalog 与 project 测试核验全集、检测资格、来源及无重复 |
| M0.1-4 真实边界用例 | 原有 examples、六版本历史快照、人工 commandCases 和 languages 片段均有来源说明；没有执行用户工程来采集源码；首发能力见 m0-capabilities.md |
| M0.2-1 坐标和诊断 | model/source.ts、model/reports.ts 统一公共 UTF-16 半开偏移；旧规则的行列只在服务边界转换，VS Code/Worker/CLI 不接收旧报告协议 |
| M0.2-2 映射和复用 | SourceMap / mapLines 接入头文档和 frank 围栏；中文、emoji、CRLF、空行、缩进、重复行移动及修复已测；多来源、近似/空洞映射不授权修复；缓存保留片段相对范围 |
| M0.2-3 类型拆分 | 项目输入/设置/身份/PackageConfig 在 model/project，资源及配置在 project；偏移报告在 model/reports；内部 Set/Map 不进入 Worker 协议 |
| M0.3-1/2 临时适配边界 | src/adapters/spyglass 封闭初始化、AST、NBT、宏和 mcdoc；核心通过 ParserBackend 注入。project 测试扫描 core/rules/frank/model/project/service，禁止导入 vscode、上游和适配器 |
| M0.3-3 自有效果 | CommandModel 保留定义节点身份、occurrence、具名捕获、轨迹和诊断；效果配置按自有路径绑定。赋值/交换、execute 条件/store、schedule、provider 与重复条件顺序有真实参数解析用例 |
| M0.3-4/5 未知边界 | 无版本、坏语法、未知 parser、宏、续行和未知效果生成明确覆盖；unknown 不当作空事件。内部调用摘要区分保留/失效/未知；未知阻断受影响的确定结论，后续明确写入可恢复 |
| M0.4-1/2 共享加载 | project/loader 与 Node/VS Code 宿主分工；完整快照叠加未保存内容、最长父配置、输出和 exclude、扫描上限均有测试；被排除的打开文件也不能重新进入索引 |
| M0.4-3 会话和失效 | LanguageService 提供更新、删除、上下文、分析、报告、文档和停止；Worker 共用入口。请求携带会话、序列与上下文修订，旧请求不删除新文件或恢复旧设置；版本/命令图/效果/数据身份变化会重算 |
| M0.4-4/5 CLI | frank check 支持计划中的参数、text/json 与覆盖；默认不执行项目 Python；0/1/2 及“错误和缺口并存返回1”已测。相同配置快照在直接服务、真实 Worker 和真实 CLI 的完整报告相等 |
| M0.4-6 宿主行为 | 保留版本设置、等级、工作区信任和可选 Beet 配置桥；真实宿主覆盖诊断、Code Action、未保存增量、Hover、配置刷新和四个命令 |

M0 自有 DocumentModel 不虚构 Bolt/Python 语义树；没有更细解析结果的输入保留整文片段。逻辑续行范围已聚合，但语法和效果仍未知。函数事实中已有资源引用保留在 references，ProgramIR 记录现有有序状态事件；复杂分支/循环仍在 M5。

最终审阅期间，权威规范从145条增至149条。C1新增的属性修饰符明确登记为未覆盖；N36/N37/V20保留人工核对。F12的 `temp_tag` 已接通配置解析、嵌套导入与完整名称匹配，正反用例通过；生命周期分析和自动移除未实现。生成器按记录比较规则变化，并统一换行后计算原文指纹，避免跨平台换行造成假过期。

## M1 工作包

| 要求 | 当前交付与验证 |
| --- | --- |
| M1.1-1/2 官方锁和身份 | data/version-data/inputs.lock.json 锁定 19 个精确版本、元数据/server URL、SHA-1/大小、Java major 与可选 mappings；下载再计算 SHA-256，拒绝坏缓存和不匹配内容，不用镜像或邻近版本 |
| M1.1-3/4 宿主和隔离 | Node/TypeScript 调度；Java 只运行官方入口与专用探针。Java21/25 实际核对；便携25仅在忽略缓存，无系统环境修改。每目标独立 runs 目录及日志，无用户存档/EULA |
| M1.1-5/6 真实入口和失败 | 单一 bundled-server 数据入口 `-DbundlerMainClass=net.minecraft.data.Main -jar ... --reports --server --output ...` 已对所有目标运行；默认10分钟、可取消、日志和有界尾部输出，失败/超时/取消/缺JDK有用例 |
| M1.2-1/2 自动提取 | 保存全部生成 JSON、命令 parser/properties、redirect、未知字段、内建/动态注册表、标签、组件名称和观察到的资源目录；内容不因未知而丢弃。默认数据中的内嵌实验包文件保留为来源材料，不声明其已启用 |
| M1.2-3/4/6 三结构研究 | custom_data、LootTable.DIRECT_CODEC、DensityFunction.CODEC 的有效/无效样例实际运行；结果及日志来源见 probes/26.3.json 和 m1-structure-research.md。旧版符号与完整 Codec 导出缺口明确登记，没有把26.3结论套到旧版 |
| M1.2-5 表达能力 | structures.json 使用 Draft2020-12 局部形状与 x-frank 的 NBT/注册表/分派/语义注解；Ajv 正反例已测。注解不自动执行，描述均 partial |
| M1.3-1/2 图和确定性 | 自有定义图保留根/多段redirect和循环边，缺目标拒绝；JSON对象排序、精确数字、LF和有序数组不变。配方2只修正1.20.5唯一type组件映射顺序 |
| M1.3-3/4 覆盖 | 每参数族登记 properties/definitions 和自有引擎 planned；临时适配能力由测试单列。每可执行分支分类 modeled-subset / reviewed-no-temporary-effects / unmodeled；未知字段阻止直接 reviewed |
| M1.3-5/6 全版本 | 19目标独立锁与构建，逐项记录Java、来源、命令和manifest身份；dataStatus/engine/review分离。全部真实提取和独立归一化成功，三个边界另有独立Java提取复现 |
| M1.3-7 差异 | 两组实际差异生成 JSON 和 m1-maintenance-report.md，分别列命令/参数/属性/redirect、静态/动态注册表、组件、资源目录、结构、效果及来源；不把序列化排序当语义变化 |
| M1.4-1/2 包与原子导入 | 内容寻址、固定顺序/时间戳tar.gz；外部输入限制格式、大小、数量、路径、tar结束和校验和、哈希与跨引用。最终全量包已实际导入另一个缓存并逐版本比对；损坏、缺对象、错版本不覆盖原缓存 |
| M1.4-3/4 主链切换 | formatReadable 与 semanticsComplete 分开；Controller/CLI 默认从精确VersionBundle取得命令图，转换失败明确覆盖，不回退在线API。旧在线loader只作历史回归 |
| M1.4-5/6 内置和命令 | 19版本内置命令/效果去重，不打包大默认数据；data lock/build/inspect/diff/pack/import/import-environment/release-plan可用，check支持data-dir且不隐式提取 |
| M1.4-7 环境 | 准确base、显式add/replace/previous和身份冲突验证；只导入数据，包内plugin.js不执行。未知parser明确缺能力；复用加载器也会发现后续替换或损坏 |
| M1.5-1/2 独立CI | frank-language.yml 独立离线编译/规则/核心/版本/打包与Java21/25三边界矩阵，未改变根Beet build。缓存键含输入锁/配方，缓存仍校验；完整19版本手动工作流及artifact路径已审阅 |
| M1.5-3/4 发布门槛 | release工作流默认publish=false，绑定候选run、revision、index/archive哈希与显式审核；要求发布但未审核会失败。candidate/experimental/stable和独立data-tag分开；stable必须通过数据、引擎和产品证据门槛 |
| M1.5-5/6 维护成本 | 三演练全部实际通过：已有参数命令+效果直接进入ProgramIR/V7，新注册项通过环境加载保留，新参数准确列缺口；前两者无需改引擎。跨两段实际版本差异与人工职责见维护报告 |

## 可追溯证据

- 全版本构建及身份：`data/version-data/m1-build-evidence.json`；三个边界独立提取：`data/version-data/reproducibility.json`。
- 来源日志：全版本记录中的 `.local/version-data/runs/<id>/extract.log`、`invocation.json` 和 `extraction.json`；归一化只用明确选定的带指纹记录。
- 最终候选：`.local/version-data/release-candidate`；独立重建：`.local/version-data/audit-rebuilt-v2`；实际导入：`.local/version-data/imported-final`。
- 完整包：`.local/frank-version-data-m1.tar.gz`，SHA-256 `3d12687876407d49fed3740cafe57696012bf05ca9bde933abd0a72d702d9704`。
- 索引 SHA-256：`dfeea4ebbdcf4a6855ea198818e2a2c516d9ae6a34e65b75028a30941867a1de`。本地发布清单在压缩包旁，`publishAllowed` 必须为 false。
- 核心日志 `.local/m0-m1-core-acceptance.log`：95/95、0跳过，真实Beet0.112.2/Python3.13；版本日志 `.local/m0-m1-versions-acceptance.log`：19目标子项全通过（TAP合计20）。
- 宿主日志 `.local/m0-m1-host-acceptance.log`：HOST TEST PASS、exit0。干净目录验证 `.local/clean-acceptance.json`：未复制node_modules/dist，重新npm ci、核心95项和版本20项全部通过。
- 三工作流本地YAML和19个shell块语法检查通过。GitHub Actions远程运行和远程artifact尚未执行；M1交付的是可审阅工作流、本地产物及等价命令的本地验证，不声称远程CI已绿。
- VSIX：最终代码与文档重新打包并核验，记录见 `.local/m0-m1-package-acceptance.log` 和 `.local/m0-m1-package-check.json`；19版本、CLI、Beet桥及依赖许可均在包内，JAR/class/源码映射/node_modules/本地缓存均不在包内。

依赖审计记录在 `.local/m0-m1-dependency-audit.json`，仍有上游 Spyglass/decompress 链及构建工具警报。此轮没有用 `npm audit --force` 破坏依赖组；临时解析器的外部I/O被拒绝，版本数据导入使用自有受限归档实现。警报没有被标成“已修复”；M2移除临时解析依赖时需重新审计，公开发布前仍须复核。

## 剩余阶段边界

自有参数遍历、未完成输入恢复和完整高亮在M2；完整JSON/NBT结构、资源服务在M3；Bolt/Beet Python编译桥和生成映射在M4；完整变量周期、分支与调用图在M5；精确求值及有限契约证明在M6。游戏状态和Fabric运行时仅为未来计划。未知字段、未实现参数和效果仍可留在candidate中，不能被标为产品完整支持。
