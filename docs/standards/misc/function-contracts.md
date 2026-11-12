# 返回值、宏与回调

`return`、`macro`、`context` 的语法统一列在[指令与调用参考](../frank/syntax.md#return)。本页补充使用方式和例子。

## 总览

```text
@output return(int)       整数返回值
@output return(bool)      以成功或失败表示真假
@input macro(slot, id)    宏参数
@side_effect context(...) 回调或调用所需的执行上下文
```

这些内容写在函数[头文档](../frank/header/README.md)中。

## 返回值

函数的返回约定用 `return(...)` 写在 `@output` 中。如：

```text
return(int)       用 return <值> 返回整数
return(bool)      成立用 return 1，不成立用 return fail
return(void)      无返回值，调用方不得用 execute store result 读取
return(any)       返回值由实现决定，省略声明时按此处理
return(int|bool)  连写多种返回约定
```

函数声明了 `return(int)` 或 `return(bool)` 后，每个正常结束的位置都要返回符合约定的值。例如，判断执行者是否为玩家：

```mcfunction
#> demo:my_class/is_player
# @output
#   return(bool)

execute if entity @s[type=player] run return 1
return fail
```

`return <值>` 会把函数标记为执行成功；`return fail` 则返回 `0`，并把函数标记为执行失败。这就是调用者可以读取的成败标志。

布尔返回值用 `execute store success` 或 `execute if function` 读取。如：

```mcfunction
execute store success score #is_player demo run function demo:my_class/is_player
```

返回整数的接口出错时，使用 `return fail`。调用者还要读取成败标志，才能区分“正常返回了 `0`”和“调用失败”。

## 宏

宏参数用 `macro(参数名, 参数名)` 写在 `@input` 中。参数名用小写蛇形。如：

```mcfunction
#> demo:my_class/__apply
# @input
#   macro(slot, id)
# @side_effect
#   entity(@s Inventory[{Slot:$(slot)b}])
```

函数用宏拼接命令时，在 `@output` 或 `@side_effect` 中写明影响的数据范围。`$(slot)` 表示宏参数，模糊匹配规则待定。

### 传入宏参数

调用封装接口时，必填参数放在最外层，可选参数放进名为 `with` 的 compound 中。例如，下面的 `op` 是必填参数，`silent` 是可选参数：

```mcfunction
function #fn:store/modify {op:"data.a set value 1", with:{silent:true}}
```

上面的 `with` 是参数中的键名。调用普通方法时，则使用命令中的 `with storage`，从 `io` 中对应字段的 compound 读取宏参数。例如：

```mcfunction
function fn:store/modify with storage fn:io store
```

## 执行上下文

接口可以用命令字符串接收回调，例如 `{with:{on_hit:"function demo:x"}}` 表示把这条函数调用作为 `on_hit` 回调传入。

回调可读取哪些数据、如何保存嵌套调用中的数据，见[回调变量](callback-variables.md)。

接口要求特定执行上下文，或会改变回调的执行上下文时，在 `@side_effect` 中用 `context(...)` 写明，并说明它描述的是调用条件，还是回调运行时的环境。例如，下面说明回调在哪里执行：

```mcfunction
#> fn:ray/run_at_endpoint
# @input
#   macro(run)
# @side_effect
#   在以下位置执行 run 中的回调命令。
#   context(at 射线终点)
```

本例把宏参数 `run` 中的命令作为回调，在射线终点执行。回调的执行者保持不变。函数名也说明了回调会在这个位置运行。

`context()` 中每项按“键 值”书写，多项用逗号分隔。例如，`context(at 起点实体, as 目标实体)` 表示在起点实体的位置，以目标实体为执行者运行。键名使用 execute 子命令：`as`、`at`、`positioned`、`rotated`、`facing`、`in`、`anchored`。没有写出的项保持不变。

函数内的局部 `execute` 只影响其命令链。区块加载、运行维度等调用条件也写入接口说明。

---

严格条文：[D11–D16](../reference/rules.md#d--头文档)
