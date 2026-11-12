# 谓词

## 总览

```text
data/demo/predicate/my_class/is_sneaking.json       普通接口
data/demo/tags/predicate/my_class/is_sneaking.json  封装接口
```

## 命名与使用

谓词以条件命名。例如：

```mcfunction
execute as @a if predicate demo:my_class/is_sneaking run function demo:my_class/method
```

公开谓词时，说明判断对象、用途和使用条件。

谓词可以作为判断条件的接口，见[其他接口形式](../../../misc/resource-interfaces.md)。

## 普通接口与封装接口

谓词文件作为普通接口，谓词标签可以组合一个或多个谓词，作为封装接口。命名和调用范围与[方法](../functions.md#封装接口)的规则相同。

例如，使用谓词标签筛选符合条件的玩家：

```mcfunction
execute as @a[predicate=#demo:my_class/is_sneaking] run function demo:my_class/method
```

## 函数形式的判断

函数也可以返回真假，约定写在头文档中。如：

```mcfunction
#> demo:my_class/is_player
# @output
#   return(bool)

execute if entity @s[type=player] run return 1
return fail
```

调用方可以用 `execute if function` 进行判断。例如，只有执行者是玩家时，才运行 `method`：

```mcfunction
execute if function demo:my_class/is_player run function demo:my_class/method
```

也可以读取函数的成败标志，其他用法见[返回值](../../../misc/function-contracts.md#返回值)。

## 其他

谓词 JSON 使用目标版本的格式。

---

严格条文：[N19、N28、N29](../../../reference/rules.md)
