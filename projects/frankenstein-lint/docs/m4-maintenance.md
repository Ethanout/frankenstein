# M4 维护与复验

当前架构是 frank 自有静态方言前端、共享原版解析和资源服务，加上显式调用项目编译器的构建桥。普通游戏命令更新不需要再复制一套 Bolt 命令解析器。完整范围和缺口见 [能力表](m4-capabilities.md)。

## 模块责任

| 位置 | 责任 |
| --- | --- |
| `src/dialect/lexer.ts`、`expression.ts`、`bolt.ts` | 静态语法、恢复、局部符号和命令来源 |
| `src/dialect/declarations.ts`、`macros.ts`、`interpolation.ts` | 声明签名、局部宏命令图和嵌套结构中的真实空洞 |
| `src/dialect/frontends.ts` | 内部静态前端注册契约；独立测试方言验证共享服务 |
| `src/dialect/pythonSyntax.ts`、`strings.ts` | Python 语法树中的 Beet 容器识别、常量来源与空洞；不执行代码 |
| `src/dialect/expressions.ts` | 从参数定义派生 bolt-expressions 来源分支 |
| `src/dialect/service.ts` | 缓存、共享命令解析、语义标记、结构检查和位置转换 |
| `src/hosts/node/beetStatic.ts` | 有明确边界的静态 Beet 配置发现 |
| `scripts/beet-build.py`、`src/hosts/node/beetBuild.ts` | 显式构建、协议验证、进程预算与生成输出 |
| `scripts/beet-sourcemap.py`、`src/hosts/node/buildSourceMaps.ts`、`src/project/generatedMappings.ts` | 解析对象来源、编译器克隆和序列化跟踪；保存来源指纹并在宿主/服务边界复核映射 |
| `src/hosts/node/buildInputs.ts` | CLI 的本地构建输入变更检测 |
| `src/editor/` | VS Code 文档同步、命令服务、Python 局部高亮和只读生成文档 |

## 普通维护

1. Minecraft 只新增由已有参数组成的命令或注册项时，按 M1–M3 流程生成精确目标数据。Bolt 和 Python 提取后的命令会进入同一编辑链路。
2. 新 parser 必须增加局部参数实现。未支持时保留 `UNSUPPORTED_PARSER`，不能按普通字符串接受。
3. Bolt 新语法或插件语法需要独立正反例与能力描述。不要在 VS Code 提供器中复制解析规则。
4. 改变方言语法或来源规则时提升 `boltRevision` / `pythonRevision`；扩展列表、版本语法、解析器修订和源码共同构成缓存身份。
5. 新增文案写入双语消息目录。原始第三方/操作系统错误可以保留，但自有边界说明应完整翻译。

`test/dialectMaintenance.test.ts` 演练仅改命令图和物品目录后，Bolt 与 Python 同时取得新命令的补全、Hover、高亮和语法检查。换成未知 parser 后必须报告缺能力，效果始终保持未知。该演练不修改生产引擎或 19 版历史数据。

## 本地复验

在插件目录运行，显式选择仅用于受控测试的解释器：

```powershell
$env:BEET_TEST_PYTHON=(Resolve-Path '.local/beet-env/Scripts/python.exe').Path
npm test
npm run test:versions
npm run test:host
node scripts/benchmark-dialect.mjs
```

编译会清理 `dist`。不能与仍在读取 `dist` 的测试、宿主、基准或证据生成并行。

真实上游对照只运行受控夹具，不把编辑中的用户程序传入开发 oracle：

```powershell
node tools/dialect/compatibility.mjs .local/beet-env/Scripts/python.exe .local/m4-env-legacy/Scripts/python.exe .local/m4-env-early/Scripts/python.exe
node tools/dialect/build-compatibility.mjs .local/beet-env/Scripts/python.exe .local/m4-env-recent/Scripts/python.exe .local/m4-env-previous/Scripts/python.exe .local/m4-env-legacy/Scripts/python.exe .local/m4-env-early/Scripts/python.exe
node tools/dialect/project-probe.mjs .local/beet-env/Scripts/python.exe .local/m4-env-recent/Scripts/python.exe .local/m4-env-previous/Scripts/python.exe
```

必须先编译最新源码，再生成构建证据。`build-evidence.json` 记录 Python 桥、映射器和 Node 适配器的 SHA-256；`project-evidence.json` 记录多文件工程及映射器身份。默认测试拒绝与当前源码不一致的旧证据。`FRANK_DIALECT_EVIDENCE_DIR` 可将 CI 单环境结果写到 `.local`，避免覆盖仓库中的多环境证据。

构建映射器仅在每次显式构建的独立 Python 进程中跟踪 Mecha.parse、标准 dataclass 克隆、Bolt helper、Function 创建/追加和真实序列化。它不注入项目源文件，不依赖文本查重推断来源。新增编译器接口形状必须先跑上述多环境工程；未跟踪的变换保持未知。Python 包装器来源是近似调用位置，不能提升为字符串内精确位置。

接口更正：Beet 的 Function 提供 `append/prepend`，列表扩展为 `Function.lines.extend`。早期静态夹具使用的 `Function.extend` 已按上游真实接口修正；新增回归保留对该错误调用的覆盖，不通过模拟一个不存在的 API 维持旧结论。

历史环境的精确目标拒绝是恢复边界，不是构建支持。不要为了得到绿色结果偷偷降级游戏目标。普通静态编辑不依赖这些 Python 环境。

## 干净安装与候选包

```powershell
$env:FRANK_ACCEPTANCE_MILESTONE='m4'
node scripts/test-clean.mjs
npm run package
npm run verify:package
```

干净验证不复制 `node_modules` 或 `dist`，在新目录执行离线安装、编译及全部核心/版本测试。VSIX 验证要求独立 Bolt 模式、语法、构建桥及 19 版运行时数据，并拒绝生产 Spyglass、源码、开发工具、游戏 JAR、映射或缓存。

候选打包不表示公开发布、安装到日常编辑器或提升完整产品支持状态。CI 已配置当前和两个近期编译器组合，实际远程结果单独登记；不能把工作流文件存在当作已经运行。
