# 可选语言服务与依赖边界

frank 提供 Frankenstein 规范、frank 文档、原版 MCFunction 及 Bolt/Beet Python 命令编辑能力。默认命令图与静态目录来自官方游戏产物生成的 VersionBundle；自有解析器提供原版链路。M3 的自有结构与资源图提供字段补全、导航、引用和安全重命名；M4 静态方言前端提取命令并复用这些服务。范围分别见 [M3 能力](m3-capabilities.md)和 [M4 能力](m4-capabilities.md)。扩展清单不声明任何 VS Code `extensionDependencies`，不自动安装、升级、激活 Aegis 或改写其他语言服务的设置。

## 选择原则

- 优先采用维护组织明确、已有持续发布、公开 API 和兼容性测试的上游。
- 通过公开 API 或标准协议适配，不读取其他扩展的私有导出，也不复制其源码形成长期 fork。
- 其他人已经提供的语言服务保持可选；缺少时，frank 自身的规范和文档功能仍运行。
- 项目所需的编译器版本由项目环境管理；frank 不为编辑器功能自动升级用户的 Beet、Mecha 或 Bolt。
- 上游的破坏性 API 变更仍可能需要适配，不能承诺永久零维护。

## 当前可选项

| 用途 | 来源 | frank 与它的关系 |
| --- | --- | --- |
| 原版补全、注册表和项目 mcdoc schema | [Spyglass](https://github.com/SpyglassMC/Spyglass) 扩展 | 独立运行；无需通信，用户自行选择是否安装 |
| 普通 `.py` 的环境与语言能力 | [Microsoft Python](https://github.com/microsoft/vscode-python)、Pylance 或 [Pyright](https://github.com/microsoft/pyright) | 仅在主动构建需要解释器且 Python 扩展已安装时，读取其公开环境 API |
| Beet 配置和真实构建 | [Beet](https://github.com/mcbeet/beet) | 默认只读静态数据；用户主动构建、工作区受信任且允许执行项目代码时，调用项目公开构建 API |
| Bolt 混合语法及符号补全 | [Aegis](https://github.com/TheNuclearNexus/aegis) | 用户可独立试用；维护风险尚不适合作为本项目默认或唯一后端 |
| Bolt 高亮、Python 内命令字符串及构建导航 | [StewBeet](https://github.com/Stoupy51/StewBeet/tree/main/extension/vscode) | 用户可独立试用；其文档说明暂不提供 Python 符号补全 |

Microsoft Python 扩展本身不让 Pylance 自动理解 Bolt。Bolt 含有 Python 以外的语法；将其直接关联为 `python` 会产生误诊。本项目未实现或声称实现将 Bolt 映射成虚拟 Python 文档的补全适配，也不维护第二套类型推断器。

原版链路不要求安装 Spyglass 扩展或其库，详见[版本适配](minecraft-versions.md)。独立语言模式为 `frank-mcfunction` / MCFunction (frank) 和 `frank-bolt` / Bolt (frank)。用户可以切换当前文档的模式；frank 保留显式文件关联，不禁用其他扩展。可选 Spyglass 扩展可能显示自己的诊断，frank 不清除它们。Bolt 命令片段复用原版语法检查，源码效果仍保守为未知。

Spyglass 与 Aegis 同时处理同一个混合文件可能产生重复或错误诊断。用户应在对应工作区选择合适的服务或按其公开配置限定范围；frank 不静默修改这些设置。检测到扩展已安装或没有返回诊断，均不视为检查成功；目前尚未实现与这些扩展的后端能力协商。

## 高亮候选调查（2026-11-12）

此次核对了公开 README、扩展清单、语法及语义着色源码；尚未安装候选扩展，也未用本项目源码实测。下表的维护日期使用 UTC。

| 项目 | 已核对的能力与边界 | 维护证据 |
| --- | --- | --- |
| [StewBeet VS Code 扩展](https://github.com/Stoupy51/StewBeet/tree/main/extension/vscode) | 独立 `bolt` language id；`source.python` 为基础，识别 Bolt 导入、嵌套和命令，再嵌入 MCFunction grammar。提供 Python 中 Beet 命令字符串高亮。命令语言服务依赖可选 Spyglass，暂不提供 Python 符号补全。 | 扩展目录最新提交为 [2026-11-09，版本 2.3.0](https://github.com/Stoupy51/StewBeet/commit/440fc4dc4c4b5eb48e120d753c9717e2a1894552)；Bolt grammar 最近于 [2026-10-05 更新](https://github.com/Stoupy51/StewBeet/commit/f0c864613804203c77611ef61fb53a28838dac76) |
| [MinecraftCommands/syntax-mcfunction](https://github.com/MinecraftCommands/syntax-mcfunction) | 通用 MCFunction TextMate 语法，支持多行；`.bolt` 与 `.mcfunction` 共用 `mcfunction` language id。源码没有独立 Python grammar，不能把文件关联视为完整 Bolt 支持。 | 最新主分支提交为 [2026-08-20，增加 Bolt 文件关联](https://github.com/MinecraftCommands/syntax-mcfunction/commit/cb179b5cad5d5add8557f32bc77f2a714f409879) |
| [Aegis](https://github.com/TheNuclearNexus/aegis) | 无独立 TextMate grammar，但有基于 Mecha/Bolt AST 的语义着色，包括命令、导入、调用和装饰器。需项目编译器环境，适合进一步评估语义服务。 | [v1.13.6](https://github.com/TheNuclearNexus/aegis/releases/tag/v1.13.6) 于 2026-11-07 发布 |
| [Spyglass](https://github.com/SpyglassMC/Spyglass) | 原版语义着色与语言服务；扩展仍依赖 syntax-mcfunction 提供基础语法，不能直接替代 Bolt 混合语法高亮。 | 本次核对其当前扩展清单及语义着色配置 |

StewBeet 的[扩展清单](https://github.com/Stoupy51/StewBeet/blob/main/extension/vscode/package.json)声明 MIT，并**强依赖** `minecraftcommands.syntax-mcfunction`。选择完整扩展意味着接受这项依赖；不能根据 README 的简化对比表声称它完全无依赖。其语法从 syntax-mcfunction 改编，如需复用，应核对并保留对应许可和版权文本。

Aegis 的[语义着色实现](https://github.com/TheNuclearNexus/aegis/blob/main/aegis-server/src/aegis_server/server/features/semantics.py)明确遍历 Mecha/Bolt AST。因此，StewBeet README 将 Aegis 的 Bolt highlighting 写成 None，不能作为本项目判断 Aegis 能力的依据。

本节保留选型时的调查。M2 已选择独立的 MCFunction (frank) 语言模式和自研解析；M4 的自有方言编辑、受控编译器矩阵及精确/近似/多源映射已完成本地验收，见 [M4 记录](m4-acceptance.md)。StewBeet 的[生成脚本](https://github.com/Stoupy51/StewBeet/blob/main/extension/vscode/scripts/bolt-grammar.js)汇总 Mecha 各版本命令根节点，这有利于基础着色，但不等于通过了 1.20.5–26.3 的语法正确性验证。

## Aegis 维护评估（2026-11-09）

这是一次有日期的调查记录，不代表未来可用性保证。

- [v1.13.6](https://github.com/TheNuclearNexus/aegis/releases/tag/v1.13.6) 于北京时间 2026-11-08 发布；前两次发布为 UTC 2026-10-02 的 1.13.5 和 2026-09-22 的 1.13.4。[最新主分支 CI](https://github.com/TheNuclearNexus/aegis/actions/runs/42415285843) 通过。
- GitHub 贡献者接口列出 3 名贡献者，提交数分别为 198、27、18，维护主要集中于 TheNuclearNexus。近期外部 PR 有合入，例如 [#13](https://github.com/TheNuclearNexus/aegis/pull/13) 当天合入；响应速度并不一致。
- [#7](https://github.com/TheNuclearNexus/aegis/issues/7) 自 2026-06-25 起仍开放且无公开评论；[#2](https://github.com/TheNuclearNexus/aegis/issues/2) 的补全报错和 [#3](https://github.com/TheNuclearNexus/aegis/issues/3) 的新 gamerule 识别问题也仍开放。开放状态本身不证明最新版必然复现，但不能据此承诺问题已解决。
- [主分支 CI](https://github.com/TheNuclearNexus/aegis/blob/30b0502c2fe5742f59fc46b62988f969a1edf62b/.github/workflows/main.yml) 会克隆维护者的 Beet fork。[核心依赖](https://github.com/TheNuclearNexus/aegis/blob/30b0502c2fe5742f59fc46b62988f969a1edf62b/aegis-core/pyproject.toml) 限定 `mecha >=0.106,<0.107`、`bolt >=0.51,<0.52` 和 Python 3.14+。不能用“有近期发布”推断它支持任意新版上游环境。
- CI 配置包含构建和服务启动检查，未见运行 `pytest` 的步骤；不能将绿色构建等同于完整的补全和编辑器回归验证。README 也明确标注项目仍在开发中。

结论：Aegis 仍活跃，但维护集中度、问题响应和上游兼容性都存在不确定性。frank 不把它列为强依赖，不自动安装，也不将其能力作为自身已验证的补全承诺。需要验证时，应在隔离环境中使用具体 Beet / Bolt / bolt-expressions 版本和实际源码样例。
