# 可选语言服务与依赖边界

frank 补充 Frankenstein 规范和 frank 文档能力。语法、游戏版本数据、Python 类型推断及第三方表达式库补全，由各自的语言工具提供。扩展清单不声明任何 VS Code `extensionDependencies`，不自动安装、升级、激活 Aegis 或改写其他语言服务的设置。

## 选择原则

- 优先采用维护组织明确、已有持续发布、公开 API 和兼容性测试的上游。
- 通过公开 API 或标准协议适配，不读取其他扩展的私有导出，也不复制其源码形成长期 fork。
- 其他人已经提供的语言服务保持可选；缺少时，frank 自身的规范和文档功能仍运行。
- 项目所需的编译器版本由项目环境管理；frank 不为编辑器功能自动升级用户的 Beet、Mecha 或 Bolt。
- 上游的破坏性 API 变更仍可能需要适配，不能承诺永久零维护。

## 当前可选项

| 用途 | 来源 | frank 与它的关系 |
| --- | --- | --- |
| 原版 MCFunction、游戏版本与 mcdoc schema | [Spyglass](https://github.com/SpyglassMC/Spyglass) | 独立运行；无需通信，用户自行选择是否安装 |
| 普通 `.py` 的环境与语言能力 | [Microsoft Python](https://github.com/microsoft/vscode-python)、Pylance 或 [Pyright](https://github.com/microsoft/pyright) | 仅在 Beet 适配需要解释器且 Python 扩展已安装时，读取其公开环境 API |
| Beet 配置 | [Beet](https://github.com/mcbeet/beet) | 仅在检测到项目标记时，调用项目环境中的公开配置加载 API |
| Bolt 混合语法及符号补全 | [Aegis](https://github.com/TheNuclearNexus/aegis) | 用户可独立试用；维护风险尚不适合作为本项目默认或唯一后端 |
| Bolt 高亮、Python 内命令字符串及构建导航 | [StewBeet](https://github.com/Stoupy51/StewBeet/tree/main/extension/vscode) | 用户可独立试用；其文档说明暂不提供 Python 符号补全 |

Microsoft Python 扩展本身不让 Pylance 自动理解 Bolt。Bolt 含有 Python 以外的语法；将其直接关联为 `python` 会产生误诊。本项目未实现或声称实现将 Bolt 映射成虚拟 Python 文档的补全适配，也不维护第二套类型推断器。

Spyglass 与 Aegis 同时处理同一个混合文件可能产生重复或错误诊断。用户应在对应工作区选择合适的服务或按其公开配置限定范围；frank 不静默修改这些设置。

## Aegis 维护评估（2026-11-09）

这是一次有日期的调查记录，不代表未来可用性保证。

- [v1.13.6](https://github.com/TheNuclearNexus/aegis/releases/tag/v1.13.6) 于北京时间 2026-11-08 发布；前两次发布为 UTC 2026-10-02 的 1.13.5 和 2026-09-22 的 1.13.4。[最新主分支 CI](https://github.com/TheNuclearNexus/aegis/actions/runs/42415285843) 通过。
- GitHub 贡献者接口列出 3 名贡献者，提交数分别为 198、27、18，维护主要集中于 TheNuclearNexus。近期外部 PR 有合入，例如 [#13](https://github.com/TheNuclearNexus/aegis/pull/13) 当天合入；响应速度并不一致。
- [#7](https://github.com/TheNuclearNexus/aegis/issues/7) 自 2026-06-25 起仍开放且无公开评论；[#2](https://github.com/TheNuclearNexus/aegis/issues/2) 的补全报错和 [#3](https://github.com/TheNuclearNexus/aegis/issues/3) 的新 gamerule 识别问题也仍开放。开放状态本身不证明最新版必然复现，但不能据此承诺问题已解决。
- [主分支 CI](https://github.com/TheNuclearNexus/aegis/blob/30b0502c2fe5742f59fc46b62988f969a1edf62b/.github/workflows/main.yml) 会克隆维护者的 Beet fork。[核心依赖](https://github.com/TheNuclearNexus/aegis/blob/30b0502c2fe5742f59fc46b62988f969a1edf62b/aegis-core/pyproject.toml) 限定 `mecha >=0.106,<0.107`、`bolt >=0.51,<0.52` 和 Python 3.14+。不能用“有近期发布”推断它支持任意新版上游环境。
- CI 配置包含构建和服务启动检查，未见运行 `pytest` 的步骤；不能将绿色构建等同于完整的补全和编辑器回归验证。README 也明确标注项目仍在开发中。

结论：Aegis 仍活跃，但维护集中度、问题响应和上游兼容性都存在不确定性。frank 不把它列为强依赖，不自动安装，也不将其能力作为自身已验证的补全承诺。需要验证时，应在隔离环境中使用具体 Beet / Bolt / bolt-expressions 版本和实际源码样例。
