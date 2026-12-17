# 魔法方法

**魔法方法**是可以由子类覆盖，或由游戏自动执行的方法。方法名前后各加两个下划线，写作 `__<名称>__`。

例如，法师和骑士可以各自实现 `__set__`，决定玩家选择该职业时获得什么装备。游戏每 tick 运行的 `__tick__` 也是魔法方法。

## 子类覆盖

假设 `@s` 是一名玩家，职业已经用 tag 标明。`demo:role/__set__` 先给这名玩家添加 `demo.role`，再按职业调用子类的 `__set__`。没有匹配的职业时，发一把木剑。

```mcfunction
#> demo:role/__set__
tag @s add demo.role
execute if entity @s[tag=demo.role.wizard] run return run function demo:role.wizard/__set__
execute if entity @s[tag=demo.role.knight] run return run function demo:role.knight/__set__

return run item replace entity @s weapon.mainhand with minecraft:wooden_sword
```

```mcfunction
#> demo:role.wizard/__set__
return run item replace entity @s weapon.mainhand with minecraft:blaze_rod
```

```mcfunction
#> demo:role.knight/__set__
return run item replace entity @s weapon.mainhand with minecraft:iron_sword
```

当玩家是法师时，父类通过 `return run` 返回法师方法的执行结果。即使发放烈焰棒失败，父类也不会再发木剑。所有职业都要执行的命令放在判断之前。没有默认操作时，可以省略发木剑的命令。

也可以读取实体的 `Tags`，用宏逐个查找对应的子类方法，找到一个就调用并返回。全部找完仍未匹配时，再执行默认操作。逐个尝试的开销较大，通常直接列出各职业的判断条件即可。

## 游戏自动执行

游戏通过 `#minecraft:load` 和 `#minecraft:tick` 调用根目录的 `__load__` 和 `__tick__`。各类的初始化和周期更新也用魔法方法，由根入口统一调用。登记方式见[函数 · load 和 tick](../backend/hard/functions.md#load-和-tick)。

进度、附魔等资源可以直接触发魔法方法。例如，进度 `demo:player/hurt` 触发 `demo:player/__hurt__`。一个资源有多个回调时，见[带回调的资源](../backend/hard/callbacks.md#被触发的函数)。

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

## 保留名称

下列名称各有固定用途。例如，给已有玩家设置职业用 `__set__`，创建一颗新子弹用 `__new__`。

| 方法名 | 固定用途 |
| --- | --- |
| `demo:__load__` | 初始化数据包（全局入口） |
| `my_class/__load__` | 初始化本类（由根目录 `demo:__load__` 分发调用） |
| `demo:__unload__` | 卸载数据包并清理其创建的资源 |
| `my_class/__new__` | 创建本类的一个新实例 |
| `my_class/__del__` | 删除当前执行者（`@s`）对应的本类实例 |
| `my_class/__del_all__` | 删除本类的全部实例（通常作用于已加载区块） |
| `my_class/__set__` | 将当前执行者（`@s`）设为本类的实例（常用于赋予玩家角色） |
| `my_class/__clear__` | 清除当前执行者（`@s`）的本类实例身份，但保留实体本身 |

载具和座位等多实体对象的删除范围见[多实体对象](../frontend/entity-tags.md#多实体对象)。其他包向 `#demo:__join__` 等函数标签登记回调时，遵守[事件标签](../backend/hard/functions.md#事件标签)的约定。

## 同名与私有入口

同一个类里同时有 `tick` 和 `__tick__` 时，两者的返回值、执行结果和副作用必须一致。其他同名的公开方法与魔法方法也遵守这条规则。

调用魔法方法后，调用前的临时值默认失效。魔法方法兼作私有入口时，必须在类文档中写明。同类方法调用这个入口时，按[私有方法的规则](../backend/hard/functions.md#注意私有方法的副作用)保留临时值。

---

严格条文：[N11、N12、N22、N23、N27、N31、N33、N34、N39](../reference/rules.md)
