# M3 本地验收记录

日期：2026-11-13。状态：已完成实施与本地验收，保持未公开的 Alpha 候选。全部首发资源类型具有结构、引用及约束清单，编辑器、Worker 与 CLI 共用服务和精确版本数据。M3 完成不表示完整 Codec 语义、命令效果或整体产品已经完成。

## 交付范围

- 19 个精确目标的官方 Codec 元数据、资源目录和组件结构；VersionBundle v1、配方 7、结构修订 `m3-fields-5`，保留 M1/M2 历史。
- JSON/JSONC、SNBT、二进制 NBT、精确整数、错误恢复、字段补全及 Hover。对象交集、字段存在分支和类型分派保留嵌套字段与人工引用约束。
- 跨命令、JSON、SNBT 的定义与引用，依赖可见性、显式优先级、覆盖层、过滤器、特性以及标签替换、合并和循环检查。
- 安全重命名返回文本修改和文件移动；缺依赖、歧义、未检查结构、宏、生成资源、二进制、只读或过期来源会阻止操作。
- 显式生成快照校验与失效、Worker 更新失败恢复、取消和过期结果丢弃。默认不执行项目代码。
- 中英文消息、界面和 CLI；代码、位置及严重程度不随语言切换。

## 最终验证

| 检查 | 本地结果 |
| --- | --- |
| 核心回归 | 180/180，无跳过，使用真实 Beet 隔离解释器 |
| 19 版本语法回归 | 20/20，无跳过 |
| 官方提取 | 19 版全部成功，无目标静态适配缺项或预算截断 |
| 独立重复提取 | 1.20.5、1.21.11、26.3 的证据完全一致 |
| 官方默认 JSON | 117,986 份，错误 0；106,114 份仍含未检查约束 |
| 真实宿主 | Windows、VS Code 1.146.0，独立工作区和用户目录；字段编辑、导航、实际重命名、双语诊断与既有命令编辑检查通过 |
| 干净安装 | 新目录执行 `npm ci --offline`、编译、180 项核心和 20 项版本测试；不复制 node_modules 或 dist |
| 维护演练 | 仅改数据增加资源类型；字段补全、Hover、引用、必需项、覆盖缺口及拒绝不安全重命名通过，引擎修改 0 |
| VSIX | 打包及包内校验通过，117 个文件，仅运行时内容，包含全部 19 版 |

官方默认数据是正例回归，零错误不证明完整 Codec 一致。测试同时验证错误类型、缺少必需内容、嵌套分派、精确整数、别名、版本差异、源码身份与编辑恢复。官方采用空对象缺省时，验证该空对象所需的子字段；不通过删除必需约束消除误报。

## 性能

固定 `10000-functions-three-commands-v1` 工程，40 次增量采样，每次仍保留完整项目报告。硬件为 AMD Ryzen 9 8940HX、32 个逻辑处理器、15.22 GiB 内存，Windows 10.0.26200、Node.js 22.18.0。

| 指标 | 最终结果 | 目标 |
| --- | --- | --- |
| 预热补全 P95 | 0.762ms | ≤150ms |
| 单文件诊断 P95 | 412.262ms | ≤500ms |
| 首次工程分析 | 4,746.659ms | 冷启动单列 |

这是该参考工程和硬件上的结果，不是任意工程的延迟保证。原始采样、硬件、数据身份和解析器修订已归档。

## 可复查证据

| 证据 | 路径 |
| --- | --- |
| 验收汇总与身份 | [acceptance-summary.json](../data/m3/acceptance-summary.json) |
| 逐版本资源与组件清单 | [resource-capabilities.json](../data/m3/resource-capabilities.json) |
| 官方默认数据 | [official-defaults.json](../data/m3/official-defaults.json) |
| 三边界提取复现 | [reproducibility.json](../data/m3/reproducibility.json) |
| 性能原始采样 | [performance.json](../data/m3/performance.json) |
| 维护演练 | [maintenance.json](../data/m3/maintenance.json) |
| 干净安装 | [clean-install.json](../data/m3/clean-install.json) |
| VSIX 身份与文件清单 | [package-evidence.json](../data/m3/package-evidence.json) |

官方产物锁定在 `data/version-data/inputs.lock.json`，结构证据在 `data/version-data/resource-codecs/<version>.json`。完整本地日志在忽略目录 `.local/m3/`；候选包为 `dist/frankenstein-lint.vsix`。远程 CI 尚未实际运行，已配置的工作流不能代替远程执行结果。

## 保留边界

不透明 Java 校验、DynamicOps 转换、上下文键、未描述的默认值、运行时注册表、部分自定义分派、资源包资产可见性、实体及方块实体载荷和结构数据修复仍明确保留 `SCHEMA_UNCHECKED`。`custom_data` 字符串内部的 compound 解码也保留缺口。捕获的枚举名称只作为经官方解析验证的分派候选，不据此猜测完整的合法字符串集合。静态结构已提取不等于这些语义均已验证。

Bolt/Beet Python 与真实构建协商属于 M4；生命周期与有限证明分别属于 M5/M6。N36、N37、V20 继续人工核对。没有运行时检查或 Fabric 模组。本阶段未提交、公开发布、安装到用户日常环境或清理无关工作区修改。
