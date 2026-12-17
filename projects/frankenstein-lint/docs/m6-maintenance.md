# M6 使用与维护

## 使用

原版函数写出输入与输出关系后，执行“Frankenstein: 证明函数契约”。例如：

```mcfunction
#> demo:math/inc
# @input
# minecraft_int old = score(math.x demo)
# @output
# score(math.x demo) == old + 1
scoreboard players add math.x demo 1
```

选择准确的 Minecraft 版本后，此例可在无游戏状态下证明。将命令中的 `1` 改为 `2` 会得到反例。结果写入 Frankenstein 输出面板，包含假设和各条义务；取消按钮停止证明。`frankenstein.proofTimeoutMs` 设置总时限，默认 2,000 毫秒。

CLI 使用同一服务：

```powershell
node dist/frank.cjs check <工程目录> --minecraft-version 26.3 --prove --format json
node dist/frank.cjs check <工程目录> --minecraft-version 26.3 --prove --proof-timeout-ms 10000
node dist/frank.cjs expressions <文件.frank> --minecraft-version 26.3
```

表达式具体 Python 检查必须同时指定独立解释器和执行授权：

```powershell
node dist/frank.cjs expressions <文件.frank> --minecraft-version 26.3 --python-checks <python.exe> --allow-project-code
```

解释器需已有 NumPy 与 nbtlib；工具不自动安装依赖。结果 JSON 披露实际版本。可通过 `--expression-input <证据.json>` 提供固定位置的具体值，格式为数组，例如：

```json
[
  {
    "location": {
      "kind": "storage",
      "arguments": ["demo:io", "n"],
      "key": "[\"storage\",\"demo:io\",\"n\"]"
    },
    "snbt": "1"
  }
]
```

证据由调用方负责范围和真实性，不是运行时采集。无证据的位置继续未知。Python 在独立进程内以用户权限执行，不构成安全沙箱。

## 模块职责

| 模块 | 职责 |
| --- | --- |
| frank/syntax、logical、header | 自有词法、表达式 AST、逻辑行和头文档提取 |
| frank/numbers、evaluate、parser | 精确值、类型和三值语义、分层报告；无 I/O |
| frank/editing、usage | 共享服务候选、注释语义标记和命令来源映射 |
| proof/terms、paths、problem | 类型化 SMT、已有 CFG 转移、契约及前后状态；不依赖 Z3 API |
| hosts/node/proofBackend、proofWorker | 可终止 Worker、固定 WASM 和求解器结果 |
| hosts/node/pythonChecks、scripts/frank-check.py | 明确授权的具体值执行和 nbtlib 对象身份 |

普通新命令沿用现有参数及效果描述时，无需修改证明遍历器；新语义写入局部模块并加正反例。未知效果不得标记为空效果。修改运算规则时同时更新静态求值、SMT 和官方对照；不能只让双方实现互相一致。

## 验证

```powershell
npm ci --offline
npm run compile
node scripts/sync-rule-catalog.mjs --check
node scripts/rule-coverage.mjs --check
node --test dist/test/*.test.js
node --test dist/test/commandVersions.live.js dist/test/dialectVersions.live.js
```

真实 Python 用例设置 `BEET_TEST_PYTHON` 为受控解释器；不设置会明确跳过这些用例，因此最终验收必须设置。`npm run test:host` 使用隔离工程、用户数据和扩展目录；可用 `VSCODE_EXECUTABLE_PATH` 选择已有测试宿主，避免下载更新。编译会清空 dist，不能与使用同一 dist 的测试并发。

`FRANK_ACCEPTANCE_MILESTONE=m6` 指定性能、干净目录和包验证的证据目录。`scripts/probe-integer-semantics.mjs` 复用锁定游戏和 Java 21/25，只调用官方纯整数算子，不启动服务器/世界或自动接受 EULA。原始输出在忽略缓存，提交的证据仅保留版本、产物和输出哈希。

打包复制固定的 WASM 和加载器，校验器允许该独立 WASM 最大 64MiB，并比对固定依赖字节；其他单文件上限保持 32MiB。生产许可证包含 Microsoft Z3 MIT 文本。不打包游戏 JAR、映射、测试、源码缓存或 Spyglass。远程 CI 的实际状态须单独记录。
