# 自动方法一览

## 总览

```text
my_class/__tick__       每 tick 执行一次
my_class/__etick__      每 tick 对每个符合条件的实体执行一次
my_class/__rtick__      每 tick 随机选择实体执行
my_class/__5tick0__     每 5 tick 中的第 0 帧执行一次
my_class/__new__        创建本类的实例
my_class/__del__        删除当前执行者（@s）对应的本类实例
```

自动方法的概念与基本组织方式见[函数 · 自动方法](../backend/hard/functions.md#自动方法)。本页汇总常用的 tick 调度命名和实例生命周期方法。

## tick 变体

模块根目录下的 `demo:__tick__` 是全局 tick 入口，负责计算当前 tick 的公共计时变量，并统一调用各个类的 tick 方法。例如：

```mcfunction
#> demo:__tick__
execute store result score time demo store result score 5time demo run time query gametime
scoreboard players operation 5time demo %= 5 demo

function demo:class_a/__tick__
execute as @e at @s run function demo:class_b/__etick__
execute as @r run function demo:class_c/__rtick__
execute if score 5time demo matches 0 run function demo:class_d/__5tick0__
```

（运行上述代码前，需在初始化时创建 `demo` 记分板，并将常量假名 `5` 的分数设为 `5`。这里的 `time` 记录当前游戏时间，`5time` 记录除以 5 的余数，两者都是当前 tick 的通用变量。）

在命名降频 tick 方法时，也可以根据需要加上表示用途的前后缀，例如 `__prefix_42tick11_suffix__` 表示在每 42 tick 的第 11 帧执行。具体的计时、实体筛选和随机调度逻辑由调用方负责实现。

在实际开发中，建议每个类只保留一个主 tick 入口（通常为 `__tick__` 或 `__etick__`），需要按周期降频执行的逻辑统一在这个入口内部判断并分发给中间过程，以便后续维护和扩展。[Classwar 示例](../quickstart/classwar.md)中的骑士类使用了 `__20tick0__` 这一写法，主要用于演示降频命名的格式。

## 游戏触发的方法

由进度、附魔等游戏机制触发的回调函数同样属于自动方法，其命名规则与目录组织见[带回调的资源](../backend/hard/callbacks.md#被触发的函数)。

## 惯例自动方法

以下双下划线方法名保留给固定的生命周期用途（其中“实例”通常指按该类约定创建的游戏实体或赋予特定角色身份的实体）：

| 方法名 | 固定用途 |
| --- | --- |
| `my_class/__new__` | 创建本类的一个新实例 |
| `my_class/__del__` | 删除当前执行者（`@s`）对应的本类实例 |
| `my_class/__del_all__` | 删除本类的全部实例（通常作用于已加载区块） |
| `my_class/__set__` | 将当前执行者（`@s`）设为本类的实例（常用于赋予玩家角色） |
| `my_class/__clear__` | 清除当前执行者（`@s`）的本类实例身份，但保留实体本身 |
| `demo:__load__` | 初始化数据包 |
| `demo:__unload__` | 卸载数据包并清理其创建的资源 |

不要将上述保留名称用于其他无关功能。当一个实例由多个实体组合而成（如载具与座位）时，各层级 `__del__` 的删除范围见[实体 tag · 多实体对象](../frontend/entity-tags.md#多实体对象)。

## 同名与私有入口

如果同一个类中同时存在去掉双下划线后同名的公开方法与自动方法（如 `tick` 与 `__tick__`），两者的返回值、执行结果和副作用必须完全一致。

默认情况下，调用自动方法视为跨方法调用，会使调用前的临时变量失效。如果某个自动方法同时被用作本类内部的私有入口，应在类文档中明确注明；注明后，同类方法调用该入口时可按私有方法的规则保留临时变量。

---

严格条文：[N11、N12、N22、N23、N27、N31](../reference/rules.md)
