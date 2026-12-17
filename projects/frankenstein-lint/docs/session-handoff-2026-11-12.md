# Frankenstein Lint 会话交接

## 扫描范围与异步编辑续记（2026-11-28）

本节为最新维护状态。用户已在日常 VS Code 安装 Alpha 0.1.1，并用 `D:/重要的资料/项目/__mc/dark-cushion` 试用。下面各阶段的“未安装日常环境”是当次历史记录。

- 新增 `ignore <相对 glob>` / `ignore none`。`import frankenstein` 或强制风格默认提供 `**/.*/**`，静默忽略任意层级的点目录，保留单个点文件。本地第一条有效声明替换导入模式，后续累加；模式以使用配置的 frank.txt 目录为基准。权威规范、工具说明和使用指南已同步。
- `src/project/scanPolicy.ts` 先读取根配置及显式导入，再发现子配置；共享策略用于 CLI、VS Code、覆盖文档、外部资源包、Beet 发现和构建输入。显式隐藏配置可读取，额外 exclude 仍独立生效。原生目录遍历复用编译后的 glob，进入忽略目录前剪枝；VS Code 注入自身的 URI 编码，避免 Windows 驱动器编码差异。
- Controller 的编辑查询与项目诊断使用独立 Worker，准确版本设置先加载；完整扫描超限后当前文件补全、Hover、语义高亮仍可用。重命名继续要求有效的项目检查。扫描失效后停止后续读取；重置文档使用 Set，避免逐文件搜索旧列表。旧诊断保留不代表检查成功。
- 核心回归 337/337、19 版本回归 40/40，通过真实 Beet 环境运行，无跳过。最终相关回归 21/21。隔离 Windows VS Code 1.146.0 宿主通过，包含真实 Beet 主动构建、生成映射失效、忽略目录配额、打开忽略文件、未保存配置覆盖、版本切换和扫描失败后的三项编辑能力。初次宿主失败保留在 `.local/scan-change/host.log`；其测试文本在 Bolt 模式合法，已改用两种模式都无效的命令，最终日志为 `host-final.log`。
- 新增只读 `scripts/benchmark-scan.mjs`。dark-cushion 原候选 20,001（达到上限而截断）；模拟强制 Frankenstein 风格后为 319，其中 src 为 316。Ryzen 9 8940HX / 32 逻辑核心 / 15 GiB 下，本轮文件发现 60.260ms（含配置引导 29.119ms），原枚举 1,110.910ms。仅测发现，不含解析、诊断或 Beet 输出发现。原始记录为 `.local/scan-change/dark-cushion-scan.json`。
- dark-cushion 文件和配置未修改；若要在其现有普通模式下启用默认规则，需要根 frank.txt 导入 frankenstein，或显式启用强制风格。未 push、公开发布或清理既有工作区改动；回退点仍为 `49b876f`。
- 本轮 VSIX 校验通过：128 个文件、19 版本、仅运行时内容，SHA-256 `d53bad45588d2d2d2ba1a325250857aebd5ab667320f03d7d50a75ffccb2c10f`。已使用本地 VS Code CLI 强制更新日常扩展（仍为 Alpha 0.1.1），需要用户重载窗口；未自动重启窗口。打包后项目/扫描回归再次通过。

## M7 本地候选（2026-11-28）

本节为最新维护状态，下方保留各阶段当次记录。M7 的本地产品能力已经接入，整体仍是 Alpha 候选，公开前门槛见 [M7 验收](m7-acceptance.md)及 `data/m7/acceptance-summary.json`。当前规范共 151 条；本轮新增 N39 同步英文说明并保持人工核对，N38 仍为 0–2 information、3 warning。

- 共享服务/Worker 新增 signature 与 capabilities 查询。命令提示遍历准确版本命令图并复用参数说明，有候选、访问和深度预算；覆盖续行、usage、Bolt 和 Beet Python 命令片段。frank 调用仅提示参数，不求值或执行 Python。
- VS Code 新增静态能力状态、缺口下一步、Beet 解释器选择、本地离线指南及只读修复预览。旧文档版本或原文变化后拒绝预览；原快速修复保留撤销。未变化位置索引和空结构检查按准确身份缓存。
- CLI 新增 SARIF 2.1.0，与 JSON/文本共用结果和退出码；保留 UTF-16 位置、证据、修复和覆盖通知，显式证明的反例/未知也有报告。新增 data validate，导入仍暂存校验和回滚。
- 多根宿主发现扫描期间变化可能使查询永久等待，已修正为丢弃过期扫描并有限重试；重命名前再次确认上下文有效。测试改用隔离的已保存工作区，避免保存工作区提示；宿主有超时，构建的 Windows 暂存重命名有界重试。
- 本轮最终记录以机器汇总为准：核心 328、版本 40，Windows VS Code 1.146.0、四主题自动切换、配色覆盖、语义开关、多根隔离及干净离线安装。10,000 函数复测补全 P95 0.775ms、参数提示 0.253ms、诊断 482.733ms，冷分析 6,833.965ms；保留 508.655ms 未达标的首轮。
- 三平台 CI 已配置，未 push 或远程运行；macOS/Linux 实际宿主、人工视觉核对、开发工具链审计处置及明确公开决定仍未关闭。生产审计为 0；开发依赖的历史 Spyglass/decompress 和打包工具链告警单独登记。M7 整体不标完成。
- 未公开发布、未安装日常扩展、不自动运行项目代码或证明。未新增提交，回退点仍为 `49b876f`，全部既有未提交修改保留；`.agents/` 和教程项目未清理。

## N38 规范同步（2026-11-28）

本节记录 N38 当次同步，后续 M6/M5 段落保留更早的验收记录。当次权威规范共 150 条，规则元数据与独立覆盖登记已同步。用户最终确定 N38 为 **0–2 级 information，3 级 warning**，各等级均不发布 N38 error。

- 新增 `src/rules/subclassReuse.ts`，复用资源图统计点号子类的外部引用。按包与命名空间区分类；中间过程归并到所属方法，子类内部引用不算外部复用。单方法建议中间过程，同类多方法建议私有方法，多个类复用时不报告；每个有函数入口的子类只报告一处，并附引用位置。
- N38 依赖 `frank.project.json` 声明的完整资源集合。缺依赖、动态宏、Bolt/Python、语法或结构缺口、覆盖歧义和根入口归属不明时保留项目覆盖缺口。零调用、仅非函数资源的子类及项目外公开消费者仍需人工判断，不自动搬移文件。
- `sync-rule-catalog.mjs` 从权威表读取明确等级策略，`findingAtLevel` 统一应用；其他规则的义务强度、人工边界及确定/可能等级映射保持原有行为。N26 的建议同步避免无条件鼓励拆分子类。
- 本轮编译通过，最终等级配置下完整离线测试 **319/319**，无失败、跳过或取消；本轮 19 目标版本命令与方言回归 **40/40**。新增 N38 的直接服务、真实 Worker、CLI 等级与退出码一致性检查，0–3 级均不会仅因 N38 返回错误退出码。150 条规范及覆盖生成物一致性检查通过。
- 本轮没有重跑真实 VS Code 宿主、性能或 VSIX 验收，未改写 M6 历史指纹。当前源码已包含本次维护变更，不能使用旧 M6 候选包身份指代当前源码。立即后续仍为 M7；未提交、推送、公开发布或安装日常扩展，保留已有未提交改动。

## M6 实施与本地验收续记（2026-11-22）

本节记录 M6 当次状态，下方 M5/M4 是更早的历史记录。M6 六项门槛通过本地验收，详见 [验收记录](m6-acceptance.md)、[能力边界](m6-capabilities.md)、[维护说明](m6-maintenance.md)和[机器汇总](../data/m6/acceptance-summary.json)。当次权威规范的 149 条记录和独立覆盖登记一致，未改写规范以迁就实现。

- 自有 frank 逻辑行、AST、类型和精确值模块已拆分。名称按标签物理顺序共享，固定定义时值；数学运算使用 BigInt 有理数，游戏运算按准确目标的 32 位机制。三值化简前检查所有操作数。NBT 标签不隐式转换，缺状态和缺规则继续未知。
- Z3 5.4.1 WASM 只在主动证明时进入独立 Worker；共享服务、Worker、CLI 与 VS Code 使用相同契约模型。先检查前提，再检查有限正常出口；返回真实反例及原文路径，定义域不保证时未知。编辑/配置变化会取消旧证明；默认编辑 2 秒，CLI 10 秒。
- 头文档正文和前缀保留主题注释色，基础 TextMate 支持函数 ID 与标签，语义层细化类型、调用和名称。支持可见名称、跨行数据调用和 usage 续行的补全，准确映射保留 CRLF、emoji、缩进和 `#`。普通注释不升级为头文档。
- `expressions` CLI 和 Node API 提供明确授权的独立 Python 检查；支持 py_def/add_type、NumPy 具体运算和 nbtlib 标签身份，披露环境。普通检查不运行 Python，也不自动采集游戏状态。受控环境为 Python 3.14.8 / NumPy 2.5.4 / nbtlib 1.12.1。
- 核心 307/307、版本 40/40，无跳过；全部 19 版各 1,152 个官方纯整数用例、直接/Worker/CLI 一致性、隔离 Windows VS Code 1.146.0、干净离线安装、10,000 函数性能、维护演练及解包后求解器验证通过。补全 P95 2.346ms，诊断 P95 411.325ms。候选包身份以 M6 机器证据为准。
- 立即后续是 M7 跨平台、主题及产品整体验收。远程 CI、macOS/Linux 宿主、游戏内执行和 Fabric 状态采集未运行。证明只承诺有限部分正确性；函数标签回调、动态执行上下文、复杂别名和未规定转换仍未知。人工编号继续人工。
- 保持 Alpha、本地候选，不 push、不公开发布、不安装到日常环境。`49b876f` 为现有回退点；M5/M6 尚未额外提交，不清理 `.agents/` 或 datapack-tutorial 等无关内容。

编译会清空 dist，不能与读取同一 dist 的测试并发。设置 `FRANK_ACCEPTANCE_MILESTONE=m6` 写入本阶段证据，最后运行 `node scripts/summarize-m6.mjs`；不得用旧日志或部分用例生成通过结论。当前所有接口和限制见 M6 文档，历史段落中的“未实施”不能作为当前状态。

## M5 实施与本地验收续记（2026-11-14）

本节为 M5 历史状态。规则报错等级已按当时权威文档同步，M5 六项退出门槛已完成本地验收。详见 [能力表](m5-capabilities.md)、[验收记录](m5-acceptance.md)、[维护入口](m5-maintenance.md)和[机器汇总](../data/m5/acceptance-summary.json)。当前状态见上方 M6 续记。

- 新 `src/analysis/` 以 `owned-flow-1` 提供逻辑命令 CFG、效果动作、SCC 调用摘要、跨函数抽象解释、临时分数/storage 和临时 tag 工具分析。已替换旧 TemporaryStorage 生命周期实现。
- 0–3 级、义务强度和确定/可能结论分开；149 条规则元数据及能力表等级由同步脚本核对。V4 仅用于临时分数；storage 输入使用独立工具信息。N36/N37/V12/V19/V20/S19 等人工编号不发自动违规。
- 支持分支、return/run、store 结果快照、函数标签声明顺序和返回回调、schedule 输入、## 强制失效、保存恢复、嵌套 ins/private、父子路径和失败复制。结构修改、动态别名、递归、缺失调用和隐式世界回调保留具体缺口。
- 临时 tag owner 为包与方法；private 没有跨方法例外。中间过程和同资源魔法方法归属、提前退出、summon/passenger Tags 和保守清理均有测试；不自动移除 tag、不发 V20。
- 普通新增命令可用审核的终点路径与命名绑定描述基础读写/删除/调用，进入同一分析算法；缺终点或绑定继续未知。复杂语义修改局部模块，不靠无序旧 facts 代替 CFG。
- 核心 280/280、19 版命令/方言回归 40/40、真实隔离 Windows VS Code 1.146.0、干净离线安装、维护演练及最终 VSIX 校验通过。官方 classfile 证据覆盖 19 版，不运行服务器或游戏命令。
- 10,000 函数/30,000 初始命令、40 样本：补全 P95 0.742ms，诊断 P95 420.307ms，冷分析 5,229.688ms。最终包 120 个运行时文件，SHA-256 `ba56009321d4154b6e6036b60a6f1eae07a496a63353a73f631134cb9eef09dc`；不含生产 Spyglass、游戏 JAR、映射和缓存。
- 下一步为 M6 的 frank 表达式与有限证明，包含已记录的头文档高亮/补全。远程 CI、macOS/Linux 宿主和游戏内测试未运行。保持 Alpha、本地候选，不 push、不公开发布、不安装到日常环境。回退提交 `49b876f` 已存在；M5 修改尚未额外提交。

编译仍会清理 dist，不与读取 dist 的任务并行。`FRANK_ACCEPTANCE_MILESTONE=m5` 将干净安装/性能/包证据写到 M5；最终打包和验证后运行 `node scripts/summarize-m5.mjs`，不得用旧日志或部分测试生成通过结论。

## M4 实施与本地验收续记（2026-11-14）

本节记录 M4 历史阶段状态，当前后续见上方 M5 续记。**M4 已完成实施与本地验收**。frank 自研静态 Bolt 前端，真实构建调用项目 Beet/Mecha/Bolt；默认不执行项目 Python。静态支持边界、未知效果与外部环境限制继续明确报告，不把 M4 完成解释为可静态求值任意 Python/Bolt 程序。范围见 [M4 能力](m4-capabilities.md)、[验收记录](m4-acceptance.md)、[维护入口](m4-maintenance.md)及[机器汇总](../data/m4/acceptance-summary.json)。

- `src/dialect/` 的 Bolt、表达式、Python 语法树提取、字符串解码和 SourceMap 已接通 LanguageService/Worker/CLI/VS Code。原版命令仍复用 M2/M3 解析和精确版本数据。修订为 `owned-bolt-4`、`owned-beet-python-5`；声明签名、类基列表、嵌套 JSON/SNBT 插值和常见宏由独立模块处理。内部 `DialectFrontend` 注册入口已有独立方言测试，稳定公开插件 API 仍留到 M8。
- `.bolt` 使用 `frank-bolt`；静态 Beet require 可识别启用 Bolt 的 `.mcfunction`。Python 保持 `python`，只在命令范围提供高亮装饰；不争夺整份 Python 的语义服务。execute 头部与子命令均可查询，动态空洞不伪造替代值。
- `scripts/beet-build.py` 与 `src/hosts/node/beetBuild.ts` 仅在主动请求且权限/保存条件满足后运行。精确目标/API 协商先于项目插件；支持取消、超时、大小预算及恢复。`scripts/beet-sourcemap.py` 在隔离构建内记录真实 AST 身份、克隆传播与序列化区间，协议为 `ast-provenance-v1`。映射区分精确、近似、多源和未知；宿主核对已保存来源指纹与 UTF-16 范围。生成命令可导航回来源，近似或多源映射不能授权编辑，未知转换不靠文本相同猜测来源。
- 生成文本和二进制 NBT 进入独立只读 `frank-generated://` 资源覆盖层。源包能看见生成结果，生成调用者能看见源包，但不扩大源包间依赖可见性。动态生成环境不据此声称资源集合完整。
- 同内容的文档打开和重扫不使构建失效。实际源码、配置和已观察到的输入变化使旧结果失效；缓存/输出目录事件按配置排除。CLI 在构建前后核对未排除的本地输入清单，包括非文本新增/删除/修改；外部环境、链接目标和任意远程输入并非完整跟踪范围。
- 五组本地隔离环境完成 1.20.5/1.21.11/26.3 的真实工程对照：8 次成功、7 次明确拒绝。旧环境的拒绝不计为支持。当前/近期/前一环境分别使用 Bolt 0.53.0/0.52.0/0.51.0；历史 0.49.2/0.48.0 的泛化语言/API 对照不是精确游戏目标证明。
- bolt-expressions 0.19.2 已验证 Score/Data 的真实降级；静态 var 分支由参数定义派生。生成或源码效果仍未知，生命周期不在本阶段冒充已完成。
- Beet Python 静态提取覆盖实际 `Function.append/prepend` 和 `.lines.append/extend`，不接受不存在的 `Function.extend`。不透明调用会使捕获的可变常量失效；自定义容器和包装器的真实输出通过主动构建取得，保留近似源码位置。
- 221 项核心与 40 项版本回归均无跳过；三套历史语言/API 环境各 27 组，共 81 组正反例全部通过。三套近期编译器的多文件工程验证模块导入、宏、Python 包装器、精确 Unicode/CRLF、多源导航、缓存重建及插件异常后恢复，静态检查不执行工程代码。
- 真实隔离 Windows VS Code 1.146.0 验证编辑、资源、主动构建、失效和生成命令到 Python 来源的导航。新目录离线安装后编译及全部 221/40 测试通过。10,000 个方言函数参考工程补全 P95 为 0.729ms、诊断 P95 为 134.786ms，首次分析 1,795.710ms；硬件、原始采样及最终 VSIX 身份见机器汇总。远程 CI 和 macOS/Linux 宿主尚未实际运行，未安装到日常环境、提交或公开发布。
- M4-SYNTAX、M4-SOURCEMAP、M4-PROJECTS 三项退出门槛已关闭。下一里程碑是 M5 的完整数据流与生命周期；M5/M6 尚未实施。N36/N37/V20 继续人工，`temp_tag` 声明仍是 M5 的输入。
- 2026-11-14 用户新增头文档高亮与补全需求，已列入长期计划 M6，M7 做真实宿主验收，尚未实施。配色以主题默认注释色（通常为绿色）为主，只突出标签和已识别的结构；补全文档标签、表达式及 `@usage` 命令，保留自然语言和注释前缀。

继续沿用 FastCtx 优先。编译会清理 `dist`，不得与读取 `dist` 的验收并行。受控解释器和缓存均在忽略的 `.local`，不要自动改动用户项目依赖。构建桥、来源记录器或适配器改动后必须先编译，再重跑 `tools/dialect/build-compatibility.mjs` 和 `tools/dialect/project-probe.mjs`，否则指纹测试会拒绝旧证据。`FRANK_ACCEPTANCE_MILESTONE=m4` 将干净验证和包证据写到 M4，不覆盖 M3 历史；完成最终打包与包校验后运行 `node scripts/summarize-m4.mjs`。

## M3 实施与本地验收续记（2026-11-13）

本节记录 M3 阶段状态；当前后续见上方 M4 续记。M3 已完成实施与本地验收，详见 [验收记录](m3-acceptance.md)、[能力边界](m3-capabilities.md)、[维护流程](m3-maintenance.md)及[机器汇总](../data/m3/acceptance-summary.json)。整体仍为未公开 Alpha。

- `src/structure/` 提供 JSON/JSONC、SNBT、二进制 NBT、精确整数与结构服务；`src/project/` 提供资源图、依赖、特性、覆盖和标签；共享服务、Worker、CLI 和 VS Code 已接通字段补全、Hover、导航、引用、安全重命名及双语诊断。
- 结构提取使用锁定官方产物及映射，不创建世界或执行命令。19 版证据在 `data/version-data/resource-codecs/`；当前 Java 提取器 SHA-256 为 `89b5e98b1b49a9bc1f5c0535d68701e37f6329e9b9af3988e2fb378c2ac32ad1`。目标组合无适配缺项、入口缺失或提取预算截断；三边界独立重复提取一致。
- 提取器共享 Codec 对象图，保留对象交集、单参数 RecordCodecBuilder、字段存在分支、枚举分派及嵌套引用。捕获名称只作官方解码验证后的分派候选，不推断完整合法枚举。官方空对象缺省会继续验证子字段，不能直接放宽必需约束。字段导航与验证均有访问预算。
- VersionBundle 保持 v1，M3 配方 7、结构修订 `m3-fields-5`；M1/M2 store 与证据保留。最新 26.3 数据身份为 `611e09f36f2a3fba06a3c9abcc4030bd8f337e473a8ac0a1a4ff59cc95fce91d`，解析后端为 `owned-m3-1`。
- 默认静态分析，不自动执行项目程序。生成快照由宿主或 CLI 显式导入，校验来源、版本、文本、映射和冲突；源码或上下文变化会使其失效。真实构建协商及多源映射留给 M4。
- 重命名拒绝不完整依赖、未检查结构、歧义、宏、生成、二进制及只读来源，应用前重新核对源码身份。配置更新、Worker 失败恢复、取消与过期结果丢弃已验证；不能用普通文件扫描状态一律阻止补全。
- 最终核心测试 180/180、版本测试 20/20，均无跳过；使用真实 Beet 隔离解释器。117,986 份官方默认 JSON 错误为 0，106,114 份仍有未检查约束；正例通过不代表完整 Codec 语义一致。
- Windows VS Code 1.146.0 隔离宿主、离线干净安装、维护演练和最终 VSIX 检查通过。10,000 函数工程补全 P95 为 0.762ms、诊断 P95 为 412.262ms，首次工程分析 4,746.659ms；硬件和原始采样见归档。新增结构资源的维护演练只改数据，引擎修改为 0。
- 候选包在 `dist/frankenstein-lint.vsix`，包含 117 个运行时文件及全部 19 版；不包含生产 Spyglass、游戏 JAR、映射或缓存。SHA-256 与文件清单已归档。未提交、公开发布、安装到日常编辑器或清理无关修改；远程 CI 尚未实际运行。
- 不透明校验、转换、未描述默认值、外部注册表、实体载荷及其他静态边界继续保留 `partial`。生命周期、表达式求值、符号证明与运行时状态不在 M3；N36/N37/V20 继续人工，`temp_tag` 声明仍是 M5 的输入。

后续沿用 FastCtx。维护者变更 Java 提取器后，应重提取全部 19 版并核对源码指纹；不要把旧证据与新提取器混用。提取、归档、派生和验收必须确认前一步成功后继续。编译会清理 `dist`，不能与读取 `dist` 的进程并行。优先复用 `.local` 中已锁定的游戏产物和 JDK，普通编辑不需要它们。

## M2 实施与本地验收续记（2026-11-13）

本节记录 M2 阶段状态，取代下方 M0/M1 的旧实现描述；当前后续见上方 M3 续记。M2 已完成实施和本地验收，详见 [验收记录](m2-acceptance.md)、[能力表](m2-capabilities.md)及[维护入口](m2-maintenance.md)。不要继续沿用生产 Spyglass 或以物理行作为命令边界。

- 自研命令图遍历器、全部参数族、NBT路径/宏/基础类型辅助、逻辑片段与SourceMap、共享编辑服务及Worker已接通。语言模式为`frank-mcfunction` / MCFunction (frank)。
- 锁定19版本、62种parser、101种实际属性变体；完整官方采集含726个真实命令和20,586个去重参数样例，未解释差异0。可定位异常和尾随输入边界单独核对；官方无上下文异常与内部恢复进度分别登记。
- 最新后端修订`owned-m2-3`。新版SNBT数值规则独立于`snbtNumbers.ts`；选择器字段/项目资源缺口独立发布。语法、结构与效果状态不能合并。
- VersionBundle保持v1，M2配方5候选在`data/version-data/m2-builtin`。只排序无语义影响的字面子节点，保留官方参数竞争顺序；三边界独立重建同身份。原始采集哈希在独立证据中，M1与早期配方历史未改写。
- 131项默认测试全部通过、无跳过；真实Beet、19版本契约、Worker/CLI一致性、隔离VS Code宿主、离线干净安装和VSIX检查通过。10,000函数工程补全P95为0.435ms、诊断P95为263.49ms，硬件与冷启动另见验收记录。
- VSIX仅含可达运行时对象；生产入口不含Spyglass、旧在线API、游戏JAR、映射或缓存。历史适配器在`tools/spyglass`，仅显式`npm run test:legacy`使用。远程Actions未运行，未发布、安装、提交或清理无关修改。
- M3继续完整字段、项目资源和动态注册表；M4为Bolt/Beet Python；M5为完整数据流和temp_tag生命周期；M6为符号推理。N36/N37/V20继续人工，既有依赖审计警报未在本阶段修复。

普通维护可用本地缓存，不需重复下载19版官方产物。FastCtx仍优先；不可用时暂停文件操作，不用shell绕过。不要在依赖dist文件的验收进程运行时并行执行会清理dist的编译。

## M0 / M1 实施与验收续记（2026-11-12）

本节是最新实施状态，取代下方历史实现描述。范围与证据分别见 [实施计划](m0-m1-plan.md)、[验收记录](m0-m1-acceptance.md)、[维护报告](m1-maintenance-report.md) 和 [维护命令](version-data-maintenance.md)。M0/M1 已完成实施与本地验收：95项核心测试、19个官方内置版本契约、真实宿主、干净安装和最终VSIX检查均通过。远程 Actions 尚未执行。

- 自有model/service/project/version已落地；Spyglass被限制在临时适配器，分析层不再导入上游AST或vscode。公开位置统一UTF-16半开偏移，真实文档提取接入SourceMap，修复仅允许精确唯一来源。
- LanguageService持有完整快照；Worker与CLI共用。陈旧文档/会话/上下文不能回退状态，数据与效果修订使未编辑文件失效。unknown不会伪装为空效果，后续明确写入可恢复局部证据。
- 权威规范当前149条，已同步元数据和独立覆盖矩阵；N36/N37/V20保留人工核对。temp_tag支持字面量、完整匹配正则和嵌套导入，尚无实体tag生命周期分析；C1的属性修饰符缺口明确登记。原文指纹统一换行，生成器可列出发生变化的规则。
- 已从官方产物真实提取19个版本；Java21/25分流。用户授权的便携25只在忽略缓存，未改系统。默认主链现为离线VersionBundle，旧HTTP缓存/在线API只保留历史回归。
- 配方2全量候选在 `.local/version-data/release-candidate`，完整包 `.local/frank-version-data-m1.tar.gz`；21,513个唯一对象、压缩包13,334,167字节。实际导入在 `.local/version-data/imported-final`，19版本另目录独立归一化全部同身份，三个边界还做了独立Java提取复现。
- 内置只含命令和当前效果描述，共12个唯一对象、1,579,479字节。完整注册表/默认数据/目录与局部结构留在完整候选。三类Codec研究、未知字段、参数和效果缺口均独立登记，candidate不等于产品完整支持。
- 1.20.5组件映射的非确定顺序已局部规范化，不排序值内或其他有序数组。26.1起物品报告拆分，验收识别新旧布局；不要强制要求每版都有items.json。
- 三工作流已写并在本地核对YAML及shell；未远程执行、未创建Release。publish默认false，审核绑定准确索引及压缩包，稳定发布另需数据、引擎和产品证据。未安装扩展、未提交、未清理用户原有改动。
- 后续从M2继续自有参数解析；M3结构/资源、M4编译桥、M5完整数据流、M6符号证明不在本轮。依赖审计仍有上游既有警报，见验收记录，不能当作已修复。

后续工具仍遵守FastCtx优先；服务不可用时暂停文件操作，不用shell绕过。测试、构建、进程和生成器运行可用终端；不要重复下载或提取已通过的19版本。

## 后续技术路线已确定（2026-11-12）

后续实施以 [长期建设计划](long-term-plan.md) 为准：原版解析自研，官方游戏产物驱动版本数据；Bolt 复用 Mecha/Bolt，统一由 frank 提供语言服务。VS Code 优先、核心独立；首发覆盖 MCFunction、Bolt、Beet Python、数据文件及 frank，并包含有明确边界的符号契约证明。游戏状态与运行时检查不列入首发，未来考虑 Fabric 模组。按里程碑推进，不设固定发布日期。

下文保留此前 Alpha 实现和交接历史。自有模型、覆盖矩阵和官方数据提取现已落地；不要把旧AST路径或在线加载描述当作当前主链，也不要在旧契约上继续堆积新能力。

交接日期：2026-11-12。完整规范更新仍未完成。下方“续记”记录接续开发的结果；第 1–8 节保留此前交接的历史状态，其中的编译失败和测试失败已由续记中的验证结果取代。

## 接续开发记录（2026-11-12）

用户确认项目为未公开的 Alpha，优先架构清晰和可扩展性，可重构。目标版本为 `1.20.5–1.21.11`、`26.1–26.3`；1.20.5 引入物品组件，1.21.11 是最后一个传统版本号，26.1 开始年份命名，26.3 的命令系统包含独立数值提供器。

已完成的主要实现：

- 接通 Controller → Worker → Analyzer → Spyglass 命令解析；使用准确的公开命令树类型，并验证外部数据结构。
- 按指定版本加载命令树，使用扩展私有 HTTP 缓存；缺版本、加载失败或不支持的语法明确报告未检查，不替换版本。
- 以版本和命令树内容指纹控制解析缓存；缓存命中复用事实与诊断，正确映射物理行。
- 按实际 AST 路径提取分数、storage 和调用的有序事件，恢复 V4/V7 主链；26.3 provider 引用不误判为函数调用。
- 从权威规范生成 145 条中文规则元数据，保留人工规则边界；完成等级 0 与命令参数覆盖。
- 修正 Beet 配置撤销后的刷新；宿主测试每次创建独立 fixture/profile，避免恢复的脏编辑器干扰。

已通过的验证：

- 编译，以及配置真实 Beet 0.112.2 / Python 3.13 后的 69 项核心测试，无跳过。
- 19 个目标正式版本的实时命令树契约测试，包括组件和数值提供器用例。
- 独立 VS Code Extension Host 测试，含真实 Beet 适配、配置撤销、诊断、Code Action、内存文档增量、Hover 和四个命令。
- VSIX 打包；输出位置为 `dist/frankenstein-lint.vsix`。未安装、发布或提交。

仍需继续：Bolt/Aegis/Mecha 实际解析桥和后端能力协商、完整运行期多语言与 package.nls、E1–E10 全面审计、完整 schema/注册表上下文、续行与复杂控制流事实、标签循环及跨包合并、D6 `@usage` 的目标版本语法检查。规则元数据同步不等于这些规则均已实现。

用户最新提出高亮需求。已核对 StewBeet 的独立 Bolt grammar、Python 命令字符串注入、syntax-mcfunction 的通用语法及 Aegis 的语义着色源码，见 [语言服务调查](language-services.md)。当前只调查和记录，尚未安装或移植这些高亮实现。

以下是此前交接的历史正文。

## 1. 先遵守工具限制

用户最新要求：

> 可以用 powershell，但是少用，意思是尽量使用 fastctx。fastctx 没有涉及到的你就用 pwsh。fastctx 不可用时暂停，避免 pwsh 造成的内存安全问题。

- 本地读取、搜索和查找优先直接调用 FastCtx 的 inspect_local_file、grep、glob。多个文件合并读取，避免重复扫描。
- 机械替换使用 FastCtx replace；生成内容或语义修改使用 apply_patch。
- FastCtx 不可用时暂停开发并报告具体错误。不要改用 PowerShell、cmd、Python、Node 或界面操作绕过这一限制。
- FastCtx 未覆盖的必要操作，例如运行测试，可使用少量终端调用；不要用终端批量打印文件。
- 此前会话使用了过多 PowerShell，后续不要沿用这一工作方式。
- 本轮 FastCtx 已恢复：成功读取 commands.ts、mcfunction.ts、analyzer.ts、package.json、规则正文及部分测试。此前多次返回 Transport closed，恢复不代表后续永远可用。
- 本轮没有调用 PowerShell、cmd 或 Python。写入本交接文档使用 apply_patch。

## 2. 目标、目录与用户决定

目标仍是按最新版规范完整更新插件，不是仅恢复旧测试通过。

| 项目 | 位置 |
| --- | --- |
| 实际仓库根目录 | D:\重要的资料\项目\__mc\frankenstein |
| 权威规范 | D:\重要的资料\项目\__mc\frankenstein\docs\standards |
| 插件目录 | D:\重要的资料\项目\__mc\frankenstein\projects\frankenstein-lint |
| 严格条文 | 仓库内 docs/standards/reference/rules.md |
| 配置说明 | 仓库内 docs/standards/frank/config/README.md、frank/syntax.md |

用户后续目标文本中有“项目__mc”的路径写法；此前和本轮实际成功读取的路径均包含“项目\__mc”。

已确定的产品边界：

1. frank 定位是规范补全。尽量复用维护稳定的社区或官方组件，减少个人维护成本。
2. 已有其他扩展实现的服务保持可选，不设 VS Code 强制扩展依赖，不自动安装或升级用户环境。
3. 原版命令、NBT 和 mcdoc 能力优先复用 Spyglass；Bolt/Python 混合语法考虑 Aegis、Mecha、Bolt 的公开接口。
4. 上游不支持目标版本或加载失败时，应有 frank 回退流程；没有适用规则时明确报告未检查，不套用旧版规则误报。
5. Minecraft 规则按版本选择，尽量数据驱动；规则说明和诊断文案外置，便于多语言。
6. Beet 输出目录通过项目环境的 Beet 公共配置 API 解析。不能按 build/、dist/ 名称猜测排除目录。
7. Beet 可选。只有明确检测到 Beet 项目且适配失败才提示，并避免重复弹窗。
8. 当前为 alpha，不兼容旧 api.txt。不要恢复旧版显式公开接口清单。
9. 不修改用户规范正文以迎合插件现状。人工条款不能擅自改成自动错误。

## 3. 当前最紧急的问题

### 编译未通过

最后一次 npm run compile 的历史结果为失败：

- 文件：src/upstream/commands.ts。
- 错误：TS2345，传给 Java Edition mcf.initialize 的 grammar.tree 类型不符合其命令树类型。
- 当前 CommandGrammar.tree 使用 @spyglassmc/mcfunction 的 RootTreeNode，其 children 可缺省；Java Edition 初始化器要求 children 存在且根节点子项符合其类型。
- 上一次 cacheRoot 缺少结尾斜杠的错误已经修改；本轮源码确认当前为 file:///frank-parser-cache/。
- 建议从公开的 dependency.McmetaCommands 等准确类型入手，并在外部数据入口验证结构。不要仅用类型断言掩盖不符合格式的数据。

本轮未重新编译，以上错误输出来自前次执行；commands.ts 的相关实现本轮已核对，仍保留该类型定义。

### 命令相关检查存在实际功能回退

本轮已确认以下调用链：

1. src/core/mcfunction.ts 已删除旧的手写 commandFacts 识别器。
2. parseFunction 增加了可选 grammar 参数。有 grammar 才调用 Spyglass 并提取 AST 效果。
3. 没有 grammar 时仅保留词元和宏文档事实；calls、scores、storages 等均为空。
4. src/rules/analyzer.ts 仍以 parseFunction(file, previous) 调用，未传 grammar。
5. 因此目前 V4/V7、storage 使用、命令中的命名与引用等检查无法从正常调用链取得所需事实。

这不能视作有意收窄功能。需要接通配置到 Worker 再到解析器的版本命令树，恢复规范分析。

其他明确未完成点：

- analyzer 未将 parsed.syntaxFindings 发布到诊断结果。
- 增量重解析条件仅比较文本和 syntax，未处理命令树版本或 revision 变化。
- 有 grammar 时即使命中事实缓存仍每行调用 parseCommand，尚未实现完整的解析结果缓存。
- src/data/command-effects.json 当前标注 since=1.15、through=1.21.4。这是草稿元数据，不代表已验证支持整个版本范围。
- 未提供命令树加载、版本选择、上游健康与能力协商、自动回退的完整实现。
- Bolt 文件目前仍只检查 frank 文档，不能宣称已经支持混合语法检查或表达式补全。

## 4. 已写入的实现与修改

以下是现有工作内容，不等同于全部完成或通过验证。

| 文件或模块 | 已有改动 | 后续核对重点 |
| --- | --- | --- |
| src/core/config.ts、configFiles.ts | 新版 import、api use、规则文件、glob、路径段 re(...)、配置合并、循环检查、资源接口补充声明 | 按最新 F1–F11 逐条核对，补正反测试 |
| src/core/resources.ts | 统一资源身份；类型目录不计入 ID 深度；回调和方法 ID | Windows 编码 URI、跨类型入口、实际扫描范围 |
| src/rules/resources.ts | 持久资源索引；部分命名、引用、回调、标签和入口检查 | 标签循环、缺失标签、跨包边界、JSON schema 与版本范围 |
| src/rules/temporaryStorage.ts | 显式 compound-key 写入、代际失效、父子路径覆盖；复用 Spyglass NBT 路径解析 | 列表、过滤器、动态宏不能猜；写入顺序和失效传播需测试 |
| src/upstream/spyglass.ts | NBT 路径、宏参数、mcdoc 数值类型与范围；nbtPathKeys | 只调用公开导出；区分解析有效和运行时存在 |
| src/upstream/commands.ts | 新建 Java Edition 命令解析适配 | 编译错误、只读文件服务、未知 parser 的覆盖提示、版本支持 |
| src/core/commandEffects.ts、src/data/command-effects.json | 按上游 AST path 提取调用、记分项、storage 等事实 | 路径与目标版本匹配、交换读写、条件写入、调用前后顺序 |
| src/rules/analyzer.ts | 资源规则、V7、C12/C18、部分文档规则调整 | 先修断开的 grammar 链路，再审查规则语义 |
| src/rules/catalog.ts | 规则等级、义务强度与说明快照；人工条款 level=null | 快照已落后于最新版规则；文案仍在 TS 中 |
| src/editor/controller.ts | Beet 输出排除、增量索引、JSON 纳入扫描、配置刷新 | grammar 设置尚未接通；状态栏和真实能力一致 |
| src/editor/providers.ts、extension.ts | 缺文档模板动作与等级切换相关修改 | JSON hover selector、Bolt 命令入口、等级 0 与命令覆盖 |
| package.json、package-lock.json、tsconfig.json | 新增 Java Edition 依赖、允许 JSON 模块 | 版本配置、语言资源、打包资产和许可证 |

新增依赖 @spyglassmc/java-edition 固定为 0.3.70；其他已用版本包括 core 0.4.57、mcdoc 0.3.61、mcfunction 0.2.60、nbt 0.3.63、@vscode/python-extension 1.0.6。

## 5. 最新规范中不能遗漏的变化

- F10：level 为 0、1、2、3，默认 2。0 级规范偏离只提供建议；1–3 按起报等级增加检查；工具调用可用命令参数覆盖。
- 当前类型、配置解析、等级选择界面、过滤与降级逻辑已有部分修改；package.json 的 checkLevel 枚举仍未加入 0。命令参数覆盖及完整回归尚未完成。
- D1 当前是人工核对。自动缺文档错误已经移除，但保留主动生成文档模板。
- test/analyzer.test.ts 仍有两个旧测试要求自动 D1，本轮确认尚未修正。不要为迎合测试重新启用该错误。
- N17 是二级的单目标封装标签同名建议，不能写成强制 api use tag。
- N24 入口可来自其他资源类型；按所属方法 ID 查找，不能只看直接父目录。
- N28 等资源范围规则统一按命名空间 ID 判断；资源类型目录不参与深度和归属判定。
- N33 涉及魔法方法兼作私有入口的文档约定，不能仅凭双下划线自动豁免失效。
- V7 的普通跨方法调用、同类私有调用、本方法中间过程、## 强制临时变量和数值提供器读取需要分别处理。
- 公开接口由包文档说明；frank.txt 补充声明不是完整公开清单，不能仅凭未声明就判定外包调用违规。
- E1–E10 涉及逻辑行、精确类型、未知值、形式化检查和结果报告；当前实现不等于完整运行时验证，需单独审计。
- 最新规则已新增 C、N、S、V、F、E 条目。不要沿用此前“完整 99 条”说法。

src/rules/catalog.ts 注释声称由 catalog.test.ts 验证，但本轮文件清单没有这个测试。需要建立真实的规范一致性验证，或者先修正文案。

## 6. 上游调查：证据与边界

此前通过网络读取过以下公开源码；本轮没有重新联网核验。

- Arcensoth/language-mcfunction 的 package.json 描述是语法高亮，没有取得 V7 生命周期分析公开 API 的证据。不能把高亮功能当成临时值失效检查。
- Spyglass 的 Java Edition mcf.initialize 负责版本补丁与参数解析；mcfunction.command 需要目标命令树和 argument parser。不要重新维护整套 Minecraft 语法。
- Java Edition 的公开 getMcmetaSummary 能按版本获取数据，但尚未接入插件。
- Aegis：TheNuclearNexus/aegis，扩展 ID 为 thenuclearnexus.mecha-language-server。此前读取的核心依赖约束为 Python 3.14+、mecha >=0.106,<0.107、bolt >=0.51,<0.52。
- 本机此前检测到 Python 3.13 环境，Beet 0.112.2、Mecha 0.99.0、Bolt 0.49.2；没有检测到 aegis。再次使用前应核验环境。
- Mecha.parse 可解析 AST；Bolt.Runtime 接受 Mecha 实例。尚未完成解析桥接，不能把初始化 Runtime 等同于执行了项目插件。
- Microsoft Python 的公开环境 API 已用于可选 Beet 解释器选择；没有实现 Bolt 虚拟 Python 文档映射、Pylance 补全转发或类型推断。

docs/language-services.md 内有较详细的 Aegis 发布、CI、贡献者和 issue 调查记录。本轮仅确认这些文字存在，没有重新核验全部来源；不要直接把其中日期和数字当作本轮事实。

能力选择应依据明确支持的目标版本、协议能力和实际请求结果。扩展已安装、仓库最近有提交或没有返回诊断，都不能证明检查成功。不要读取其他扩展私有对象或清除其诊断。

## 7. 验证记录和 Git 边界

最后一次完整单元测试的历史记录：51 项，45 通过、2 失败、4 跳过。两个失败来自旧 D1 预期；四个跳过涉及未设置 BEET_TEST_PYTHON 的真实 Beet 集成。

该记录早于命令解析重构，不能证明当前版本正常。当前最后一次编译失败，之后没有完整测试、Extension Host 验证或重新打包成功记录。dist/ 可能留有旧 JS 和 VSIX，不能当成最新版交付。

此前记录的基线提交：0a18c96 Add Frankenstein lint alpha baseline。本阶段未创建新提交；本轮没有重新运行 Git 命令。

仓库中有大量用户自己的规范重组、删除和未跟踪文件。不要清理、回滚、统一暂存或提交无关变更；如需提交，先读取当前差异并明确只包含本任务文件。

## 8. 建议接续顺序

1. 先确认 FastCtx 可用，并读取最新规范与本任务差异。若不可用，按用户要求暂停。
2. 修复 commands.ts 的上游命令树类型与输入验证，恢复编译。
3. 实现目标 MC 版本来源、命令树加载和缓存；接通 Controller → Worker → Analyzer → parseFunction。
4. 修复版本切换的缓存失效、语法诊断发布和真正的行级解析缓存。用实际 AST 验证效果元数据。
5. 实现可选后端与回退流程；未支持版本明确标示未检查。Bolt 路径需实际集成验证，不能仅更新说明。
6. 完成 F10 全链路，包括 manifest、命令参数覆盖和等级 0；按最新版重建规则元数据与人工条款边界。
7. 外置规则描述、参数化诊断和 UI 文案。建立 package.nls 及运行期语言资源，保证 Worker 和 VSIX 都能加载。
8. 补配置、资源引用、V7、版本切换、后端故障和多语言测试，修正旧 D1 测试。更新 README、rule-support.md、language-services.md。
9. 依次运行适用的 npm test、npm run test:host、npm run package，核对实际 VSIX 资产与行为。
10. 对照完整 docs/standards 逐项审计后才能宣布完成。恢复编译或少量测试通过不代表总目标完成。

接手时应优先处理已确认的功能回退，并保留原目标的完整范围。交接文档完成不代表插件开发目标完成。
