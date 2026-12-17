# 规则覆盖矩阵（生成）

来源：data/rule-audit.json；原文和检测资格来自权威规范。此表记录当前实现，不能用于宣布首发已完成。证据文件存在只说明可追溯；具体限制见每条记录。

原版参数语法和编辑能力已完成M2本地验收，见[M2能力表](m2-capabilities.md)与[验收记录](m2-acceptance.md)。参数能力不会自动提升下表的规则覆盖、字段验证或效果证明状态。

| 编号 | 检测资格 | 模式 | 状态 | 依赖 | 证据 | 范围及限制 |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | 1 | diagnostic | partial | command-captures、resource-index | test/analyzer.test.ts | 仅直接命令名称及重复函数身份；属性修饰符、任意 SNBT 与公共名称文档未建模。 |
| C2 | 2 | diagnostic | partial | command-captures、resource-index | test/analyzer.test.ts | 仅直接命令名称及重复函数身份；属性修饰符、任意 SNBT 与公共名称文档未建模。 |
| C3 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C4 | 3 | diagnostic | partial | configuration | test/config.test.ts | 只检查 world_entity 声明中的 UUID，未发现任意命令内 UUID。 |
| C5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C7 | 1 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C10 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| C11 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C12 | 3 | diagnostic | partial | configuration | test/configFiles.test.ts、test/analyzer.test.ts | 版本格式、声明和识别方案；未验证公开 API 演进及整个项目的一致性。 |
| C13 | 3 | diagnostic | partial | call-index、documentation | test/analyzer.test.ts | 直接调用的 deprecated 提示；未证明保留时长。 |
| C14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C16 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C17 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C18 | 2 | diagnostic | partial | configuration | test/configFiles.test.ts、test/analyzer.test.ts | 版本格式、声明和识别方案；未验证公开 API 演进及整个项目的一致性。 |
| C19 | 2 | diagnostic | partial | configuration | test/config.test.ts | 只检查 world_entity 声明中的 UUID，未发现任意命令内 UUID。 |
| C20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C21 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C22 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C23 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C24 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| C25 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N1 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N2 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N3 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N4 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N7 | 3 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N9 | 3 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N11 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N12 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N13 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N14 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N15 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N16 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N17 | 3 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N18 | 1 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N19 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N20 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N21 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N22 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N23 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| N24 | 2 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N25 | 3 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| N26 | 3 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
| N27 | 3 | diagnostic | partial | resource-index、command-captures | test/analyzer.test.ts | 显式索引和有限引用模式；同名意义、复杂别名、完整回调、跨包标签合并和例外需人工判断。 |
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
| N38 | 1 | diagnostic | partial | resource-graph、complete-static-project、level-policy | test/subclassReuse.test.ts、test/catalog.test.ts、test/project.test.ts | 完整静态项目内按包、命名空间和类统计子类资源的外部引用，按方法归并中间过程；单方法建议中间过程，同类多方法建议私有方法，0–2 级 information、3 级 warning。每个函数子类报告一处并附引用证据；多个类复用不报告。缺依赖、动态/方言源码、语法或结构缺口、覆盖歧义及根入口归属不明时登记未检查。零调用、仅非函数资源的子类和外部公开消费者仍需人工判断，不自动搬移资源。 |
| N39 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S1 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| S2 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S3 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S4 | 2 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
| S5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S6 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S7 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| S8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S11 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S12 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| S13 | 3 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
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
| V2 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V3 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| V4 | 1 | diagnostic | partial | program-ir、control-flow、call-summary | test/analyzer.test.ts、test/flow.test.ts、test/model.test.ts、test/integration/host.ts | 显式 CFG、调用标签顺序、分支返回、保存恢复、父子路径、条件写入、私有及中间过程、callee 输出与 ##；确定/可能诊断保留调用路径。递归、动态实体集合、结构修改及隐式世界回调有具体覆盖报告，不证明运行时状态或终止。 |
| V5 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V6 | 2 | diagnostic | partial | command-captures、configuration | test/analyzer.test.ts、test/commands.test.ts | 显式 score/storage 和配置例外；动态路径、任意结构、S7 字段与角色重名尚未全部检查。 |
| V7 | 1 | diagnostic | partial | program-ir、control-flow、call-summary | test/analyzer.test.ts、test/flow.test.ts、test/model.test.ts、test/integration/host.ts | 显式 CFG、调用标签顺序、分支返回、保存恢复、父子路径、条件写入、私有及中间过程、callee 输出与 ##；确定/可能诊断保留调用路径。递归、动态实体集合、结构修改及隐式世界回调有具体覆盖报告，不证明运行时状态或终止。 |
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
| D4 | 2 | diagnostic | implemented | documentation、source-map | test/frank.test.ts | 已识别头文档的标记、边界和非空标签；不把自然语言转换为契约。 |
| D5 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D6 | 1 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D7 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D8 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D9 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D10 | 人工/工具 | human | manual | human-review | — | 规范未授予该编号自动诊断资格；相关约定可参与索引或工具语义，不提升为自动违规。 |
| D11 | 3 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D12 | 2 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D13 | 3 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D14 | 3 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D15 | 3 | diagnostic | partial | documentation、command-captures | test/frank.test.ts、test/analyzer.test.ts、test/expressions.test.ts | D6 检查前导斜杠及准确目标语法，续行复用命令片段；return 字面量和文档存在性、宏声明及有限上下文模式。不证明示例游戏执行成功或全部文档语义。 |
| D16 | 3 | diagnostic | planned | structured-contracts、program-ir | — | 有自动检测资格，但尚未实现该编号的检查；C7 不能用补充接口清单替代公开文档。 |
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
| F12 | 人工/工具 | tool | partial | configuration、project-loader、control-flow | test/config.test.ts、test/configFiles.test.ts、test/flow.test.ts | temp_tag 字面名称、完整匹配正则与嵌套导入已接入实体 tag 工具分析。检查添加方法及其中间过程、提前返回和魔法方法归属；private 没有跨方法清理例外，未知实体/维度集合不证明清理。只给独立 information 工具结果，不发 V20，不自动删除 tag。 |
| E1 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
| E2 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
| E3 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
| E4 | 人工/工具 | tool | partial | typed-values、symbolic-engine、explicit-python | test/expressions.test.ts、test/pythonChecks.test.ts、data/m6/integer-semantics.json | 精确有理数、19 版官方整数证据、三值求值、有限 Z3 证明及显式 Python/NumPy/nbtlib 检查。缺状态、未支持操作、Python 缺依赖、超时和超出有限子集均报告未知。运行时采集、通用实数判定及任意类型证明未提供。 |
| E5 | 人工/工具 | tool | partial | typed-values、symbolic-engine、explicit-python | test/expressions.test.ts、test/pythonChecks.test.ts、data/m6/integer-semantics.json | 精确有理数、19 版官方整数证据、三值求值、有限 Z3 证明及显式 Python/NumPy/nbtlib 检查。缺状态、未支持操作、Python 缺依赖、超时和超出有限子集均报告未知。运行时采集、通用实数判定及任意类型证明未提供。 |
| E6 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
| E7 | 人工/工具 | tool | partial | typed-values、symbolic-engine、explicit-python | test/expressions.test.ts、test/pythonChecks.test.ts、data/m6/integer-semantics.json | 精确有理数、19 版官方整数证据、三值求值、有限 Z3 证明及显式 Python/NumPy/nbtlib 检查。缺状态、未支持操作、Python 缺依赖、超时和超出有限子集均报告未知。运行时采集、通用实数判定及任意类型证明未提供。 |
| E8 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
| E9 | 人工/工具 | tool | partial | typed-values、symbolic-engine、explicit-python | test/expressions.test.ts、test/pythonChecks.test.ts、data/m6/integer-semantics.json | 精确有理数、19 版官方整数证据、三值求值、有限 Z3 证明及显式 Python/NumPy/nbtlib 检查。缺状态、未支持操作、Python 缺依赖、超时和超出有限子集均报告未知。运行时采集、通用实数判定及任意类型证明未提供。 |
| E10 | 人工/工具 | tool | partial | frank-parser、typed-values、coverage | test/frank.test.ts、test/model.test.ts、test/expressions.test.ts、test/pythonChecks.test.ts | 逻辑行、定义时取值、完整静态操作数检查、NBT 实际标签和分层结果已接通；具体状态由调用方提供。高阶 NBT 转换和混合类型规则缺失时未知，不发 E 编号自动违规。 |
