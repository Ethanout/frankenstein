# frank.txt 配置与接口识别

`frank.txt` 是放在数据包根目录下的配置文件，用于声明包版本、检查等级、项目特殊数据位置，以及封装接口和公开接口的识别规则。

## 基本结构

`frank.txt` 每行写一条配置指令，以 `#` 开头的行视为注释：

```text
version 1.0.0
level 2
import frankenstein
```

上面这三行声明了数据包版本为 `1.0.0`，将检查等级设为 `2` 级，并导入 `frankenstein` 内置配置（启用项目层规范、默认的函数标签 `tag` 封装接口方案，以及点目录静默忽略规则）。全部配置指令的参数格式可参阅[完整指令与调用参考](../syntax.md#franktxt)。

### 导入其他配置文件

- 使用 `import <路径>` 可以导入另一份完整的 `.txt` 配置文件。
- 使用 `api use <路径>` 则只从目标 `.txt` 文件中引入接口识别规则：

```text
import shared/base.txt
api use templates/roles.txt
```

文件路径均相对于当前编写指令的文件计算，支持 `*`、`**` 通配符以及逐段正则 `re(...)`（路径中间的 `re(...)` 只筛选当前层的直接子目录名，路径末尾的 `re(...)` 则从当前目录递归查找文件名匹配的文件，详见[路径模式](../syntax.md#路径模式)）。

当导入多份配置时，当前文件自身的设置优先于导入的设置；多份导入文件之间的同项设置以后出现的为准；所有的接口识别规则则会合并生效。

### 忽略项目文件

`import frankenstein` 默认静默忽略包内任意层级中名称以 `.` 开头的文件夹，例如 `.process/`、`.temp/` 和 `src/.cache/`。这些文件夹不进入普通文件扫描，不占扫描文件配额，也不因打开文件而恢复诊断。单个点文件（例如 `.source.mcfunction`）不受此默认规则影响。

用 `ignore` 覆写导入的默认规则。模式相对于**使用这份配置的 `frank.txt` 所在目录**计算，以 `/` 分隔；即使模式来自导入文件，也以使用它的包目录为基准。

```text
import frankenstein
ignore **/.*/**
ignore generated/**
ignore notes.txt
```

本地第一条有效 `ignore` 替换导入的整组忽略模式，后续各条累加。因此，增加其他忽略项时，如需继续忽略点目录，必须同时写出 `ignore **/.*/**`。目录末尾的 `/` 等价于 `/**`，例如 `ignore generated/`。`*` 匹配单层，`**` 匹配任意层；此指令使用 glob，不使用 `re(...)` 或 `!` 反选。

`ignore none` 清空当前忽略模式，使点目录也进入普通扫描。之后仍可继续写 `ignore` 添加模式。当前文件的显式配置始终优先于导入配置。子包可用自己的 `frank.txt` 设置独立范围；已被父配置忽略的子目录不会通过其中的配置自行恢复扫描。

显式 `import` 或 `api use` 引用的配置文件可从忽略目录读取，但不会使同目录其他文件恢复扫描。工具的额外 `exclude` 设置独立生效，不能用 `ignore none` 解除。

### 登记世界资源

如果数据包使用了固定 UUID 的工作实体、常加载区块或专属 UUID 前缀，可以在 `frank.txt` 中登记：

```text
uuid_prefix c0ffee
world_entity c0ffee-0-0-0-1 minecraft:marker minecraft:overworld
forceload minecraft:overworld 1874998 790527
```

注意：`forceload` 指令填写的是**区块整数坐标**。这里的声明仅用于记录和供工具核对冲突，实际创建实体和开启常加载区块的命令仍需在数据包的初始化函数中执行（详见[世界资源](../../general/runtime.md#世界资源)）。

### 声明特殊数据位置

启用 `import frankenstein` 后，如果项目需要突破默认的模块记分板或内置 storage 角色限制，可以在 `frank.txt` 中按用途显式声明：

```text
const demo.const       登记额外的常量记分板（允许在其中使用 #PI_x1000 等自定义常量名）
special cache          登记自定义的 storage 角色（允许本模块使用 storage demo:cache）
extern load.status     登记其他公共库提供的外部记分板或位置
trigger menu           登记供玩家使用 /trigger 的短名记分板
temp_tag demo.init     声明临时实体 tag（要求在添加它的方法结束前移除）
```

关于假玩家分数、内置 storage 角色与临时实体 tag 的详细规则，分别见[假玩家分数](../../backend/soft/scoreboard.md)、[命令存储](../../backend/soft/storage.md#角色)与[实体 tag · 临时 tag](../../frontend/entity-tags.md#临时-tag)。

## 封装接口检查配置

同一个项目应当统一采用一套封装接口组织形式（封装接口的职责与调用约定见[函数 · 封装接口](../../backend/hard/functions.md#封装接口)）。检查工具通过 `api use` 指令确定如何识别项目中的封装接口。

### 三种预设模式

以封装公开方法 `demo:player/add_exp` 为例，内置的三种识别模式对比如下（文件路径均从 `data/demo/` 开始计算）：

| 模式名称 | 调用方式 | 对应的封装入口文件 | 说明 |
| --- | --- | --- | --- |
| `tag` | `function #demo:player/add_exp` | `tags/function/player/add_exp.json` | 将非双下划线的函数标签识别为封装入口（`import frankenstein` 默认启用此模式；`__join__` 等双下划线标签仍按事件标签处理） |
| `api` | `function demo:api/add_exp` | `function/api/add_exp.mcfunction` | 将 `function/api/` 目录下的函数识别为封装入口 |
| `underscore` | `function demo:player/_add_exp` | `function/player/_add_exp.mcfunction` | 将方法名前带**单个**下划线的函数识别为封装入口（双下划线开头的私有方法与魔法方法仍按原规则处理） |

在 `frank.txt` 中通过 `api use <模式名>` 切换预设模式：

```text
api use tag
```

### 自定义正则匹配文件夹

如果项目将所有封装入口统一放在自定义目录（如 `function/public/`）下，可以使用整段 `api use re(...)` 按文件夹路径匹配封装入口：

```text
api use re(^function/public/.*$)
```

这里的正则表达式匹配的是从 `data/<命名空间>/` 下开始、以 `/` 结尾的**文件夹相对路径**（不含命名空间，也不含文件名），且只处理 `.mcfunction` 和 `.json` 文件：

| 实际文件完整路径 | 参与正则匹配的文件夹路径 | 是否匹配上方正则 |
| --- | --- | --- |
| `data/demo/function/public/reward.mcfunction` | `function/public/` | 是 |
| `data/other/function/public/player/reward.mcfunction` | `function/public/player/` | 是 |
| `data/demo/tags/function/public/reward.json` | `tags/function/public/` | 否 |

## 补充接口声明

对于因历史兼容或特殊命名而无法被默认命名规则识别的接口，可以在 `frank.txt` 中逐条补充声明（已能被默认规则识别的常规接口无需重复声明）。注意：这里的声明仅供检查工具识别接口身份，包对外公开哪些接口仍需写在包文档中。

补充接口声明的格式为 `<资源类型目录名> <资源 ID>`；如果是资源标签，则在类型名前加 `tags/`，且后面的资源 ID **不加 `#`**：

```text
function legacy:calculate
tags/function legacy:calculate
predicate demo:player/is_ready
tags/item demo:item/tools
```

上方第一、二行分别声明了普通函数 `legacy:calculate` 和函数标签 `#legacy:calculate`；第四行 `tags/item demo:item/tools` 对应文件 `data/demo/tags/item/item/tools.json`。完整支持的类型写法见[指令与调用参考 · 资源接口声明](../syntax.md#资源接口声明)。

当需要批量声明一组遵循特定命名模式的接口时，可以在资源 ID 位置使用 `re(...)` 正则匹配完整 ID：

```text
function re(^demo:role\..*?/__(set|clear)__$)
```

如果补充接口声明较多，也可以把它们单独写进一个 `.txt` 规则文件（如 `templates/roles.txt`），再在 `frank.txt` 中通过 `api use templates/roles.txt` 引入。

## 检查等级

`level` 指令用于设置静态检查的严格程度，可选 `0`、`1`、`2`、`3` 四个等级（默认值为 `2`，也可在运行检查工具时通过命令行参数临时覆盖）：

| 等级 | 报告方式 |
| --- | --- |
| `0` | 宽松建议模式：即使违反了“必须／不得”或偏离了“应该／不应”条款，也仅作为建议提示，不报错 |
| `1` | 基础强约束模式：违反“必须／不得”条款时报告错误；偏离“应该／不应”条款时仅给提示 |
| `2` | 标准检查模式（默认）：在 1 级基础上，对偏离“应该／不应”条款或缺少必要接口说明的情况给出警告 |
| `3` | 严格文档模式：在 2 级基础上，进一步检查执行上下文（`context`）等更细致的文档要求 |

每条规范条款具体从哪一等级开始起报，可查阅[规则全文](../../reference/rules.md)中的“检测”列。明确列出各等级行为的条款按该条执行：N38 在 0–2 级提供信息提示（information），在 3 级给出警告（warning）。头文档中 `frank` 表达式的[形式化检查](../header/checking.md)则作为独立功能按需启用。

### 当前工具

当前 VS Code 扩展与命令行检查工具对各条款的实际支持范围，请以 [frankenstein-lint 规则覆盖表](../../../../projects/frankenstein-lint/docs/rule-support.md)和[工具说明](../../../../projects/frankenstein-lint/README.md)为准。

---

严格条文：[C18、N17、N18、F1–F12](../../reference/rules.md#f--franktxt-配置)
