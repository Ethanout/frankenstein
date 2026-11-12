# 指令与调用参考

本页集中列出 frank 当前约定的全部配置指令、头文档调用和声明。语法以本页为准，用法和例子见各主题页。

语法中的 `<名称>` 表示需要填写的参数，`[内容]` 表示可省略，`...` 表示可以重复。尖括号和方括号本身不写入文件。

## 总表

| 用于 | 指令或调用 |
| --- | --- |
| frank.txt：基本配置 | [version](#version)、[level](#level)、[import](#import) |
| frank.txt：接口 | [api use](#api-use)、[资源接口声明](#资源接口声明) |
| frank.txt：世界资源 | [uuid_prefix](#uuid_prefix)、[trigger](#trigger)、[world_entity](#world_entity)、[forceload](#forceload) |
| frank.txt：项目数据 | [const](#const)、[special](#special)、[extern](#extern)、[temp_tag](#temp_tag) |
| frank.txt：名称匹配 | [re(...)](#re) |
| 头文档：数据与实体 tag | [score](#score)、[storage](#storage)、[entity](#entity)、[block](#block)、[tag](#tag) |
| 头文档：判断与运算 | [exists](#exists)、[abs](#abs) |
| 头文档：接口说明 | [return](#return)、[macro](#macro)、[context](#context) |
| 头文档：Python 与自定义类型 | [py / python](#py--python)、[py_def](#py_def)、[add_type](#add_type) |
| 头文档：名称与条件 | [名称定义与条件](#名称定义与条件) |

## frank.txt

每行写一条指令。以 `#` 开头的行是注释。

### version

```text
version <主版本.次版本.修订版本>
```

声明包版本，例如 `version 1.0.0`。版本升级规则见[协作](../general/collaboration.md#版本和依赖)。

### level

```text
level <等级>
```

设置检查等级，可选 `0`–`3`，默认是 `2`。

| 等级 | 含义 |
| --- | --- |
| `0` | 违反“必须／不得”或偏离“应该／不应”时，仅提供建议 |
| `1` | 违反“必须／不得”时报错，偏离建议时给提示 |
| `2` | 包含 1 级，偏离建议或缺少应有说明时给警告 |
| `3` | 包含 2 级，再检查更细的文档要求 |

### import

```text
import <内置配置名>
import <配置文件路径模式>
```

导入整份配置。当前内置配置是 `frankenstein`，包含项目规范和 `tag` 接口方案。自定义配置使用 `.txt` 文件，格式与 `frank.txt` 相同。路径支持通配和逐段 `re(...)` 匹配，见[路径模式](#路径模式)。

```text
import frankenstein
import whatever/123.txt
import whatever/*.txt
import whatever/**/*.txt
import whatever/re(^group_.*$)/re(^.*\.txt$)
```

文件路径相对写下这条指令的文件。当前文件的设置优先于导入的默认值；多份导入的同项设置以后写的为准。接口规则合并使用。

### api use

```text
api use <内置方案名>
api use <规则文件路径模式>
api use re(<文件夹正则>)
```

引入接口识别规则。三种内置方案是：

| 名称 | 含义 |
| --- | --- |
| `tag` | 将函数标签识别为封装入口；事件标签仍按事件处理 |
| `api` | 将 `function/api/` 下的函数识别为封装入口 |
| `underscore` | 将方法名前有单个下划线的函数识别为封装入口 |

例如：

```text
api use tag
```

文件路径可以指向一个规则文件，也可以用通配或目录加正则筛选 `.txt` 规则文件。例如：

```text
api use roles.txt
api use roles/*.txt
api use roles/**/*.txt
api use roles/re(^group_.*$)/re(^.*\.txt$)
```

规则文件沿用本页的资源接口声明格式。路径匹配到的文件按相对路径升序处理。

整段 `api use re(<正则>)` 匹配封装入口所在的文件夹。匹配路径从 `data/<命名空间>/` 下开始，以 `/` 结尾，不包含命名空间和文件名。例如，`data/demo/function/public/reward.mcfunction` 的匹配路径是 `function/public/`。只处理 `.mcfunction` 和 `.json` 文件。

```text
api use re(^function/public/.*$)
```

内置方案和文件夹匹配示例见[封装接口检查配置](config/wrapper-interfaces.md)。

### 路径模式

`import` 和 `api use` 查找配置或规则文件时，路径相对写下指令的文件，使用 `/` 分隔。各路径段按以下规则匹配：

| 路径段 | 行为 |
| --- | --- |
| 固定目录名，如 `roles` | 进入该目录，缩小搜索范围 |
| `*` 或具体名称 | 匹配当前层的目录或文件名 |
| `**` | 递归进入零层或多层子目录 |
| 中间路径段 `re(<正则>)` | 只筛选当前目录的直接子目录，选取目录名匹配的目录 |
| 最后路径段 `re(<正则>)` | 从当前目录递归查找文件，选取文件名匹配的文件 |

例如，`roles/re(^group_.*$)/re(^.*\.txt$)` 先筛选 `roles/` 的直接子目录，保留名称以 `group_` 开头的目录；再从这些目录递归查找文件名以 `.txt` 结尾的文件。

### 资源接口声明

```text
<资源类型> <资源 ID>
<资源类型> re(<资源 ID 正则>)
tags/<资源类型> <资源 ID>
tags/<资源类型> re(<资源 ID 正则>)
```

补充默认命名规则无法识别的接口。资源类型填写 `data/` 下的目录名；标签在类型前加 `tags/`，资源 ID 不加 `#`。

| 类型写法 | 表示 |
| --- | --- |
| `function` | 函数 |
| `predicate` | 谓词 |
| `item_modifier` | 物品修饰器 |
| `loot_table` | 战利品表 |
| `context_int_provider` | 数值提供器 |
| `structure` | 结构模板 |
| `recipe` | 配方 |
| `tags/function`、`tags/item`、`tags/block`、`tags/predicate` 等 | 对应类型的资源标签 |

其他资源类型同样填写其目录名。正则匹配完整资源 ID，例如：

```text
function legacy:calculate
function re(^demo:role\..*?/__(set|clear)__$)
tags/function legacy:calculate
predicate demo:player/is_ready
```

这些声明供检查器识别接口。包对外公开哪些接口，写在包文档中。

### uuid_prefix

```text
uuid_prefix <十六进制前缀>
```

声明本包固定 UUID 使用的前缀。前缀为 1 至 8 位十六进制字符，例如 `uuid_prefix c0ffee`。

### trigger

```text
trigger <记分板短名>
trigger re(<名称正则>)
```

登记供玩家使用 `/trigger` 的记分板短名，例如 `trigger menu`。

### world_entity

```text
world_entity <UUID> <实体类型 ID> <维度 ID>
```

登记固定 UUID 的工作实体。UUID 可以省略每段开头的零，例如：

```text
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
```

### forceload

```text
forceload <维度 ID> <区块 X> <区块 Z>
```

登记常加载区块，坐标填写区块整数坐标，例如 `forceload minecraft:overworld 1874998 790527`。

`world_entity` 和 `forceload` 记录包使用的世界资源，实际创建和加载由数据包完成。

### const

```text
const <记分板名>
const re(<名称正则>)
```

登记额外的常量记分板，例如 `const demo.const`。其中的假名可以使用 `#PI_x1000` 等名称。

### special

```text
special <storage 角色名>
special re(<名称正则>)
```

登记自定义 storage 角色。例如，`special cache` 允许本模块使用 `demo:cache`。内置角色 `io`、`temp`、`data`、`ins`、`stat` 可直接使用。

### extern

```text
extern <外部登记名>
extern re(<名称正则>)
```

登记其他库提供的位置，例如 `extern load.status`。读写规则由提供该位置的库说明。

`const`、`special`、`extern` 用于项目数据约定，随 `import frankenstein` 启用。

### temp_tag

```text
temp_tag <实体 tag 名>
temp_tag re(<名称正则>)
```

声明临时实体 tag，例如 `temp_tag demo.init`。正则形式匹配完整 tag 名，可一次声明多个名称。

声明让检查器识别临时 tag，移除命令由数据包编写。方法范围和清理要求见[临时 tag](../frontend/entity-tags.md#临时-tag)。

### re

```text
re(<正则表达式>)
```

作为名称参数使用。普通名称表示一个对象，`re(...)` 表示所有匹配的对象。

| 使用位置 | 匹配对象 |
| --- | --- |
| 资源接口声明 | 完整资源 ID |
| 整段 `api use re(...)` | 封装入口所在的文件夹路径 |
| 文件路径中的 `re(...)` | 中间段匹配单层目录名，末尾段递归匹配文件名 |
| `const` | 常量记分板名 |
| `special` | storage 角色名 |
| `extern` | 外部登记名 |
| `trigger` | 玩家使用的记分板短名 |
| `temp_tag` | 临时实体 tag 的完整名称 |

正则采用 JavaScript 正则表达式语法，对上表中的对象作完整匹配。`re(` 与对应的右括号划定表达式范围，内部的分组、空格和 `#` 按正则内容读取。版本、等级、UUID 和坐标按各自格式填写。

## 头文档

以下调用用于说明数据、条件和接口要求。数据位置中的参数用空格分隔；选择器和 NBT 路径内部沿用 Minecraft 语法。

### score

```text
score(<记分项> <记分板>)
```

表示记分板值，例如 `score(@s demo.player.level)` 或 `score(player.level demo)`。

### storage

```text
storage(<storage ID> <NBT 路径>)
```

表示命令存储中的数据，例如 `storage(demo:io player.level)`。

### entity

```text
entity(<选择器> <NBT 路径>)
```

表示实体 NBT 数据，例如 `entity(@s Health)`。

### block

```text
block(<x> <y> <z> <NBT 路径>)
```

表示方块 NBT 数据，例如 `block(~ ~ ~ Items)`。

### tag

```text
tag(<选择器> <tag 名>)
```

判断实体是否具有指定 tag，返回布尔值，例如 `tag(@s demo.role.knight)`。

### exists

```text
exists(<数据位置>)
```

判断位置是否存在，参数可以是 `score(...)`、`storage(...)`、`entity(...)` 或 `block(...)`。例如 `exists(storage(demo:io player.level))`。记分项存在且分数为 `0` 时，仍算存在。

### abs

```text
abs(<数值表达式>)
```

返回绝对值，例如 `abs(-7)` 的结果为 `7`。

### return

```text
return(int)
return(bool)
return(void)
return(any)
return(<返回约定>|<返回约定>...)
```

写在 `@output` 中，说明函数如何返回。

| 约定 | 含义 |
| --- | --- |
| `int` | 用 `return <值>` 返回整数 |
| `bool` | 用执行成功或失败表示真假 |
| `void` | 不提供返回值，调用方不得读取 result |
| `any` | 返回值由实现决定；省略声明时按此处理 |

例如，`return(int|bool)` 表示同时列出整数和布尔返回约定。调用示例见[返回值](../misc/function-contracts.md#返回值)。

### macro

```text
macro(<参数名>[, <参数名>...])
```

写在 `@input` 中，列出宏参数。参数名用小写蛇形，例如 `macro(slot, id)`。

### context

```text
context(<键> <值>[, <键> <值>...])
```

说明调用条件或回调的执行环境，并写明描述的是哪一种。用于 `@side_effect` 时，例如 `context(at 起点实体, as 目标实体)`。

键名为 `as`、`at`、`positioned`、`rotated`、`facing`、`in`、`anchored`，未写的项保持不变。例子见[执行上下文](../misc/function-contracts.md#执行上下文)。

### py / python

```text
py(<Python 表达式>)
python(<Python 表达式>)
py <Python 表达式>
python <Python 表达式>
```

嵌入 Python 表达式，`py` 和 `python` 等价。带括号时读取括号内的表达式，省略括号时读取到当前逻辑行末。

### py_def

```text
py_def(
    <Python 函数定义>
    <检查函数>
)
```

用多行 Python 定义检查函数，最后一个表达式给出该函数。完整例子见[多行检查函数](header/types.md#多行检查函数)。

### add_type

```text
add_type <类型名> <Python 检查函数表达式>
```

注册自定义类型，例如：

```frank
add_type positive_integer py(lambda x: x > 0 and x % 1 == 0)
positive_integer n = storage(demo:io player.count)
```

检查函数接收一个值并返回 Python `bool`。`True` 表示符合类型，`False` 表示不符合。同一环境中的类型名不能重名，也不能覆盖内置类型名。类型列表和检查函数约定见[类型补充](header/types.md)。

### 名称定义与条件

```text
<名称> = <表达式>
<类型> <名称> = <表达式>
<布尔表达式>
```

名称保存定义时的值，同一片段内先定义后使用，每个名称只定义一次。省略类型时按 `any` 处理；数据位置也可以单独列出。

| 用途 | 写法 |
| --- | --- |
| 数值运算 | `+`、`-`、`*`、`/`、`//`、`%` |
| 比较 | `<`、`<=`、`>`、`>=`、`==`、`!=` |
| 与 | `and`、`&&` |
| 或 | `or`、`\|\|` |
| 非 | `not`、`!` |

`=` 定义名称，`==` 判断相等。运算语义、优先级和多行条件的关系见[常用写法](header/expressions.md)。

工具实现范围见[当前工具](config/README.md#当前工具)。
