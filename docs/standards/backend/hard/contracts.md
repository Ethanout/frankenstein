# 返回值、宏与回调

本页说明函数接口中涉及返回值（`return`）、宏参数（`macro`）、执行上下文（`context`）以及回调变量时的编写与文档约定。头文档的基本格式见[头文档](../../frank/header/README.md)，完整语法参考见[指令与调用参考](../../frank/syntax.md#return)。

## 返回值

当函数使用原版 `return` 命令返回结果时，应在头文档的 `@output` 标签中用 `return(...)` 说明返回约定：

```mcfunction
#> demo:player/is_player
# @output
#   return(bool)

execute if entity @s[type=player] run return 1
return fail
```

### 返回类型约定

| 声明写法 | 含义与调用要求 |
| --- | --- |
| `return(bool)` | 用 `return 1` 表示条件成立，用 `return fail` 表示不成立。调用方通过成败标志（`execute if function` 或 `execute store success`）读取结果。 |
| `return(int)` | 正常出口用 `return <整数>` 返回结果；执行失败时用 `return fail`（此时返回值也为 `0`，调用方需同时读取 `success` 成败标志以区分失败与正常返回 `0`）。 |
| `return(void)` | 函数不提供有意义的返回值，调用方不得使用 `execute store result` 读取其返回结果。 |
| `return(any)` | 返回值由具体实现决定（未写 `return(...)` 声明时默认按此处理）。 |

声明了 `return(int)` 或 `return(bool)` 的函数，其所有正常退出路径都必须按约定返回对应结果。如果一个函数同时支持整数与布尔两种读取方式，可以用 `|` 连接写成 `return(int|bool)`。

例如，调用方读取 `return(bool)` 函数的结果：

```mcfunction
execute store success score #is_player demo run function demo:player/is_player
```

## 宏

当函数使用 1.20.2+ 的宏语法（`$command`）时，应在 `@input` 标签中用 `macro(...)` 列出所有宏参数（参数名使用小写蛇形命名）。如果宏参数被用于动态拼接命令路径或 NBT 路径，还必须在 `@output` 或 `@side_effect` 中写明该命令实际会影响的数据范围：

```mcfunction
#> demo:player/__apply
# @input
#   macro(slot, id)
# @side_effect
#   entity(@s Inventory[{Slot:$(slot)b}])
```

（注：检查工具如何自动匹配含 `$(slot)` 宏占位符的数据位置尚待后续确定。）

### 传入宏参数

- **调用封装接口**：必填的宏参数直接写在最外层 compound 中，可选参数统一放进 `with` 子复合标签内。例如下方 `op` 为必填参数，`silent` 为可选参数：

```mcfunction
function #fn:store/modify {op:"data.a set value 1", with:{silent:true}}
```

如果宏命令里直接写了 `$(with)`，调用时就要提供 `with`。没有可选参数时传入空复合标签，例如 `function #fn:store/modify {op:"data.a set value 1",with:{}}`。缺少占位符对应的键时，游戏无法展开这条宏。

- **调用普通方法**：通过 `with storage` 从 `io` 存储下对应类的复合标签读取宏参数：

```mcfunction
function fn:store/modify with storage fn:io store
```

## 执行上下文

**执行上下文**指命令运行时的执行者（`as`）、坐标位置（`at` / `positioned`）、朝向（`rotated` / `facing`）、维度（`in`）和锚点（`anchored`）。

当接口对调用时的上下文有特定要求，或者在执行回调命令前会切换上下文时，应在头文档（如 `@side_effect`）中用 `context(...)` 写明，并说明描述的是调用条件还是回调运行环境：

```mcfunction
#> fn:ray/run_at_endpoint
# @input
#   macro(run)
# @side_effect
#   在以下上下文中执行 run 传入的回调命令：
#   context(at 射线终点)
```

`context(...)` 中未写出的上下文项默认保持调用前不变；函数内部不涉及回调的局部 `execute` 子命令不需要写入接口说明。如果接口要求目标区块已加载等前置条件，也应在接口文档中一并注明。

## 回调中的变量

有些方法允许调用方传入一条命令（称为**回调命令**），并在满足特定条件时执行该命令所指向的函数（称为**回调函数**）。

例如，`#demo:ray/through` 发射一道穿透激光，对沿途命中的每个实体执行 `on_hit` 回调：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
```

为了让回调函数能够获知“当前命中点距离发射点有多远”，`ray/through` 在每次命中实体时，会先把命中距离写入接口变量 `ray.distance demo`（或 `storage demo:io ray`），再以被命中的实体为 `@s` 运行 `on_hit` 回调。这种由外层方法在触发回调前准备好、供回调函数读取的接口数据，称为**回调变量**：

```mcfunction
#> demo:player/on_hit
#   @s 为被激光命中的实体。

scoreboard players operation @s demo.player.hit_distance = ray.distance demo
```

### 回调变量的有效期

1. **默认只读**：外层方法向回调提供回调变量，相当于向普通方法提供输入参数。回调变量默认为只读，只有当外层方法在接口文档中明确允许修改时，回调函数才可以改写它。
2. **回调结束后默认失效**：单次回调命令执行完毕后，回调变量即视为失效，调用方不得在外层方法彻底返回后继续读取该变量（除非外层方法同时将其声明为自己的 `@output` 输出）。

例如，若 `#demo:ray/through` 并未将 `ray.distance` 声明为最终输出，则在调用结束后读取它是错误的：

```mcfunction
function #demo:ray/through {with:{on_hit:"function demo:player/on_hit"}}
# 错误：回调已经结束，ray.distance 已失效，不可继续读取
scoreboard players operation #temp demo = ray.distance demo
```

> [!WARNING]
> 如果在回调函数 `on_hit` 内部再次嵌套调用 `#demo:ray/through`，内层激光写入的 `ray.distance demo` 会覆盖外层激光的值。如果提供回调的方法需要支持这种递归或嵌套调用，应使用 [ins 栈](../soft/storage.md#ins)在进入内层调用前保存当前层的回调变量，并在返回后恢复。

---

严格条文：[C6、S16、D7、D11–D16、D19、D20、V15、V16](../../reference/rules.md)
