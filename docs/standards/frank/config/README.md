# frank.txt 配置

完整指令列表、参数和语法统一列在[指令与调用参考](../syntax.md#franktxt)。本页说明怎样组织配置文件。

## 总览

```text
pack.mcmeta
frank.txt     包的声明、检查配置和补充接口声明
```

`frank.txt` 放在包根目录，供开发者和检查工具读取。

## frank.txt

在 `frank.txt` 中，每行写一条声明。以 `#` 开头的行是注释。例如：

```text
version 1.0.0
level 2
import frankenstein
```

`import frankenstein` 导入内置的项目规范和默认接口规则。包版本和检查等级由当前文件设置。

### 导入配置

`import <name>` 可以导入内置配置，也可以按路径或路径通配导入 `.txt` 文件。例如：

```text
import frankenstein
import whatever/123.txt
```

需要一次导入多份配置时，可以用 `whatever/*.txt` 或 `whatever/**/*.txt`。也可以先用固定路径限定范围，再用 `re(...)` 递归筛选目录和文件；`api use` 的规则文件路径使用相同语法。完整语法见[路径模式](../syntax.md#路径模式)和 [api use](../syntax.md#api-use)。

导入文件沿用 `frank.txt` 的格式。路径和覆盖顺序见 [import](../syntax.md#import)。

只需引入接口规则时，使用 `api use <name>`：

```text
api use tag
api use roles.txt
```

`tag`、`api`、`underscore` 是内置方案，其他名称填写规则文件的相对路径。内置 `frankenstein` 配置已采用 `tag`，无需再次声明。方案及文件夹匹配规则见[封装接口检查配置](wrapper-interfaces.md)。

### 登记世界资源

相关指令是 [uuid_prefix](../syntax.md#uuid_prefix)、[trigger](../syntax.md#trigger)、[world_entity](../syntax.md#world_entity)、[forceload](../syntax.md#forceload)。

`forceload` 声明填写的是区块坐标。例如，下面登记一个工作实体和它所在的常加载区块，并声明供玩家使用的 `menu` 记分板短名：

```text
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527
trigger menu
```

### 项目声明

导入 `frankenstein` 后，可以用 [const](../syntax.md#const)、[special](../syntax.md#special)、[extern](../syntax.md#extern) 登记项目数据。例如：

```text
const demo.const       额外的常量记分板
special cache          声明名为 cache 的自定义 storage 角色
extern load.status     其他库提供的登记位置
```

`special cache` 允许本模块使用 `demo:cache` 这样的 storage ID，具体布局见 [storage 的角色](../../backend/soft/storage.md#角色)。额外常量记分板中的假名可以使用 `#PI_x1000` 等名称。`extern` 登记的位置属于其他库，读写时遵循该库的接口约定。

内置 storage 角色 `io`、`temp`、`data`、`ins`、`stat` 可直接使用。回调数据放在 `io` 或模块记分板的接口位置，见[回调变量](../../misc/callback-variables.md)。

## 补充接口声明

语法和全部资源类型的写法见[资源接口声明](../syntax.md#资源接口声明)。

接口通常按命名约定识别。接入采用其他命名方式的数据包时，可以在 `frank.txt` 中补充接口声明，让检查器识别这些入口。按约定已能识别的接口，无需重复声明。

包对外公开哪些接口，写在包文档中。这里的声明用于检查器识别接口，不作为完整的公开接口清单。

每行先写 `data/` 下的类型目录名，再写资源 ID，如 `function`、`predicate`、`tags/function`。例如：

```text
# 普通函数接口
function legacy:calculate

# 封装接口
tags/function legacy:calculate

# 事件标签
tags/function legacy:on_join

# 其他资源接口
predicate demo:player/is_ready
item_modifier demo:item/set_damage
loot_table demo:item/sword
context_int_provider demo:math/count
structure demo:building/gate
recipe demo:item/sword

# 非函数资源标签
tags/item demo:item/tools
tags/block fn:intangible
tags/predicate demo:player/is_ready
```

资源 ID 可以写成 `re(<pattern>)`，批量补充接口声明。例如：

```text
function re(^demo:role\..*?/__(set|clear)__$)
```

这条声明让检查器将 `demo:role.` 开头、以 `/__set__` 或 `/__clear__` 结尾的函数识别为接口。

### 接口规则文件

多条接口声明可以放在 `name.txt` 中，再通过 `api use <name>` 引入。例如：

```text
# frank.txt
version 1.0.0
api use templates/roles.txt
```

规则文件沿用 `frank.txt` 的接口声明格式，可以写具体名称，也可以写 `re(...)`。以 `#` 开头的行是注释。例如：

```text
# templates/roles.txt
function re(^demo:role\..*?/__(set|clear)__$)
```

这与直接在 `frank.txt` 中写该条接口声明相同。文件路径相对写下 `api use` 的文件。

### 名称匹配

名称参数可以按需使用 `re(...)` 批量匹配。哪些参数支持匹配、各自匹配什么，统一见 [re](../syntax.md#re)。文件夹匹配的例子见[封装接口](wrapper-interfaces.md#自定义正则)。

### 资源与标签

同名函数和函数标签分别列出。`tags/function demo:my_class/method` 对应命令中的 `function #demo:my_class/method`。

所有标签统一使用 `tags/<类型>`，如 `tags/function`、`tags/item`、`tags/block`、`tags/predicate`。资源 ID 不加 `#`。`tags/item demo:item/tools` 对应 `data/demo/tags/item/item/tools.json`。

用途、调用或引用方式和可读写数据写在包文档中；函数也可以写在头文档中。接口版本的升级规则见[协作 · 版本和依赖](../../general/collaboration.md#版本和依赖)。

## 检查等级

用 [level](../syntax.md#level) 设置检查等级，可选 0–3，也可以用命令参数覆盖，默认是 2。0 级对违反“必须／不得”或偏离“应该／不应”的情况仅提供建议。1–3 级的起报等级见[规则全文](../../reference/rules.md)的“检测”一列；报告中使用 `N24` 这样的条款编号定位规则。

缺少判断所需的信息时，工具把该项标为“未检查”。需要检查 frank 表达式时，再按需启用[形式化检查](../header/checking.md)。

### 当前工具

[frankenstein Lint](../../../../projects/frankenstein-lint/README.md) 的实现范围见[规则覆盖表](../../../../projects/frankenstein-lint/docs/rule-support.md)。当前工具已实现 `import`、`api use`、`re(...)` 及合并后的接口声明格式；未覆盖的规则和边界见规则覆盖表。

资源分类、跨资源类型的调用范围和穷举例外见[后台硬编码](../../backend/hard/README.md)。这些新增约定尚未纳入 Lint 检查。
