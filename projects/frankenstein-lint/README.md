# Frankenstein Lint

为 Minecraft Java 数据包提供 Frankenstein 规范诊断和 frank 文档表达式支持。项目源码、配置和测试均位于 `projects/frankenstein-lint/`。

这是可运行的 0.1 版。它支持五类规则中的可静态检查部分，**并未自动实现全部 N1–N26、S1–S16、V1–V14、D1–D16、C1–C22**。逐条范围和限制见 [规则覆盖表](docs/rule-support.md)。

## 安装和首次使用

需要 VS Code 1.101+。从源码构建需要 Node.js 20+ 和 npm。

```powershell
cd projects/frankenstein-lint
npm ci
npm test
npm run package
code --install-extension ./dist/frankenstein-lint.vsix
```

frank 可以独立使用，**不会强制安装 Spyglass、Python、Pylance、Aegis 或 Beet**。需要原版命令检查时，可自行安装 [Datapack Helper Plus by Spyglass](https://marketplace.visualstudio.com/items?itemName=SPGoding.datapack-language-server)，并用 `spyglass.json` 配置其游戏版本、命令语法、注册表及 mcdoc schema。外部语言服务的选择和维护评估见 [可选语言服务](docs/language-services.md)。

在数据包根目录（`pack.mcmeta` 旁）创建：

```text
# frank.txt
level 2
style frankenstein
api_form tag
extern load.status
```

```text
# api.txt
version 1.4.2
demo:character/hurt
#demo:character/update
```

打开 `data/demo/function/character/hurt.mcfunction` 即可检查。兼容旧版 `functions/` 目录和空名入口 `character/hurt/.mcfunction`。无法从磁盘路径识别命名空间的散装文件仍会解析 frank 文档，但不推测其类、方法或包归属。

没有 `style frankenstein` 时，只启用通用协作规则；已经写出的 frank 内容仍可解析。`const`、`special`、`extern` 声明仅在启用项目规范时生效。可通过 `frankenstein.style` 显式启用项目规范。

## 编辑器功能

- 在问题面板显示规则编号、严重程度和准确行列。
- 编辑后默认等待 250 毫秒检查；打开、关闭、创建、删除、重命名和修改配置都会更新索引。
- Hover 显示规则说明、表达式结构、取值时机和未检查的内容。
- 快速修复支持添加头文档、规范 `#> ` 标记、同步头文档路径、修复被空行打断的文档及删除 `@usage` 命令前的 `/`。
- 状态栏显示当前检查等级和启用的规则集，点击可切换等级。

拆分类、改变方法可见性和移动函数会影响调用者，本版只给建议，不自动重构这些关系。文件、记分项和实体 tag 的全局重命名也未实现。

| 命令 ID | 功能 |
| --- | --- |
| `frankenstein.checkFile` | 检查当前文件，读取内存中未保存的内容 |
| `frankenstein.checkWorkspace` | 刷新整个工作区及跨文件索引 |
| `frankenstein.setCheckLevel` | 在 1、2、3 级之间切换 |
| `frankenstein.generateFunctionDoc` | 为当前函数插入不含空标签的头文档模板 |

命令 ID 保留需求中明确列出的 camelCase 写法。

## 检查等级和配置

| 等级 | 报告范围 |
| --- | --- |
| 1 · 宽松 | 从第 1 级开始检查的必须／不得条款 |
| 2 · 正常 | 增加从第 2 级开始检查的条款；应该／不应使用警告 |
| 3 · 严格 | 增加更细的文档检查，目前包括可识别宏回调的上下文说明 |

等级优先级：显式 VS Code 设置 > 最近祖先目录的 `frank.txt` > 默认值 2。设置中默认显示的 2 不会覆盖文件里的 `level`。切换命令会写入当前工作区文件夹设置。此版遵循你的要求，在 1 级隐藏从 2 级开始的建议；规范中提到的“1 级给建议提示”未作为默认行为。

| 配置项 | 默认值 | 用途 |
| --- | --- | --- |
| `frankenstein.checkLevel` | `2` | 检查等级 |
| `frankenstein.style` | `fromConfig` | 从配置读取项目规范，或设为 `frankenstein` 显式启用 |
| `frankenstein.enabled` | `true` | 启用本插件诊断，不控制 Spyglass 的诊断 |
| `frankenstein.debounceMs` | `250` | 编辑后的等待时间 |
| `frankenstein.exclude` | 忽略依赖、归档和本地缓存目录 | 额外排除 glob；Beet 输出目录从项目配置读取 |
| `frankenstein.maxFiles` | `20000` | 扫描上限；超限时提示并保留上一份完整索引 |
| `frankenstein.beetEnabled` | `true` | 仅检测到 Beet 项目时尝试读取输出目录；可完全关闭 |
| `frankenstein.beetPythonPath` | 空字符串 | 指定 Beet 解释器；否则读取可选 Python 扩展的环境，再尝试 `.venv` 和 PATH |

多根工作区分别读取 VS Code 设置。包级配置放在相应包内；祖先目录中的 `frank.txt` 可提供共同配置，最近文件整体覆盖上级配置，不逐项合并。`api.txt` 按实际数据包根目录读取。`#` 开头的 API 行始终是注释；封装函数标签在清单中写不带 `#` 的资源位置。

`frank.txt` 支持 `level`、`style`、`api_form`、`uuid_prefix`、`const`、`special`、`extern`、`trigger`、`world_entity` 和 `forceload`。支持行尾 `#` 注释；未知关键字、重复单值声明及无效参数会诊断。`world_entity` 格式为 `<UUID> <实体类型> <维度>`，支持 `c0ffee-0-0-0-1` 这样的缩写 UUID；`forceload` 坐标为区块整数坐标。这些声明不会修改游戏世界。

## Beet、Bolt 和生成目录

输出目录读取自 Beet 配置，**不再固定排除名为 `build/` 或 `dist/` 的目录**。例如：

```yaml
# beet.yaml
directory: .
output: artifacts
data_pack:
  load: [src]
```

上述配置使 `artifacts/` 不参与 Frankenstein 索引；普通 `build/` 和 `dist/` 仍可包含源码。输出目录在文件搜索阶段排除，不占 `maxFiles` 配额；打开、编辑或手动检查输出文件也不会把它加入索引。`frankenstein.exclude` 继续作为额外排除项。

配置发现优先级、JSON/YAML/TOML 解析、`directory`、`extend`、`broadcast`、`overrides` 和内联 `pipeline` 的路径解析，均交给**项目 Python 环境中安装的 Beet**。适配器调用公开的 `locate_config()` 和 `load_config()`，不复制这些规则；`pyproject.toml` 没有 `[tool.beet]` 时跳过。工作区内的配置及已读取的继承文件发生创建、修改（包括未保存的编辑）、关闭或删除时刷新。内存快照在独立 Python 进程中提供，不改写项目文件。

Beet 是可选功能。没有 Beet 项目标记时，不要求安装 Beet，也不弹出环境缺失通知。明确的 Beet 配置存在但环境不可用、工作区未受信任或加载失败时，仅在本次会话首次出现适配问题时提示，详情写入输出面板；**frank 继续检查，不推测输出目录**。可通过 `frankenstein.exclude` 手动排除，或关闭 `frankenstein.beetEnabled`。Python 解释器设置支持 `${workspaceFolder}`，也可以复用 Microsoft Python 扩展的公开环境 API。

配置加载会在受信任的工作区调用项目 Python，并可能按 Beet 的包路径解析导入相关包；本适配器不运行构建流水线。插件运行期间动态修改的输出目录、任意挂载后的资源身份和源码映射仍不在支持范围内。`output` 指向项目自身或其祖先时保留该目录的检查，避免排除源码。

`.bolt` 和 Beet 明确启用 `bolt` 的项目源码会检查 frank 头文档与表达式。**混合语法检查、Python 类型推断及 `bolt-expressions` 的成员补全由用户选择的外部服务提供，本插件没有实现这些语言服务。** 对已识别的 Bolt 源码，不使用原版命令事实检查其数据流、函数路径或动态生成接口的存在性；不把 Python 字符串中的命令误报成正在执行的 MCFunction。可选语言服务缺失时，frank 文档检查仍可用。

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

支持数据位置、名称定义、可选类型、算术、链式比较、布尔运算、`exists`、`abs`、`return`、`macro`、`context` 和括号内换行。检查完整表达式、定义顺序、重名、已知操作数类型及 NBT 整数范围。NBT 路径由 Spyglass NBT 解析器检查；选择器内部语法、完整注册表语义等不在本插件的 frank 检查范围。

**语法有效不表示函数实现满足文档。** 此版不执行函数、不读取游戏状态，也不对常量条件或游戏运算求值。Python、自定义类型检查函数和宏替换后的路径报告为未检查，不执行文档中的代码。数学 `real` 不用 JavaScript 浮点近似求值。复杂控制流、动态函数名、续行命令的 Frankenstein 数据流事实、SNBT 内创建的 tag 及任意 NBT 数据来源追踪尚未检查。

## 怎样复用社区能力

| 内容 | 实现来源 |
| --- | --- |
| MCFunction 命令语法、版本相关参数、注册表、项目 mcdoc schema | 用户安装的可选 Spyglass 扩展；本插件不重复发布这类诊断 |
| frank 中的 NBT 路径 | `@spyglassmc/nbt` 的 `parser.path` |
| MCFunction 宏参数提取 | `@spyglassmc/mcfunction` 的 `macro` 解析器 |
| NBT 类型表示、展示和整数范围判断 | `@spyglassmc/mcdoc` 的类型与范围 API |
| Frankenstein 项目规则与 frank 外层表达式 | 本项目的增量事实索引、规则模块和解析器 |
| Beet 配置与输出目录 | 项目 Python 环境中的 Beet 公共 API；可选适配 |
| Python 环境选择 | 可选 Microsoft Python 扩展的公开 API；无需安装该扩展 |

mcdoc 是结构化数据的 schema 语言，不直接定义 frank 的文档标签、快照名称和布尔表达式。因此这些部分作为独立适配层扩展，不复制或修改上游源码。Minecraft 运行时命令解析器由官方维护，但不是可直接导入的 TypeScript 库；本项目没有声称 Spyglass 是官方检查器。

上游调用集中在 `src/upstream/spyglass.ts`，当前固定 `core 0.4.57`、`mcdoc 0.3.61`、`mcfunction 0.2.60`、`nbt 0.3.63`。升级时同时检查版本组并运行适配器测试、规则测试、宿主测试和打包。Spyglass VS Code 扩展独立升级，双方不通过其私有导出通信。

构建会分别打包扩展入口和 Worker，VSIX 不包含整个 `node_modules`。实际进入这两个产物的依赖许可文本自动汇总到 `dist/THIRD_PARTY_NOTICES.txt`。

## 开发和验证

用 VS Code 单独打开本项目目录，运行 `npm ci`，按 F5 启动开发宿主。启动前会编译，示例工作区位于 `examples/datapack/`。示例目标为 Minecraft 1.21.1；游戏命令语法版本由用户选用的语言服务管理。

```powershell
npm run compile
npm test
npm run test:host
npm run package
```

`test:host` 会启动独立 VS Code 测试配置并写入本项目的 `.local/host-fixture/`。可设置 `VSCODE_EXECUTABLE_PATH` 复用本机 VS Code；否则测试工具下载版本。可用 `VSCODE_EXTENSIONS_DIR` 指定独立扩展目录，测试不要求安装任何外部语言插件。Beet 的真实 API 测试需设置 `BEET_TEST_PYTHON` 为装有 Beet 的解释器路径；未设置时只跳过相关集成用例，Node 核心测试仍运行。宿主测试读取相同变量验证可选适配。测试不会写入用户的常用配置。发布到市场前，把 `publisher` 改为你拥有的发布者 ID，并补充仓库地址；当前没有执行发布。

```text
src/
  extension.ts          扩展入口、命令注册
  editor/               Worker 客户端、文件同步、诊断、Hover 和 Code Action
  core/                 类型、配置解析、MCFunction 静态事实和逐行缓存
  frank/                frank 表达式、函数头及 Markdown 围栏
  rules/                规则元数据、工作区索引和诊断
  upstream/             Spyglass / mcdoc 库和可选 Beet 配置适配器
  worker.ts             独立解析线程入口
test/                   单元测试、真实 Worker 和 Extension Host 测试
```

检查 Worker 复用未改动命令行和文档解析结果；跨文件规则会重新读取缓存事实，保证配置、方法数量及调用关系变化能够传播。它不构建第二套 Minecraft 命令解析器，也不是完整的数据流证明器。错误会写入“输出 → Frankenstein”，并通过通知与状态栏提示。

本项目按仓库中 `docs/standards/core.md`、`style/` 和 `frank/` 的当前工作树版本实现。该目录仍在修订，未标注为稳定规范版本；后续规则变更需同步覆盖表和测试。项目采用工作区项目清单和目录约定；该清单本身不执行构建。
