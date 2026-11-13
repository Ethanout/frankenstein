# M1 结构提取研究

本研究验证结构描述是否能表达目标，并记录真实 Codec 行为。它不交付 M3 的完整结构服务。

实际环境：26.3 官方服务器，Java 25；游戏已提供可读符号，没有另行下载 mappings。先运行官方数据生成器，使用其解包后的 server 和 libraries classpath，编译并运行 `tools/version-data/CodecProbe.java`。只调用 `SharedConstants.tryDetectVersion`、`Bootstrap.bootStrap` 和指定 Codec；未启动普通服务器、未接受 EULA、未读取用户存档。

| 类型 | 自动可得内容 | 研究分类 | 后续缺口 |
| --- | --- | --- | --- |
| minecraft:custom_data | 组件名称目录；`DataComponents.CUSTOM_DATA.codec()` 实际接受 compound，拒绝数组 | 名称可直接提取；验证需专用探针；开放结构需人工描述 | 任意键、NBT 标签保真、SNBT 字符串验证在 M3；不能从默认物品样例推导完整字段 |
| 战利品表 | 原版默认表、资源目录、`LootTable.DIRECT_CODEC` 验证 | 默认数据可直接提取；完整结构当前不能通用导出；局部结构人工描述 | 可选字段、number provider、entry 分派与注册表上下文在 M3 |
| 多态密度函数 | 默认定义及类型注册表；`DensityFunction.CODEC` 验证 constant 分支及未知 type | 分派目录可直接提取；Codec 验证需专用探针；完整结构需人工描述 | 其他变体、递归引用、数值界限和注册表语义在 M2/M3 |

有效/无效样例和实际错误记录见 `data/version-data/probes/26.3.json`。关键发现：26.3 的 constant 字段为 `value`；不能沿用其他版本的 `argument`。战利品表中的未知可选 context 名称被 Codec 接受，因此局部描述不将它收紧为硬枚举。

`data/version-data/structures.json` 使用 JSON Schema Draft 2020-12 的局部形状，以及 `x-frank-nbt-tag`、`x-frank-registry`、`x-frank-dispatch`、`x-frank-reference`、`x-frank-semantic-constraint` 注解。注解只声明额外校验职责；Ajv 不会自动执行这些语义。所有描述均标 partial。

1.20.5、1.21.11 的正式 JAR 使用混淆符号。M1 没有建立通用反编译或重映射流水线，也没有将 26.3 探针结果套到旧版。其结构证据当前不可得，后续应按版本选择专用符号/Codec 入口，在 M2/M3 补足。

重现：先执行 `frank data build --version 26.3 --java 25=<java路径>`，再以同一版本独立运行 `runCodecProbe(提取目录, java路径)`。探针输出包括编译日志、运行日志和结果；归档数据包只包含自有描述与结果，不包含 JAR、映射或游戏实现。
