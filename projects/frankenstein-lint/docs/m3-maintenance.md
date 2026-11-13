# M3 维护流程

普通编辑和检查只读取打包数据。以下命令面向维护者，使用 Node.js 22 和对应版本的 Java 21/25。

## 精确版本数据

1. 按 [版本数据维护](version-data-maintenance.md) 从锁定官方产物生成 M1 候选和 M2 编辑数据。保留历史 store，不原地修改其身份。
2. 使用 `frank data probe-resources` 提取官方 Codec 元数据。每个版本必须独立选择提取目录和 Java；参数以 `frank data` 的维护入口为准。证据记录服务器 SHA-1、映射身份与提取器 SHA-256。
3. 审核证据，将精确版本的 `evidence.json` 归档为 `data/version-data/resource-codecs/<version>.json`。不得从邻近版本复制结构，不得用默认样例推断完整 Codec。
4. 编译后运行 `node scripts/build-m3-data.mjs`。它要求全部精确证据，将结构与资源目录派生到 `m3-builtin`，继续使用 VersionBundle v1、构建配方 7。人工约束在 `src/structure/`；官方组合提取在 `tools/version-data/ResourceCodecProbe.java`，组合规则在 `mergeSchema.ts`。
5. 运行 `node scripts/resource-capabilities.mjs` 更新能力清单。检查新增字段、分派、引用类型、组件及未验证约束。新不透明校验保留缺口，不能用空 schema 宣称完成。

提取器在单次运行中共享 Codec 对象图，再为每类资源裁剪可达定义，避免反复展开相同组合。字段存在分支、类型分派及人工引用约束在验证和编辑中使用同一份结构。原始提取和结构合并均有预算；目标数据触及预算、缺适配器或缺入口时，验收测试失败，不能作为动态约束放行。Java 提取期间不得修改源码；结束时会再次核对源码指纹。

单版本命令示例（路径改为本次隔离提取目录）：

```powershell
node dist/frank.cjs data probe-resources --version 26.3 --source .local/version-data/runs/26.3-<run> --output .local/m3/26.3 --java "25=<JDK25>/bin/java.exe"
node dist/frank.cjs data build-resources --source .local/version-data/release-candidate --editor data/version-data/m2-builtin --codecs data/version-data/resource-codecs --output .local/m3/candidate --version 26.3
```

## 回归与证据

```powershell
npm test
npm run test:versions
node scripts/verify-resource-defaults.mjs
node scripts/resource-maintenance.mjs
npm run test:host
node scripts/benchmark-editor.mjs
node scripts/test-clean.mjs
npm run package
npm run verify:package
```

编译会清理 `dist`，不要与读取 `dist` 的验证进程并行。真实 Beet 测试通过 `BEET_TEST_PYTHON` 选择隔离解释器。宿主使用独立用户目录和工作区，不向日常编辑器安装扩展。

默认资源验证逐个读取官方生成 JSON，记录错误与未检查数量；零错误只证明没有拒绝这批正例，不证明完整 Codec 一致。必须同时保留无效类型、必需字段、精确整数、版本差异和编辑恢复的反例。

`resource-maintenance.mjs` 通过只改结构数据新增资源类型，验证字段/资源补全、Hover、引用、必需字段和不透明约束。它同时验证缺口会阻止不安全重命名；结果保存到 `.local/m3/maintenance.json`。新增已有结构的资源无需修改引擎。新增 Codec 组合只调整对应适配器，并重新提取 19 版本。

CI 的离线任务运行完整测试、19 版本语法矩阵、宿主与打包；三边界任务重新提取 Codec、比对归档并验证默认数据。远程 CI 的实际运行状态与本地结果分别记录。当前不公开发布。
