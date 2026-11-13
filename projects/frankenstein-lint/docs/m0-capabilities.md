# M0 能力与验收记录

M0建立共享底座。本文保留M0/M1验收时的能力快照；当前原版编辑与解析能力见 [M2能力表](m2-capabilities.md)。首发目标仍为MCFunction、Bolt、Beet Python、数据文件及frank。

| 输入 | 当前可检查 | 明确缺口 |
| --- | --- | --- |
| MCFunction | 指定版本语法、命名、显式 score/storage/调用事件、头文档 | 宏、续行、未支持 parser、未建模效果保留覆盖缺口；完整分支在 M5 |
| Bolt | frank 头文档 | 混合语法、代码生成、符号与命令效果在 M4；不把 Python 字符串猜成命令 |
| Beet Python | 发现并明确报告未检查 | 解析桥和生成映射在 M4；CLI 默认不运行项目代码 |
| 数据文件 | 资源身份、有限结构引用、标签和回调惯例 | 完整版本结构服务在 M3；当前不能宣布 JSON/NBT 已完整检查 |
| frank / Markdown | 语法、名称顺序、有限类型；头文档和围栏的精确位置映射 | 条件求值、实际状态核验、数学精度、自定义类型执行及证明均未实现 |

公共诊断使用 UTF-16 半开偏移。片段映射按原文生成，只允许精确、连续、唯一来源的自动修复。内部旧规则暂用行列，统一在服务边界转换，宿主不接收旧坐标协议。

`LanguageService` 持有完整文档快照，拒绝较旧的编辑修订及陈旧会话/上下文请求；增量请求不能覆盖完整索引。Worker 与直接调用共用入口。`DocumentModel` 提供已取得的命令捕获、标签、引用和事件；其他输入保留身份和整文范围。续行归为逻辑片段，但解析仍明确未知。`ProgramIR` 暂不建分支图。跨文件弃用诊断提供关联源码证据。

CLI：`node dist/frank.cjs check <root>`，支持版本、等级、text/json、Beet Python 和主动项目代码开关。退出码 0 为完成且无错误，1 为存在错误，2 为工具失败或无错误但不完整。CLI 检查不需要 Java。默认命令数据现已切至官方离线 VersionBundle，`--data-dir` 和可重复的 `--environment` 支持本地数据。文本和 JSON 均保留覆盖；停用检查时记录 DISABLED。

覆盖原文快照在 `src/data/rules.zh-cn.json`；人工审计独立存放于 `data/rule-audit.json`，生成 `data/rule-coverage.json` 与 [规则矩阵](rule-matrix.md)。149 条均登记；元数据、适配器支持和产品完整支持分别记录。

`temp_tag` 已支持字面名称、完整匹配正则和配置导入，声明保存在自有项目模型中。属性修饰符检查与实体 tag 生命周期分析尚未实现；N36、N37、V20 按权威规范保留人工核对，不会自动发出这些编号的违规诊断。

本轮改造前：69 项核心测试通过，真实 Beet 无跳过。当前验收：95 项核心测试通过，无跳过；19 个官方内置版本契约及真实宿主通过。干净目录重新 npm ci、编译和执行两组测试也通过。完整证据及 VSIX 资产核验见 [验收记录](m0-m1-acceptance.md)。

用例来源：`examples/datapack` 为仓库已有示例；`test/fixtures/commandCases.ts` 为按官方语法人工编写的显式效果用例；`test/fixtures/languages` 为本轮人工编写的多语言边界用例。没有执行项目构建以采集源码。
