# 指令与调用参考

本页按名称汇总 `frank.txt` 配置文件的全部指令以及函数头文档中的全部 `frank` 调用。各语法的详细背景与组合示例请参阅对应主题页。

语法格式说明：`<名称>` 表示必填参数，`[内容]` 表示可省略项，`...` 表示可重复多项；尖括号与方括号本身不写入文件。

## 速查总表

| 使用场景 | 指令或调用名称 |
| --- | --- |
| `frank.txt`：基础配置 | [version](#version)、[level](#level)、[import](#import)、[ignore](#ignore) |
| `frank.txt`：接口识别 | [api use](#api-use)、[资源接口声明](#资源接口声明) |
| `frank.txt`：世界资源登记 | [uuid_prefix](#uuid_prefix)、[trigger](#trigger)、[world_entity](#world_entity)、[forceload](#forceload) |
| `frank.txt`：项目特殊数据 | [const](#const)、[special](#special)、[extern](#extern)、[temp_tag](#temp_tag) |
| `frank.txt`：正则匹配 | [re(...)](#re) |
| 头文档：数据位置与实体 tag | [score](#score)、[storage](#storage)、[entity](#entity)、[block](#block)、[tag](#tag) |
| 头文档：判断与算术函数 | [exists](#exists)、[abs](#abs) |
| 头文档：接口契约声明 | [return](#return)、[macro](#macro)、[context](#context) |
| 头文档：Python 与自定义类型 | [py / python](#py--python)、[py_def](#py_def)、[add_type](#add_type) |
| 头文档：名称定义与逻辑条件 | [名称定义与条件](#名称定义与条件) |

---

## frank.txt

`frank.txt` 中每行写一条指令，以 `#` 开头的行为注释。详细配置说明见 [frank.txt 配置与接口识别](config/README.md)。

### version

```text
version <主版本.次版本.修订版本>
```

声明当前数据包的版本号，例如 `version 1.0.0`。版本号升级规则见[协作 · 版本和依赖](../general/collaboration.md#版本和依赖)。

### level

```text
level <等级>
```

设置静态检查等级，可选 `0`、`1`、`2`、`3`，默认值为 `2`。

| 等级 | 含义 |
| --- | --- |
| `0` | 对违反“必须／不得”或偏离“应该／不应”的情况仅提供建议 |
| `1` | 违反“必须／不得”时报错，偏离建议时给提示 |
| `2` | 包含 1 级，偏离建议或缺少应有接口说明时给出警告 |
| `3` | 包含 2 级，并检查更细致的头文档要求 |

### import

```text
import <内置配置名>
import <配置文件路径模式>
```

导入另一份完整配置。当前内置配置名为 `frankenstein`（启用项目规范、`tag` 封装接口方案，并静默忽略点目录）。自定义配置文件使用 `.txt` 后缀，支持通配符与逐段 `re(...)` 匹配（见下文[路径模式](#路径模式)）：

```text
import frankenstein
import whatever/123.txt
import whatever/*.txt
import whatever/**/*.txt
import whatever/re(^group_.*$)/re(^.*\.txt$)
```

路径相对于当前指令所在文件计算。当前文件自身的设置优先于导入的默认设置；多份导入文件的同项设置以后出现的为准；接口识别规则合并生效。

当前检查工具遇到循环导入时，会在形成循环的那一行报告 `CFG` 并跳过这次导入。多条路径导入同一文件时，设置仍按导入顺序合并，同一文件同一行的接口声明只保留一份。

### ignore

```text
ignore <相对 glob>
ignore none
```

控制普通项目扫描的忽略范围。`import frankenstein` 默认提供 `**/.*/**`：静默忽略任意层级的点目录，保留单个点文件。本地第一条有效 `ignore` 替换导入模式，后续各条累加；`ignore none` 清空模式。

模式相对于使用配置的 `frank.txt` 所在目录，使用 `/` 分隔，不能为绝对路径或包含 `..`。目录末尾 `/` 等价于 `/**`。`*` 匹配单层，`**` 匹配任意层；不支持 `re(...)` 和 `!` 反选。例如 `ignore generated/**` 忽略本包根目录的 `generated`，`ignore **/generated/**` 忽略任意层级的同名目录。

如需在添加模式时保留点目录默认规则，须同时写出 `ignore **/.*/**`。作用域、导入配置文件的例外及工具额外排除项见[忽略项目文件](config/README.md#忽略项目文件)。

### api use

```text
api use <内置方案名>
api use <规则文件路径模式>
api use re(<文件夹正则>)
```

引入接口识别规则，支持以下三种用法：

1. **内置封装接口方案**：
   - `api use tag`：将非双下划线的函数标签识别为封装入口（事件标签仍按事件处理）。
   - `api use api`：将 `function/api/` 下的函数识别为封装入口。
   - `api use underscore`：将方法名前带单个下划线 `_` 的函数识别为封装入口。
2. **外部接口规则文件**：引入一个或多个包含[资源接口声明](#资源接口声明)的 `.txt` 文件（匹配到的多个文件按相对路径字典序升序处理）：
   ```text
   api use roles.txt
   api use roles/*.txt
   api use roles/**/*.txt
   api use roles/re(^group_.*$)/re(^.*\.txt$)
   ```
3. **按文件夹正则识别封装入口**：整段 `api use re(<正则>)` 用于匹配封装入口所在的文件夹路径（从 `data/<命名空间>/` 下开始，以 `/` 结尾，不含命名空间和文件名，仅处理 `.mcfunction` 和 `.json` 文件）：
   ```text
   api use re(^function/public/.*$)
   ```

详细说明与匹配示例见[封装接口检查配置](config/README.md#封装接口检查配置)。

### 路径模式

`import` 和 `api use` 中的文件路径相对于当前配置文件计算，以 `/` 分隔。各路径段的匹配行为如下：

| 路径段写法 | 匹配行为 |
| --- | --- |
| 固定目录名（如 `roles`） | 进入该子目录 |
| `*` 或具体文件名 | 匹配当前层的单层目录名或文件名 |
| `**` | 递归匹配零层或多层子目录 |
| 中间路径段 `re(<正则>)` | 仅筛选当前目录的直接子目录，保留目录名完整匹配正则的子目录 |
| 末尾路径段 `re(<正则>)` | 从当前目录起递归查找所有文件，保留文件名完整匹配正则的文件 |

例如，`roles/re(^group_.*$)/re(^.*\.txt$)` 会先在 `roles/` 下筛选出名称以 `group_` 开头的直接子目录，再在这些子目录中递归查找所有以 `.txt` 结尾的文件。

### 资源接口声明

```text
<资源类型> <资源 ID>
<资源类型> re(<资源 ID 正则>)
tags/<资源类型> <资源 ID>
tags/<资源类型> re(<资源 ID 正则>)
```

补充声明无法按默认命名规则识别的接口。`<资源类型>` 填写 `data/<命名空间>/` 下的类型目录名；如果是资源标签，则在类型前加 `tags/`，且后面的资源 ID **不带 `#`**：

| 资源类型写法 | 对应资源 |
| --- | --- |
| `function` | 函数 |
| `predicate` | 谓词 |
| `item_modifier` | 物品修饰器 |
| `loot_table` | 战利品表 |
| `context_int_provider` | 数值提供器 |
| `structure` | 结构模板 |
| `recipe` | 配方 |
| `tags/function`、`tags/item`、`tags/block`、`tags/predicate` 等 | 对应类型的资源标签 |

示例：

```text
function legacy:calculate
function re(^demo:role\..*?/__(set|clear)__$)
tags/function legacy:calculate
predicate demo:player/is_ready
```

### uuid_prefix

```text
uuid_prefix <十六进制前缀>
```

声明本包手写固定 UUID 所使用的前缀（1 至 8 位十六进制字符），例如 `uuid_prefix c0ffee`。

### trigger

```text
trigger <记分板短名>
trigger re(<名称正则>)
```

登记供玩家执行 `/trigger` 的记分板短名称，例如 `trigger menu`。

### world_entity

```text
world_entity <UUID> <实体类型 ID> <维度 ID>
```

登记固定 UUID 的工作实体（UUID 每段开头的零可省略），例如：

```text
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
```

### forceload

```text
forceload <维度 ID> <区块 X> <区块 Z>
```

登记常加载区块，参数填写**区块整数坐标**，例如 `forceload minecraft:overworld 1874998 790527`。

### const

```text
const <记分板名>
const re(<名称正则>)
```

登记额外的常量记分板，例如 `const demo.const`（随 `import frankenstein` 启用）。

### special

```text
special <storage 角色名>
special re(<名称正则>)
```

登记自定义的 `storage` 角色名，例如 `special cache` 允许使用 `storage demo:cache`（内置角色 `io`、`temp`、`data`、`ins`、`stat` 无需声明即可直接使用）。

### extern

```text
extern <外部登记名>
extern re(<名称正则>)
```

登记其他公共库提供的记分板或存储位置，例如 `extern load.status`。

### temp_tag

```text
temp_tag <实体 tag 名>
temp_tag re(<名称正则>)
```

声明临时实体 tag（如 `temp_tag demo.init`）。临时 tag 必须在添加它的方法结束前移除，详见[实体 tag · 临时 tag](../frontend/entity-tags.md#临时-tag)。

### re

```text
re(<正则表达式>)
```

在支持正则的参数位置使用 JavaScript 正则表达式进行**完整匹配**。`re(` 与对应的右括号 `)` 划定正则表达式的边界，括号内部的分组括号、空格和 `#` 均作为正则表达式内容读取。

| 使用位置 | 正则匹配的目标对象 |
| --- | --- |
| 资源接口声明 | 完整资源 ID（如 `demo:role.knight/__set__`） |
| 整段 `api use re(...)` | 从 `data/<命名空间>/` 开始、以 `/` 结尾的文件夹路径 |
| 文件路径模式中的 `re(...)` | 中间段匹配单层目录名，末尾段递归匹配文件名 |
| `const` / `special` / `extern` / `trigger` / `temp_tag` | 对应的完整名称 |

---

## 头文档

以下调用用于函数头文档的标签中。括号内不同参数用空格分隔，选择器与 NBT 路径内部沿用 Minecraft 原版语法。详细用法见[表达式语法与运算](header/expressions.md)。

### score

```text
score(<记分项> <记分板>)
```

表示记分板分数位置，例如 `score(@s demo.player.level)` 或 `score(player.level demo)`。

### storage

```text
storage(<storage ID> <NBT 路径>)
```

表示命令存储中的 NBT 位置，例如 `storage(demo:io player.level)`。

### entity

```text
entity(<选择器> <NBT 路径>)
```

表示实体 NBT 位置，例如 `entity(@s Health)`。

### block

```text
block(<x> <y> <z> <NBT 路径>)
```

表示方块 NBT 位置，例如 `block(~ ~ ~ Items)`。

### tag

```text
tag(<选择器> <tag 名>)
```

判断目标实体是否带有指定 tag，返回布尔值，例如 `tag(@s demo.role.knight)`。

### exists

```text
exists(<数据位置>)
```

判断指定的 `score(...)`、`storage(...)`、`entity(...)` 或 `block(...)` 位置是否存在，返回布尔值。例如 `exists(storage(demo:io player.level))`。（已在记分板上创建的记分项即使分数为 `0`，仍判定为存在。）

### abs

```text
abs(<数值表达式>)
```

返回数值的绝对值，例如 `abs(-7)` 的结果为 `7`。

### return

```text
return(int)
return(bool)
return(void)
return(any)
return(<返回约定>|<返回约定>...)
```

写在 `@output` 标签中，声明函数的 `return` 返回值约定。详细规则见[返回值、宏与回调](../backend/hard/contracts.md#返回值)。

| 返回约定 | 含义 |
| --- | --- |
| `int` | 正常出口用 `return <整数>` 返回结果，失败时用 `return fail` |
| `bool` | 用 `return 1` 表示成立，`return fail` 表示不成立，调用方通过成败标志读取 |
| `void` | 不提供返回值，调用方不得读取 `result` |
| `any` | 返回值由实现决定（未声明时默认按此处理） |

### macro

```text
macro(<参数名>[, <参数名>...])
```

写在 `@input` 标签中，列出函数使用的宏参数（小写蛇形命名），例如 `macro(slot, id)`。详见[返回值、宏与回调 · 宏](../backend/hard/contracts.md#宏)。

### context

```text
context(<键> <值>[, <键> <值>...])
```

说明调用条件或回调命令的执行上下文。支持的键名包括 `as`、`at`、`positioned`、`rotated`、`facing`、`in`、`anchored`（未写出的项保持不变），例如 `context(at 起点实体, as 目标实体)`。详见[返回值、宏与回调 · 执行上下文](../backend/hard/contracts.md#执行上下文)。

### py / python

```text
py(<Python 表达式>)
python(<Python 表达式>)
py <Python 表达式>
python <Python 表达式>
```

在表达式中嵌入单行 Python 表达式（`py` 与 `python` 等价）。加括号时读取括号内的内容，省略括号时读取到当前逻辑行末尾。

### py_def

```text
py_def(
    <Python 函数定义>
    <要返回的函数名或表达式>
)
```

使用多行 Python 代码定义类型检查函数，括号内最后一行写出要返回的函数对象。详见[类型与自定义检查 · 多行检查函数](header/types.md#多行检查函数)。

### add_type

```text
add_type <类型名> <Python 检查函数表达式>
```

将接收单个值并返回 Python `bool` 的检查函数注册为自定义类型：

```frank
add_type positive_integer py(lambda x: x > 0 and x % 1 == 0)
positive_integer n = storage(demo:io player.count)
```

详见[类型与自定义检查 · 自定义类型](header/types.md#自定义类型)。

### 名称定义与条件

```text
<名称> = <表达式>
<类型> <名称> = <表达式>
<布尔表达式>
```

- **名称定义**：在同一份头文档内先定义后使用，不可重名，各标签共用已定义的名称；名称固定代表其在定义处对应时刻的值（详见[表达式语法与运算 · 名称定义](header/expressions.md#名称定义)）。
- **算术与逻辑运算符**：算术运算使用 `+`、`-`、`*`、`/`、`//`、`%`；比较使用 `<`、`<=`、`>`、`>=`、`==`、`!=`；布尔逻辑使用 `and`（`&&`）、`or`（`||`）、`not`（`!`）。
