# M5 维护说明

先生成数据差异，再区分语法变化与行为变化。命令树不变不表示效果不变。不要把解析成功、字段结构已验证或编译成功计为生命周期证明。

## 普通效果的数据扩展

VersionBundle v1 的效果内容沿用 `EffectDescription` v2，增加可选 `writeMode` 和 `terminal`。原历史数据及身份不改写。新配方和环境效果描述必须生成新修订，供 `grammarKey` 及分析缓存失效使用。

`path` 匹配定义路径，`name`、`value`、`nbtPath` 通过相对路径绑定具名捕获。`writeMode` 明确 set、modify 或 remove；写入规则缺少模式时不推测。`terminal` 声明已经审核的完整命令终点；只有当前命令的最后一个捕获匹配该路径，所有必要绑定存在，才把描述视为完整。

例如新增 `fixture_set <target> <objective> <score>`，可在 objective 捕获上声明：

```json
{
  "path": "fixture_set/target/objective",
  "kind": "score",
  "name": "..",
  "value": "score",
  "write": true,
  "writeMode": "set",
  "terminal": "fixture_set/target/objective/score"
}
```

该描述进入同一 CFG 的写入动作，再复用赋值、分支合并、生命周期和证据生成；不需要修改解释器。读取、基础 storage 写入、立即/延后调用和资源读取同理。复杂回调、执行上下文、交换、结构修改、返回等仍由对应局部语义模块负责，不能塞成无序的普通写入描述。

`test/flow.test.ts` 的 data-only ordinary effects 用例在同一次测试中新增命令图和效果描述；正例证明重新赋值可恢复临时值，反例分别删除完整终点和破坏绑定，检查 UNKNOWN_EFFECT。未知效果不借用旧后端，不宣称合法。新增 parser 仍遵循 M2 的缺能力边界。

## 更新流程

1. 运行 `npm run sync:rules`，再运行 `node scripts/sync-rule-catalog.mjs --check`。元数据与能力表起报等级都从权威规范同步，不能手改规范迁就代码。
2. 更新局部命令效果或数据描述，并为接受、拒绝、可能和未知分支补测试。保留命令定义身份和命名捕获。
3. 编译后运行 `node scripts/build-effect-matrix.mjs`，核对全部 19 版本的分类、边界和来源。explicit-unknown 不是已审核无副作用。
4. return、函数调用或回调语义变化时运行 `node scripts/probe-flow-semantics.mjs`。本地需锁定的官方产物与 JDK；它只运行 javap，不启动服务器、建世界或接受 EULA。字节码检查不等于游戏内测试。
5. 运行核心、19 版本、Worker 和隔离宿主回归，再执行干净离线安装、固定 10,000 函数基准及 VSIX 检查。编译会清理 dist，不与读取 dist 的任务并行。
6. 归档日志哈希、源文件身份、工具版本和未执行环境。没有实际运行的远程 CI 或跨平台宿主不得写为通过。

所有产物继续为本地 Alpha 候选。普通编辑无需 Java、官方 JAR 或网络；这些只供开发提取和官方行为证据使用，不进入生产包。
