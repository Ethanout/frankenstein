# 规则覆盖矩阵（生成）

来源：data/rule-audit.json；原文和检测资格来自权威规范。此表记录当前实现，不能用于宣布首发已完成。证据文件存在只说明可追溯；具体限制见每条记录。

原版参数语法和编辑能力已完成M2本地验收，见[M2能力表](m2-capabilities.md)与[验收记录](m2-acceptance.md)。参数能力不会自动提升下表的规则覆盖、字段验证或效果证明状态。

| 编号 | 检测资格 | 模式 | 状态 | 依赖 | 证据 | 范围及限制 |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | 1 | diagnostic | partial | command-captures、resource-index | test/analyzer.test.ts | 仅直接命令名称及重复函数身份；属性修饰符、任意 SNBT 与公共名称文档未建模。 |
| C2 | 2 | diagnostic | partial | command-captures、resource-index | test/analyzer.test.ts | 仅直接命令名称及重复函数身份；属性修饰符、任意 SNBT 与公共名称文档未建模。 |
| C3 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C4 | 2 | diagnostic | partial | configuration | test/config.test.ts | 只检查 world_entity 声明中的 UUID，未发现任意命令内 UUID。 |
| C5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C7 | 1 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C10 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C11 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C12 | 2 | diagnostic | partial | configuration | test/configFiles.test.ts、test/analyzer.test.ts | 版本格式、声明和识别方案；未验证公开 API 演进及整个项目的一致性。 |
| C13 | 2 | diagnostic | partial | call-index、documentation | test/analyzer.test.ts | 直接调用的 deprecated 提示；未证明保留时长。 |
| C14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C16 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C17 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C18 | 1 | diagnostic | partial | configuration | test/configFiles.test.ts、test/analyzer.test.ts | 版本格式、声明和识别方案；未验证公开 API 演进及整个项目的一致性。 |
| C19 | 2 | diagnostic | partial | configuration | test/config.test.ts | 只检查 world_entity 声明中的 UUID，未发现任意命令内 UUID。 |
| C20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C21 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C22 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C23 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C24 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C25 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N1 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N2 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N3 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N4 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N7 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N9 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N11 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N12 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N13 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N16 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N17 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N18 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N19 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N21 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N22 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N23 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N24 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N25 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| N26 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N27 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N28 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N29 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N30 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N31 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N32 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N33 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N34 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N35 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N36 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N37 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S1 | 1 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| S2 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S3 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S4 | 1 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| S5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S7 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| S8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S11 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S12 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S13 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| S14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S16 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| S17 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S18 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S19 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S21 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S22 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S23 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S24 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S25 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V1 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V2 | 1 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V3 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V4 | 1 | diagnostic | partial | program-ir、call-summary | test/analyzer.test.ts、test/model.test.ts | 有序显式事件和 compound-key 路径；未知效果阻断确定结论。尚无完整分支、别名、恢复值和运行时证明。 |
| V5 | 1 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V6 | 1 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V7 | 1 | diagnostic | partial | program-ir、call-summary | test/analyzer.test.ts、test/model.test.ts | 有序显式事件和 compound-key 路径；未知效果阻断确定结论。尚无完整分支、别名、恢复值和运行时证明。 |
| V8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V11 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V12 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V13 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V16 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V17 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V18 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V19 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D1 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D2 | 1 | diagnostic | implemented | documentation、source-map | test/frank.test.ts | 已识别头文档的标记、边界和非空标签；不把自然语言转换为契约。 |
| D3 | 1 | diagnostic | implemented | documentation、source-map | test/frank.test.ts | 已识别头文档的标记、边界和非空标签；不把自然语言转换为契约。 |
| D4 | 1 | diagnostic | implemented | documentation、source-map | test/frank.test.ts | 已识别头文档的标记、边界和非空标签；不把自然语言转换为契约。 |
| D5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D6 | 1 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D7 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D11 | 2 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D12 | 2 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D13 | 2 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D14 | 2 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D15 | 3 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts | D6 仅前导斜杠；return 字面量和文档存在性；宏声明及有限上下文模式。未证明完整示例或所有出口。 |
| D16 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| D17 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D18 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D19 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| F1 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F2 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F3 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F4 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F5 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F6 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F7 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F8 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F9 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F10 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F11 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts、test/analyzer.test.ts | 作为配置工具行为实现并使用 CFG，不发 F 编号诊断；完整项目与支持格式仍有边界。 |
| F12 | 人工/工具 | tool | partial | configuration、project-loader | test/config.test.ts、test/configFiles.test.ts | 已解析、导入合并并保留 temp_tag 字面名称与完整匹配正则；尚未接入实体 tag 生命周期分析，不自动移除 tag。 |
| E1 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
| E2 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
| E3 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
| E4 | 人工/工具 | tool | planned | typed-values、symbolic-engine | — | 尚未实现精确求值、目标整数机制、自定义类型执行和三值求值。 |
| E5 | 人工/工具 | tool | planned | typed-values、symbolic-engine | — | 尚未实现精确求值、目标整数机制、自定义类型执行和三值求值。 |
| E6 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
| E7 | 人工/工具 | tool | planned | typed-values、symbolic-engine | — | 尚未实现精确求值、目标整数机制、自定义类型执行和三值求值。 |
| E8 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
| E9 | 人工/工具 | tool | planned | typed-values、symbolic-engine | — | 尚未实现精确求值、目标整数机制、自定义类型执行和三值求值。 |
| E10 | 人工/工具 | tool | partial | frank-parser、coverage | test/frank.test.ts、test/model.test.ts | 语法、名称、有限类型与未检查信息；无数学求值、实际 NBT 状态核验或形式化证明。E3 尚未计算多行条件合取。 |
