# frank.txt 配置

## frank.txt

`frank.txt` 放在包根目录，每行写一条声明，以 `#` 开头的行是注释：

```text
version 1.0.0
level 2
import frankenstein
```

这份配置声明包版本，选择检查等级，并导入 frankenstein 项目规范及默认的 `tag` 接口方案。全部指令和参数见[语法参考](../syntax.md#franktxt)。

### 导入配置

用 `import` 导入完整配置，用 `api use` 只引入接口识别规则：

```text
import shared/base.txt
api use templates/roles.txt
```

路径相对写下指令的文件，可以使用 `*.txt`、`**/*.txt` 或逐段 `re(...)`。中间的 `re(...)` 筛选单层目录，末尾的 `re(...)` 递归筛选文件，详见[路径模式](../syntax.md#路径模式)。配置覆盖顺序见 [import](../syntax.md#import)。

### 登记世界资源

固定工作实体、常加载区块和 UUID 前缀可以写进配置：

```text
uuid_prefix c0ffee
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527
```

`forceload` 填写区块坐标。创建实体、加载区块的命令仍由数据包执行。使用范围和清理责任见[世界资源](../../general/runtime.md#世界资源)。

### 项目声明

项目数据可以按用途声明：

```text
const demo.const       额外的常量记分板
special cache          自定义 storage 角色
extern load.status     其他库提供的登记位置
trigger menu           供玩家使用的 /trigger 短名
```

`const`、`special`、`extern` 随 `import frankenstein` 启用。`const` 记分板中的假名可以使用 `#PI_x1000` 等名称；`special cache` 允许使用 `demo:cache`；`extern` 登记的位置按提供者的接口约定使用。

storage 的内置角色见[命令存储](../../backend/soft/storage.md#角色)。

### 临时 tag

用 `temp_tag` 声明临时实体 tag：

```text
temp_tag demo.init
```

它必须由添加它的方法或其中间过程移除，不能跨方法使用；附魔、进度的归属规则见[临时 tag](../../frontend/entity-tags.md#临时-tag)。

## 补充接口声明

命名规则无法识别的接口，可以在配置中补充声明。已能识别的接口不必重复登记。包对外公开哪些接口，仍在包文档中说明。

声明先写资源类型，再写资源 ID；标签使用 `tags/<类型>`，ID 不加 `#`：

```text
function legacy:calculate
tags/function legacy:calculate
predicate demo:player/is_ready
tags/item demo:item/tools
```

第一、二行分别声明同名的函数和函数标签。`tags/item demo:item/tools` 对应 `data/demo/tags/item/item/tools.json`。全部类型见[资源接口声明](../syntax.md#资源接口声明)。

名称也可以用正则批量匹配：

```text
function re(^demo:role\..*?/__(set|clear)__$)
```

这条声明匹配 `demo:role.` 开头、以 `/__set__` 或 `/__clear__` 结尾的完整函数 ID。

### 接口规则文件

多条声明可以放在单独的 `.txt` 文件中：

```text
# templates/roles.txt
function re(^demo:role\..*?/__(set|clear)__$)
```

在 `frank.txt` 中写 `api use templates/roles.txt`，等同于直接写入这些声明。

### 名称匹配

支持 `re(...)` 的参数及匹配对象见 [re](../syntax.md#re)。按文件夹识别封装入口的例子见[封装接口检查配置](wrapper-interfaces.md#自定义正则)。

### 资源与标签

函数、函数标签和其他资源标签分别声明，统一使用 `function`、`tags/function`、`tags/<类型>` 等类型名。标签的用途和对外使用范围见[资源标签](../../backend/hard/resource-tags.md)。

## 检查等级

`level` 可选 0–3，默认是 2，也可以用命令参数覆盖。0 级只提供建议；各级的报告方式见 [level](../syntax.md#level)，规则的起报等级见[严格条文](../../reference/rules.md)。

frank 表达式的[形式化检查](../header/checking.md)按需启用。

### 当前工具

Lint 的实现范围以[规则覆盖表](../../../../projects/frankenstein-lint/docs/rule-support.md)为准，工具用法见 [frankenstein Lint](../../../../projects/frankenstein-lint/README.md)。
