# 返回值、宏与回调

本页补充较少用到的接口说明。头文档基本格式见[头文档](../frank/header/README.md)，调用和参数语法见[指令与调用参考](../frank/syntax.md#return)。

## 返回值

在 `@output` 中写 `return(...)`，说明函数的返回约定。例如：

```mcfunction
#> demo:player/is_player
# @output
#   return(bool)

execute if entity @s[type=player] run return 1
return fail
```

声明 `return(int)` 或 `return(bool)` 后，每个正常出口都要按约定返回。`return <值>` 表示执行成功；`return fail` 返回 `0`，并表示执行失败。

布尔返回约定用 `return 1` 表示成立，用 `return fail` 表示不成立。调用方通过成败标志判断，可以用 `execute if function` 或保存 success：

```mcfunction
execute store success score #is_player demo run function demo:player/is_player
```

整数接口失败时也用 `return fail`。调用方同时读取成败标志，才能区分失败和正常返回 `0`。

`return(void)` 表示不提供返回值，调用方不得用 `execute store result` 读取。`return(any)` 表示返回值由实现决定，省略声明时按此处理。多种约定可用 `|` 连写，如 `return(int|bool)`。

## 宏

在 `@input` 中用 `macro(...)` 列出参数，参数名用小写蛇形。宏拼接命令时，还要在 `@output` 或 `@side_effect` 中写明影响的数据范围：

```mcfunction
#> demo:player/__apply
# @input
#   macro(slot, id)
# @side_effect
#   entity(@s Inventory[{Slot:$(slot)b}])
```

`$(slot)` 表示宏参数。检查器如何匹配这种含宏占位符的数据范围，尚待确定。

### 传入宏参数

调用封装接口时，必填参数放在最外层，可选参数放进 `with` compound。例如，`op` 必填，`silent` 可选：

```mcfunction
function #fn:store/modify {op:"data.a set value 1", with:{silent:true}}
```

这里的 `with` 是参数键名。调用普通方法时，用命令中的 `with storage` 读取对应字段的宏参数：

```mcfunction
function fn:store/modify with storage fn:io store
```

## 执行上下文

执行上下文指命令运行时的执行者、位置、朝向、维度等。接口要求特定上下文，或会改变回调的上下文时，在 `@side_effect` 中用 `context(...)` 写明。

说明要区分调用条件和回调环境。例如，下面约定在射线终点运行传入的命令，执行者保持不变：

```mcfunction
#> fn:ray/run_at_endpoint
# @input
#   macro(run)
# @side_effect
#   在以下位置执行 run 中的回调命令。
#   context(at 射线终点)
```

`context` 的键名和参数见[语法参考](../frank/syntax.md#context)。未写出的项保持不变；函数内的局部 `execute` 只影响其命令链。区块加载等调用条件也写入接口说明。

回调命令和回调数据的例子见[回调变量](callback-variables.md)。

---

严格条文：[D11–D16、D19、D20](../reference/rules.md#d--头文档)
