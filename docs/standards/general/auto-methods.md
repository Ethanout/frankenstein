# 自动方法一览

## 总览

```text
my_class/__tick__       每 tick 执行
my_class/__etick__      每 tick 逐实体执行
my_class/__rtick__      每 tick 随机选择实体执行
my_class/__5tick0__     每 5 tick 中的第 0 帧执行
my_class/__new__        创建实例
my_class/__del__        删除当前实例
```

由游戏机制触发的函数，以及按惯例用于创建、删除实例的方法，都称为自动方法。可以在名称前后加双下划线来标记，基本组织见[函数 · 自动方法](../backend/hard/functions.md#自动方法)。

## tick 变体

各类的 tick 方法统一由根目录的 `demo:__tick__` 分发。例如，下面分别调用四个类中每 tick 执行、逐实体执行、随机执行和每 5 tick 执行的方法：

```mcfunction
#> demo:__tick__
execute store result score time demo store result score 5time demo run time query gametime
scoreboard players operation 5time demo %= 5 demo

function demo:class_a/__tick__
execute as @e at @s run function demo:class_b/__etick__
execute as @r run function demo:class_c/__rtick__
execute if score 5time demo matches 0 run function demo:class_d/__5tick0__
```

运行前，需要创建 `demo` 记分板，并把假名 `5` 的分数设为 `5`。`time` 保存当前游戏时间，`5time` 保存除以 5 的余数，二者都是当前 tick 使用的通用变量。

周期名称可以加用途前后缀。如 `__prefix_42tick11_suffix__` 表示每 42 tick 的第 11 帧执行。计时、实体选择和随机调度由调用方实现。

同一个类最好只有一个 tick 入口，通常使用 `__tick__` 或 `__etick__`。其他周期在这个入口中判断，多条命令可以拆成中间过程。

`__20tick0__` 等周期名称也是可选写法，快速开始中的骑士用于演示这种命名。

## 游戏触发的方法

由进度、附魔等资源触发的函数，命名和目录示例见[被触发的函数](../backend/hard/callbacks/README.md#被触发的函数)。

## 惯例自动方法

实例通常是按类约定创建的游戏实体。

| 方法 | 用途 |
| --- | --- |
| `my_class/__new__` | 创建实例 |
| `my_class/__del__` | 删除属于本类实例的 `@s` |
| `my_class/__del_all__` | 删除本类全部实例，通常处理已加载区块 |
| `my_class/__set__` | 将 `@s` 设为本类实例，常用于玩家角色 |
| `my_class/__clear__` | 清除 `@s` 的本类实例身份，保留实体 |
| `demo:__load__` | 初始化包 |
| `demo:__unload__` | 卸载包 |

这些名称保留给表中的用途。多实体对象的删除范围见[实体 tag](../frontend/entity-tags.md#多实体对象)。

## 同名与私有入口

`tick` 和 `__tick__` 同时存在时，返回值、执行结果和副作用保持一致。

自动方法还需要作为私有入口使用时，在类文档中说明。同类方法调用这个入口后，临时值按私有方法的规则保留。

---

严格条文：[N11、N12、N22、N23、N27、N31](../reference/rules.md)
