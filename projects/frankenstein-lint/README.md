# Frankenstein Lint

为 Minecraft Java 数据包提供 Frankenstein 规范诊断和 frank 文档表达式支持。项目源码、配置和测试均位于 `projects/frankenstein-lint/`。

这是尚未公开的 Alpha 版本。当前规范共有 151 条；插件实现其中可静态确认的部分，人工条款继续由人工核对。逐条范围和限制见 [规则覆盖表](docs/rule-support.md)。

## 安装和首次使用

需要 VS Code 1.101+。从源码构建需要 Node.js 20+ 和 npm。

```powershell
cd projects/frankenstein-lint
npm ci
npm test
npm run package
code --user-data-dir .local/manual-profile --extensions-dir .local/manual-extensions --install-extension ./dist/frankenstein-lint.vsix
```

本地试用时，请继续使用相同的 `--user-data-dir` 和 `--extensions-dir` 打开项目，保持日常编辑配置独立。源码验收使用自动创建的隔离宿主。

frank 可以独立使用，**不会强制安装 Spyglass、Python、Pylance、Aegis 或 Beet**。设置 `frankenstein.minecraftVersion` 后，插件通过自研解析器读取精确版本的官方 VersionBundle，提供原版命令补全、静态注册表候选、语法诊断、语义高亮和参数 Hover。普通编辑与检查离线运行，不需要 Java。M3 增加 JSON/NBT 字段结构、项目资源补全、定义、引用和安全重命名；官方不透明 Codec 与动态约束继续明确报告未检查。范围见 [M3 能力](docs/m3-capabilities.md)和[验收记录](docs/m3-acceptance.md)。

M4 已接入自有 Bolt 静态前端及 Beet Python 命令片段提取。`.bolt` 使用 **Bolt (frank)** 模式；Python 保留原语言模式。已识别的命令复用同一版本数据、补全、诊断、Hover 与高亮；可取得的 Bolt 局部符号支持补全和导航。完整边界见 [M4 能力](docs/m4-capabilities.md)，阶段验收状态见 [M4 记录](docs/m4-acceptance.md)。

M4 的声明签名、嵌套 JSON/SNBT 插值和常见宏进入统一编辑链路；主动构建保留生成命令的精确、近似和多个源码来源，并支持来源导航。普通编辑不会运行 Python 或插件，构建输出整体只读。

M5 已完成本地验收：原版命令使用显式控制流和跨函数摘要，分析临时分数/storage、条件写入、交换、保存恢复、函数标签、调度和临时 tag。确定与可能失效分别报告，诊断附原文位置和调用路径；动态实体、结构别名、递归及隐式世界回调继续显示具体缺口。人工编号不升级为自动错误。见 [M5 能力表](docs/m5-capabilities.md)和[验收记录](docs/m5-acceptance.md)。

M6 新增精确表达式求值、主动运行的有限契约证明，以及头文档局部高亮和补全。正文和 `#` 保留主题注释色，标签、函数 ID、类型、调用及名称可单独着色。证明结果区分成立、反例、矛盾前提、不可达、无效和未知；普通编辑不启动求解器或 Python。范围见 [M6 能力](docs/m6-capabilities.md)，复现和使用见 [维护说明](docs/m6-maintenance.md)。

M7 补齐参数提示、能力状态、只读修复预览、Beet 环境选择和 SARIF 报告，并配置三平台验收。当前保持本地候选；整体公开门槛见 [M7 验收](docs/m7-acceptance.md)，使用入口见 [使用说明](docs/m7-usage.md)，准确支持边界见 [能力表](docs/m7-capabilities.md)。

`.mcfunction` 使用独立的 **MCFunction (frank)** 模式。已有显式文件关联会保留；可执行“Frankenstein: 切换到 MCFunction (frank)”只切换当前文档。基础 TextMate 高亮在未加载目标版本或关闭语义高亮时仍可用。缺少目标版本时可通过状态栏或“选择目标 Minecraft 版本”设置。

目标范围为 `1.20.5–1.21.11`、`26.1–26.3`。三个能力边界分别是 1.20.5 的物品组件、26.1 的年份版本命名和 26.3 的命令数值提供器。每个目标使用自己的命令树；版本缺失、数据加载失败或参数解析不受支持时，报告 `MC_UNCHECKED`，不会替换成其他版本。版本矩阵与验证方法见 [版本适配](docs/minecraft-versions.md)。

在 VS Code 工作区设置中指定实际目标，例如：

```json
{ "frankenstein.minecraftVersion": "26.3" }
```

`frank.txt` 的 `version` 是包版本，与 Minecraft 版本分别管理。

在数据包根目录（`pack.mcmeta` 旁）创建：

```text
# frank.txt
version 1.4.2
level 2
import frankenstein
extern load.status
```

打开 `data/demo/function/character/hurt.mcfunction` 即可检查。兼容旧版 `functions/` 目录和空名入口 `character/hurt/.mcfunction`。无法从磁盘路径识别命名空间的散装文件仍会解析 frank 文档，但不推测其类、方法或包归属。

没有 `import frankenstein` 时，只启用通用协作规则；已经写出的 frank 内容仍可解析。`const`、`special`、`extern` 声明仅在启用项目规范时生效。可通过 `frankenstein.style` 显式启用项目规范。

## 编辑器功能

- 在问题面板显示规则编号、严重程度和准确行列。
- 编辑后默认等待 250 毫秒检查；打开、关闭、创建、删除、重命名和修改配置都会更新索引。
- Hover 显示规则说明、表达式结构、取值时机和未检查的内容。
- MCFunction (frank) 模式提供命令、参数、选择器选项、物品组件及方块状态补全，并显示目标版本的参数类型。
- JSON 数据文件与内联 SNBT 提供字段和项目资源补全、Hover、结构诊断及引用导航。使用 `frank.project.json` 声明依赖、优先级、特性与静态完整范围。
- 唯一且完整的可编辑资源支持引用同步与文件移动；存在动态或未检查来源时拒绝不安全重命名。
- 快速修复支持添加头文档、规范 `#> ` 标记、同步头文档路径、修复被空行打断的文档及删除 `@usage` 命令前的 `/`。
- 命令及 frank 调用提供参数提示；快速修复提供只读差异预览。
- 状态栏显示检查等级、规则集和部分检查状态，点击查看各阶段缺口及下一步；“设置检查等级”命令可切换等级。

拆分类和改变方法可见性会影响调用者，本版只给建议，不自动重构这些关系。记分项和实体 tag 的全局重命名尚未实现；资源 ID 重命名采用上述安全条件。

| 命令 ID | 功能 |
| --- | --- |
| `frankenstein.checkFile` | 检查当前文件，读取内存中未保存的内容 |
| `frankenstein.checkWorkspace` | 刷新整个工作区及跨文件索引 |
| `frankenstein.setCheckLevel` | 在 0、1、2、3 级之间切换 |
| `frankenstein.generateFunctionDoc` | 为当前函数插入不含空标签的头文档模板 |
| `frankenstein.useMcfunctionMode` | 将当前文档切换到 MCFunction (frank)，保留文件关联配置 |
| `frankenstein.selectMinecraftVersion` | 选择目标正式版本 |
| `frankenstein.useBoltMode` | 将当前文档切换到 Bolt (frank)，保留文件关联配置 |
| `frankenstein.buildProject` | 在可信且已授权的工作区主动执行项目 Beet 构建 |
| `frankenstein.viewGeneratedResource` | 查看当前有效构建的只读生成资源 |
| `frankenstein.proveFunction` | 主动证明当前原版函数的有限输入输出契约，读取未保存内容 |
| `frankenstein.showCapabilities` | 查看当前文档的静态检查阶段、缺口和下一步，不重新分析工作区 |
| `frankenstein.selectBeetEnvironment` | 选择当前文件夹的 Python 解释器，不安装或运行 |
| `frankenstein.openUsageGuide` | 打开随包附带的本地使用说明，无需联网 |

命令 ID 保留需求中明确列出的 camelCase 写法。

## 检查等级和配置

| 等级 | 报告范围 |
| --- | --- |
| 0 · 建议 | 有自动检测资格的规范偏离统一为 information；语法、配置和工具诊断保持独立 |
| 1 · 宽松 | 启用起报等级 ≤1 的条款；必需条款确定违规为 error、可能违规为 warning，建议条款通常为 information |
| 2 · 正常 | 启用起报等级 ≤2 的条款；建议条款为 warning |
| 3 · 严格 | 启用全部有自动检测资格的已实现条款；人工条款仍由人工核对 |

N38 按规范的明确策略分级：0–2 级为 information，3 级为 warning。检查器只在完整静态引用集合内判断子类是否仅由一个类使用；不完整时报告覆盖缺口。具体范围见[规则覆盖表](docs/rule-support.md)。

等级优先级：单次检查命令的 `{ level }` 参数 > 显式 VS Code 设置 > 最近祖先目录的 `frank.txt` > 默认值 2。设置中默认显示的 2 不会覆盖文件里的 `level`。切换等级命令会写入当前工作区文件夹设置；单次命令参数不会保存。例如 `vscode.commands.executeCommand('frankenstein.checkFile', { level: 0 })` 只覆盖当前文件本次结果，工作区命令则覆盖本次完整检查。

| 配置项 | 默认值 | 用途 |
| --- | --- | --- |
| `frankenstein.checkLevel` | `2` | 检查等级 |
| `frankenstein.minecraftVersion` | 空字符串 | 明确的目标 Java 正式版本；留空时命令相关检查报告未检查 |
| `frankenstein.style` | `fromConfig` | 从配置读取项目规范，或设为 `frankenstein` 显式启用 |
| `frankenstein.enabled` | `true` | 启用本插件诊断；基础高亮由语言模式提供 |
| `frankenstein.debounceMs` | `250` | 编辑后的等待时间 |
| `frankenstein.exclude` | 忽略依赖、归档和本地缓存目录 | 额外排除 glob；Beet 输出目录从项目配置读取 |
| `frankenstein.maxFiles` | `20000` | 扫描上限；超限时提示并保留上一份完整索引 |
| `frankenstein.beetEnabled` | `true` | 仅检测到 Beet 项目时尝试读取输出目录；可完全关闭 |
| `frankenstein.allowProjectCode` | `false` | 允许用户主动请求 Beet 构建；开启此设置本身不会执行项目代码 |
| `frankenstein.beetPythonPath` | 空字符串 | 指定 Beet 解释器；否则读取可选 Python 扩展的环境，再尝试 `.venv` 和 PATH |
| `frankenstein.locale` | `auto` | 跟随 VS Code 语言，或显式选择 `zh-cn` / `en` |
| `frankenstein.proofTimeoutMs` | `2000` | 主动证明的总时限，包含求解器启动，单位毫秒 |

多根工作区分别读取 VS Code 设置。包级配置放在相应包内；祖先目录中的 `frank.txt` 可提供共同配置。`import` 的文件路径相对声明所在文件；后续导入覆盖先前导入的等级、版本和 UUID 前缀，当前 `frank.txt` 的显式值优先。接口规则合并，`api use` 的规则文件也按声明所在目录解析。

`frank.txt` 支持 `version`、`level`、`import`、`ignore`、`api use`、资源接口补充声明、`uuid_prefix`、`const`、`special`、`extern`、`trigger`、`world_entity` 和 `forceload`。`import frankenstein` 启用项目规范与默认 `tag` 接口方案。`import` / `api use` 支持固定 `.txt` 文件、`*`、`**` 和路径段 `re(...)`；`api use re(...)` 仍用于匹配封装入口目录。支持行尾 `#` 注释；未知关键字、重复单值声明及无效参数会诊断。`world_entity` 格式为 `<UUID> <实体类型> <维度>`，支持缩写 UUID；`forceload` 坐标为区块整数坐标。这些声明不会修改游戏世界。

`import frankenstein`（或编辑器强制启用 Frankenstein 风格）默认静默忽略任意层级的点目录；单个点文件仍保留。忽略目录在遍历时剪枝，不占 `maxFiles`，打开其文件也不会发布诊断。`ignore` 模式相对于使用配置的 `frank.txt` 目录；本地第一条替换导入模式，后续累加，`ignore none` 清空。例如：

```text
import frankenstein
ignore **/.*/**
ignore generated/**
```

显式导入的隐藏配置仍可读取。`frankenstein.exclude` / CLI `--exclude` 独立生效。补全、Hover 和语义高亮使用独立 Worker；版本设置先于全项目扫描加载，扫描超限时仍可编辑当前文件。扫描失效后停止后续读取，保留上一份完整诊断索引；这不代表全项目检查成功。

## Beet、Bolt 和生成目录

输出目录读取自 Beet 配置，**不再固定排除名为 `build/` 或 `dist/` 的目录**。例如：

```yaml
# beet.yaml
directory: .
output: artifacts
data_pack:
  load: [src]
```

默认静态模式会读取上述配置，并排除 `artifacts/`；普通 `build/` 和 `dist/` 仍可包含源码。输出目录在文件搜索阶段排除，不占 `maxFiles` 配额；打开、编辑或手动检查输出文件也不会把它加入索引。`frankenstein.exclude` 继续作为额外排除项。

静态发现使用 JSON/YAML/TOML 数据解析器，识别本地配置、`directory`、本地 `extend`、静态 `require`、`output` 和内联 `pipeline`。`pyproject.toml` 没有 `[tool.beet]` 时跳过。Python 配置、包继承、`broadcast`、`overrides` 及插件行为不在此模式中执行，会保留配置缺口。配置及已读取的继承文件变化时刷新，不改写项目文件。

Beet 是可选功能。普通编辑和静态配置发现不要求 Python 或 Beet。静态发现不完整时，frank 继续检查并报告缺口，不猜测未知输出；可通过 `frankenstein.exclude` 手动排除，或关闭 `frankenstein.beetEnabled`。主动构建的解释器设置支持 `${workspaceFolder}`，也可以复用已安装 Microsoft Python 扩展的公开环境 API。

仅在工作区受信任、已开启 `frankenstein.allowProjectCode` 且用户执行 `frankenstein.buildProject` 时，frank 才调用项目环境中的 Beet/Mecha/Bolt。源码和配置必须保存，项目须声明与 frank 相同的精确 Minecraft 版本。构建可取消、有超时，执行插件可能产生项目自身的构建副作用。生成内容进入只读 `frank-generated:` 文档；用 `frankenstein.viewGeneratedResource` 查看。已知来源可导航到源文件；只有资源级来源时不会伪造精确行列或授权编辑。源码、配置和已观察到的项目输入变化会丢弃旧快照。`output` 指向项目自身或其祖先时保留该目录的检查，避免排除源码。

`.bolt` 和 Beet 明确启用 Bolt 的 `.mcfunction` 使用 frank 静态方言前端。Beet Python 识别 `Function`、别名、字面字符串、常量组合及追加内容；不扫描所有普通字符串。动态插值保留真实空洞，只检查可确定的命令前缀。`bolt-expressions` 已识别其 `var` 来源参数分支，真实 Score/Data 降级交给项目插件。完整 Python 类型推断、任意插件语法及跨构建生命周期推断仍不在当前能力中；源码顺序不会被当作生成命令的确定执行顺序。

CLI 的 `check` 始终静态运行。主动构建使用同一桥接器，例如：

```powershell
node dist/frank.cjs build path/to/project --minecraft-version 1.21.11 --allow-project-code --beet-python path/to/python.exe --format json
```

已核对的上游资料：

- [Beet 配置实现](https://github.com/mcbeet/beet/blob/main/src/beet/toolchain/config.py)：配置发现顺序和路径解析规则。
- [bolt-expressions 示例](https://github.com/rx-modules/bolt-expressions/tree/main/examples)：在 Beet / Bolt 工程中使用的表达式 API；它与本插件的 frank 文档语言不同。
- [check-commands](https://github.com/mcbeet/check-commands)：调用社区 Mecha 的 GitHub Action，可用于 CI 检查；它不是 Minecraft 官方检查器，也不直接提供编辑器内的 Bolt 解析。

## frank 文档

```mcfunction
#> demo:character/hurt
#   从执行者的生命值中扣除伤害。
# @input
#   minecraft_int damage = storage(demo:io character.damage)
# @output
#   return(bool)
# @limitation
#   damage >= 0
# @usage
#   data modify storage demo:io character.damage set value 3
#   execute as @p run function demo:character/hurt
```

识别 `@input`、`@output`、`@side_effect`、`@context`、`@usage`、`@limitation` 和 `@deprecated`，同时保留自定义标签。自然语言可以与表达式混写；自动识别失败时保留为说明，疑似表达式笔误仅给提示。Markdown 的 `frank` 围栏和 `.frank` 文件属于明确检查范围，语法失败会报错。每个 Markdown 围栏的名称作用域独立，同一头文档各标签按实际书写顺序共享名称。

支持数据位置、名称定义、可选类型、算术、链式比较、布尔运算、`exists`、`abs`、`return`、`macro`、`context` 和括号内换行。检查完整表达式、定义顺序、重名、已知操作数类型及 NBT 整数范围。NBT 路径使用自有解析器；整数范围用精确整数比较。frank 表达式中的完整选择器和注册表语义仍有独立覆盖边界。

**语法有效不表示函数实现满足文档。** 普通检查不执行函数或读取游戏状态；常量条件使用精确数学值和已验证的目标整数机制求值，缺状态的条件继续未知。主动证明单独报告有限部分正确性及假设，不能代替具体状态检查。Python 和自定义检查仅通过显式授权的独立入口运行；宏替换后的动态路径仍保留缺口。数学 `real` 不用 JavaScript 浮点近似。续行命令参与相同事实提取；复杂控制流、动态函数名、SNBT 内创建的 tag 及任意 NBT 来源追踪仍有明确边界。

## 怎样复用社区能力

| 内容 | 实现来源 |
| --- | --- |
| 指定版本命令图、注册表和默认数据 | 官方服务器报告及默认数据，按 VersionBundle 保存来源和内容身份 |
| MCFunction 参数语法与编辑能力 | 自有命令图遍历器、参数模块及共享语言服务 |
| 数据结构与项目资源 | 自有版本结构描述、官方 Codec 组合元数据与资源图；mcdoc 可独立使用，不作为生产后端 |
| frank 中的 NBT 路径 | 自有路径解析器，与命令参数共用语法 |
| MCFunction 宏参数提取 | 自有宏声明与空洞模型 |
| NBT 类型表示、展示和整数范围判断 | 自有基础类型与 BigInt 范围比较 |
| Frankenstein 项目规则与 frank 外层表达式 | 本项目的增量事实索引、规则模块和解析器 |
| Beet 静态配置与输出目录 | 自有 JSON/TOML/YAML 数据发现器；动态行为保留缺口 |
| Beet 真实构建与完整配置 | 用户主动请求时使用项目 Beet 的公开 API；可选能力 |
| Beet Python 语法树 | `@lezer/python`；frank 自有容器、常量和命令来源提取 |
| Python 环境选择 | 可选 Microsoft Python 扩展的公开 API；无需安装该扩展 |

mcdoc 是结构化数据的 schema 语言，不直接定义 frank 的文档标签、快照名称和布尔表达式。因此这些部分作为独立适配层扩展，不复制或修改上游源码。Minecraft 运行时命令解析器由官方维护，但不是可直接导入的 TypeScript 库；本项目没有声称 Spyglass 是官方检查器。

Spyglass 仅在 `tools/spyglass/` 保留开发历史对照，显式运行 `npm run test:legacy` 才会使用；它不进入生产包、普通测试或默认检查。Beet 进程适配位于 `src/hosts/node/`。可选 Spyglass VS Code 扩展独立运行，双方不通过其私有导出通信。

构建分别打包扩展入口、Worker 和 CLI，VSIX 不包含整个 `node_modules`。实际进入产物的依赖许可文本自动汇总到 `dist/THIRD_PARTY_NOTICES.txt`。

## 命令行与离线数据

在插件目录编译后运行：

```powershell
node dist/frank.cjs check <项目目录> --minecraft-version 26.3 --level 2 --format json
```

文本和 JSON 都包含覆盖缺口。退出码 0 表示检查完成且无错误，1 表示存在错误，2 表示工具失败或无错误但检查不完整；错误和缺口并存时返回 1。等级 0 的规范建议本身不导致失败。

CLI 的 `check` 始终静态读取配置，不执行项目 Python；`--allow-project-code` 本身不会触发构建。只有显式 `build --allow-project-code --beet-python <解释器>` 才运行流水线。`--data-dir <目录>` 选择精确版本数据，`--environment <目录>` 可重复叠加纯数据环境包；覆盖必须声明准确基础身份，冲突会失败。普通检查不会隐式提取游戏。

19 个正式版本的内置集合含命令、效果描述、静态注册表、精简资源目录和版本字段结构。M1/M2 历史身份保留，运行包只复制当前可达对象。数据可读取、参数可解析、结构验证和产品完整支持分别记录。维护步骤见 [M3 维护](docs/m3-maintenance.md)与[版本数据维护](docs/version-data-maintenance.md)。`--generated-snapshot PATH` 可导入静态生成输出，来源必须与磁盘文本和版本完全一致。

## 开发和验证

用 VS Code 单独打开本项目目录，运行 `npm ci`，按 F5 启动开发宿主。启动前会编译，示例工作区位于 `examples/datapack/`。将 `frankenstein.minecraftVersion` 设置为示例的实际目标版本。

```powershell
npm run compile
npm test
npm run test:versions
npm run test:host
npm run package
```

`test:host` 会启动独立 VS Code 测试配置并写入本项目的 `.local/host-fixture-*/`。可设置 `VSCODE_EXECUTABLE_PATH` 复用本机 VS Code；否则测试工具下载版本。可用 `VSCODE_EXTENSIONS_DIR` 指定独立扩展目录，测试不要求安装任何外部语言插件。M4 的真实构建测试需设置 `BEET_TEST_PYTHON` 为受控测试解释器，其固定 Beet/Mecha/Bolt/bolt-expressions 组合见 [M4 维护](docs/m4-maintenance.md)；未设置时会跳过相关集成用例，不能据此宣称完整验收。宿主使用同一变量。测试不会写入用户的常用配置。当前没有执行公开发布。

```text
src/
  extension.ts          扩展入口、命令注册
  editor/               Worker 客户端、文件同步、诊断、Hover 和 Code Action
  model/                自有源码、命令、文档、事件和偏移诊断契约
  service/              编辑器无关的完整快照和分析会话
  project/              配置、资源身份和共享项目发现
  version/              VersionBundle、内容身份和校验
  core/                 MCFunction 静态事实、效果绑定和逐行缓存
  frank/                frank 表达式、函数头及 Markdown 围栏
  rules/                规则元数据、工作区索引和诊断
  dialect/              静态 Bolt、Beet Python 提取、字符串映射和共享方言服务
  parser/               自有原版命令图遍历、参数语法与编辑能力
  structure/            版本字段、JSON/SNBT/NBT 与结构约束
  hosts/node/           文件系统、离线版本数据及可选 Beet 进程桥
  cli/                  与编辑器共用服务的 check/build 入口
  worker.ts             独立解析线程入口
test/                   单元测试、真实 Worker 和 Extension Host 测试
tools/version-data/     官方数据提取、归一化、打包、差异和验收
```

检查 Worker 复用未改动命令片段、文档和函数摘要；缓存身份包含命令图、方言和效果描述修订。配置、数据身份或调用关系变化会使相关函数及反向调用者重新分析，旧编辑修订不能覆盖新文档。M5 的保守静态数据流不等于 M6 的符号证明。错误会写入“输出 → Frankenstein”，并通过通知与状态栏提示。

规范依据是 `docs/standards/reference/rules.md` 及其主题页。规则描述、起报等级和义务强度通过 `npm run sync:rules` 生成到 `src/data/rules.zh-cn.json`；测试检查这份快照是否与规范一致。同步元数据不代表新增条款已经实现，后续规则变更仍需核对覆盖表和行为测试。
