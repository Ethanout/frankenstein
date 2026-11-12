# 规范检查与声明

本页说明规范的配置和接口清单。声明只记录约定，不执行游戏操作。采用规范不要求运行检查工具。

## 检查等级

检查等级由命令参数或 `frank.txt` 设置，命令参数优先；都没设置时使用 2 级。

| 等级 | 标记 | 约定的报告范围 |
| --- | --- | --- |
| 1 · 宽松 | 🔴 | 违反”必须／不得”报错；对”应该／不应”的偏离只给提示 |
| 2 · 正常 | 🟡 | ↑ + 建议规则及缺少应有说明改为警告 |
| 3 · 严格 | 🔵 | ↑ + 再检查更细的文档要求 |

条款后的〔检测 N〕表示约定从第 N 级开始报告该项。诊断引用条款编号，例如 `C1`、`N24`、`V7`。工具只报告自己能够确认的内容；没有足够信息时，不得将“没有检查”写成“检查通过”。

frank 表达式的[形式化检查](frank/checking.md)按需启用，与规范检查分开。

## 配置文件 frank.txt

文件放在包根目录、`pack.mcmeta` 旁，每行一条声明。`#` 开头为注释：

```text
level 2
style frankenstein
api_form tag
uuid_prefix c0ffee
extern load.status
```

没有 `style frankenstein` 时，只采用通用规范；声明该行后，同时采用各类型页的[项目规范](README.md#两层规范)。

### 通用声明

| 声明 | 参数与用途 |
| --- | --- |
| `level 2` | 检查等级，1、2 或 3 |
| `style frankenstein` | 采用项目规范 |
| `api_form tag` | 封装形式；也可选 `api` 或 `underscore` |
| `uuid_prefix c0ffee` | 本项目固定 UUID 的前缀 |
| `trigger menu` | 不带命名空间的玩家 trigger 短名 |
| `world_entity <UUID> <类型> <维度>` | 登记固定 UUID 工作实体 |
| `forceload <维度> <区块x> <区块z>` | 登记常加载区块 |

```text
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527
trigger menu
```

`forceload` 声明中的数值是区块坐标；游戏命令 `forceload add` 使用方块坐标，两者不能直接混用。UUID 缩写按相应工具和游戏的解析规则处理。

### 项目声明

以下声明只在启用 `style frankenstein` 时生效：

| 声明 | 用途 | 示例 |
| --- | --- | --- |
| `const <记分板>` | 额外的常量记分板，假名可以不是数值 | `const demo.const` |
| `special <角色>` | 自定义 storage 角色 | `special class` |
| `extern <记分板>` | 其他库定义、本包只按约定登记数据的位置 | `extern load.status` |

内置 storage 角色 `io`、`temp`、`data`、`ins`、`stat` 无需声明。回调数据同样使用 `io`，不另建 `lambda` 角色或记分板。

`extern` 位置按所属库的接口读写。

## 接口清单 api.txt

清单放在包根目录。开头写包版本，每行列出一种接口；`#` 只表示注释：

```text
version 1.4.2

# 普通函数接口
function demo:character/hurt

# 封装函数标签接口
tag demo:character/hurt

# 允许外部登记的事件标签
tag demo:player/__join__
```

`function` 后填写函数资源位置；`tag` 后填写函数标签资源位置，不再加 `#`。例如，`tag demo:character/hurt` 对应命令中的 `function #demo:character/hurt`。

同一资源位置的函数和函数标签是两个独立条目。清单说明哪些入口公开；入口的用途、直接调用或回调方式、可读写数据仍在包文档和函数头文档中说明。

此处填写包的接口版本，变更按[通用协作规范](core.md#版本更新与卸载) C12 处理。

## 当前工具范围

[Frankenstein Lint](../../projects/frankenstein-lint/README.md) 的实现范围见[规则覆盖表](../../projects/frankenstein-lint/docs/rule-support.md)。现有工具尚未适配本文的 `api.txt` 前缀和跨 tick 假玩家分数约定，使用时按覆盖表核对。
