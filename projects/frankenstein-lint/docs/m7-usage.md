# 本地 Alpha 使用说明

此文档随 VSIX 附带，可通过“Frankenstein：打开本地使用说明”离线阅读。准确检查边界见 [能力表](m7-capabilities.md)，本地及公开前门槛见 [验收记录](m7-acceptance.md)。

## 原版项目

1. 在隔离的 VS Code 开发宿主或测试配置中打开数据包文件夹。
2. 执行“Frankenstein：选择目标 Minecraft 版本”，选择项目实际版本。多根工作区按当前文件所属文件夹设置。
3. 打开 `.mcfunction`。若其他扩展的文件关联已占用该文件，执行“切换到 MCFunction (frank)”；frank 保留原有工作区关联。
4. 输入 `give @s `。补全列出物品 ID，参数提示列出目标版本可用分支；也可通过 VS Code 的“触发参数提示”手动打开。
5. 问题面板显示诊断。快速修复中的“预览修复”打开只读差异；核对后回到源码选择原快速修复。预览不会自动应用。

缺少目标版本时，基础注释和关键词着色仍可用；命令语义检查显示未检查。点击状态栏可选择版本，或在版本已加载时查看检查能力状态。调整检查等级使用“设置检查等级”命令。

## 配置扫描范围

在项目根目录的 `frank.txt` 中写 `import frankenstein`，默认静默忽略 `.process/`、`.temp/` 等任意层级的点目录。单个点文件不受此规则影响。忽略目录不占 `maxFiles`，打开其文件也不会恢复诊断。

```text
import frankenstein
ignore **/.*/**
ignore generated/**
```

第一条本地 `ignore` 替换导入的整组模式，后续累加，所以保留点目录规则时需显式写出。模式相对于当前 `frank.txt` 目录。需要检查点目录时用 `ignore none`；编辑器 `frankenstein.exclude` 仍独立生效。

当前文件的补全、Hover 和语义高亮与全项目诊断分开处理。扫描超限或失败后可继续编辑；旧项目索引保留，状态栏仍显示失败，不能据此认定项目检查完整。先修正扫描范围，再执行“检查工作区”。

## frank 头文档

```mcfunction
#> demo:counter/inc
# 中文说明：递增已有分数。
# @input
# minecraft_int old = score(value demo)
# @output
# score(value demo) == old + 1
# @usage
# function demo:counter/inc

scoreboard players add value demo 1
```

在 `# @` 后补全文档标签；`score(` 等调用提供参数提示。自然语言正文和注释前缀沿用当前主题注释色。usage 内的命令使用当前版本服务。普通编辑只做静态检查；需要证明时主动执行“证明函数契约”，并阅读证明的支持范围和前提。

## Bolt / Beet Python

`.bolt` 使用 Bolt (frank)；`.mcfunction` 中的 Bolt 可通过语言模式入口切换。Python 文件保留 Python 模式，frank 只处理静态可识别的命令片段。例如：

```python
from beet import Function
function = Function("give @s minecraft:stone")
```

无需安装其他语言扩展即可获得 frank 承诺的命令体验。普通 Python 类型检查由用户自选的 Python 工具提供。动态插件生成的语法和资源有明确静态边界。

选择“Frankenstein：选择 Beet Python 解释器”将解释器路径写入当前文件夹设置，不安装包也不运行解释器。需要真实生成内容时，先保存项目、确认工作区可信、显式设置 `frankenstein.allowProjectCode: true`，再主动执行“使用 Beet 构建项目”。缺少解释器或模块时，输出面板保留失败原因；安装或修复环境后可重新选择并构建。可选依赖失败不阻断原版静态编辑。

## CLI

在包目录完成 `npm ci` 和 `npm run compile` 后：

```powershell
node dist/frank.cjs check /path/to/pack --minecraft-version 26.3
node dist/frank.cjs check /path/to/pack --minecraft-version 26.3 --format json
node dist/frank.cjs check /path/to/pack --minecraft-version 26.3 --format sarif > report.sarif
node dist/frank.cjs data validate --data-dir dist/version-data
node dist/frank.cjs data inspect 26.3 --data-dir dist/version-data
node dist/frank.cjs data import /path/to/reviewed-bundle.tar.gz --data-dir /path/to/local-store
node dist/frank.cjs check /path/to/pack --minecraft-version 26.3 --data-dir /path/to/local-store
```

导入目录也可替代 `.tar.gz`。导入替换指定存储；请使用独立本地目录，避免把源码数据作为导入目的地。失败时保留现有存储。`validate` 只校验已有本地数据；不提取游戏数据，不运行 Java、不联网。

文本、JSON 和 SARIF 使用相同检查结论：退出 0 表示没有错误和已记录缺口，1 表示存在错误，2 表示检查不完整或调用失败。warning/information 本身不导致退出 1。SARIF 的覆盖通知不是违规；应结合 `analysisComplete` 和通知原因判断是否完整。`expressions` 子命令继续使用专用 JSON 报告。

## 排查未知与环境问题

先执行“查看静态检查能力状态”。目标版本不对时重新选择版本；语法错误先修正语法；依赖或范围不完整时补全 `frank.project.json`；动态生成内容可选择主动构建。能力表已说明的未支持场景保留人工核对，不能通过提高检查等级消除缺口。构建、证明和静态检查彼此独立，失败后仍可继续修改文件并重新请求。
